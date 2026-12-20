"use client";

import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import type { DocsCopy } from "@/content/types";
import { fmt } from "@/lib/i18n";
import { searchDocs, type SearchEntry } from "./catalog";
import { MethodBadge } from "./MethodBadge";

const LISTBOX_ID = "docs-search-results";
const optionId = (i: number) => `docs-search-opt-${i}`;

// Header search combobox (design: query/hi state + onKey in Docs.dc.html).
// The list is open whenever the query has text; ↑/↓ move the highlight (wrapping),
// Enter opens it, Esc clears. Results come from an in-memory index the docs
// layout builds for the page language, so this works on the static export with
// no search backend.
export function DocsSearch({ index, t }: { index: readonly SearchEntry[]; t: DocsCopy }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);

  const found = searchDocs(index, query);
  const open = query.trim().length > 0;

  const reset = () => {
    setQuery("");
    setHi(0);
  };
  const go = (hit: SearchEntry) => {
    reset();
    router.push(hit.href);
  };

  const onKey = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === "ArrowDown" && found.length) {
      ev.preventDefault();
      setHi((hi + 1) % found.length);
    } else if (ev.key === "ArrowUp" && found.length) {
      ev.preventDefault();
      setHi((hi - 1 + found.length) % found.length);
    } else if (ev.key === "Enter" && found.length) {
      ev.preventDefault();
      go(found[Math.min(hi, found.length - 1)]);
    } else if (ev.key === "Escape") {
      reset();
    }
  };

  return (
    <div className="relative max-w-[460px] flex-[1_1_260px]">
      <label className="flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm text-muted">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="#6B5440" strokeWidth="2" />
          <path d="M20 20l-4-4" stroke="#6B5440" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className="sr-only">{t.searchLabel}</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={LISTBOX_ID}
          aria-autocomplete="list"
          // Tells screen readers which option ↑/↓ moved to, since focus stays in the input.
          aria-activedescendant={open && found.length ? optionId(hi) : undefined}
          placeholder={t.searchPh}
          value={query}
          onChange={(ev) => {
            setQuery(ev.target.value);
            setHi(0);
          }}
          onKeyDown={onKey}
          className="min-w-0 flex-auto border-0 bg-transparent text-ink outline-none"
        />
        {open && (
          <button
            type="button"
            onClick={reset}
            aria-label={t.clear}
            className="h-7 w-7 flex-none cursor-pointer rounded-md border-0 bg-tint text-sm text-muted2"
          >
            ×
          </button>
        )}
      </label>

      {open && (
        <div
          id={LISTBOX_ID}
          role="listbox"
          aria-label={t.resultsLabel}
          className="absolute top-[calc(100%+6px)] right-0 left-0 z-20 flex max-h-[420px] min-w-[320px] flex-col gap-0.5 overflow-y-auto rounded-lg border border-[#D9BE90] bg-surface p-1.5 shadow-[0_12px_32px_rgba(43,31,20,0.18)]"
        >
          <p className="mx-2 mt-1 mb-1.5 text-xs text-muted" aria-live="polite">
            {found.length ? fmt(t.found, { n: found.length }) : t.none}
          </p>
          {found.map((hit, i) => (
            <button
              key={hit.href}
              id={optionId(i)}
              type="button"
              role="option"
              aria-selected={i === hi}
              onClick={() => go(hit)}
              className={`flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2.5 py-1.5 text-left text-ink transition-colors duration-200 ${
                i === hi ? "bg-tint" : "bg-transparent"
              }`}
            >
              {hit.kind === "ep" ? (
                <MethodBadge method={hit.method} />
              ) : (
                <span className="flex-none rounded-[5px] bg-accent px-1.5 py-px text-[11px] font-bold text-accent-ink">
                  {t.groupTag}
                </span>
              )}
              <span className="flex min-w-0 flex-col leading-[1.35]">
                <span className="truncate font-mono text-[13px] font-semibold">{hit.label}</span>
                <span className="truncate text-xs text-muted">{hit.detail}</span>
              </span>
            </button>
          ))}
          {found.length === 0 && <p className="mx-2 mt-1 mb-2 text-sm text-ink2">{t.noneHint}</p>}
          <p className="mx-2 mt-1.5 mb-0.5 text-[11.5px] text-muted">{t.kbd}</p>
        </div>
      )}
    </div>
  );
}
