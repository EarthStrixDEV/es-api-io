import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";
import { REGIONS } from "../lib/sim";
import {
  ALGOS,
  CDN_TTL_SEC,
  EQUAL_WEIGHTS,
  failoverPlan,
  FILE,
  hash32,
  HOME_REGION,
  invalidationReport,
  invalidationTarget,
  isAlgo,
  isNode,
  isRegion,
  latencyHops,
  NODES,
  parseWeights,
  POPS,
  rttMs,
  serviceMs,
  timingMetric,
  totalMs,
  type Hop,
} from "../lib/infra";

/**
 * Infra simulation: load balancer, CDN, region latency and failover (Docs catalog, Infra Simulation).
 *
 * One model for every route here: the caller sits in Bangkok and enters at the edge in `_region`
 * (Bangkok by default). The sim middleware has already waited that hop and written it to
 * Server-Timing as `region`; these routes rename it `edge` and append their own hops, so the
 * metrics add up to the simulated wait (plus `delay` from _delay).
 *
 * Only /infra/lb* and /infra/cdn/* call the SimSession Durable Object, once per request (each call
 * counts against the Workers Free quota). /infra/latency and /infra/failover are pure math.
 */
export const infraPlus = new Hono<AppEnv>();

type C = Context<AppEnv>;

/** Same session key as routes/infra.ts, so one X-Mock-Session holds the cache, LB and CDN state together. */
function session(c: C) {
  const id = (c.req.header("x-mock-session") ?? c.req.query("session") ?? `ip:${c.get("clientIp")}`).slice(0, 128);
  return c.env.SIM.getByName(id);
}

/** Waits out this route's hops. A timer costs wall time, not CPU (10 ms CPU limit on Workers Free). */
async function travel(hops: Hop[]) {
  const ms = totalMs(hops);
  if (ms > 0) await scheduler.wait(ms);
}

/** Renames the middleware's client hop to `edge` and appends this route's hops (see the comment at the top). */
function writeTiming(c: C, hops: Hop[]) {
  const base = (c.res.headers.get("server-timing") ?? "").replace(/^region;/, "edge;");
  c.header("Server-Timing", [base, ...hops.map(timingMetric)].filter(Boolean).join(", "));
}

const unknownRegion = (c: C, param: string, value: string) =>
  problem(c, 400, "Unknown region", `${param}=${value} is not a simulated region.`, { regions: Object.keys(REGIONS) });

/** The `_region` edge the request entered at. The middleware checks it with `in`, which lets "toString" through. */
function entryRegion(c: C): string | null {
  const r = c.get("sim").region;
  return isRegion(r) ? r : null;
}

// ---------- Load balancing ----------

/** GET /infra/lb?algo=round-robin&w=5,3,1: the chosen node is in X-Mock-Backend. */
infraPlus.get("/infra/lb", async (c) => {
  const algo = c.req.query("algo") ?? "round-robin";
  if (!isAlgo(algo)) return problem(c, 400, "Unknown algorithm", `algo is one of: ${ALGOS.join(", ")}.`);
  let weights = EQUAL_WEIGHTS;
  if (algo === "weighted") {
    const w = parseWeights(c.req.query("w"));
    if (!w) return problem(c, 400, "Invalid weights", `algo=weighted needs w: a whole number from 1 to 100 for each of ${NODES.join(", ")}, e.g. w=5,3,1.`);
    weights = w;
  }

  const service = serviceMs(c.get("sim").seed);
  const r = await session(c).lbRoute(algo, weights, hash32(c.get("clientIp")), service);
  if (r.backend === null) {
    c.header("Retry-After", String(Math.max(1, Math.ceil((r.retryAt - Date.now()) / 1000))));
    return problem(c, 503, "No healthy backend", "Every node is down. The first one is back after Retry-After seconds.", { nodes: r.nodes });
  }

  const hops = [{ name: "backend", ms: service, desc: r.backend }];
  await travel(hops);
  c.header("X-Mock-Backend", r.backend);
  writeTiming(c, hops);
  return c.json({ served: true, backend: r.backend, algo, ...(algo === "weighted" ? { weights } : {}), nodes: r.nodes });
});

/** POST /infra/lb/nodes/{id}/down: out of the pool until its health check passes again (lib/infra.ts NODE_DOWN_MS). */
infraPlus.post("/infra/lb/nodes/:id/down", async (c) => {
  const id = c.req.param("id");
  if (!isNode(id)) return problem(c, 404, "Unknown node", `Nodes are ${NODES.join(", ")}.`);
  const downUntil = await session(c).lbDown(id);
  return c.json({ node: id, status: "down", downUntil: new Date(downUntil).toISOString() });
});

// ---------- CDN ----------

/**
 * GET /infra/cdn/asset/{file}?shield=on: served through the edge PoP of the `_region` you enter at.
 * The body describes the delivery; no file bytes are sent (media only comes from prebuilt assets).
 */
infraPlus.get("/infra/cdn/asset/:file", async (c) => {
  const file = c.req.param("file");
  if (!FILE.test(file)) return problem(c, 400, "Invalid file name", "Use letters, digits, dot, dash and underscore, up to 128 characters.");
  const shield = c.req.query("shield") ?? "off";
  if (shield !== "on" && shield !== "off") return problem(c, 400, "Invalid shield", "shield is on or off.");
  const region = entryRegion(c);
  if (region === null) return unknownRegion(c, "_region", c.get("sim").region);

  const pop = POPS[region]!;
  const r = await session(c).cdnGet(file, pop, region, shield === "on");
  await travel(r.hops);
  c.header("X-Mock-PoP", pop);
  c.header("X-Mock-Cache", r.cache);
  c.header("Age", String(r.ageSec));
  c.header("Cache-Control", `public, max-age=${CDN_TTL_SEC}`);
  writeTiming(c, r.hops);
  return c.json({
    file,
    pop,
    cache: r.cache,
    shield: r.shield,
    ageSec: r.ageSec,
    route: [pop, ...r.hops.map((h) => `${h.desc} (${h.name})`)],
    simulated: true,
  });
});

const InvalidateBody = z.object({ paths: z.array(z.string().max(256)).min(1).max(10) });

/**
 * Largest request body read, in bytes. Ten 256-character paths are under 3 KB of JSON; the limit only
 * stops a client from making the Worker read and parse megabytes (bodyLimit refuses a larger
 * Content-Length without reading, and stops reading a chunked body once it passes this size).
 */
const MAX_BODY_BYTES = 16 * 1024;
const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => problem(c, 413, "Body too large", `The request body may be at most ${MAX_BODY_BYTES} bytes.`),
});

/** POST /infra/cdn/invalidate {"paths":["/logo.png"]}: 202 with each PoP's propagation status. */
infraPlus.post("/infra/cdn/invalidate", limitBody, async (c) => {
  const parsed = InvalidateBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return problem(c, 422, "Validation failed", 'Send JSON like {"paths":["/logo.png"]}: 1 to 10 paths.');
  const { paths } = parsed.data;
  const files = paths.map(invalidationTarget);
  const bad = paths.filter((_, i) => files[i] === null);
  if (bad.length > 0) return problem(c, 422, "Validation failed", "Each path names one asset file, like /logo.png, or /* for all.", { invalid: bad });
  const region = entryRegion(c);
  if (region === null) return unknownRegion(c, "_region", c.get("sim").region);

  const { id, copies } = await session(c).cdnInvalidate(files as string[], region);
  return c.json({ id: `inv_${id}`, paths, copies, ...invalidationReport(region) }, 202);
});

// ---------- Region latency ----------

/** GET /infra/latency?from=ap-southeast-7&to=us-east-1. from=auto means the `_region` edge you entered at. */
infraPlus.get("/infra/latency", async (c) => {
  const fromQuery = c.req.query("from") ?? "auto";
  const from = fromQuery === "auto" ? c.get("sim").region : fromQuery;
  const to = c.req.query("to");
  if (!isRegion(from)) return unknownRegion(c, "from", from);
  if (to === undefined) return problem(c, 400, "Missing to", "to is the destination region, e.g. to=us-east-1.", { regions: Object.keys(REGIONS) });
  if (!isRegion(to)) return unknownRegion(c, "to", to);

  const hops = latencyHops(from, to, c.get("sim").seed);
  await travel(hops);
  writeTiming(c, hops);
  return c.json({ from, to, rttMs: hops[0]!.ms, jitterMs: hops[1]!.ms, simulated: true });
});

/** GET /infra/failover?primary=eu-west-1&fail=true: X-Mock-Region shows the region that answered. */
infraPlus.get("/infra/failover", async (c) => {
  const entry = entryRegion(c);
  if (entry === null) return unknownRegion(c, "_region", c.get("sim").region);
  const primary = c.req.query("primary") ?? entry;
  if (!isRegion(primary)) return unknownRegion(c, "primary", primary);
  const failRaw = c.req.query("fail") ?? "false";
  if (failRaw !== "true" && failRaw !== "false") return problem(c, 400, "Invalid fail", "fail is true or false.");
  const fail = failRaw === "true";

  const plan = failoverPlan(entry, primary, fail);
  await travel(plan.hops);
  c.header("X-Mock-Region", plan.servedBy);
  writeTiming(c, plan.hops);
  return c.json({
    servedBy: plan.servedBy,
    failover: fail,
    primary,
    secondary: plan.secondary,
    // Everything simulated on the way: the edge hop the middleware waited plus this route's hops.
    latencyMs: rttMs(HOME_REGION, entry) + totalMs(plan.hops),
  });
});
