import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.fr in About.dc.html.
// Ported from the design's fr tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "Une API mock qui se comporte comme une vraie infrastructure",
    sub: "ES.API.IO est né d'un constat : les API mock classiques sont toujours rapides et parfaites, alors que la production ne l'est jamais. Nous avons donc créé des mocks qui peuvent être lents, échouer, être lointains et dire clairement ce qu'ils simulent.",
    learnInteractive: "Apprendre en interactif",
    traceCaption: "En-têtes d'une requête d'exemple. La barre hachurée est le délai de région simulé (valeurs d'exemple).",
    principlesH2: "Quatre principes",
    howH2: "Chaque requête traverse la couche de simulation avant le handler",
    builtH2: "Qui utilise ES.API.IO",
    contactH2: "Un problème ou besoin d'un nouvel endpoint ?",
    contactP: "Contactez l'équipe à [YOUR EMAIL] ou ouvrez une issue sur [GITHUB REPO]",
    goLearn: "Aller à Apprendre",
  },
  principles: [
    { title: "Reproductible à chaque fois", desc: th.principles[0].desc },
    { title: "Simulation transparente", desc: th.principles[1].desc },
    { title: "Démarrez en 30 secondes", desc: "Sans inscription : appelez directement depuis le navigateur ou curl. Limite : 20 requêtes par minute et 1 000 par jour par IP." },
    { title: "Des médias vraiment utilisables", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "Frontend et mobile", desc: th.audiences[0].desc },
    { title: "Backend et QA", desc: th.audiences[1].desc },
    { title: "DevOps et apprenants cloud", desc: th.audiences[2].desc },
    { title: "Formateurs et créateurs", desc: th.audiences[3].desc },
  ],
};
