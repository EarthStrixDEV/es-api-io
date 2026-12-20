import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.en in About.dc.html.
// Ported from the design's en tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "A mock API that behaves like real infrastructure",
    sub: "ES.API.IO started from one problem: typical mock APIs are always fast and perfect, but production never is. So we built mocks that can be slow, fail, sit far away, and say plainly what they simulate.",
    learnInteractive: "Learn interactively",
    traceCaption: "Headers from one sample request. The striped bar is the simulated region delay (sample values).",
    principlesH2: "Four principles",
    howH2: "Every request passes the simulation layer before the handler",
    builtH2: "Who uses ES.API.IO",
    contactH2: "Found a problem or need a new endpoint?",
    contactP: "Contact the team at [YOUR EMAIL] or open an issue on [GITHUB REPO]",
    goLearn: "Go to Learn",
  },
  principles: [
    { title: "Reproducible every time", desc: th.principles[0].desc },
    { title: "Honest simulation", desc: th.principles[1].desc },
    { title: "Start in 30 seconds", desc: "No sign-up. Call from the browser or curl right away. Limit: 20 requests per minute and 1,000 per day per IP." },
    { title: "Media you can actually use", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "Frontend & mobile", desc: th.audiences[0].desc },
    { title: "Backend & QA", desc: th.audiences[1].desc },
    { title: "DevOps & cloud learners", desc: th.audiences[2].desc },
    { title: "Educators & creators", desc: th.audiences[3].desc },
  ],
};
