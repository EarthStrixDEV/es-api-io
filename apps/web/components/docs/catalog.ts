import { extraSearchWords } from "@/content/shared";
import type { DocsCategory, DocsCopy, DocsEndpoint, DocsSubcategory, Method } from "@/content/types";
import { API_BASE, WS_BASE } from "@/lib/api";
import { fmt, localePath, type Lang } from "@/lib/i18n";

// Everything the docs routes, sidebar and search need to turn a language's
// catalog into URLs. Pure functions over a catalog passed in, so client
// components can import them without pulling every language's content along.
//
// URL scheme (each level of the design's `start-path` is a real page):
//   /{lang}/docs/                          landing          (start-path "")
//   /{lang}/docs/<cat>/                    main category    ("infra")
//   /{lang}/docs/<cat>/<sub>/              subcategory      ("data/stocks")
//   /{lang}/docs/<cat>/<sub>/<endpoint>/   endpoint         ("data/users/0")
// The design addresses endpoints by array index (".../0"). A URL built from an
// index silently points at a different endpoint when rows are reordered, so the
// endpoint segment is a slug of method + path instead: GET /users/{id} →
// "get-users-id". The method is part of it because GET /users and POST /users
// share a path. Ids and slugs are language-free, so switching language keeps
// the rest of the URL.

export type { DocsCategory, DocsEndpoint, DocsSubcategory, Method };

export const endpointSlug = (ep: DocsEndpoint) =>
  `${ep.method} ${ep.path}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const docsRoot = (lang: Lang) => localePath(lang, "/docs/");
export const catHref = (lang: Lang, cat: DocsCategory) => `${docsRoot(lang)}${cat.id}/`;
export const subHref = (lang: Lang, cat: DocsCategory, sub: DocsSubcategory) => `${catHref(lang, cat)}${sub.id}/`;
export const epHref = (lang: Lang, cat: DocsCategory, sub: DocsSubcategory, ep: DocsEndpoint) =>
  `${subHref(lang, cat, sub)}${endpointSlug(ep)}/`;

// Where a URL points inside the catalog. One union instead of the design's
// (c, s, e) index triple with -1 sentinels, so "endpoint without a sub" can't exist.
export type DocsLocation =
  | { kind: "index" }
  | { kind: "cat"; cat: DocsCategory }
  | { kind: "sub"; cat: DocsCategory; sub: DocsSubcategory }
  | { kind: "ep"; cat: DocsCategory; sub: DocsSubcategory; ep: DocsEndpoint };

// Segments after /{lang}/docs/ → location, or null for a URL the catalog doesn't have.
export function resolveDocsPath(catalog: readonly DocsCategory[], parts: readonly string[]): DocsLocation | null {
  if (parts.length === 0) return { kind: "index" };
  const cat = catalog.find((c) => c.id === parts[0]);
  if (!cat) return null;
  if (parts.length === 1) return { kind: "cat", cat };
  const sub = cat.subs.find((s) => s.id === parts[1]);
  if (!sub) return null;
  if (parts.length === 2) return { kind: "sub", cat, sub };
  const ep = sub.eps.find((e) => endpointSlug(e) === parts[2]);
  if (!ep || parts.length > 3) return null;
  return { kind: "ep", cat, sub, ep };
}

// Every category, subcategory and endpoint page, for generateStaticParams.
export function allDocsPaths(catalog: readonly DocsCategory[]): string[][] {
  const out: string[][] = [];
  for (const cat of catalog) {
    out.push([cat.id]);
    for (const sub of cat.subs) {
      out.push([cat.id, sub.id]);
      for (const ep of sub.eps) out.push([cat.id, sub.id, endpointSlug(ep)]);
    }
  }
  return out;
}

export const endpointCount = (cat: DocsCategory) => cat.subs.reduce((n, s) => n + s.eps.length, 0);

// Full URL in the endpoint's request bar: WebSocket rows live on the ws host.
export const endpointUrl = (ep: DocsEndpoint) => (ep.method === "WS" ? WS_BASE : API_BASE) + ep.path;

// ---------- Sidebar tree ----------
// Just the names and links the sidebar draws, built on the server so the client
// component receives a few KB instead of the whole catalog with its examples.
export type NavEndpoint = { method: Method; path: string; href: string };
export type NavSub = { id: string; name: string; href: string; eps: NavEndpoint[] };
export type NavCat = { id: string; name: string; href: string; subs: NavSub[] };

export const navTree = (lang: Lang, catalog: readonly DocsCategory[]): NavCat[] =>
  catalog.map((cat) => ({
    id: cat.id,
    name: cat.name,
    href: catHref(lang, cat),
    subs: cat.subs.map((sub) => ({
      id: sub.id,
      name: sub.name,
      href: subHref(lang, cat, sub),
      eps: sub.eps.map((ep) => ({ method: ep.method, path: ep.path, href: epHref(lang, cat, sub, ep) })),
    })),
  }));

// ---------- Search (design INDEX + searchIndex) ----------
// `name` is the short label (a match there scores 3), `hay` is everything
// searchable (a match there scores 1), as in the design. `label`/`detail` are
// the two result lines, already in the page's language.
export type SearchEntry = {
  href: string;
  label: string;
  detail: string;
  name: string;
  hay: string;
} & ({ kind: "sub" } | { kind: "ep"; method: Method });

// The design indexes the Thai text plus its English translation, so Thai pages
// pass the English catalog as `alt` and a search works in either language.
// Other languages already show the English text, so they index themselves
// (and skip carrying Thai text in every page). Every catalog has the same shape
// (content/index.ts checks), so entries line up by index.
export function buildSearchIndex(
  lang: Lang,
  catalog: readonly DocsCategory[],
  t: Pick<DocsCopy, "subIn">,
  alt?: readonly DocsCategory[],
): SearchEntry[] {
  return catalog.flatMap((cat, ci) =>
    cat.subs.flatMap((sub, si) => {
      const altSub = alt?.[ci].subs[si];
      const altName = altSub ? ` ${altSub.name}` : "";
      const extra = extraSearchWords[sub.id] ?? "";
      const subEntry: SearchEntry = {
        kind: "sub",
        href: subHref(lang, cat, sub),
        label: sub.name,
        detail: fmt(t.subIn, { x: cat.name }),
        name: `${sub.name}${altName} ${extra}`.toLowerCase(),
        hay: `${sub.name} ${sub.desc}${altName} ${altSub?.desc ?? ""} ${cat.name} ${extra}`.toLowerCase(),
      };
      const epEntries = sub.eps.map<SearchEntry>((ep, ei) => ({
        kind: "ep",
        method: ep.method,
        href: epHref(lang, cat, sub, ep),
        label: ep.path,
        detail: `${ep.title} · ${cat.name} / ${sub.name}`,
        name: `${ep.path} ${ep.title}`.toLowerCase(),
        hay: `${ep.method} ${ep.path} ${ep.title} ${ep.summary} ${altSub?.eps[ei].summary ?? ""} ${sub.name}${altName} ${cat.name} ${extra}`.toLowerCase(),
      }));
      return [subEntry, ...epEntries];
    }),
  );
}

// Every term must appear somewhere; rank by where they appear; top 8.
export function searchDocs(index: readonly SearchEntry[], query: string): SearchEntry[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return index
    .filter((it) => terms.every((t) => it.hay.includes(t)))
    .map((it) => ({
      it,
      score: terms.reduce((n, t) => n + (it.name.includes(t) ? 3 : 1), 0) + (it.kind === "sub" ? 0.5 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((o) => o.it);
}
