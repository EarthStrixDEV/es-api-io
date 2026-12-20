import { describe, expect, it } from "vitest";
import {
  LLM_MAX_TOKENS,
  llmChunk,
  llmTokens,
  parseLlmQuery,
  PHOTO_WIDTHS,
  photoFor,
  PHOTOS,
  TONE_FREQS,
  TONE_RATE,
  toneWav,
} from "../src/routes/mediaPlus";

// The routes only serve pre-built files, so a URL they can produce with no file behind it is a
// 404 a user would hit. These tests read the real ./assets that scripts/media.mjs wrote.
// tsconfig carries only the Workers types (no @types/node), so node:fs is imported untyped and
// given the two signatures used here (a Buffer is a Uint8Array).
const fs = (await import("node:fs" as string)) as {
  readFileSync(path: URL): Uint8Array;
  existsSync(path: URL): boolean;
};
const asset = (key: string) => new URL(`../assets/${key}`, (import.meta as unknown as { url: string }).url);
const read = (key: string) => fs.readFileSync(asset(key));

/** Width and height from a baseline JPEG's SOF0 marker. */
function jpegSize(b: Uint8Array): { w: number; h: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 2; i < b.length; ) {
    if (v.getUint16(i) === 0xffc0) return { h: v.getUint16(i + 5), w: v.getUint16(i + 7) };
    i += 2 + v.getUint16(i + 2);
  }
  throw new Error("no SOF0 marker");
}

describe("photo by seed", () => {
  it("maps a seed to the same picture every time", () => {
    expect(photoFor("coffee")).toBe(photoFor("coffee"));
    // Pinned: changing the hash or the PHOTOS order moves every existing seed to another picture.
    expect(photoFor("coffee")).toBe("sunset");
  });
  it("spreads seeds over every picture", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, i) => photoFor(`seed-${i}`)));
    expect([...seen].sort()).toEqual([...PHOTOS].sort());
  });
  it("has a JPEG of the advertised size for every picture and width", () => {
    for (const p of PHOTOS) {
      for (const w of PHOTO_WIDTHS) {
        expect(jpegSize(read(`image/photo/${p}-${w}.jpg`)), `${p}-${w}`).toEqual({ w, h: (w * 3) / 4 });
      }
    }
  });
});

describe("HLS ladder", () => {
  const lines = (key: string) => new TextDecoder().decode(read(`video/hls/${key}`)).split(/\r?\n/);
  const uris = (key: string) => lines(key).filter((l) => l !== "" && !l.startsWith("#"));

  it("every playlist and segment the master points to exists", () => {
    const rungs = uris("master.m3u8");
    expect(rungs).toEqual(["240p.m3u8", "360p.m3u8", "480p.m3u8", "720p.m3u8", "1080p.m3u8"]);
    for (const rung of rungs) {
      const rungLines = lines(rung);
      expect(rungLines, rung).toContain("#EXT-X-ENDLIST"); // VOD: the player knows the full length
      const seconds = rungLines
        .filter((l) => l.startsWith("#EXTINF:"))
        .reduce((sum, l) => sum + Number.parseFloat(l.slice(8)), 0);
      expect(seconds, rung).toBeCloseTo(10, 1);
      for (const seg of uris(rung)) expect(fs.existsSync(asset(`video/hls/${seg}`)), seg).toBe(true);
    }
  });
  it("lists rungs from low to high bandwidth", () => {
    const bw = lines("master.m3u8")
      .filter((l) => l.startsWith("#EXT-X-STREAM-INF:"))
      .map((l) => Number(/BANDWIDTH=(\d+)/.exec(l)![1]));
    expect(bw).toEqual([...bw].sort((a, b) => a - b));
    expect(new Set(bw).size).toBe(5);
  });
});

describe("tone", () => {
  it("has a one-second loop for every listed frequency", () => {
    for (const f of TONE_FREQS) expect(read(`audio/tone/${f}.pcm`).length, `${f} Hz`).toBe(TONE_RATE * 2);
  });
  it("builds a WAV of the asked length from repeats of the loop", () => {
    const loop = Uint8Array.from({ length: TONE_RATE * 2 }, (_, i) => i % 251);
    const wav = toneWav(loop, 2.5);
    const v = new DataView(wav.buffer);
    const dataBytes = 2.5 * TONE_RATE * 2;
    expect(wav.length).toBe(44 + dataBytes);
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe("RIFF");
    expect(new TextDecoder().decode(wav.subarray(8, 16))).toBe("WAVEfmt ");
    expect(v.getUint32(24, true)).toBe(TONE_RATE); // sample rate
    expect(v.getUint16(34, true)).toBe(16); // bits per sample
    expect(v.getUint32(40, true)).toBe(dataBytes);
    // Across the one-second join the data keeps following the loop.
    for (const k of [0, loop.length - 1, loop.length, loop.length + 7, 2 * loop.length + 3, dataBytes - 1]) {
      expect(wav[44 + k], `byte ${k}`).toBe(loop[k % loop.length]);
    }
  });
});

describe("LLM token stream", () => {
  it("gives the same tokens for the same seed and the exact count asked", () => {
    expect(llmTokens(42, 100)).toEqual(llmTokens(42, 100));
    expect(llmTokens(42, 100)).not.toEqual(llmTokens(43, 100));
    for (const n of [1, 100, LLM_MAX_TOKENS]) expect(llmTokens(7, n)).toHaveLength(n);
  });
  it("produces readable text: Thai split into words like the Docs sample, no markers", () => {
    const text = llmTokens(7, LLM_MAX_TOKENS).join("");
    expect(text).not.toMatch(/\||undefined/);
    const thaiStart = Array.from({ length: 100 }, (_, s) => llmTokens(s, 2)).find((t) => t[0] === "สวัสดี");
    expect(thaiStart).toEqual(["สวัสดี", "ค่ะ"]);
  });
  it("events are OpenAI chunks that also carry the Docs' flat delta", () => {
    const meta = { id: "chatcmpl-x", created: 1 };
    const content = llmChunk(meta, { content: " hi" }, null);
    expect(content).toMatchObject({ object: "chat.completion.chunk", delta: " hi" });
    expect(content.choices[0]).toEqual({ index: 0, delta: { content: " hi" }, finish_reason: null });
    expect(llmChunk(meta, { role: "assistant", content: "" }, null).delta).toBe("");
    const stop = llmChunk(meta, {}, "stop");
    expect(stop.delta).toBe("");
    expect(stop.choices[0]!.finish_reason).toBe("stop");
  });
  it("keeps every stream under 5 minutes", () => {
    expect(parseLlmQuery({})).toEqual({ tokens: 100, tps: 20 });
    expect(parseLlmQuery({ tokens: "300", tps: "1" })).toEqual({ tokens: 300, tps: 1 });
    expect(parseLlmQuery({ tokens: "301", tps: "1" })).toMatchObject({ title: "Stream too long" });
    for (const bad of [{ tokens: String(LLM_MAX_TOKENS + 1) }, { tokens: "abc" }, { tps: "0" }, { tps: "2.5" }]) {
      expect(parseLlmQuery(bad), JSON.stringify(bad)).toHaveProperty("title");
    }
  });
});
