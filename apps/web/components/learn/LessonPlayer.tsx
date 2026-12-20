"use client";

import { useEffect, useState } from "react";
import type { LearnCopy, Lesson, NodeIndex } from "@/content/types";
import { fmt } from "@/lib/i18n";
import { Checkpoint } from "./Checkpoint";

// Autoplay advances one step this often (design: setInterval 2400).
const AUTOPLAY_MS = 2400;

// The diagram's four boxes sit in four equal grid columns, so box i is centred
// at 12.5% + i * 25% of the width (the design's POS table). The packet is 22px
// wide, hence the -11px to centre it on that point.
const packetLeft = (at: NodeIndex) => `calc(${12.5 + at * 25}% - 11px)`;

// Lesson tabs, the step card, the animated diagram and the checkpoint quiz.
// They share one state (which lesson, which step, autoplay on/off), so they live
// in one client component and the page around them stays a server component,
// which passes in the page language's lessons and labels.
export function LessonPlayer({ lessons, t }: { lessons: readonly Lesson[]; t: LearnCopy }) {
  const [lessonIndex, setLessonIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const lesson = lessons[lessonIndex];
  const step = lesson.steps[stepIndex];
  const stepCount = lesson.steps.length;

  // Autoplay: step forward and wrap to the first step, as the design does.
  // Re-armed when the lesson changes so the wrap uses the new lesson's length.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setStepIndex((s) => (s + 1) % stepCount), AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [playing, stepCount]);

  // Picking a lesson restarts it from step 1; autoplay keeps its state.
  const pickLesson = (i: number) => {
    setLessonIndex(i);
    setStepIndex(0);
  };
  // Manual stepping stops autoplay, so the user isn't fighting the timer.
  const prev = () => {
    setStepIndex((s) => Math.max(0, s - 1));
    setPlaying(false);
  };
  const next = () => {
    setStepIndex((s) => (s + 1) % stepCount);
    setPlaying(false);
  };

  return (
    <>
      <section className="mx-auto max-w-[1200px] px-8 pt-2">
        <div role="tablist" aria-label={t.lessonsLabel} className="flex flex-wrap gap-2">
          {lessons.map((l, i) => {
            const selected = i === lessonIndex;
            return (
              <button
                key={l.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => pickLesson(i)}
                className={`min-h-11 cursor-pointer rounded-full border-[1.5px] px-4 text-sm font-semibold transition-[background-color,color,border-color] duration-200 ${
                  selected ? "border-ink bg-panel text-on-panel" : "border-accent bg-transparent text-ink"
                }`}
              >
                <span className="font-mono text-xs opacity-75">0{i + 1}</span> {l.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mx-auto flex max-w-[1200px] flex-wrap items-stretch gap-5 px-8 pt-5 pb-14">
        {/* Step card: where we are, what happens at this step, and the controls. */}
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4 rounded-lg border border-line bg-surface p-7">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[13px] font-semibold text-link">{fmt(t.stepOf, { a: stepIndex + 1, b: stepCount })}</span>
            {/* Progress dots: passed steps are filled, the current one is stretched. */}
            <div aria-hidden="true" className="flex gap-1.5">
              {lesson.steps.map((s, i) => (
                <span
                  key={s.chip + i}
                  className={`h-2 rounded-sm transition-all duration-300 ${i === stepIndex ? "w-[22px]" : "w-2"} ${
                    i <= stepIndex ? "bg-accent" : "bg-line"
                  }`}
                />
              ))}
            </div>
          </div>
          {/* Keyed by lesson+step so the fade-in replays on every step change. */}
          <div key={`${lesson.id}-${stepIndex}`} className="learn-step-in flex flex-col gap-3">
            <h2 className="text-[28px] leading-[1.25] tracking-[-0.02em]">{step.title}</h2>
            <p className="text-ink2">{step.text}</p>
            <pre className="rounded-md bg-panel px-4 py-3.5 font-mono text-[13px] leading-[1.65] whitespace-pre-wrap text-on-panel">
              {step.code}
            </pre>
          </div>
          <div className="mt-auto flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={prev}
              className="btn min-h-11 cursor-pointer rounded-md border-[1.5px] border-ink bg-transparent px-[18px] font-semibold text-ink"
            >
              {t.prev}
            </button>
            <button
              type="button"
              onClick={next}
              className="btn min-h-11 cursor-pointer rounded-md border-0 bg-accent px-[18px] font-bold text-accent-ink"
            >
              {t.next}
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-pressed={playing}
              className="min-h-11 cursor-pointer rounded-md border-0 bg-panel px-[18px] font-semibold text-on-panel"
            >
              {playing ? t.pause : t.play}
            </button>
          </div>
        </div>

        {/* Diagram panel: four boxes on a moving wire, with a packet that slides to the active box. */}
        <div className="flex min-w-0 flex-[1.4_1_520px] flex-col gap-5 overflow-hidden rounded-lg bg-panel p-7 text-on-panel">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="font-bold">{lesson.title}</span>
            <span
              className={`rounded-full px-3 py-1 font-mono text-xs font-semibold ${
                step.alert ? "bg-[#B5523B] text-cream" : "bg-accent text-accent-ink"
              }`}
            >
              {step.chip}
            </span>
          </div>
          <div role="img" aria-label={`${lesson.title}: ${step.title}`} className="relative h-[230px]">
            <div className="learn-track absolute top-16 right-[12.5%] left-[12.5%] h-0.5" />
            <div
              className="learn-packet absolute top-[53px] z-[1] transition-[left] duration-700 ease-[cubic-bezier(.65,0,.35,1)]"
              style={{ left: packetLeft(step.at) }}
            >
              <div className="h-[22px] w-[22px] rounded-full border-[3px] border-cream bg-accent shadow-[0_0_18px_rgba(212,163,115,.8)]" />
            </div>
            <div className="absolute inset-0 z-[2] grid grid-cols-4">
              {lesson.nodes.map((n, i) => {
                const live = i === step.at;
                return (
                  <div key={n.label} className="flex flex-col items-center gap-3 pt-6 text-center">
                    <div
                      className={`flex h-20 w-20 items-center justify-center rounded-lg font-mono text-lg font-semibold transition-all duration-[400ms] ${
                        live
                          ? "learn-live scale-[1.08] border-2 border-cream bg-accent text-accent-ink"
                          : "border border-panel-border bg-panel-2 text-panel-soft"
                      }`}
                    >
                      {n.icon}
                    </div>
                    <span className="text-sm font-semibold">{n.label}</span>
                    <span className="px-1.5 font-mono text-xs text-panel-muted">{n.sub}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md bg-panel-2 px-3.5 py-3 font-mono text-[13px] text-panel-soft">
            <span className="font-semibold text-accent">{t.tryIt}</span>
            <span className="[overflow-wrap:anywhere]">{lesson.tryIt}</span>
          </div>
        </div>
      </section>

      <Checkpoint key={lesson.id} quiz={lesson.quiz} t={t} />
    </>
  );
}
