import Link from "next/link";
import { LanguageSelect } from "@/components/LanguageSelect";
import { Logo } from "@/components/SiteHeader";
import { ThemeToggle } from "@/components/ThemeToggle";
import { navItems } from "@/content/shared";
import type { CommonCopy, DocsCopy } from "@/content/types";
import { localePath, type Lang } from "@/lib/i18n";
import type { SearchEntry } from "./catalog";
import { DocsSearch } from "./DocsSearch";

// Docs' own full-width header (design: <header> in Docs.dc.html). Unlike
// SiteHeader it has no max-width, carries the search box, and always marks
// Docs as the current page, so it needs no pathname and stays a server component.
export function DocsHeader({
  lang,
  common,
  t,
  searchIndex,
}: {
  lang: Lang;
  common: CommonCopy;
  t: DocsCopy;
  searchIndex: SearchEntry[];
}) {
  return (
    <header className="border-b border-line">
      <nav aria-label="Main" className="flex flex-wrap items-center gap-6 px-6 py-3.5">
        <Logo lang={lang} badge={t.badge} />
        <DocsSearch index={searchIndex} t={t} />
        <div className="ml-auto flex flex-wrap gap-5 text-sm font-medium">
          {navItems.map((item) => {
            const current = item.path === "/docs/";
            return (
              <Link
                key={item.path}
                href={localePath(lang, item.path)}
                aria-current={current ? "page" : undefined}
                className={`no-underline ${current ? "font-bold text-link" : "text-ink"}`}
              >
                {common[item.label]}
              </Link>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelect lang={lang} label={common.language} />
          <ThemeToggle t={common} />
        </div>
      </nav>
    </header>
  );
}
