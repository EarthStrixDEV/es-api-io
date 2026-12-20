import Link from "next/link";
import { LANGS } from "@/lib/i18n";

// One link per language home, each label in its own language (the design's
// LANGS). Used where no page language is known: "/" (the no-JS fallback of
// the redirect) and the site-wide 404.
export function LanguageLinks() {
  return (
    <ul className="m-0 flex list-none flex-col border-t border-line p-0">
      {LANGS.map(([code, label]) => (
        <li key={code} className="border-b border-line">
          <Link href={`/${code}/`} lang={code} hrefLang={code} className="row block px-1 py-3.5 text-lg font-semibold">
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// The "{ }" mark + wordmark without a link (SiteHeader's Logo links to a
// language home, which these language-less pages don't have).
export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-panel font-mono text-sm font-semibold text-accent">
        {"{ }"}
      </span>
      <span className="text-lg font-extrabold tracking-[-0.02em]">ES.API.IO</span>
    </span>
  );
}
