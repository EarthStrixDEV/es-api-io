import type { HomeContent } from "../types";

// Home page copy: design PAGE.id in Main.dc.html.
// Ported from the design's id tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "Mock API yang bisa lambat, gagal, dan berada jauh",
    heroSub: "Mock API publik untuk menguji REST dan GraphQL dengan JSON, gambar, video, audio, dan streaming, plus simulasi cache, load balancer, CDN, dan latensi antar-region. Tanpa daftar, langsung pakai.",
    btnStartDocs: "Mulai dari dokumentasi",
    btnPlayground: "Coba simulasi infra",
    typesH2: "Enam tipe data, satu set parameter",
    latH2: "Lihat latensi antar-region sebelum production",
    latP: "Pilih region asal, lalu setiap request mendapat delay sesuai jarak nyata. Server-Timing memisahkan delay simulasi dari latensi edge yang sebenarnya.",
    latNote: "Angka di daftar adalah contoh simulasi dari Bangkok (ap-southeast-7)",
    pgH2: "Lihat request melewati CDN, load balancer, dan node",
    pgP: "Ubah TTL atau algoritme LB, matikan node atau seluruh region, lalu lihat hasilnya langsung di header",
    pgBtn: "Coba simulasi infra",
    qsH2: "Tanpa daftar. Salin request lalu jalankan.",
    qsP: "Semua endpoint menerima _delay, _error, _region, dan _seed sebagai query parameter atau header X-Mock-*.",
    qsLink: "Lihat semua control parameter →",
    footerNote: "Semua media berlisensi CC0 atau buatan sendiri",
  },
  typeDescs: {
    json: "Data palsu berelasi dengan simulasi CRUD, paginasi, dan generator skema",
    image: "Placeholder ukuran apa pun, foto CC0 berdasarkan seed, gambar progresif dan rusak",
    video: "MP4 dengan Range 206, HLS multi-bitrate, dan MPEG-DASH",
    audio: "Nada sesuai frekuensi, file mp3/ogg/wav/flac, dan HLS",
    stream: "SSE, NDJSON, chunked, WebSocket, dan token stream ala AI chat",
    gql: "User, Post, Product, dan Order dengan subscription dan partial error",
  },
};
