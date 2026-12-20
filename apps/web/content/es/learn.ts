import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.es in Learn.dc.html.
// Ported from the design's es tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "Aprende APIs y back-end de forma visual",
    sub: "Elige una lección y avanza paso a paso o en reproducción automática para ver cómo una petición recorre cada capa. Cada lección termina con una pregunta corta y un endpoint para probar de verdad.",
    prev: "← Atrás",
    next: "Siguiente →",
    play: "▶ Reproducción automática",
    pause: "❚❚ Pausa",
    tryIt: "Pruébalo de verdad",
    correct: "¡Correcto! ",
    wrong: "Casi: ",
    pathH2: "De lo básico a sistemas a escala global",
    stepOf: "Paso {a} / {b}",
    tryWith: "Prueba con {x} →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "Fundamentos de HTTP y REST", desc: th.pathModules.http.desc },
    data: { title: "Datos y GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "Escalar sistemas", desc: th.pathModules.scale.desc },
    realtime: { title: "Resiliencia y tiempo real", desc: th.pathModules.realtime.desc },
  },
};
