import { notFound } from "next/navigation";
import { allDocsPaths } from "@/components/docs/catalog";
import { isLang, LANG_CODES, type Lang } from "@/lib/i18n";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { id } from "./id";
import { ja } from "./ja";
import { ko } from "./ko";
import type { Content } from "./types";
import { th } from "./th";
import { zh } from "./zh";

// Every language's content. Record<Lang, …> makes a missing language a type
// error. Server-side only: pages pick their language here and hand client
// components just the strings they draw, so no bundle carries all eight.
export const content: Record<Lang, Content> = { th, en, zh, ko, ja, id, es, fr };

// The docs catalogs must share one shape: switching language keeps the URL, and
// search lines up two catalogs by index. Two endpoints with the same slug would
// also share one URL (and one static file). Either mistake fails the build here
// instead of shipping a page that 404s or shows the wrong endpoint.
const shapeOf = (lang: Lang) => allDocsPaths(content[lang].docs.catalog).map((p) => p.join("/"));
const thShape = shapeOf("th");
if (new Set(thShape).size !== thShape.length) throw new Error("Duplicate docs slug in content/th/docs.ts");
for (const lang of LANG_CODES)
  if (shapeOf(lang).join("\n") !== thShape.join("\n"))
    throw new Error(`content/${lang}/docs.ts catalog ids or order differ from content/th/docs.ts`);

// The [lang] segment, narrowed to a Lang. generateStaticParams only emits the
// eight codes and dynamicParams is off, so notFound() keeps the types honest
// rather than asserting.
export async function resolveLang(params: Promise<{ lang: string }>): Promise<Lang> {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return lang;
}
