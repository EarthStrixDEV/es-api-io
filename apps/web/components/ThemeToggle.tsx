"use client";

import { useSyncExternalStore } from "react";
import type { CommonCopy } from "@/content/types";
import { THEME_KEY } from "@/lib/theme";

// The source of truth is the `dark` class on <html>: the inline script in
// the root layouts (lib/theme.ts) sets it before first paint (no flash), and this button flips it.
// useSyncExternalStore lets React read that class without a mismatch on hydrate.
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const isDarkNow = () => document.documentElement.classList.contains("dark");

export function ThemeToggle({ t }: { t: Pick<CommonCopy, "themeToggle" | "toLight" | "toDark"> }) {
  // Server render has no <html> to read, so it assumes light; the client
  // corrects it on hydration from the class the inline script already set.
  const dark = useSyncExternalStore(subscribe, isDarkNow, () => false);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      // Storage can be blocked (private mode); the toggle still works for this visit.
    }
    listeners.forEach((l) => l());
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t.themeToggle}
      aria-pressed={dark}
      title={dark ? t.toLight : t.toDark}
      className="icon-btn flex h-10 w-10 flex-none cursor-pointer items-center justify-center rounded-md border border-line bg-surface text-ink"
    >
      {/* key forces a remount so the spinIn animation replays on each switch */}
      {dark ? (
        <svg key="sun" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg key="moon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}
