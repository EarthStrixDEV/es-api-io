import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TraceFigure } from "@/components/about/TraceFigure";
import { content, resolveLang } from "@/content";
import { flowSteps } from "@/content/shared";
import { localePath } from "@/lib/i18n";
import "./about.css";

export async function generateMetadata({ params }: PageProps<"/[lang]/about">): Promise<Metadata> {
  return { title: content[await resolveLang(params)].common.navAbout };
}

// Shared look of the two accent CTAs on this page (hero and contact).
const accentBtn =
  "btn inline-flex min-h-12 items-center rounded-md bg-accent px-6 py-3.5 font-bold text-accent-ink no-underline hover:text-accent-ink";

const h2 = "m-0 text-4xl leading-[1.2] tracking-[-0.02em]";

// Dashed arrow between flow cards. The line runs the design's `dash` keyframe
// (inline, so it wins over `.flow path`); the arrowhead keeps `.flow path`'s
// flowDash, exactly as the design layers them.
function FlowArrow() {
  return (
    <svg className="flow self-center" width="56" height="24" viewBox="0 0 56 24" aria-hidden="true">
      <path
        d="M2 12h44"
        fill="none"
        stroke="#D4A373"
        strokeWidth="2.5"
        strokeDasharray="6 4"
        style={{ animation: "dash 1.2s linear infinite" }}
      />
      <path
        d="M42 5l8 7-8 7"
        fill="none"
        stroke="#D4A373"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default async function AboutPage({ params }: PageProps<"/[lang]/about">) {
  const lang = await resolveLang(params);
  const { common } = content[lang];
  const { copy: about, principles, flowDescs, audiences } = content[lang].about;

  return (
    <>
      <SiteHeader lang={lang} t={common} cta={{ path: "/learn/", label: common.startLearning }} />
      <main>
        {/* Hero: pitch on the left, a sample request trace on the right. */}
        <section className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-14 px-8 py-20">
          <div className="flex min-w-0 flex-[1_1_460px] flex-col gap-5">
            <h1 className="rise d1 m-0 text-[56px] leading-[1.08] font-extrabold tracking-[-0.02em]">{about.h1}</h1>
            <p className="m-0 max-w-[540px] text-[19px] text-muted">{about.sub}</p>
            <div className="flex flex-wrap gap-3">
              <Link href={localePath(lang, "/learn/")} className={accentBtn}>
                {about.learnInteractive}
              </Link>
              <Link
                href={localePath(lang, "/docs/")}
                className="btn inline-flex min-h-12 items-center rounded-md border-[1.5px] border-ink px-6 py-3.5 font-semibold text-ink no-underline hover:text-ink"
              >
                {common.ctaDocs}
              </Link>
            </div>
          </div>
          <TraceFigure caption={about.traceCaption} />
        </section>

        <section className="border-t border-line">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-8 py-[72px]">
            <h2 className={h2}>{about.principlesH2}</h2>
            <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-x-12">
              {principles.map((p) => (
                <div key={p.title} className="row border-t border-line py-5">
                  <dt className="mb-1.5 text-lg font-semibold">{p.title}</dt>
                  <dd className="m-0 text-[15px] text-muted">{p.desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto flex max-w-[1200px] flex-col gap-8 px-8 py-[72px]">
          <h2 className={h2}>{about.howH2}</h2>
          <div className="flex flex-wrap items-stretch gap-4">
            {flowSteps.map((step, i) => (
              <Fragment key={step.id}>
                {i > 0 && <FlowArrow />}
                <div
                  className={`lift flex flex-[1_1_220px] flex-col gap-2 rounded-lg bg-surface p-[22px] ${
                    step.highlight ? "border-2 border-accent" : "border border-line"
                  }`}
                >
                  <span className="font-bold">{step.title}</span>
                  <span className="text-[15px] text-muted">{flowDescs[step.id]}</span>
                </div>
              </Fragment>
            ))}
          </div>
        </section>

        <section className="bg-panel text-on-panel">
          <div className="mx-auto flex max-w-[1200px] flex-wrap gap-12 px-8 py-[72px]">
            <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3">
              <h2 className={h2}>{about.builtH2}</h2>
            </div>
            <div className="grid min-w-0 flex-[2_1_520px] grid-cols-2 gap-x-8 gap-y-6">
              {audiences.map((a) => (
                <div key={a.title}>
                  <p className="m-0 mb-1 font-bold">{a.title}</p>
                  <p className="m-0 text-[15px] text-panel-soft">{a.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-8 px-8 py-[72px]">
          <div className="flex max-w-[640px] flex-col gap-2">
            <h2 className="m-0 text-[30px] leading-[1.25] tracking-[-0.02em]">{about.contactH2}</h2>
            <p className="m-0 text-muted">{about.contactP}</p>
          </div>
          <Link href={localePath(lang, "/learn/")} className={accentBtn}>
            {about.goLearn}
          </Link>
        </section>
      </main>
      <SiteFooter lang={lang} t={common} current="/about/" surface />
    </>
  );
}
