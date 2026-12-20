import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.fr in Learn.dc.html.
// Ported from the design's fr tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "Apprendre les API et le back-end en images",
    sub: "Choisissez une leçon, avancez pas à pas ou en lecture automatique pour voir une requête traverser chaque couche. Chaque leçon se termine par une courte question et un endpoint à tester pour de vrai.",
    prev: "← Retour",
    next: "Suivant →",
    play: "▶ Lecture auto",
    pause: "❚❚ Pause",
    tryIt: "Essayer pour de vrai",
    correct: "Correct : ",
    wrong: "Pas tout à fait : ",
    pathH2: "Des bases aux systèmes à l'échelle mondiale",
    stepOf: "Étape {a} / {b}",
    tryWith: "Essayer avec {x} →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "Bases de HTTP et REST", desc: th.pathModules.http.desc },
    data: { title: "Données et GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "Passer à l'échelle", desc: th.pathModules.scale.desc },
    realtime: { title: "Résilience et temps réel", desc: th.pathModules.realtime.desc },
  },
};
