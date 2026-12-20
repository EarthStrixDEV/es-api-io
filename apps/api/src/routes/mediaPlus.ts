import { Hono } from "hono";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import type { AppEnv } from "../env";
import { ANCHOR_MS } from "../lib/markets";
import { problem } from "../lib/problem";
import { parseRange } from "../lib/range";
import { mulberry32 } from "../lib/sim";
import { MAX_STREAM_SECONDS } from "./stream";

/**
 * Extra media and token streaming: /image/photo/{seed}, /video/hls/*, /audio/tone, /stream/llm.
 *
 * Same rule as routes/media.ts: Workers Free allows 10 ms CPU per request, so no picture, sound
 * or video is synthesised here. scripts/media.mjs pre-builds every file into ./assets (Static
 * Assets, read through env.ASSETS) and the lists below mirror what it builds;
 * test/mediaplus.test.ts fails if a URL these routes can produce has no file behind it.
 */
export const mediaPlus = new Hono<AppEnv>();

// --- shared asset serving (pattern copied from routes/media.ts, which this file must not edit) ---

// Conditional headers the asset server answers with 304 itself. Range is NOT passed:
// Static Assets ignores it, so bytesResponse slices.
const PASS_THROUGH = ["if-none-match", "if-modified-since"];

/**
 * Headers for a media body: the asset's own (ETag, ...), our content type and cache policy, and
 * the simulation headers (X-Mock-*, Server-Timing) the middleware already set on c.res.
 * The content type is always ours: the asset server guesses from the extension, and .ts
 * (an MPEG-TS segment here) is easy to guess wrong.
 */
function mediaHeaders(c: Context<AppEnv>, contentType: string, from?: Headers): Headers {
  const out = new Headers(from);
  out.set("Content-Type", contentType);
  out.set("Accept-Ranges", "bytes");
  // Every body here depends only on the URL, so caches may keep it.
  out.set("Cache-Control", "public, max-age=86400");
  for (const [k, v] of c.res.headers) if (k.startsWith("x-") || k === "server-timing") out.set(k, v);
  return out;
}

/** 200 with the whole body, or 206 / 416 when the request has a single Range. */
function bytesResponse(c: Context<AppEnv>, bytes: ArrayBuffer | Uint8Array, out: Headers): Response {
  const size = bytes.byteLength;
  const range = parseRange(c.req.header("range"), size);
  if (range === null) return new Response(bytes, { status: 200, headers: out });
  if (range === "unsatisfiable") {
    // An error body like every other error here (problem+json, not an empty body labelled as audio
    // or video), with the size in Content-Range so the client can retry a valid range.
    c.header("Content-Range", `bytes */${size}`);
    return problem(c, 416, "Range not satisfiable", `The file is ${size} bytes, and the requested range selects none of them.`);
  }
  out.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  out.set("Content-Length", String(range.end - range.start + 1));
  return new Response(bytes.slice(range.start, range.end + 1), { status: 206, headers: out });
}

function assetRequest(c: Context<AppEnv>, key: string, headers?: Headers): Request {
  return new Request(new URL(`/${key}`, c.req.url), { headers });
}

async function serveAsset(c: Context<AppEnv>, key: string, contentType: string): Promise<Response> {
  const headers = new Headers();
  for (const name of PASS_THROUGH) {
    const v = c.req.header(name);
    if (v !== undefined) headers.set(name, v);
  }
  // The asset server answers 200, 304 (conditional) or 404 itself.
  const res = await c.env.ASSETS.fetch(assetRequest(c, key, headers));
  if (res.status === 404) return problem(c, 404, "Media not found", `No asset at ${key}.`);
  const out = mediaHeaders(c, contentType, res.headers);
  // Without Range, stream the file straight through instead of buffering it.
  if (res.status !== 200 || c.req.header("range") === undefined) return new Response(res.body, { status: res.status, headers: out });
  // Range: buffer and slice. The largest file here is ~0.5 MB, so the copy is far inside the
  // 10 ms CPU budget; the wait for the bytes is I/O, which is not counted as CPU.
  return bytesResponse(c, await res.arrayBuffer(), out);
}

// --- GET /image/photo/{seed}?w=1200 --------------------------------------------------------------

/**
 * Pre-built pictures (synthetic, see MEDIA_SOURCES.md). The order is part of the contract: a seed
 * picks an index, so reordering or adding a name moves existing seeds to another picture.
 */
export const PHOTOS = ["mandelbrot", "sunset", "spiral", "ocean", "spectrum", "plasma"] as const;
/** Pre-built widths, 4:3 (height = w × 3/4). The Docs default is 1200. */
export const PHOTO_WIDTHS = [400, 800, 1200, 1600] as const;
export type Photo = (typeof PHOTOS)[number];

/**
 * FNV-1a 32-bit over the seed's UTF-16 code units: tiny, and stable across isolates and deploys,
 * so "coffee" shows the same picture on every page load (what the Docs promise).
 */
export function photoFor(seed: string): Photo {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return PHOTOS[(h >>> 0) % PHOTOS.length]!;
}

mediaPlus.get("/image/photo/:seed", (c) => {
  const w = Number(c.req.query("w") ?? 1200);
  if (!(PHOTO_WIDTHS as readonly number[]).includes(w)) {
    // Only pre-built widths exist; resizing on request would cost far more than 10 ms of CPU.
    return problem(c, 400, "Unsupported width", `Available widths: ${PHOTO_WIDTHS.join(", ")}`, { widths: PHOTO_WIDTHS });
  }
  return serveAsset(c, `image/photo/${photoFor(c.req.param("seed"))}-${w}.jpg`, "image/jpeg");
});

// --- GET /video/hls/master.m3u8 (+ the rung playlists and .ts segments it points to) ------------

// A Map, not an object literal, so an extension like "constructor" cannot hit Object.prototype.
const HLS_TYPES = new Map([
  ["m3u8", "application/vnd.apple.mpegurl"],
  ["ts", "video/mp2t"],
]);

// The playlists use relative URIs, so a player that loaded /v1/video/hls/master.m3u8 asks for
// /v1/video/hls/720p.m3u8 and /v1/video/hls/720p_000.ts, all served by this one route. The
// pattern allows no "/" or "..", so the key cannot leave video/hls/.
mediaPlus.get("/video/hls/:file{[A-Za-z0-9_]+\\.[a-z0-9]+}", (c) => {
  const file = c.req.param("file");
  const type = HLS_TYPES.get(file.slice(file.lastIndexOf(".") + 1));
  if (type === undefined) return problem(c, 404, "Not found", "HLS serves .m3u8 playlists and .ts segments only.");
  return serveAsset(c, `video/hls/${file}`, type);
});

// --- GET /audio/tone?freq=440&dur=3 --------------------------------------------------------------

/** Frequencies with a pre-built one-second loop in assets/audio/tone/{freq}.pcm. */
export const TONE_FREQS = [110, 220, 440, 880, 1000, 2000, 4000] as const;
export const TONE_MAX_SECONDS = 30;
/** Every loop is raw PCM: signed 16-bit little-endian, mono, this many samples (one second). */
export const TONE_RATE = 44_100;

/** The canonical 44-byte RIFF/WAVE header for 16-bit mono PCM at TONE_RATE. */
export function wavHeader(dataBytes: number): Uint8Array {
  const v = new DataView(new ArrayBuffer(44));
  const tag = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  tag(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true); // bytes after this field
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, TONE_RATE, true);
  v.setUint32(28, TONE_RATE * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  tag(36, "data");
  v.setUint32(40, dataBytes, true);
  return new Uint8Array(v.buffer);
}

/**
 * A WAV file of `seconds` built from a pre-built one-second loop. Nothing is computed per sample:
 * the loop is copied end to end (at most 31 copies, 2.6 MB for 30 s, well under 1 ms of memcpy).
 * A whole-number frequency fits a whole number of cycles in one second, so the joins are seamless,
 * and a whole-second duration also ends at a zero crossing.
 */
export function toneWav(loop: Uint8Array, seconds: number): Uint8Array {
  const dataBytes = Math.max(1, Math.round(seconds * TONE_RATE)) * 2;
  const out = new Uint8Array(44 + dataBytes);
  out.set(wavHeader(dataBytes));
  for (let at = 0; at < dataBytes; at += loop.length) {
    out.set(loop.subarray(0, Math.min(loop.length, dataBytes - at)), 44 + at);
  }
  return out;
}

mediaPlus.get("/audio/tone", async (c) => {
  const freq = Number(c.req.query("freq") ?? 440);
  if (!(TONE_FREQS as readonly number[]).includes(freq)) {
    return problem(c, 400, "Unsupported frequency", `Available frequencies (Hz): ${TONE_FREQS.join(", ")}`, { freqs: TONE_FREQS });
  }
  const dur = Number(c.req.query("dur") ?? 3);
  if (!(dur > 0 && dur <= TONE_MAX_SECONDS)) {
    return problem(c, 400, "Invalid duration", `dur must be more than 0 and at most ${TONE_MAX_SECONDS} seconds.`);
  }
  const res = await c.env.ASSETS.fetch(assetRequest(c, `audio/tone/${freq}.pcm`));
  if (!res.ok) return problem(c, 404, "Media not found", `No asset at audio/tone/${freq}.pcm.`);
  const wav = toneWav(new Uint8Array(await res.arrayBuffer()), dur);
  return bytesResponse(c, wav, mediaHeaders(c, "audio/wav"));
});

// --- GET /stream/llm?tokens=100&tps=20 ------------------------------------------------------------

/**
 * 500, not more: the whole stream shares one request's 10 ms CPU budget. Measured in Node (not
 * workerd), building and encoding one event costs about 4 µs; a timer wake and the stream write
 * come on top. 500 tokens keeps a pessimistic 10 µs per token at 5 ms.
 */
export const LLM_MAX_TOKENS = 500;
export const LLM_MAX_TPS = 100;
export const LLM_MODEL = "esapi-mock-1";

/**
 * Reply text, pre-split into tokens the way an LLM tokenizer roughly would: a word keeps its
 * leading space, punctuation stands alone. Thai has no spaces between words, so "|" marks the
 * token boundaries inside Thai runs. The mix of Thai, English, Markdown and an emoji (two UTF-16
 * units) is deliberate: those are what chat renderers get wrong.
 */
const PARAGRAPHS: readonly string[] = [
  "Hello! This is a simulated reply from **ES.API.IO**, streamed one token at a time so you can test a chat UI without calling a real model.",
  "Each event carries a small `delta`. Append it to the message as soon as it arrives, keep the scroll pinned to the bottom, and show a cursor until the stream ends.",
  "Try pressing *Stop* halfway through. Your client should call `AbortController.abort()`, and the server stops sending as soon as the connection closes.",
  "A few things worth testing:\n\n- The same `_seed` gives the same text every time.\n- A lower `tps` makes the typing indicator easy to see.\n- `_delay` holds back the first token, like a slow model.",
  "Markdown, `inline code` and emoji 🙂 all arrive as plain text; your renderer decides how they look once the text is complete.",
  "สวัสดี|ค่ะ! นี่|คือ|คำตอบ|จำลอง|จาก **ES.API.IO** ที่|ส่ง|มา|ทีละ| token เพื่อ|ให้|ทดสอบ| chat UI ได้|โดย|ไม่|ต้อง|เรียก|โมเดล|จริง",
  "ลอง|กด|หยุด|กลาง|ทาง|ดู|นะ|คะ ฝั่ง| client ควร|เรียก| `AbortController.abort()` แล้ว| server จะ|หยุด|ส่ง|ทันที|ที่| connection ปิด",
  "ถ้า|ส่ง| `_seed` เดิม จะ|ได้|ข้อความ|เดิม|ทุก|ครั้ง เหมาะ|กับ|การ|เขียน| test แบบ| snapshot ส่วน| `tps` ที่|ต่ำ|ลง|ช่วย|ให้|เห็น| typing indicator ชัด|ขึ้น",
];
// Split once per isolate, not per request. A token is: optional whitespace + a run of word
// characters, or optional whitespace + a run of punctuation/symbols, or trailing whitespace.
const TOKENIZED: readonly string[][] = PARAGRAPHS.map((p) =>
  p.split("|").flatMap((part) => part.match(/\s*[^\s\p{P}\p{S}]+|\s*[\p{P}\p{S}]+|\s+/gu) ?? []),
);

/**
 * `count` tokens of reply text, the same for the same seed: paragraphs in a seeded shuffle,
 * separated by a "\n\n" token, reshuffled when the pool runs out.
 */
export function llmTokens(seed: number, count: number): string[] {
  const rand = mulberry32(seed);
  const out: string[] = [];
  let order: number[] = [];
  while (out.length < count) {
    if (order.length === 0) {
      order = TOKENIZED.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
    }
    if (out.length > 0) out.push("\n\n");
    out.push(...TOKENIZED[order.pop()!]!);
  }
  out.length = count;
  return out;
}

export interface LlmMeta {
  id: string;
  created: number;
}

/**
 * One event body. It is an OpenAI `chat.completion.chunk`, so OpenAI SDKs and
 * `choices[0].delta.content` readers work unchanged, plus the flat `delta` string the Docs sample
 * shows (`{"delta":"สวัสดี"}`), so a client written from the Docs works too. The flat field is
 * "" on the role and stop events, so `text += chunk.delta` never appends "undefined".
 */
export function llmChunk(meta: LlmMeta, delta: { role?: "assistant"; content?: string }, finish: "stop" | null) {
  return {
    id: meta.id,
    object: "chat.completion.chunk",
    created: meta.created,
    model: LLM_MODEL,
    choices: [{ index: 0, delta, finish_reason: finish }],
    delta: delta.content ?? "",
  };
}

/** Reads tokens and tps (Docs defaults 100 and 20), or returns the problem to answer with. */
export function parseLlmQuery(q: { tokens?: string; tps?: string }): { tokens: number; tps: number } | { title: string; detail: string } {
  const tokens = Number(q.tokens ?? 100);
  const tps = Number(q.tps ?? 20);
  if (!Number.isInteger(tokens) || tokens < 1 || tokens > LLM_MAX_TOKENS) {
    return { title: "Invalid query", detail: `tokens must be a whole number from 1 to ${LLM_MAX_TOKENS}.` };
  }
  if (!Number.isInteger(tps) || tps < 1 || tps > LLM_MAX_TPS) {
    return { title: "Invalid query", detail: `tps must be a whole number from 1 to ${LLM_MAX_TPS}.` };
  }
  if (tokens / tps > MAX_STREAM_SECONDS) {
    return { title: "Stream too long", detail: `tokens ÷ tps must be at most ${MAX_STREAM_SECONDS} s.` };
  }
  return { tokens, tps };
}

mediaPlus.get("/stream/llm", (c) => {
  const q = parseLlmQuery({ tokens: c.req.query("tokens"), tps: c.req.query("tps") });
  if ("title" in q) return problem(c, 400, q.title, q.detail);
  // Like /stream/sse: a random seed per call (a chat answer differs each time) unless _seed is
  // sent; X-Mock-Seed reports the seed so any answer can be replayed. A replay must be byte for
  // byte, so with _seed `created` is the instant seeded market data stops its clock at, not now.
  const { seed, seeded } = c.get("sim");
  const words = llmTokens(seed, q.tokens);
  const meta: LlmMeta = { id: `chatcmpl-${(seed >>> 0).toString(36)}`, created: Math.floor((seeded ? ANCHOR_MS : Date.now()) / 1000) };
  const gapMs = 1000 / q.tps;

  return streamSSE(c, async (s) => {
    // Data-only events, as OpenAI sends them. JSON.stringify never emits a raw newline, so one
    // "data:" line per event is safe; writing the string directly skips writeSSE's line splitting.
    const send = (body: unknown) => s.write(`data: ${JSON.stringify(body)}\n\n`);
    await send(llmChunk(meta, { role: "assistant", content: "" }, null));
    // Token i is due at start + i × gap. Sleeping a fixed gap after each write would add every
    // write's own latency on top (measured locally: 100 tokens at 20 tps took 6.7 s, not 5 s),
    // and a 300 s stream would then run past the 5-minute cap. Date.now() advances after each
    // timer in Workers, so it is fresh here. Waiting costs no CPU.
    const start = Date.now();
    for (let i = 0; i < words.length; i++) {
      await s.sleep(Math.max(0, start + (i + 1) * gapMs - Date.now()));
      if (s.aborted) return; // client hung up (e.g. AbortController): stop writing
      await send(llmChunk(meta, { content: words[i]! }, null));
    }
    await send(llmChunk(meta, {}, "stop"));
    await s.write("data: [DONE]\n\n");
  });
});
