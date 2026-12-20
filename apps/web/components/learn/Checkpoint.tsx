"use client";

import { useState } from "react";
import type { LearnCopy, Lesson } from "@/content/types";

// The quiz under the lesson player. The parent mounts it with key={lesson.id},
// so switching lessons gives a fresh component and the old answer is gone
// (the design resets `answer` on every tab change).
export function Checkpoint({ quiz, t }: { quiz: Lesson["quiz"]; t: Pick<LearnCopy, "checkpoint" | "correct" | "wrong"> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const answered = picked !== null;
  const correct = picked === quiz.answer;

  return (
    <section className="mx-auto max-w-[1200px] px-8 pb-16">
      <div className="flex flex-col gap-3.5 rounded-lg border-[1.5px] border-dashed border-accent p-7">
        <p className="font-mono text-[13px] font-semibold tracking-[0.06em] text-link">{t.checkpoint}</p>
        <p className="text-xl font-bold">{quiz.q}</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-2.5">
          {quiz.options.map((text, i) => {
            // Once answered: the right option turns olive, a wrong pick turns red.
            // These colours are fixed in both themes in the design.
            let look = "border-line bg-surface text-ink";
            if (answered && i === quiz.answer) look = "border-olive bg-olive text-cream";
            else if (answered && i === picked) look = "border-[#B5523B] bg-[#FAEDCD] text-[#7A2E1F]";
            return (
              <button
                key={text}
                type="button"
                onClick={() => setPicked(i)}
                // Inline transition on purpose: `.lift` in globals.css is unlayered,
                // so it would beat a Tailwind `transition-*` utility and the colour
                // change would snap. The design's inline style animates all of it.
                style={{ transition: "all .25s" }}
                className={`lift min-h-12 cursor-pointer rounded-lg border-[1.5px] px-4 py-2.5 text-left text-[15px] font-semibold ${look}`}
              >
                {text}
              </button>
            );
          })}
        </div>
        {answered && (
          <p className={`learn-step-in font-semibold ${correct ? "text-good" : "text-bad"}`}>
            {(correct ? t.correct : t.wrong) + quiz.why}
          </p>
        )}
      </div>
    </section>
  );
}
