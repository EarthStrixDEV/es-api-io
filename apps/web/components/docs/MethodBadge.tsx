import type { Method } from "@/content/types";

// Method chip colours (design MCOL). Fixed in both themes; cream text on each.
const METHOD_BG: Record<Method, string> = {
  GET: "bg-olive",
  POST: "bg-[#2F5D8A]",
  WS: "bg-[#8A5A2B]",
  PURGE: "bg-[#7A2E1F]",
};

// The design's mstyle(). `large` is the request-bar variant on endpoint pages
// (12px, wider padding). No hooks, so server and client components share it.
export function MethodBadge({ method, large }: { method: Method; large?: boolean }) {
  return (
    <span
      className={`flex-none rounded-[5px] font-mono font-bold text-cream ${METHOD_BG[method]} ${
        large ? "px-2 py-0.5 text-xs" : "px-1.5 py-px text-[11px]"
      }`}
    >
      {method}
    </span>
  );
}
