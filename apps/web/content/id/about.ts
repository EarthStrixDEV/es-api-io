import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.id in About.dc.html.
// Ported from the design's id tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "Mock API yang berperilaku seperti infrastruktur sungguhan",
    sub: "ES.API.IO lahir dari satu masalah: mock API biasa selalu cepat dan sempurna, padahal production tidak pernah begitu. Karena itu kami membuat mock yang bisa lambat, gagal, berada jauh, dan jujur tentang apa yang disimulasikan.",
    learnInteractive: "Belajar interaktif",
    traceCaption: "Header dari satu request contoh. Bar bergaris adalah delay region simulasi (nilai contoh).",
    principlesH2: "Empat prinsip",
    howH2: "Setiap request melewati lapisan simulasi sebelum handler",
    builtH2: "Siapa pengguna ES.API.IO",
    contactH2: "Menemukan masalah atau butuh endpoint baru?",
    contactP: "Hubungi tim di [YOUR EMAIL] atau buka issue di [GITHUB REPO]",
    goLearn: "Ke halaman Belajar",
  },
  principles: [
    { title: "Selalu dapat direproduksi", desc: th.principles[0].desc },
    { title: "Simulasi yang jujur", desc: th.principles[1].desc },
    { title: "Mulai dalam 30 detik", desc: "Tanpa daftar, panggil langsung dari browser atau curl. Batas: 20 request per menit dan 1.000 per hari per IP." },
    { title: "Media yang benar-benar bisa dipakai", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "Frontend & mobile", desc: th.audiences[0].desc },
    { title: "Backend & QA", desc: th.audiences[1].desc },
    { title: "DevOps & pelajar cloud", desc: th.audiences[2].desc },
    { title: "Pengajar & kreator", desc: th.audiences[3].desc },
  ],
};
