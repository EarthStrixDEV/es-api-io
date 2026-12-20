import { Hono } from "hono";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";

export const infra = new Hono<AppEnv>();

const KEY = /^([A-Za-z0-9._-]{1,128}|\*)$/;

/** Session id from X-Mock-Session or ?session; falls back to the caller's IP so it works with no setup. */
function sessionId(c: { req: { header(n: string): string | undefined; query(n: string): string | undefined } }, ip: string) {
  return (c.req.header("x-mock-session") ?? c.req.query("session") ?? `ip:${ip}`).slice(0, 128);
}

/**
 * Simulated cache: first call is a MISS, later calls within ttl are a HIT, after ttl a STALE refresh.
 *   GET    /infra/cache/:key?ttl=30
 *   PURGE  /infra/cache/:key       purge one key (DELETE also accepted)
 *   PURGE  /infra/cache/*          purge the whole session
 */
infra.get("/infra/cache/:key", async (c) => {
  const key = c.req.param("key");
  if (!KEY.test(key) || key === "*") return problem(c, 400, "Invalid key", "Keys use letters, digits, dot, dash and underscore, up to 128 characters.");
  const ttl = Math.min(Math.max(Number(c.req.query("ttl") ?? 30) | 0, 1), 3600);

  const session = c.env.SIM.getByName(sessionId(c, c.get("clientIp")));
  const r = await session.lookup(key, ttl);

  // X-Mock-Cache is the name the Docs, Learn and Home pages use; X-Cache stays for older clients.
  c.header("X-Mock-Cache", r.status);
  c.header("X-Cache", r.status);
  c.header("Age", String(r.ageSec));
  c.header("Cache-Control", `max-age=${r.ttlSec}`);
  return c.json({ data: { key, value: `value-of-${key}`, storedAt: new Date(r.storedAt).toISOString() }, cache: r });
});

infra.on(["PURGE", "DELETE"], "/infra/cache/:key", async (c) => {
  if (c.req.param("key") === "*") {
    const purged = await c.env.SIM.getByName(sessionId(c, c.get("clientIp"))).purge();
    return c.json({ purged });
  }
  const key = c.req.param("key");
  if (!KEY.test(key)) return problem(c, 400, "Invalid key", "Keys use letters, digits, dot, dash and underscore, up to 128 characters.");
  const purged = await c.env.SIM.getByName(sessionId(c, c.get("clientIp"))).purge(key);
  return c.json({ purged });
});
