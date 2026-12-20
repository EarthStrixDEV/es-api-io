"use client";

import { useState } from "react";
import { snippets } from "@/content/shared";

type SnippetId = (typeof snippets)[number]["id"];

// Code-language tabs over one snippet panel (Quick start section).
// Follows the ARIA tabs pattern: the selected tab is marked and owns the panel.
export function QuickStartTabs() {
  const [active, setActive] = useState<SnippetId>("curl");
  const current = snippets.find((s) => s.id === active) ?? snippets[0];

  return (
    <div className="min-w-0 flex-[1_1_560px] overflow-hidden rounded-lg bg-panel">
      <div role="tablist" aria-label="Code language" className="flex flex-wrap gap-1 border-b border-panel-line p-2">
        {snippets.map((s) => {
          const selected = s.id === active;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`qs-tab-${s.id}`}
              aria-selected={selected}
              aria-controls="qs-panel"
              onClick={() => setActive(s.id)}
              className={`min-h-9 cursor-pointer rounded-lg border-0 px-3.5 py-1.5 font-mono text-[13px] font-semibold transition-colors duration-200 ${
                selected ? "bg-accent text-accent-ink" : "bg-transparent text-panel-soft"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      <pre
        id="qs-panel"
        role="tabpanel"
        aria-labelledby={`qs-tab-${current.id}`}
        className="m-0 overflow-x-auto whitespace-pre p-5 font-mono text-[13px] leading-[1.7] text-on-panel"
      >
        {current.code}
      </pre>
    </div>
  );
}
