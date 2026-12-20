import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";
import { mulberry32, parseSimParams, REGIONS, SimParamError, totalWaitMs } from "../lib/sim";

/**
 * Applies _delay, _error, _region and _seed to every route.
 * Waiting uses a timer, so it costs wall time, not CPU time (fits the 10 ms CPU limit on Workers Free).
 */
export const sim = createMiddleware<AppEnv>(async (c, next) => {
  let params;
  try {
    params = parseSimParams((name) => (name.startsWith("x-") ? c.req.header(name) : c.req.query(name)));
  } catch (e) {
    if (e instanceof SimParamError) return problem(c, 400, "Invalid simulation parameter", e.message);
    throw e;
  }

  const seed = params.seed ?? (Math.random() * 2 ** 31) | 0;
  c.set("sim", { seed, seeded: params.seed !== null, region: params.region, startedAt: Date.now() });

  const wait = totalWaitMs(params);
  if (wait > 0) await scheduler.wait(wait);

  const regionMs = 2 * (REGIONS[params.region]?.latencyMs ?? 0);
  c.header("X-Mock-Region", params.region);
  c.header("X-Mock-Seed", String(seed));
  c.header("Server-Timing", `region;dur=${regionMs}, delay;dur=${params.delayMs}`);

  if (params.errorStatus !== null) {
    const roll = mulberry32(seed ^ 0x9e3779b9)();
    if (roll < params.errorRate) {
      return problem(c, params.errorStatus, "Simulated error", "This error was requested with _error.", { simulated: true });
    }
  }

  await next();
});
