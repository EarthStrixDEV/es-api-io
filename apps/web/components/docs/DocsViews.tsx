import Link from "next/link";
import type { ReactNode } from "react";
import { controlParams } from "@/content/shared";
import type { DocsContent, DocsCopy } from "@/content/types";
import { API_BASE } from "@/lib/api";
import { fmt, type Lang } from "@/lib/i18n";
import {
  catHref,
  endpointCount,
  endpointUrl,
  epHref,
  subHref,
  type DocsCategory,
  type DocsEndpoint,
  type DocsSubcategory,
} from "./catalog";
import { MethodBadge } from "./MethodBadge";

// The four bodies the design switches between with isIndex / isCat / isSub / isEp.
// Each is a server component rendered inside DocsMain by its route, with the
// page language (for links) and that language's docs copy passed in.

// ---------- Shared bits ----------
const h1 = "m-0 text-[44px] leading-[1.12] font-extrabold tracking-[-0.03em]";
const eyebrow = "m-0 font-mono text-[13px] font-semibold tracking-[0.06em] text-link";
const lead = "m-0 text-lg text-ink2";

// The design's bordered data table: rounded corners need border-separate + clip.
function DataTable({ head, children, size = "text-sm" }: { head: [string, string][]; children: ReactNode; size?: string }) {
  return (
    <div className="overflow-x-auto">
      <table
        className={`w-full border-separate border-spacing-0 overflow-clip rounded-lg border border-line bg-surface ${size}`}
      >
        <thead>
          <tr>
            {head.map(([label, width]) => (
              <th
                key={label}
                scope="col"
                className={`border-b border-line2 bg-tint px-3.5 py-3 text-left text-xs tracking-[0.05em] text-muted2 ${width}`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        {/* Row dividers on every row but the last, so the rounded border isn't doubled. */}
        <tbody className="[&>tr:not(:last-child)>*]:border-b [&>tr:not(:last-child)>*]:border-line2">{children}</tbody>
      </table>
    </div>
  );
}
const cell = "px-3.5 py-3";
const monoCell = `${cell} font-mono text-[13px]`;

// ---------- /{lang}/docs/ ----------
export function DocsIndexView({ lang, docs }: { lang: Lang; docs: DocsContent }) {
  const t = docs.copy;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3.5">
        <h1 className={h1}>{t.indexTitle}</h1>
        <p className={lead}>{t.indexIntro}</p>
        <div className="flex items-center gap-2.5 overflow-x-auto rounded-md bg-panel px-4 py-3 font-mono text-sm whitespace-nowrap text-on-panel">
          <span className="text-accent">Base URL</span>
          <span>{API_BASE}</span>
        </div>
      </div>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-2xl tracking-[-0.01em]">{t.mainCats}</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
          {docs.catalog.map((cat) => (
            <Link
              key={cat.id}
              href={catHref(lang, cat)}
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-[22px] text-left text-ink no-underline"
            >
              <span className="flex w-full items-center justify-between gap-2.5">
                <span className="min-w-0 text-xl font-bold">{cat.name}</span>
                <span className="flex-none rounded-md bg-accent px-2 py-0.5 font-mono text-xs font-semibold whitespace-nowrap text-accent-ink">
                  {endpointCount(cat)} {t.pathsUnit}
                </span>
              </span>
              <span className="text-[15px] text-muted">{cat.desc}</span>
              <span className="text-[13px] font-semibold text-link">{cat.subs.map((s) => s.name).join(" · ")}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-2xl tracking-[-0.01em]">{t.quickStartH}</h2>
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-[22px] text-ink2">
          {t.qs.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-2xl tracking-[-0.01em]">{t.ctrlH}</h2>
        <p className="m-0 text-ink2">{t.ctrlP}</p>
        <DataTable
          head={[
            ["QUERY", "w-[18%]"],
            ["HEADER", "w-[24%]"],
            ["EXAMPLE", "w-[22%]"],
            ["EFFECT", "w-[36%]"],
          ]}
        >
          {controlParams.map((p) => (
            <tr key={p.query}>
              <th scope="row" className={`${monoCell} text-left`}>
                {p.query}
              </th>
              <td className={monoCell}>{p.header}</td>
              <td className={monoCell}>{p.example}</td>
              <td className={cell}>{docs.controlEffects[p.query]}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </div>
  );
}

// ---------- /{lang}/docs/<cat>/ ----------
export function CategoryView({ lang, t, cat }: { lang: Lang; t: DocsCopy; cat: DocsCategory }) {
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-2.5">
        <p className={eyebrow}>{t.mainCat}</p>
        <h1 className={h1}>{cat.name}</h1>
        <p className={lead}>{cat.desc}</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
        {cat.subs.map((sub) => (
          <div key={sub.id} className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface p-[22px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 font-bold text-xl">{sub.name}</h2>
              <span className="flex-none text-[13px] whitespace-nowrap text-muted">
                {sub.eps.length} {t.pathsUnit}
              </span>
            </div>
            <p className="m-0 text-[15px] text-muted">{sub.desc}</p>
            <div className="flex flex-col gap-1">
              {sub.eps.map((ep) => (
                <Link
                  key={ep.method + ep.path}
                  href={epHref(lang, cat, sub, ep)}
                  className="flex min-h-9 items-center gap-2 rounded-lg bg-bg px-2 py-1 text-left font-mono text-[13px] text-ink no-underline"
                >
                  <MethodBadge method={ep.method} />
                  {ep.path}
                </Link>
              ))}
            </div>
            <Link
              href={subHref(lang, cat, sub)}
              className="mt-1 inline-flex min-h-10 items-center self-start rounded-md border-[1.5px] border-ink bg-transparent px-3.5 text-sm font-semibold text-ink no-underline"
            >
              {fmt(t.openSub, { x: sub.name })}
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- /{lang}/docs/<cat>/<sub>/ ----------
export function SubcategoryView({ lang, t, cat, sub }: { lang: Lang; t: DocsCopy; cat: DocsCategory; sub: DocsSubcategory }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2.5">
        <p className={eyebrow}>{fmt(t.subOf, { x: cat.name })}</p>
        <h1 className={h1}>{sub.name}</h1>
        <p className={lead}>{sub.desc}</p>
      </div>
      <div className="rounded-lg border border-dashed border-accent bg-surface px-[18px] py-4 text-[15px] text-ink2">
        {fmt(t.subTip, { x: sub.eps[0].title })}
      </div>
      <DataTable
        size="text-[15px]"
        head={[
          ["METHOD", "w-[12%]"],
          ["PATH", "w-[40%]"],
          [t.descCol, "w-[48%]"],
        ]}
      >
        {sub.eps.map((ep) => (
          <tr key={ep.method + ep.path}>
            <td className={cell}>
              <MethodBadge method={ep.method} />
            </td>
            <th scope="row" className="px-3.5 py-2 text-left">
              <Link
                href={epHref(lang, cat, sub, ep)}
                className="inline-flex min-h-9 items-center font-mono text-[13px] font-semibold text-link underline"
              >
                {ep.path}
              </Link>
            </th>
            <td className={cell}>{ep.summary}</td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

// ---------- /{lang}/docs/<cat>/<sub>/<endpoint>/ ----------
export function EndpointView({
  lang,
  t,
  cat,
  sub,
  ep,
}: {
  lang: Lang;
  t: DocsCopy;
  cat: DocsCategory;
  sub: DocsSubcategory;
  ep: DocsEndpoint;
}) {
  const siblings = sub.eps.filter((x) => x !== ep);
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-3">
        <h1 className="m-0 text-[40px] leading-[1.15] font-extrabold tracking-[-0.03em]">{ep.title}</h1>
        <div className="flex items-center gap-2.5 overflow-x-auto rounded-md bg-panel px-3.5 py-2.5 font-mono text-sm whitespace-nowrap text-on-panel">
          <MethodBadge method={ep.method} large />
          <span>{endpointUrl(ep)}</span>
        </div>
        <p className="m-0 text-[17px] text-ink2">{ep.summary}</p>
      </div>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-[22px]">{t.quickGuideH}</h2>
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {ep.guide.map((g, i) => (
            <li key={g} className="flex items-start gap-3.5 rounded-lg border border-line bg-surface px-4 py-3.5">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-ink">
                {i + 1}
              </span>
              <span className="text-ink">{g}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-[22px]">{t.paramsH}</h2>
        {ep.params.length > 0 && (
          <DataTable
            head={[
              ["NAME", "w-[22%]"],
              ["TYPE", "w-[16%]"],
              ["DEFAULT", "w-[14%]"],
              ["DESCRIPTION", "w-[48%]"],
            ]}
          >
            {ep.params.map((p) => (
              <tr key={p.name}>
                <th scope="row" className={`${monoCell} text-left`}>
                  {p.name}
                </th>
                <td className={`${monoCell} text-muted`}>{p.type}</td>
                <td className={monoCell}>{p.def}</td>
                <td className={cell}>{p.desc}</td>
              </tr>
            ))}
          </DataTable>
        )}
        <p className="m-0 text-sm text-muted">{t.ctrlNote}</p>
      </section>

      <section className="flex flex-col gap-3.5">
        <h2 className="m-0 font-bold text-[22px]">{t.respH}</h2>
        <pre className="m-0 overflow-x-auto rounded-lg bg-panel p-[18px] font-mono text-[13px] leading-[1.7] whitespace-pre text-on-panel">
          {ep.resp}
        </pre>
      </section>

      {/* WebSocket and Subscriptions have one endpoint each, so this list can be
          empty; the design keeps the heading anyway. */}
      <section className="flex flex-col gap-3">
        <h2 className="m-0 font-bold text-[22px]">{fmt(t.siblingsH, { x: sub.name })}</h2>
        <div className="flex flex-wrap gap-2">
          {siblings.map((x) => (
            <Link
              key={x.method + x.path}
              href={epHref(lang, cat, sub, x)}
              className="flex min-h-10 items-center gap-2 rounded-md border border-border-strong bg-surface px-3 font-mono text-[13px] text-ink no-underline"
            >
              <MethodBadge method={x.method} />
              {x.path}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
