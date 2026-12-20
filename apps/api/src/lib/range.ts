/**
 * Single-range parser for `Range: bytes=...` (RFC 9110 §14.1.2).
 * Static Assets ignores Range and always answers 200 with the whole file, so the media route
 * slices the bytes itself. Only one range is supported: a multi-range request gets the whole
 * file with 200, which the RFC allows.
 *
 *   bytes=0-99    first 100 bytes
 *   bytes=100-    from byte 100 to the end
 *   bytes=-100    last 100 bytes
 */
export type ByteRange = { start: number; end: number }; // inclusive end, like Content-Range

/** null = ignore the header and send the whole file; "unsatisfiable" = answer 416. */
export function parseRange(header: string | undefined, size: number): ByteRange | "unsatisfiable" | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null; // malformed or multi-range: fall back to 200
  const [, a, b] = m;
  if (a === "" && b === "") return null;

  if (a === "") {
    // suffix range: last N bytes
    const n = Number(b);
    if (n === 0) return "unsatisfiable";
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(a);
  if (start >= size) return "unsatisfiable";
  const end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  if (end < start) return null; // invalid range is ignored, per RFC
  return { start, end };
}
