import { DocsHeader } from "@/components/docs/DocsHeader";
import { DocsSidebar } from "@/components/docs/DocsSidebar";
import { buildSearchIndex, docsRoot, navTree } from "@/components/docs/catalog";
import { content, resolveLang } from "@/content";

// Shell shared by every /{lang}/docs/** page: full-width header, then a wrapping
// row of sidebar | main | (endpoint pages only) Try-it aside. Pages render <main>
// and the optional <aside> straight into this row. Keeping header and sidebar in
// the layout means they persist across docs navigation instead of remounting.
// The client parts (search, sidebar) get prebuilt, language-specific data from
// here rather than importing the catalog themselves.
export default async function DocsLayout({ children, params }: LayoutProps<"/[lang]/docs">) {
  const lang = await resolveLang(params);
  const { common, docs } = content[lang];
  // Thai pages also index the English text, as the design does (see buildSearchIndex).
  const searchIndex = buildSearchIndex(
    lang,
    docs.catalog,
    docs.copy,
    lang === "th" ? content.en.docs.catalog : undefined,
  );

  return (
    <>
      <DocsHeader lang={lang} common={common} t={docs.copy} searchIndex={searchIndex} />
      <div className="flex flex-wrap items-start">
        <DocsSidebar root={docsRoot(lang)} tree={navTree(lang, docs.catalog)} t={docs.copy} />
        {children}
      </div>
    </>
  );
}
