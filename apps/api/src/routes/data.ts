import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppEnv } from "../env";
import { DEFAULT_DATA_SEED, listUsers, makeUser, MAX_USERS, searchUserIds } from "../lib/fake";
import { problem } from "../lib/problem";

export const data = new Hono<AppEnv>();

const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  // 25 (was 50): measured on production 19 Dec 2026, a 50-user page took 5-10 ms CPU warm and
  // 19 ms on a cold start, over the 10 ms Workers Free limit. Faker cost grows per user built.
  limit: z.coerce.number().int().min(1).max(25).default(10),
  q: z.string().trim().max(64).optional(),
});

const NewUser = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(200),
});

const dataSeed = (seeded: boolean, seed: number) => (seeded ? seed : DEFAULT_DATA_SEED);

/**
 * Largest request body read, in bytes. A valid new user is under 400 bytes; the limit only stops a
 * client from making the Worker read and parse megabytes (bodyLimit refuses a larger Content-Length
 * without reading, and stops reading a chunked body once it passes this size).
 */
const MAX_BODY_BYTES = 16 * 1024;
const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => problem(c, 413, "Body too large", `The request body may be at most ${MAX_BODY_BYTES} bytes.`),
});

data.get("/users", (c) => {
  const parsed = ListQuery.safeParse(c.req.query());
  if (!parsed.success) return problem(c, 400, "Invalid query", parsed.error.issues[0]?.message);
  const { page, limit, q } = parsed.data;
  const sim = c.get("sim");
  const seed = dataSeed(sim.seeded, sim.seed);

  let items;
  let total = MAX_USERS;
  if (q) {
    // Name search over all users without building them (fits the 10 ms CPU limit).
    const ids = searchUserIds(q, seed);
    total = ids.length;
    items = ids.slice((page - 1) * limit, page * limit).map((id) => makeUser(id, seed));
  } else {
    items = listUsers(page, limit, seed);
  }

  const last = Math.max(1, Math.ceil(total / limit));
  const link = (p: number) => {
    const u = new URL(c.req.url);
    u.searchParams.set("page", String(p));
    u.searchParams.set("limit", String(limit));
    return `${u.pathname}${u.search}`;
  };
  c.header("X-Total-Count", String(total));
  return c.json({
    data: items,
    meta: { page, limit, total },
    links: { self: link(page), first: link(1), last: link(last), next: page < last ? link(page + 1) : null, prev: page > 1 ? link(page - 1) : null },
  });
});

data.get("/users/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1 || id > MAX_USERS) {
    return problem(c, 404, "User not found", `User ids run from 1 to ${MAX_USERS}.`);
  }
  const sim = c.get("sim");
  return c.json(makeUser(id, dataSeed(sim.seeded, sim.seed)));
});

/** Validates and answers like a real create, but stores nothing (the Tech Stack doc forbids keeping request bodies). */
data.post("/users", limitBody, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = NewUser.safeParse(body);
  if (!parsed.success) {
    return problem(c, 422, "Validation failed", undefined, {
      errors: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  const id = MAX_USERS + 1;
  c.header("Location", `/v1/users/${id}`);
  return c.json({ id, ...parsed.data, createdAt: new Date().toISOString(), note: "Simulated: nothing was saved." }, 201);
});

// --- utilities ---

data.get("/status/:code", (c) => {
  const code = Number(c.req.param("code"));
  if (!Number.isInteger(code) || code < 200 || code > 599 || code === 204 || code === 304) {
    if (code === 204 || code === 304) return c.body(null, code);
    return problem(c, 400, "Unsupported status", "Use a status from 200 to 599.");
  }
  return c.json({ status: code }, code as 200);
});

data.get("/echo", (c) => {
  const headers: Record<string, string> = {};
  for (const [k, v] of c.req.raw.headers) {
    if (k === "cookie" || k === "authorization") continue; // never reflect credentials
    headers[k] = v;
  }
  return c.json({ method: c.req.method, path: c.req.path, query: c.req.queries(), headers, ip: c.get("clientIp") });
});
