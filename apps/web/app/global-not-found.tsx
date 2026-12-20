import type { Metadata } from "next";
import { LanguageLinks, Wordmark } from "@/components/LanguageLinks";
import { DEFAULT_LANG } from "@/lib/i18n";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "./fonts";
import "./globals.css";

// Site-wide 404 (out/404.html, which Workers serves for unknown paths). With two
// root layouts ("/" and /{lang}/) there is no single layout for Next to wrap its
// default 404 in, so this file brings its own <html>, fonts, styles and theme.
// The URL may not carry a valid language, so it offers every language's home.
export const metadata: Metadata = { title: "404 · ES.API.IO" };

export default function GlobalNotFound() {
  return (
    <html lang={DEFAULT_LANG} suppressHydrationWarning className={`${fontVariables} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        <main className="mx-auto flex max-w-[640px] flex-col gap-6 px-8 py-20">
          <Wordmark />
          <h1 className="m-0 text-[44px] leading-[1.12] font-extrabold tracking-[-0.03em]">404</h1>
          <LanguageLinks />
        </main>
      </body>
    </html>
  );
}
