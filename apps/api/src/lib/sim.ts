/**
 * Pure helpers for the simulation layer. No Workers APIs here, so they run in plain unit tests.
 * Limits follow the Tech Stack doc: _delay <= 30 s.
 */

export const MAX_DELAY_MS = 30_000;

/**
 * Simulated one-way latency from Bangkok to each region, in ms. Illustrative, not measured.
 *
 * Source of truth: the round-trip table on the website (apps/web/content/shared.ts `regions`), so
 * the site and the API show the same numbers. We store half of each round trip because callers
 * double it (totalWaitMs, the sim middleware's Server-Timing). Sydney is not on the site: its old
 * 130 is read as a round trip, as the other old values were close to the site's round trips.
 */
export const REGIONS: Record<string, { name: string; latencyMs: number }> = {
  "ap-southeast-7": { name: "Bangkok", latencyMs: 2 },
  "ap-southeast-1": { name: "Singapore", latencyMs: 14 },
  "ap-southeast-2": { name: "Sydney", latencyMs: 65 },
  "ap-northeast-1": { name: "Tokyo", latencyMs: 36 },
  "ap-south-1": { name: "Mumbai", latencyMs: 48 },
  "eu-west-1": { name: "Ireland", latencyMs: 96 },
  "eu-central-1": { name: "Frankfurt", latencyMs: 89 },
  "us-east-1": { name: "N. Virginia", latencyMs: 114 },
  "us-west-2": { name: "Oregon", latencyMs: 93 },
  "sa-east-1": { name: "São Paulo", latencyMs: 159 },
};
/** Bangkok: the site's audience and the origin of its latency table. */
export const DEFAULT_REGION = "ap-southeast-7";

export interface SimParams {
  delayMs: number;
  /** HTTP status to force, or null. */
  errorStatus: number | null;
  /** Probability 0..1 that errorStatus applies; 1 when a bare status was given. */
  errorRate: number;
  region: string;
  seed: number | null;
}

export class SimParamError extends Error {}

/**
 * Read _delay, _error, _region, _seed from the query string, falling back to X-Mock-* headers.
 *   _delay=1500          wait 1.5 s
 *   _error=503           always answer 503
 *   _error=503:0.2       answer 503 on 20% of calls
 *   _region=eu-west-1    add that region's simulated latency
 *   _seed=42             same fake data on every call
 */
export function parseSimParams(get: (name: string) => string | undefined): SimParams {
  const read = (q: string, h: string) => get(q) ?? get(h);

  const rawDelay = read("_delay", "x-mock-delay");
  let delayMs = 0;
  if (rawDelay !== undefined && rawDelay !== "") {
    delayMs = Number(rawDelay);
    if (!Number.isInteger(delayMs) || delayMs < 0) throw new SimParamError("_delay must be a whole number of milliseconds");
    if (delayMs > MAX_DELAY_MS) throw new SimParamError(`_delay must be at most ${MAX_DELAY_MS} ms`);
  }

  const rawError = read("_error", "x-mock-error");
  let errorStatus: number | null = null;
  let errorRate = 1;
  if (rawError !== undefined && rawError !== "") {
    const [s, r] = rawError.split(":");
    errorStatus = Number(s);
    if (!Number.isInteger(errorStatus) || errorStatus < 400 || errorStatus > 599) {
      throw new SimParamError("_error must be an HTTP status from 400 to 599, optionally with :rate (e.g. 503:0.2)");
    }
    if (r !== undefined) {
      errorRate = Number(r);
      if (!(errorRate >= 0 && errorRate <= 1)) throw new SimParamError("_error rate must be between 0 and 1");
    }
  }

  const region = read("_region", "x-mock-region") || DEFAULT_REGION;
  // hasOwn, not `in`: `in` also accepts inherited keys such as "toString".
  if (!Object.hasOwn(REGIONS, region)) throw new SimParamError(`unknown _region; use one of: ${Object.keys(REGIONS).join(", ")}`);

  const rawSeed = read("_seed", "x-mock-seed");
  let seed: number | null = null;
  if (rawSeed !== undefined && rawSeed !== "") {
    seed = Number(rawSeed);
    if (!Number.isSafeInteger(seed)) throw new SimParamError("_seed must be an integer");
  }

  return { delayMs, errorStatus, errorRate, region, seed };
}

/** Mulberry32: small, fast, deterministic. Used for error sampling so _seed makes it repeatable too. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Total wait for a request: requested delay plus round-trip region latency. */
export function totalWaitMs(p: SimParams): number {
  return p.delayMs + 2 * (REGIONS[p.region]?.latencyMs ?? 0);
}
