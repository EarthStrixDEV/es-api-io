import { traceHeaders, traceRequest, traceRows, type TraceFill } from "@/content/shared";

// Bar colour per segment kind. The striped pattern marks simulated delay.
const fillClass: Record<TraceFill, string> = {
  soft: "bg-panel-soft",
  striped: "bg-[repeating-linear-gradient(135deg,#8A6A4E_0_6px,#6E5240_6px_12px)]",
  accent: "bg-accent",
};

// Entrance delays, one step per row, so the waterfall draws top to bottom.
const delays = ["d1", "d2", "d3", "d4"];

// Hero illustration: one request's timing waterfall and the headers that
// explain it. Purely static sample data, so it stays a server component; only
// the caption is per language.
export function TraceFigure({ caption }: { caption: string }) {
  return (
    <figure className="m-0 flex min-w-0 flex-[1_1_440px] flex-col gap-2.5">
      <div className="overflow-hidden rounded-lg bg-panel font-mono text-[13px] text-on-panel">
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 border-b border-panel-line px-4 py-3 text-panel-soft">
          <span>{traceRequest.line}</span>
          <span className="text-leaf">{traceRequest.status}</span>
          <span>{traceRequest.total}</span>
        </div>
        {/* The bars repeat what the headers below say, so screen readers skip them. */}
        <div className="flex flex-col gap-3 px-4 py-[18px]" aria-hidden="true">
          {traceRows.map((row, i) => (
            <div key={row.label} className="grid grid-cols-[56px_minmax(0,1fr)_60px] items-center gap-3">
              <span className="text-panel-soft">{row.label}</span>
              <div className="relative h-2.5 bg-panel-2">
                <div
                  className={`bar ${delays[i]} absolute inset-y-0 ${fillClass[row.fill]}`}
                  style={{ left: `${row.left}%`, width: `${row.width}%` }}
                />
              </div>
              <span className="text-right">{row.ms} ms</span>
            </div>
          ))}
        </div>
        <pre className="m-0 whitespace-pre-wrap border-t border-panel-line px-4 py-3.5 [font-family:inherit] text-[12.5px] leading-[1.7] text-on-panel [overflow-wrap:anywhere]">
          {traceHeaders}
        </pre>
      </div>
      <figcaption className="text-[13px] text-muted">{caption}</figcaption>
    </figure>
  );
}
