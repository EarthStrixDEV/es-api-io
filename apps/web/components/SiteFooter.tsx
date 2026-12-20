import Link from "next/link";
import { navItems, type NavPath } from "@/content/shared";
import type { CommonCopy } from "@/content/types";
import { localePath, type Lang } from "@/lib/i18n";

// Footer for the marketing pages. In the design each page's footer links to the
// other pages (never itself), and Home/About sit on the surface colour while
// Learn sits on the page background, so both are props.
export function SiteFooter({
  lang,
  t,
  current,
  note,
  surface = false,
}: {
  lang: Lang;
  t: CommonCopy;
  current: NavPath;
  note?: string;
  surface?: boolean;
}) {
  return (
    <footer className={`border-t border-line ${surface ? "bg-surface" : ""}`}>
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 p-8 text-sm text-muted">
        <span className="font-extrabold text-ink">ES.API.IO</span>
        <div className="flex flex-wrap gap-6">
          {navItems
            .filter((item) => item.path !== current)
            .map((item) => (
              <Link key={item.path} href={localePath(lang, item.path)}>
                {t[item.label]}
              </Link>
            ))}
        </div>
        {note && <span>{note}</span>}
      </div>
    </footer>
  );
}
