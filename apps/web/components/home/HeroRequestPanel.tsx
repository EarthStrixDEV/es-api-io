"use client";

import { useState } from "react";
import { sampleResponse } from "@/content/shared";

// The hero's request/response card. The design opens with a response already
// shown and the button reading "Run again"; pressing it replays the response.
// There is no live API yet, so the response is the design's static sample;
// bumping `runs` remounts the response block so its `pop` entrance plays again.
export function HeroRequestPanel() {
  const [runs, setRuns] = useState(0);

  return (
    <div className="rise d4 min-w-0 flex-[1_1_480px] overflow-hidden rounded-lg bg-panel font-mono text-sm text-on-panel">
      <div className="flex items-center gap-2.5 border-b border-panel-line px-4 py-3.5">
        <span className="rounded-md bg-olive px-2 py-[3px] text-xs font-semibold text-cream">GET</span>
        <span className="min-w-0 flex-auto truncate">/v1/users?limit=3&amp;_region=ap-southeast-7</span>
        <button
          type="button"
          onClick={() => setRuns((n) => n + 1)}
          className="btn min-h-9 cursor-pointer rounded-lg border-0 bg-accent px-4 py-1.5 font-mono text-[13px] font-semibold text-accent-ink"
        >
          Run again
        </button>
      </div>
      <div key={runs}>
        <div className="pop flex flex-wrap gap-x-4 gap-y-2 bg-panel-2 px-4 py-2.5 text-xs text-panel-soft">
          <span className="inline-flex items-center gap-1.5 text-leaf">
            <span aria-hidden="true" className="dot h-[7px] w-[7px] rounded-full bg-leaf" />
            200 OK
          </span>
          <span>42 ms</span>
          <span>X-Mock-Cache: HIT</span>
          <span>PoP: BKK1</span>
          <span>node-b</span>
        </div>
        <pre className="pop d2 m-0 overflow-x-auto whitespace-pre p-4 font-mono text-[13px] leading-[1.6]">
          {sampleResponse}
        </pre>
      </div>
    </div>
  );
}
