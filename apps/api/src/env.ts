import type { DailyQuota } from "./do/DailyQuota";
import type { SimSession } from "./do/SimSession";
import type { StreamHub } from "./do/StreamHub";

export interface Env {
  SIM: DurableObjectNamespace<SimSession>;
  HUB: DurableObjectNamespace<StreamHub>;
  QUOTA: DurableObjectNamespace<DailyQuota>;
  /** Static Assets (./assets): the pre-built media files. */
  ASSETS: Fetcher;
  DB: D1Database;
  RL_ANON: RateLimit;
  AE: AnalyticsEngineDataset;
  DAILY_CAP_IP: string;
  DAILY_CAP_GLOBAL: string;
}

/** Values the simulation middleware hands to routes. */
export interface SimVars {
  seed: number;
  /** True when the caller sent _seed; data routes then use it, otherwise a fixed seed so /users/3 stays the same. */
  seeded: boolean;
  region: string;
  startedAt: number;
}

export type AppEnv = { Bindings: Env; Variables: { sim: SimVars; clientIp: string } };
