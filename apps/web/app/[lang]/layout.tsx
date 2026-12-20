import type { Metadata } from "next";
import { content, resolveLang } from "@/content";
import { LANG_CODES } from "@/lib/i18n";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "../fonts";
import "../globals.css";

// Root layout for every page: /{lang}/... with the eight design languages.
// Static export: the eight language prefixes are prerendered and nothing else
// exists (dynamicParams = false → 404). Child segments inherit these params.
export const dynamicParams = false;
export function generateStaticParams() {
  return LANG_CODES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const lang = await resolveLang(params);
  return {
    title: { default: "ES.API.IO", template: "%s · ES.API.IO" },
    description: content[lang].home.copy.heroSub,
  };
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const lang = await resolveLang(params);
  return (
    // suppressHydrationWarning: the inline script may add `dark` before React hydrates.
    // `lang` also selects the font stack in globals.css (Noto Sans first on zh/ja/ko).
    <html lang={lang} suppressHydrationWarning className={`${fontVariables} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
