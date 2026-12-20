import type { Context } from "hono";

/** RFC 9457 Problem Details, as the Docs design specifies for errors. */
export function problem(c: Context, status: number, title: string, detail?: string, extra: Record<string, unknown> = {}) {
  return c.body(
    JSON.stringify({ type: "about:blank", title, status, ...(detail ? { detail } : {}), instance: c.req.path, ...extra }),
    status as 400,
    { "Content-Type": "application/problem+json" },
  );
}
