import type { Metadata } from "next";
import { DocsMain } from "@/components/docs/DocsMain";
import { DocsIndexView } from "@/components/docs/DocsViews";
import { content, resolveLang } from "@/content";

export async function generateMetadata({ params }: PageProps<"/[lang]/docs">): Promise<Metadata> {
  return { title: content[await resolveLang(params)].docs.copy.indexTitle };
}

// /{lang}/docs/ — the landing the design shows with no start-path.
export default async function DocsIndexPage({ params }: PageProps<"/[lang]/docs">) {
  const lang = await resolveLang(params);
  const { common, docs } = content[lang];
  return (
    <DocsMain lang={lang} docsLabel={common.navDocs} loc={{ kind: "index" }}>
      <DocsIndexView lang={lang} docs={docs} />
    </DocsMain>
  );
}
