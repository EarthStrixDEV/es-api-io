"use client";

import { usePathname } from "next/navigation";
import { isLang, LANG_KEY, LANGS, switchLangPath, type Lang } from "@/lib/i18n";

// Header language menu (design: the globe <select> next to the theme toggle).
// Picking a language saves it under `esapi.lang` (the design's savePref, which
// "/" reads to choose where to send a visitor) and opens the same page in that
// language: every page exists under every prefix, so only the prefix changes.
export function LanguageSelect({ lang, label }: { lang: Lang; label: string }) {
  const pathname = usePathname();

  const pick = (next: Lang) => {
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // Storage can be blocked (private mode); switching still works for this visit.
    }
    // A full page load, not router.push: the language is the root layout's
    // param, so a client navigation remounts <html>, and React then drops the
    // `dark` class the theme script set (dark mode would flip off on every
    // switch). Loading the page runs that script again instead.
    window.location.assign(switchLangPath(pathname, next));
  };

  return (
    <label className="relative flex items-center text-muted">
      <span className="sr-only">{label}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-[11px]">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
      <select
        value={lang}
        onChange={(ev) => {
          const next = ev.target.value;
          if (isLang(next)) pick(next);
        }}
        className="min-h-10 cursor-pointer appearance-none rounded-md border border-line bg-surface py-0 pr-[30px] pl-[34px] text-sm font-medium text-ink"
      >
        {LANGS.map(([code, name]) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute right-[11px]">
        <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}
