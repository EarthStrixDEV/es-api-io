import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.id in Docs.dc.html.
// Ported from the design's id tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "Cari dokumentasi",
    searchPh: "Cari path, kategori, atau deskripsi, mis. cache",
    clear: "Hapus pencarian",
    resultsLabel: "Hasil pencarian",
    found: "{n} hasil",
    none: "Tidak ada hasil",
    noneHint: "Tidak ditemukan. Coba users, cache, atau sse",
    kbd: "↑ ↓ pilih · Enter buka · Esc tutup",
    groupTag: "Grup",
    subIn: "Subkategori di {x}",
    gettingStarted: "Memulai",
    categories: "Kategori",
    indexIntro: "Pilih kategori utama di bawah, lalu masuk ke subkategori dan path yang dibutuhkan. Setiap path punya deskripsi, Quick Guide, dan konsol langsung.",
    mainCats: "Kategori utama",
    mainCat: "Kategori utama",
    qs: [
      "Tanpa daftar, panggil langsung dari browser atau curl. Batas: 20 request per menit dan 1.000 per hari per IP.",
      "Daftar berhalaman dibalas sebagai JSON { data, meta, links } dan error mengikuti RFC 9457 (Problem Details).",
      "Tambahkan control parameter di bawah untuk mensimulasikan delay, error, atau region di path mana pun.",
    ],
    ctrlP: "Berlaku di semua path. Kirim sebagai query parameter berawalan _ atau header X-Mock-*; query parameter diutamakan bila keduanya dikirim.",
    openSub: "Buka {x} →",
    subOf: "Subkategori {x}",
    subTip: "Mulai dari {x}, lalu coba path lain di sini. Semuanya bisa memakai _seed yang sama.",
    descCol: "DESKRIPSI",
    ctrlNote: "Control parameter (_delay, _error, _region, _seed) selalu bisa dipakai bersama.",
    respH: "Contoh respons",
    siblingsH: "Path lain di {x}",
    send: "Kirim request",
    sendHint: "Kirim request untuk melihat respons dari edge",
    sampleTag: "Nilai contoh",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "Saham & pasar",
    science: "Statistik sains",
    trading: "Perdagangan",
  }),
};
