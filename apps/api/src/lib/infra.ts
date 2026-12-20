/**
 * Pure logic behind the infra simulation routes (routes/infraPlus.ts): region round trips,
 * failover, CDN edges and invalidation, and the load balancer. No Workers APIs here, so it all
 * runs in plain unit tests; the SimSession Durable Object only loads state, calls these, and saves.
 *
 * CPU: every function is a few arithmetic steps over at most 10 regions or 3 nodes.
 */
import { mulberry32, REGIONS } from "./sim";

// ---------- Hops ----------

/** One simulated wait. Routes report each as a Server-Timing metric so callers see where time went. */
export interface Hop {
  name: string;
  ms: number;
  desc?: string;
}

export const timingMetric = (h: Hop) => `${h.name};dur=${h.ms}${h.desc ? `;desc="${h.desc}"` : ""}`;
export const totalMs = (hops: Hop[]) => hops.reduce((sum, h) => sum + h.ms, 0);

// ---------- Regions ----------

/**
 * Where the simulated caller sits. REGIONS (lib/sim.ts) and the website's latency table are both
 * measured from Bangkok, so that row of the round-trip table comes from REGIONS.
 */
export const HOME_REGION = "ap-southeast-7";

/** Own keys only: `"toString" in REGIONS` is true, so `in` is not a safe check. */
export const isRegion = (r: string): boolean => Object.hasOwn(REGIONS, r);

/**
 * Round trips between the other regions, in ms. Illustrative, not measured: rounded to the
 * typical public inter-region ping figures for these cloud regions. Order inside a pair does not
 * matter. test/infraplus.test.ts checks every pair of REGIONS has a value.
 */
const PAIRS: [string, string, number][] = [
  ["ap-southeast-1", "ap-southeast-2", 92],
  ["ap-southeast-1", "ap-northeast-1", 69],
  ["ap-southeast-1", "ap-south-1", 57],
  ["ap-southeast-1", "eu-west-1", 165],
  ["ap-southeast-1", "eu-central-1", 158],
  ["ap-southeast-1", "us-east-1", 218],
  ["ap-southeast-1", "us-west-2", 163],
  ["ap-southeast-1", "sa-east-1", 325],
  ["ap-southeast-2", "ap-northeast-1", 106],
  ["ap-southeast-2", "ap-south-1", 148],
  ["ap-southeast-2", "eu-west-1", 256],
  ["ap-southeast-2", "eu-central-1", 250],
  ["ap-southeast-2", "us-east-1", 198],
  ["ap-southeast-2", "us-west-2", 140],
  ["ap-southeast-2", "sa-east-1", 310],
  ["ap-northeast-1", "ap-south-1", 125],
  ["ap-northeast-1", "eu-west-1", 205],
  ["ap-northeast-1", "eu-central-1", 225],
  ["ap-northeast-1", "us-east-1", 148],
  ["ap-northeast-1", "us-west-2", 97],
  ["ap-northeast-1", "sa-east-1", 256],
  ["ap-south-1", "eu-west-1", 122],
  ["ap-south-1", "eu-central-1", 112],
  ["ap-south-1", "us-east-1", 188],
  ["ap-south-1", "us-west-2", 218],
  ["ap-south-1", "sa-east-1", 302],
  ["eu-west-1", "eu-central-1", 25],
  ["eu-west-1", "us-east-1", 70],
  ["eu-west-1", "us-west-2", 125],
  ["eu-west-1", "sa-east-1", 182],
  ["eu-central-1", "us-east-1", 90],
  ["eu-central-1", "us-west-2", 145],
  ["eu-central-1", "sa-east-1", 202],
  ["us-east-1", "us-west-2", 66],
  ["us-east-1", "sa-east-1", 115],
  ["us-west-2", "sa-east-1", 176],
];
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PAIR_RTT = new Map(PAIRS.map(([a, b, ms]) => [pairKey(a, b), ms]));

/** Simulated round trip between two regions (both already checked with isRegion). */
export function rttMs(a: string, b: string): number {
  const fromHome = (r: string) => 2 * REGIONS[r]!.latencyMs;
  // The site's Bangkok→Bangkok figure (4 ms) stands for any hop inside one region.
  if (a === b) return fromHome(HOME_REGION);
  if (a === HOME_REGION) return fromHome(b);
  if (b === HOME_REGION) return fromHome(a);
  const ms = PAIR_RTT.get(pairKey(a, b));
  if (ms === undefined) throw new Error(`No simulated round trip between ${a} and ${b}`);
  return ms;
}

/** Jitter on top of a round trip: up to 10% of it (at least 1 ms), from the request seed so _seed repeats it. */
export function jitterMs(rtt: number, seed: number): number {
  return Math.round(mulberry32(seed ^ 0x5bd1e995)() * Math.max(1, Math.round(rtt * 0.1)));
}

/** GET /infra/latency: the from→to round trip plus its jitter. */
export function latencyHops(from: string, to: string, seed: number): Hop[] {
  const rtt = rttMs(from, to);
  return [
    { name: "region", ms: rtt, desc: `${from} to ${to}` },
    { name: "jitter", ms: jitterMs(rtt, seed) },
  ];
}

/** Failover target for a region: the nearest other region (eu-west-1 → eu-central-1). */
export function secondaryOf(primary: string): string {
  let best = "";
  let bestMs = Infinity;
  for (const r of Object.keys(REGIONS)) {
    if (r === primary) continue;
    const ms = rttMs(primary, r);
    if (ms < bestMs) {
      best = r;
      bestMs = ms;
    }
  }
  return best;
}

/**
 * GET /infra/failover. The request enters at `entry` (the `_region` edge) and goes on to the
 * primary. When the primary is down, that attempt still costs one round trip (refused) before
 * the request moves to the secondary, which is why failover adds latency even when the
 * secondary is the closer region (Bangkok: Frankfurt 178 ms is nearer than Ireland 192 ms).
 */
export function failoverPlan(entry: string, primary: string, fail: boolean) {
  const secondary = secondaryOf(primary);
  const hop = (name: string, to: string): Hop => ({ name, ms: rttMs(entry, to), desc: to });
  return fail
    ? { servedBy: secondary, secondary, hops: [hop("failed", primary), hop("region", secondary)] }
    : { servedBy: primary, secondary, hops: [hop("region", primary)] };
}

// ---------- CDN ----------

/** One edge PoP per region, named by IATA airport code as real CDNs do. */
export const POPS: Record<string, string> = {
  "ap-southeast-7": "BKK1",
  "ap-southeast-1": "SIN1",
  "ap-southeast-2": "SYD1",
  "ap-northeast-1": "NRT1",
  "ap-south-1": "BOM1",
  "eu-west-1": "DUB1",
  "eu-central-1": "FRA1",
  "us-east-1": "IAD1",
  "us-west-2": "PDX1",
  "sa-east-1": "GRU1",
};

/** Same layout as the Learn page's CDN lesson (content/th/learn.ts): BKK1 edge → SIN shield → us-east-1 origin. */
export const ORIGIN_REGION = "us-east-1";
export const SHIELD_REGION = "ap-southeast-1";
/** How long an edge or the shield keeps a copy (the Cache-Control max-age). */
export const CDN_TTL_SEC = 3600;
/** Asset file names: one path segment, like the cache keys in routes/infra.ts. */
export const FILE = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * An invalidation reaches the PoP it was sent through at once, then spreads outward at 25 ms per
 * 1 ms of round trip (from Bangkok: Singapore 0.7 s, São Paulo 8 s). Slow enough to watch a far
 * PoP still answer HIT with curl; real CDNs range from under a second to minutes.
 */
export const propagationMs = (from: string, region: string) => (from === region ? 0 : 25 * rttMs(from, region));

/** A cached copy at one edge or at the shield, with the latest invalidation it has not applied yet. */
export interface CdnCopy {
  storedAt: number;
  inv: { at: number; from: string } | null;
}

/** Can the copy held in `region` still be served at `now`? No once it is past TTL or the invalidation has arrived. */
export function servable(copy: CdnCopy | undefined, region: string, now: number): copy is CdnCopy {
  if (!copy || now - copy.storedAt >= CDN_TTL_SEC * 1000) return false;
  return copy.inv === null || copy.inv.at + propagationMs(copy.inv.from, region) > now;
}

export type CacheStatus = "HIT" | "MISS";

export interface CdnOutcome {
  /** At the edge: the X-Mock-Cache header. */
  cache: CacheStatus;
  /** At the shield, or null when it was not asked (shield off, or the edge had it). */
  shield: CacheStatus | null;
  /** Seconds since the copy left the origin: the Age header. */
  ageSec: number;
  /** Waits past the edge. */
  hops: Hop[];
  /** Copies to write back after the lookup. */
  fill: { edge?: CdnCopy; shield?: CdnCopy };
}

/** GET /infra/cdn/asset: look in the edge for `region`, then the shield if asked, then the origin. */
export function cdnLookup(edge: CdnCopy | undefined, shieldCopy: CdnCopy | undefined, region: string, useShield: boolean, now: number): CdnOutcome {
  const age = (c: CdnCopy) => Math.floor((now - c.storedAt) / 1000);
  if (servable(edge, region, now)) return { cache: "HIT", shield: null, ageSec: age(edge), hops: [], fill: {} };

  const fresh: CdnCopy = { storedAt: now, inv: null };
  const origin = (from: string): Hop => ({ name: "origin", ms: rttMs(from, ORIGIN_REGION), desc: ORIGIN_REGION });
  if (!useShield) return { cache: "MISS", shield: null, ageSec: 0, hops: [origin(region)], fill: { edge: fresh } };

  const toShield: Hop = { name: "shield", ms: rttMs(region, SHIELD_REGION), desc: POPS[SHIELD_REGION] };
  if (servable(shieldCopy, SHIELD_REGION, now)) {
    // The edge refills from the shield's copy as-is: its age (real CDNs pass Age along) and any
    // invalidation still on its way, so the edge drops it too once that invalidation arrives.
    return { cache: "MISS", shield: "HIT", ageSec: age(shieldCopy), hops: [toShield], fill: { edge: shieldCopy } };
  }
  return { cache: "MISS", shield: "MISS", ageSec: 0, hops: [toShield, origin(SHIELD_REGION)], fill: { edge: fresh, shield: fresh } };
}

/** "/logo.png", "logo.png" and "/v1/infra/cdn/asset/logo.png" all name logo.png; "/*" or "*" is every file. */
export function invalidationTarget(path: string): string | null {
  const p = path.replace(/^\/?(v1\/)?(infra\/cdn\/asset\/)?/, "");
  return p === "*" || FILE.test(p) ? p : null;
}

/** POST /infra/cdn/invalidate: each PoP's status right after the request, and when it will be done. */
export function invalidationReport(from: string) {
  const pops: Record<string, "done" | "pending"> = {};
  const etaMs: Record<string, number> = {};
  for (const [region, pop] of Object.entries(POPS)) {
    const eta = propagationMs(from, region);
    pops[pop] = eta === 0 ? "done" : "pending";
    etaMs[pop] = eta;
  }
  return { pops, etaMs };
}

// ---------- Load balancer ----------

export const NODES = ["node-a", "node-b", "node-c"] as const;
export type NodeId = (typeof NODES)[number];
export const ALGOS = ["round-robin", "least-conn", "ip-hash", "weighted"] as const;
export type Algo = (typeof ALGOS)[number];
export const isNode = (s: string): s is NodeId => (NODES as readonly string[]).includes(s);
export const isAlgo = (s: string): s is Algo => (ALGOS as readonly string[]).includes(s);
export const EQUAL_WEIGHTS = NODES.map(() => 1);

/**
 * How long a node taken down stays out of the pool before its health check passes again. The
 * catalog has no "up" endpoint, so nodes recover by themselves; 2 minutes leaves time to watch.
 */
export const NODE_DOWN_MS = 120_000;

/** Per-session LB state; every array lines up with NODES. Saved as-is in the SimSession Durable Object. */
export interface LbState {
  /** "Current weight" per node for smooth weighted round-robin (nginx's algorithm). */
  cw: number[];
  /** The weights `cw` was built with. New weights restart `cw`, so a new pattern starts clean. */
  weightsKey: string;
  /** Epoch ms until which each node is down (past = up). */
  downUntil: number[];
  /** End time (epoch ms) of each open connection, per node: what least-conn counts. */
  conns: number[][];
}

export const newLbState = (): LbState => ({
  cw: NODES.map(() => 0),
  weightsKey: EQUAL_WEIGHTS.join(","),
  downUntil: NODES.map(() => 0),
  conns: NODES.map(() => []),
});

export type LbNodes = Record<NodeId, { status: "up" | "down"; connections: number }>;
export type LbOutcome = { backend: NodeId; nodes: LbNodes } | { backend: null; nodes: LbNodes; retryAt: number };

/** "5,3,1" → [5, 3, 1]: one whole number from 1 to 100 per node, else null. */
export function parseWeights(raw: string | undefined): number[] | null {
  const w = (raw ?? "").split(",").map((p) => Number(p.trim()));
  return w.length === NODES.length && w.every((x) => Number.isInteger(x) && x >= 1 && x <= 100) ? w : null;
}

/** FNV-1a: a cheap, stable hash so ip-hash keeps one client on one node. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * How long the chosen node takes to answer, 20 to 200 ms, from the request seed. Requests take
 * unequal time on purpose: that is what least-conn reacts to (see the Learn page's LB quiz).
 */
export const serviceMs = (seed: number) => 20 + Math.floor(mulberry32(seed ^ 0x2545f491)() * 181);

/**
 * nginx's smooth weighted round-robin over `candidates`; updates `cw` in place. Weights 5,1,1 give
 * a a b a c a a (the sequence from nginx's own description); equal weights give a b c a b c.
 */
function smoothWrr(cw: number[], weights: number[], candidates: number[]): number {
  let best = candidates[0]!;
  let total = 0;
  for (const i of candidates) {
    cw[i] = cw[i]! + weights[i]!;
    total += weights[i]!;
    if (cw[i]! > cw[best]!) best = i;
  }
  cw[best] = cw[best]! - total;
  return best;
}

/**
 * GET /infra/lb: choose a healthy node and open a connection on it until `now + service`.
 * Round-robin and weighted share smooth WRR (round-robin is equal weights); least-conn breaks ties
 * the same way, as nginx does; ip-hash keeps a client on one node and moves on while it is down.
 */
export function lbPick(prev: LbState, algo: Algo, weights: number[], ipHash: number, service: number, now: number): { outcome: LbOutcome; state: LbState } {
  const weightsKey = weights.join(",");
  const cw = weightsKey === prev.weightsKey ? [...prev.cw] : NODES.map(() => 0);
  const conns = prev.conns.map((ends) => ends.filter((t) => t > now));
  const up = prev.downUntil.map((t) => t <= now);
  const healthy = NODES.map((_, i) => i).filter((i) => up[i]);
  const nodes = () =>
    Object.fromEntries(NODES.map((n, i) => [n, { status: up[i] ? "up" : "down", connections: conns[i]!.length }])) as LbNodes;
  const state = (): LbState => ({ cw, weightsKey, downUntil: prev.downUntil, conns });

  if (healthy.length === 0) return { outcome: { backend: null, nodes: nodes(), retryAt: Math.min(...prev.downUntil) }, state: state() };

  let pick: number;
  if (algo === "ip-hash") {
    pick = ipHash % NODES.length;
    while (!up[pick]) pick = (pick + 1) % NODES.length;
  } else if (algo === "least-conn") {
    const least = Math.min(...healthy.map((i) => conns[i]!.length));
    pick = smoothWrr(cw, weights, healthy.filter((i) => conns[i]!.length === least));
  } else {
    pick = smoothWrr(cw, weights, healthy);
  }
  conns[pick]!.push(now + service);
  return { outcome: { backend: NODES[pick]!, nodes: nodes() }, state: state() };
}

/** POST /infra/lb/nodes/{id}/down. The node drops its open connections, like a crashed backend; a repeat call restarts the timer. */
export function takeNodeDown(prev: LbState, node: NodeId, now: number): LbState {
  const i = NODES.indexOf(node);
  return {
    ...prev,
    downUntil: prev.downUntil.map((t, j) => (j === i ? now + NODE_DOWN_MS : t)),
    conns: prev.conns.map((ends, j) => (j === i ? [] : ends)),
  };
}
