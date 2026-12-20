import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.id in Learn.dc.html.
// Ported from the design's id tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "Belajar API dan back-end secara visual",
    sub: "Pilih pelajaran, lalu jalankan per langkah atau putar otomatis untuk melihat request melewati setiap lapisan. Setiap pelajaran diakhiri pertanyaan singkat dan endpoint untuk dicoba langsung.",
    prev: "← Kembali",
    next: "Lanjut →",
    play: "▶ Putar otomatis",
    pause: "❚❚ Jeda",
    tryIt: "Coba langsung",
    correct: "Benar: ",
    wrong: "Belum tepat: ",
    pathH2: "Dari dasar hingga sistem skala global",
    stepOf: "Langkah {a} / {b}",
    tryWith: "Coba dengan {x} →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "Dasar HTTP & REST", desc: th.pathModules.http.desc },
    data: { title: "Data & GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "Menskalakan sistem", desc: th.pathModules.scale.desc },
    realtime: { title: "Ketahanan & real-time", desc: th.pathModules.realtime.desc },
  },
};
