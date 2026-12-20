import Link from "next/link";
import type { ReactNode } from "react";
import type { Lang } from "@/lib/i18n";
import { catHref, docsRoot, epHref, subHref, type DocsLocation } from "./catalog";

// The centre column (design: <main>) plus its breadcrumb. Every docs page
// renders through this so column width and padding stay identical across levels.
export function DocsMain({
  lang,
  docsLabel,
  loc,
  children,
}: {
  lang: Lang;
  docsLabel: string;
  loc: DocsLocation;
  children: ReactNode;
}) {
  return (
    <main className="box-border flex max-w-[920px] min-w-0 flex-[999_1_560px] flex-col gap-7 px-12 pt-8 pb-[72px]">
      {loc.kind !== "index" && <Breadcrumbs lang={lang} docsLabel={docsLabel} loc={loc} />}
      {children}
    </main>
  );
}

// Docs / Category / Subcategory / Endpoint. Ancestors are links; the last crumb
// is the current page (design: bold ink, no underline).
function Breadcrumbs({
  lang,
  docsLabel,
  loc,
}: {
  lang: Lang;
  docsLabel: string;
  loc: Exclude<DocsLocation, { kind: "index" }>;
}) {
  const crumbs = [{ label: loc.cat.name, href: catHref(lang, loc.cat) }];
  if (loc.kind === "sub" || loc.kind === "ep") crumbs.push({ label: loc.sub.name, href: subHref(lang, loc.cat, loc.sub) });
  if (loc.kind === "ep") crumbs.push({ label: loc.ep.title, href: epHref(lang, loc.cat, loc.sub, loc.ep) });

  const link = "px-0.5 py-1 text-link underline";
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
      <Link href={docsRoot(lang)} className={link}>
        {docsLabel}
      </Link>
      {crumbs.map((c, i) => (
        <span key={c.label} className="contents">
          <span aria-hidden="true">/</span>
          {/* The deepest crumb is the page itself, so it is plain text. */}
          {i < crumbs.length - 1 ? (
            <Link href={c.href} className={link}>
              {c.label}
            </Link>
          ) : (
            <span aria-current="page" className="px-0.5 py-1 font-semibold text-ink">
              {c.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
