"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navItems } from "@/content/shared";
import type { CommonCopy } from "@/content/types";
import { localePath, type Lang } from "@/lib/i18n";
import { LanguageSelect } from "./LanguageSelect";
import { ThemeToggle } from "./ThemeToggle";

// The "{ }" mark + wordmark, linking to the current language's home. Docs has
// its own header but reuses this logo, passing a badge ("Docs v1") after the wordmark.
export function Logo({ lang, badge }: { lang: Lang; badge?: string }) {
  return (
    <Link href={localePath(lang, "/")} className="flex items-center gap-2.5 text-ink no-underline hover:text-ink">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-panel font-mono text-sm font-semibold text-accent">
        {"{ }"}
      </span>
      <span className="text-lg font-extrabold tracking-[-0.02em]">ES.API.IO</span>
      {badge && (
        <span className="rounded-md border border-line px-2 py-0.5 text-[13px] text-muted">{badge}</span>
      )}
    </Link>
  );
}

// Header for the marketing pages (Home, Learn, About). The design draws the
// current page's link in the link colour, bold, with its underline kept.
// The dark CTA button points at the docs on Home and Learn, but About's points
// at Learn ("Start learning"), so pages may override it with a language-free path.
export function SiteHeader({
  lang,
  t,
  cta = { path: "/docs/", label: t.ctaDocs },
}: {
  lang: Lang;
  t: CommonCopy;
  cta?: { path: string; label: string };
}) {
  const pathname = usePathname();

  return (
    <header className="border-b border-line bg-bg">
      <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-6 px-8 py-4">
        <Logo lang={lang} />
        <div className="flex flex-auto flex-wrap gap-6 text-[15px] font-medium">
          {navItems.map((item) => {
            const href = localePath(lang, item.path);
            const current = pathname === href;
            return (
              <Link
                key={item.path}
                href={href}
                aria-current={current ? "page" : undefined}
                className={`nav-a no-underline ${current ? "font-bold text-link" : "text-ink"}`}
              >
                {t[item.label]}
              </Link>
            );
          })}
        </div>
        <Link
          href={localePath(lang, cta.path)}
          className="btn inline-flex min-h-11 items-center rounded-lg bg-panel px-[18px] py-2.5 text-[15px] font-semibold text-on-panel no-underline hover:text-on-panel"
        >
          {cta.label}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSelect lang={lang} label={t.language} />
          <ThemeToggle t={t} />
        </div>
      </nav>
    </header>
  );
}
