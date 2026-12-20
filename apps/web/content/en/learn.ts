import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.en in Learn.dc.html.
// Ported from the design's en tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "Learn APIs and back-end visually",
    sub: "Pick a lesson, then step through it or press autoplay to watch a request move through each layer. Every lesson ends with a short question and an endpoint to try for real.",
    prev: "← Back",
    next: "Next →",
    play: "▶ Autoplay",
    pause: "❚❚ Pause",
    tryIt: "Try it for real",
    correct: "Correct: ",
    wrong: "Not quite: ",
    pathH2: "From the basics to global-scale systems",
    stepOf: "Step {a} / {b}",
    tryWith: "Try with {x} →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "HTTP & REST basics", desc: th.pathModules.http.desc },
    data: { title: "Data & GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "Scaling systems", desc: th.pathModules.scale.desc },
    realtime: { title: "Resilience & real-time", desc: th.pathModules.realtime.desc },
  },
};
