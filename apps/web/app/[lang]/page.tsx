import Link from "next/link";
import { HeroRequestPanel } from "@/components/home/HeroRequestPanel";
import { QuickStartTabs } from "@/components/home/QuickStartTabs";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { content, resolveLang } from "@/content";
import { dataTypes, LATENCY_SCALE_MS, regions } from "@/content/shared";
import { API_BASE } from "@/lib/api";
import { localePath } from "@/lib/i18n";

// Shared section heading size used by every h2 on this page.
const h2 = "m-0 text-4xl leading-[1.2] tracking-[-0.02em]";

// The animated dashed arrow between infra boxes in the playground diagram.
// Points down on phones, where the diagram stacks vertically.
function FlowArrow() {
  return (
    <svg className="flow flex-none rotate-90 self-center sm:rotate-0" width="28" height="16" viewBox="0 0 28 16" aria-hidden="true">
      <path
        d="M2 8h22M18 2l6 6-6 6"
        fill="none"
        stroke="#D4A373"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const lang = await resolveLang(params);
  const { common } = content[lang];
  const { copy: home, typeDescs } = content[lang].home;

  return (
    <>
      <SiteHeader lang={lang} t={common} />

      {/* Hero: pitch on the left, live-looking request card on the right */}
      <section className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-14 px-8 pt-20 pb-[72px]">
        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-6">
          <div className="rise d1 self-start rounded-full border border-line bg-surface px-3 py-1.5 font-mono text-[13px] text-muted">
            {API_BASE}
          </div>
          <h1 className="rise d2 m-0 text-[52px] leading-[1.12] font-extrabold tracking-[-0.02em]">{home.heroH1}</h1>
          <p className="rise d3 m-0 max-w-[520px] text-[19px] text-muted">{home.heroSub}</p>
          <div className="rise d4 flex flex-wrap gap-3">
            <Link
              href={localePath(lang, "/docs/")}
              className="btn inline-flex min-h-12 items-center rounded-md bg-accent px-6 py-3.5 font-bold text-accent-ink no-underline hover:text-accent-ink"
            >
              {home.btnStartDocs}
            </Link>
            <Link
              href={localePath(lang, "/docs/infra/")}
              className="btn inline-flex min-h-12 items-center rounded-md border-[1.5px] border-ink px-6 py-3.5 font-semibold text-ink no-underline hover:text-ink"
            >
              {home.btnPlayground}
            </Link>
          </div>
        </div>
        <HeroRequestPanel />
      </section>

      {/* Six data types */}
      <section id="types" className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-8 py-[72px]">
          <h2 className={h2}>{home.typesH2}</h2>
          <div className="border-t border-line">
            {dataTypes.map((t) => (
              <Link
                key={t.id}
                href={localePath(lang, "/docs/")}
                className="row flex flex-wrap items-baseline gap-x-7 gap-y-1.5 border-b border-line px-1 py-[18px] text-ink no-underline hover:text-ink"
              >
                <span className="flex-[0_0_140px] text-lg font-semibold">{t.name}</span>
                <span className="flex-[1_1_320px] text-[15px] text-muted">{typeDescs[t.id]}</span>
                <code className="flex-[1_1_260px] font-mono text-[13px] text-link [overflow-wrap:anywhere]">{t.path}</code>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Cross-region latency */}
      <section className="mx-auto flex max-w-[1200px] flex-wrap gap-12 px-8 py-[72px]">
        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
          <h2 className={h2}>{home.latH2}</h2>
          <p className="m-0 text-muted">{home.latP}</p>
          <div className="overflow-x-auto whitespace-nowrap rounded-md border border-line bg-surface px-4 py-3.5 font-mono text-[13px]">
            GET /v1/infra/latency?from=ap-southeast-7&amp;to=us-east-1
          </div>
          <p className="m-0 text-[13px] text-muted">{home.latNote}</p>
        </div>
        <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-3 rounded-lg border border-line bg-surface p-6">
          {regions.map((r, i) => (
            <div key={r.code} className="flex items-center gap-3 text-sm">
              {/* At phone width the three fixed columns would overflow, so the
                  city (redundant with the region code) drops out below `sm`. */}
              <span className="w-[120px] flex-none font-mono text-[13px] sm:w-[150px]">{r.code}</span>
              <span className="hidden w-[92px] flex-none text-muted sm:block">{r.city}</span>
              <div className="h-2.5 flex-auto rounded-[5px] bg-track">
                <div
                  className={`bar h-2.5 rounded-[5px] ${r.ms < 100 ? "bg-[#8A5A2B]" : "bg-accent"}`}
                  style={{
                    // Bars share one scale; a 3% floor keeps the shortest one visible.
                    width: `${Math.max(3, (r.ms / LATENCY_SCALE_MS) * 100)}%`,
                    // Stagger the grow-in, 50 ms per row (design's nth-child delays).
                    animationDelay: `${(i + 1) * 0.05}s`,
                  }}
                />
              </div>
              <span className="w-16 flex-none text-right font-mono font-semibold">{r.ms} ms</span>
            </div>
          ))}
        </div>
      </section>

      {/* Infra playground teaser: client → CDN → LB → nodes */}
      <section id="playground" className="bg-panel text-on-panel">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-8 py-[72px]">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex max-w-[640px] flex-col gap-2">
              <h2 className={h2}>{home.pgH2}</h2>
              <p className="m-0 text-panel-soft">{home.pgP}</p>
            </div>
            <Link
              href={localePath(lang, "/docs/infra/")}
              className="btn inline-flex min-h-11 items-center rounded-md bg-accent px-5 py-3 font-bold text-accent-ink no-underline hover:text-accent-ink"
            >
              {home.pgBtn}
            </Link>
          </div>
          {/* Row of boxes on wide screens; a vertical stack on phones, where four
              160px boxes plus arrows cannot fit side by side. */}
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex sm:flex-[1_1_160px] flex-col gap-1.5 rounded-lg border border-panel-border p-5">
              <span className="font-bold">Client</span>
              <span className="font-mono text-[13px] text-panel-soft">_region=ap-southeast-7</span>
            </div>
            <FlowArrow />
            <div className="ping flex sm:flex-[1_1_160px] flex-col gap-1.5 rounded-lg border-2 border-accent bg-panel-2 p-5">
              <span className="font-bold">CDN Edge · BKK1</span>
              <span className="self-start rounded-md bg-olive px-2 py-0.5 font-mono text-xs text-cream">HIT · Age 12s</span>
            </div>
            <FlowArrow />
            <div className="flex sm:flex-[1_1_160px] flex-col gap-1.5 rounded-lg border border-panel-border p-5">
              <span className="font-bold">Load Balancer</span>
              <span className="font-mono text-[13px] text-panel-soft">algo=round-robin</span>
            </div>
            <FlowArrow />
            <div className="flex sm:flex-[1_1_180px] flex-col gap-2 font-mono text-[13px]">
              <div className="rounded-md border border-panel-border px-3.5 py-2.5">node-a · healthy</div>
              <div className="ping rounded-md border-2 border-accent px-3.5 py-2.5">node-b · serving</div>
              <div className="rounded-md border border-dashed border-panel-dash px-3.5 py-2.5 text-panel-muted">
                node-c · down
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick start */}
      <section className="mx-auto flex max-w-[1200px] flex-wrap items-start gap-12 px-8 py-[72px]">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <h2 className={h2}>{home.qsH2}</h2>
          <p className="m-0 text-muted">{home.qsP}</p>
          <Link href={localePath(lang, "/docs/")} className="font-semibold">
            {home.qsLink}
          </Link>
        </div>
        <QuickStartTabs />
      </section>

      <SiteFooter lang={lang} t={common} current="/" note={home.footerNote} surface />
    </>
  );
}
