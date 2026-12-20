import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";

export type QuotaResult =
  | { ok: true; ipCount: number; globalCount: number }
  | { ok: false; reason: "ip_daily" | "global_daily"; ipCount: number; globalCount: number };

/**
 * One instance per UTC day (named "YYYY-MM-DD"), so counters reset at midnight UTC by themselves.
 * Each instance deletes its own storage two days later with an alarm.
 * Note: every call is a Durable Object request and counts against the DO free quota.
 */
export class DailyQuota extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS hits (ip TEXT PRIMARY KEY, n INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS total (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL)`);
    this.sql.exec(`INSERT OR IGNORE INTO total (id, n) VALUES (1, 0)`);
  }

  /** Count one request for `ip`; refuse without counting when either cap is already reached. */
  async hit(ip: string, capIp: number, capGlobal: number): Promise<QuotaResult> {
    const globalCount = this.sql.exec<{ n: number }>(`SELECT n FROM total WHERE id = 1`).one().n;
    const row = this.sql.exec<{ n: number }>(`SELECT n FROM hits WHERE ip = ?`, ip).toArray()[0];
    const ipCount = row?.n ?? 0;

    if (globalCount >= capGlobal) return { ok: false, reason: "global_daily", ipCount, globalCount };
    if (ipCount >= capIp) return { ok: false, reason: "ip_daily", ipCount, globalCount };

    this.sql.exec(`INSERT INTO hits (ip, n) VALUES (?, 1) ON CONFLICT(ip) DO UPDATE SET n = n + 1`, ip);
    this.sql.exec(`UPDATE total SET n = n + 1 WHERE id = 1`);

    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + 2 * 24 * 60 * 60 * 1000);
    }
    return { ok: true, ipCount: ipCount + 1, globalCount: globalCount + 1 };
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

/** Seconds until the next midnight UTC — used for Retry-After on daily caps. */
export function secondsUntilUtcMidnight(now = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export function utcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
