import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";
import { secondsUntilUtcMidnight, utcDayKey } from "../do/DailyQuota";

/**
 * Three layers, all answering 429 with Retry-After (decided 13 Dec 2026, no API keys):
 *   1. RL_ANON binding: 20 requests / 60 s per IP. Counted per Cloudflare location, so approximate.
 *   2. Daily cap per IP: DAILY_CAP_IP (1,000), counted in the DailyQuota Durable Object.
 *   3. Daily cap for the whole service: DAILY_CAP_GLOBAL (90,000), kept under the 100,000/day Workers Free quota.
 */
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  c.set("clientIp", ip);

  const { success } = await c.env.RL_ANON.limit({ key: ip });
  if (!success) {
    c.header("Retry-After", "60");
    return problem(c, 429, "Too many requests", "Limit: 20 requests per minute per IP.", { scope: "minute" });
  }

  const capIp = Number(c.env.DAILY_CAP_IP);
  const capGlobal = Number(c.env.DAILY_CAP_GLOBAL);
  const quota = c.env.QUOTA.getByName(utcDayKey());
  const result = await quota.hit(ip, capIp, capGlobal);

  if (!result.ok) {
    c.header("Retry-After", String(secondsUntilUtcMidnight()));
    const message =
      result.reason === "global_daily"
        ? "The service has used today's request budget. It resets at 00:00 UTC."
        : `Daily limit reached: ${capIp} requests per IP. It resets at 00:00 UTC.`;
    return problem(c, 429, "Too many requests", message, { scope: result.reason });
  }

  c.header("X-RateLimit-Daily-Limit", String(capIp));
  c.header("X-RateLimit-Daily-Remaining", String(Math.max(0, capIp - result.ipCount)));
  await next();
});
