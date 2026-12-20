import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.es in About.dc.html.
// Ported from the design's es tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "Una API mock que se comporta como infraestructura real",
    sub: "ES.API.IO nació de un problema: las API mock típicas siempre son rápidas y perfectas, pero producción nunca lo es. Por eso creamos mocks que pueden ser lentos, fallar, estar lejos y decir claramente qué simulan.",
    learnInteractive: "Aprende de forma interactiva",
    traceCaption: "Cabeceras de una petición de ejemplo. La barra rayada es el retraso de región simulado (valores de ejemplo).",
    principlesH2: "Cuatro principios",
    howH2: "Cada petición pasa por la capa de simulación antes del handler",
    builtH2: "Quién usa ES.API.IO",
    contactH2: "¿Encontraste un problema o necesitas un endpoint nuevo?",
    contactP: "Escribe al equipo a [YOUR EMAIL] o abre un issue en [GITHUB REPO]",
    goLearn: "Ir a Aprender",
  },
  principles: [
    { title: "Reproducible siempre", desc: th.principles[0].desc },
    { title: "Simulación honesta", desc: th.principles[1].desc },
    { title: "Empieza en 30 segundos", desc: "Sin registro; llama desde el navegador o curl al instante. Límite: 20 peticiones por minuto y 1.000 al día por IP." },
    { title: "Multimedia que de verdad puedes usar", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "Frontend y móvil", desc: th.audiences[0].desc },
    { title: "Backend y QA", desc: th.audiences[1].desc },
    { title: "DevOps y estudiantes de cloud", desc: th.audiences[2].desc },
    { title: "Docentes y creadores", desc: th.audiences[3].desc },
  ],
};
