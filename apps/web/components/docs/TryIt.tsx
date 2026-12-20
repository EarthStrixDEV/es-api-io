"use client";

import { useState } from "react";
import type { DocsCopy, DocsEndpoint } from "@/content/types";

// Right-hand "Try it" console on endpoint pages (design: <aside aria-label="Try it console">).
// Simulated on purpose, exactly like the design: "Send" makes no network call, it
// reveals the endpoint's sample status and response with a fixed edge header line
// labelled as sample values. The parent keys this by endpoint, so moving to
// another endpoint starts unsent again (the design's go() resets `sent`).
export function TryIt({
  ep,
  t,
}: {
  ep: Pick<DocsEndpoint, "method" | "path" | "curl" | "resp" | "status">;
  t: Pick<DocsCopy, "tryIt" | "send" | "sendHint" | "sampleHeader" | "sampleTag">;
}) {
  const [sent, setSent] = useState(false);

  return (
    <aside aria-label="Try it console" className="box-border max-w-[460px] min-w-0 flex-[1_1_360px] px-6 py-8">
      <div className="overflow-hidden rounded-lg bg-panel text-on-panel">
        <div className="flex items-center justify-between gap-2 border-b border-panel-line px-[18px] py-4">
          <span className="font-bold">{t.tryIt}</span>
          <span className="font-mono text-xs text-panel-soft">
            {ep.method} {ep.path}
          </span>
        </div>
        <pre className="m-0 px-[18px] py-4 font-mono text-xs leading-[1.65] [overflow-wrap:anywhere] whitespace-pre-wrap text-on-panel">
          {ep.curl}
        </pre>
        <div className="px-[18px] pb-4">
          <button
            type="button"
            onClick={() => setSent(true)}
            className="min-h-11 w-full cursor-pointer rounded-md border-0 bg-accent text-[15px] font-bold text-accent-ink"
          >
            {t.send}
          </button>
        </div>
        {sent ? (
          <>
            <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 bg-panel-2 px-[18px] py-2.5 font-mono text-xs text-panel-soft">
              <span className="text-leaf">{ep.status}</span>
              <span>{t.sampleHeader}</span>
              <span>{t.sampleTag}</span>
            </div>
            <pre className="m-0 overflow-x-auto px-[18px] py-4 font-mono text-xs leading-[1.65] whitespace-pre text-on-panel">
              {ep.resp}
            </pre>
          </>
        ) : (
          <p className="m-0 border-t border-panel-line px-[18px] py-5 text-sm text-panel-muted">{t.sendHint}</p>
        )}
      </div>
    </aside>
  );
}
