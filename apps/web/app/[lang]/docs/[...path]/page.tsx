import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allDocsPaths, epHref, resolveDocsPath } from "@/components/docs/catalog";
import { DocsMain } from "@/components/docs/DocsMain";
import { CategoryView, EndpointView, SubcategoryView } from "@/components/docs/DocsViews";
import { TryIt } from "@/components/docs/TryIt";
import { content, resolveLang } from "@/content";
import { isLang } from "@/lib/i18n";

type Props = PageProps<"/[lang]/docs/[...path]">;

// Static export: for each language the [lang] layout generates, every category,
// subcategory and endpoint in that language's catalog is prerendered, and
// nothing else exists (dynamicParams = false → 404).
export const dynamicParams = false;
export function generateStaticParams({ params }: { params: { lang: string } }) {
  if (!isLang(params.lang)) return [];
  return allDocsPaths(content[params.lang].docs.catalog).map((path) => ({ path }));
}

// generateStaticParams only emits known paths, so a null here can't happen in
// the export; notFound() keeps the types honest rather than asserting.
async function locate(params: Props["params"]) {
  const lang = await resolveLang(params);
  const loc = resolveDocsPath(content[lang].docs.catalog, (await params).path);
  if (!loc || loc.kind === "index") notFound();
  return { lang, loc };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { loc } = await locate(params);
  const title = loc.kind === "cat" ? loc.cat.name : loc.kind === "sub" ? loc.sub.name : loc.ep.title;
  return { title: `${title} · Docs` };
}

// /{lang}/docs/<cat>/, /{lang}/docs/<cat>/<sub>/, /{lang}/docs/<cat>/<sub>/<endpoint>/
export default async function DocsPathPage({ params }: Props) {
  const { lang, loc } = await locate(params);
  const { common, docs } = content[lang];
  return (
    <>
      <DocsMain lang={lang} docsLabel={common.navDocs} loc={loc}>
        {loc.kind === "cat" && <CategoryView lang={lang} t={docs.copy} cat={loc.cat} />}
        {loc.kind === "sub" && <SubcategoryView lang={lang} t={docs.copy} cat={loc.cat} sub={loc.sub} />}
        {loc.kind === "ep" && <EndpointView lang={lang} t={docs.copy} cat={loc.cat} sub={loc.sub} ep={loc.ep} />}
      </DocsMain>
      {/* Keyed by URL so the console resets to "not sent" on each endpoint. */}
      {loc.kind === "ep" && <TryIt key={epHref(lang, loc.cat, loc.sub, loc.ep)} ep={loc.ep} t={docs.copy} />}
    </>
  );
}
