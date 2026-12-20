import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";
import { parseRange } from "../lib/range";

/**
 * Media is prepared ahead of time (scripts/media.mjs) and shipped with the Worker as Static
 * Assets in ./assets (Workers Free allows 10 ms CPU per request, so nothing is generated on
 * request). Not R2: decided 19 Dec 2026 so the account needs no billing method.
 *
 * Asset layout (same keys the R2 bucket used to have):
 *   image/{w}x{h}.jpg       preset sizes only (IMAGE_SIZES)
 *   video/sample.mp4
 *   audio/sample.{mp3|wav|ogg}
 */
export const IMAGE_SIZES = ["128x128", "320x240", "640x480", "800x600", "1280x720", "1920x1080"] as const;
export const AUDIO_EXTS = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg" } as const;

export const media = new Hono<AppEnv>();

// Conditional headers the asset server answers with 304 itself. Range is NOT passed:
// Static Assets ignores it, so we slice below.
const PASS_THROUGH = ["if-none-match", "if-modified-since"];

async function serveObject(c: Context<AppEnv>, key: string, contentType: string) {
  const headers = new Headers();
  for (const name of PASS_THROUGH) {
    const v = c.req.header(name);
    if (v !== undefined) headers.set(name, v);
  }
  // The asset server answers 200, 206 (Range), 304 (conditional) or 404 itself.
  const res = await c.env.ASSETS.fetch(new Request(new URL(`/${key}`, c.req.url), { headers }));
  if (res.status === 404) return problem(c, 404, "Media not found", `No asset at ${key}.`);

  const out = new Headers(res.headers);
  if (!out.has("Content-Type")) out.set("Content-Type", contentType);
  out.set("Accept-Ranges", "bytes");
  out.set("Cache-Control", "public, max-age=86400");
  // keep the simulation headers set earlier by middleware
  for (const [k, v] of c.res.headers) if (k.startsWith("x-") || k === "server-timing") out.set(k, v);
  if (res.status !== 200) return new Response(res.body, { status: res.status, headers: out }); // e.g. 304

  // Range: buffer the file and slice it. The largest file is ~0.5 MB, so the copy is far
  // inside the 10 ms CPU budget; most of the time is I/O, which is not counted as CPU.
  // Static Assets sends no Content-Length, so the real size is only known after buffering.
  const rangeHeader = c.req.header("range");
  if (rangeHeader === undefined) return new Response(res.body, { status: 200, headers: out });
  const bytes = await res.arrayBuffer();
  const range = parseRange(rangeHeader, bytes.byteLength);
  if (range === null) return new Response(bytes, { status: 200, headers: out });
  if (range === "unsatisfiable") {
    // An error body like every other error here (problem+json, not an empty body labelled as the
    // media type), with the size in Content-Range so the client can retry a valid range.
    c.header("Content-Range", `bytes */${bytes.byteLength}`);
    return problem(c, 416, "Range not satisfiable", `The file is ${bytes.byteLength} bytes, and the requested range selects none of them.`);
  }
  out.set("Content-Range", `bytes ${range.start}-${range.end}/${bytes.byteLength}`);
  out.set("Content-Length", String(range.end - range.start + 1));
  return new Response(bytes.slice(range.start, range.end + 1), { status: 206, headers: out });
}

media.get("/image/:size{[0-9]+x[0-9]+}", async (c) => {
  const size = c.req.param("size");
  if (!(IMAGE_SIZES as readonly string[]).includes(size)) {
    return problem(c, 404, "Unsupported size", `Available sizes: ${IMAGE_SIZES.join(", ")}`, { sizes: IMAGE_SIZES });
  }
  return serveObject(c, `image/${size}.jpg`, "image/jpeg");
});

media.get("/video/sample.mp4", (c) => serveObject(c, "video/sample.mp4", "video/mp4"));

media.get("/audio/:file{sample\\.[a-z0-9]+}", async (c) => {
  const ext = c.req.param("file").slice("sample.".length) as keyof typeof AUDIO_EXTS;
  const type = AUDIO_EXTS[ext];
  if (!type) return problem(c, 404, "Unsupported format", `Use one of: ${Object.keys(AUDIO_EXTS).join(", ")}`);
  return serveObject(c, `audio/sample.${ext}`, type);
});
