import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import {
  cdnLookup,
  lbPick,
  newLbState,
  NODES,
  takeNodeDown,
  type Algo,
  type CdnCopy,
  type CdnOutcome,
  type LbOutcome,
  type LbState,
  type NodeId,
} from "../lib/infra";

export interface CacheLookup {
  status: "HIT" | "MISS" | "STALE";
  key: string;
  ageSec: number;
  ttlSec: number;
  storedAt: number;
}

/** Row key for the origin shield's copies in the cdn table (edges use their PoP code). */
const SHIELD = "shield";

/** A session is wiped this long after its last use (alarm below). */
const IDLE_MS = 60 * 60 * 1000;

/**
 * Per-session infra state: the /infra/cache store, the /infra/lb load balancer and the
 * /infra/cdn caches. One instance per session id, so testers do not see each other's state.
 * We keep our own store here because the Workers Cache API has no effect on *.workers.dev.
 * The decisions live in lib/infra.ts (pure); methods here only load state, call them, and save.
 */
export class SimSession extends DurableObject<Env> {
  private sql: SqlStorage;
  /** IDLE_MS; a field only so a test subclass can shorten it to seconds. */
  protected idleMs = IDLE_MS;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.migrate();
  }

  /**
   * Creates the tables. Runs on construction and again after alarm() wipes the session:
   * deleteAll() drops the tables as well as the rows, and the same instance can go on serving
   * requests until it is evicted, so without this every query answered 500 "no such table".
   */
  private migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, stored_at INTEGER NOT NULL, ttl INTEGER NOT NULL)`);
    // One row per cached copy: pop is an edge PoP code (BKK1, ...) or SHIELD.
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS cdn (pop TEXT NOT NULL, file TEXT NOT NULL, stored_at INTEGER NOT NULL, inv_at INTEGER, inv_from TEXT, PRIMARY KEY (pop, file))`,
    );
  }

  async lookup(key: string, ttlSec: number, now = Date.now()): Promise<CacheLookup> {
    await this.touchAlarm();
    const row = this.sql
      .exec<{ stored_at: number; ttl: number }>(`SELECT stored_at, ttl FROM cache WHERE key = ?`, key)
      .toArray()[0];

    if (row) {
      const ageSec = Math.floor((now - row.stored_at) / 1000);
      if (ageSec < row.ttl) return { status: "HIT", key, ageSec, ttlSec: row.ttl, storedAt: row.stored_at };
      this.sql.exec(`UPDATE cache SET stored_at = ?, ttl = ? WHERE key = ?`, now, ttlSec, key);
      return { status: "STALE", key, ageSec, ttlSec, storedAt: now };
    }

    this.sql.exec(`INSERT INTO cache (key, stored_at, ttl) VALUES (?, ?, ?)`, key, now, ttlSec);
    return { status: "MISS", key, ageSec: 0, ttlSec, storedAt: now };
  }

  async purge(key?: string): Promise<number> {
    await this.touchAlarm();
    const cur = key ? this.sql.exec(`DELETE FROM cache WHERE key = ?`, key) : this.sql.exec(`DELETE FROM cache`);
    return cur.rowsWritten;
  }

  // ---------- /infra/lb ----------

  /**
   * Picks a backend and records its open connection in one step. Storage calls are synchronous,
   * so concurrent requests are handled one after another and least-conn sees every open one.
   */
  async lbRoute(algo: Algo, weights: number[], ipHash: number, serviceMs: number, now = Date.now()): Promise<LbOutcome> {
    const { outcome, state } = lbPick(this.lbState(), algo, weights, ipHash, serviceMs, now);
    this.ctx.storage.kv.put("lb", state);
    await this.touchAlarm();
    return outcome;
  }

  /** Takes a node down; returns when it comes back (epoch ms). */
  async lbDown(node: NodeId, now = Date.now()): Promise<number> {
    const state = takeNodeDown(this.lbState(), node, now);
    this.ctx.storage.kv.put("lb", state);
    await this.touchAlarm();
    return state.downUntil[NODES.indexOf(node)]!;
  }

  private lbState(): LbState {
    return this.ctx.storage.kv.get<LbState>("lb") ?? newLbState();
  }

  // ---------- /infra/cdn ----------

  async cdnGet(file: string, pop: string, region: string, useShield: boolean, now = Date.now()): Promise<Omit<CdnOutcome, "fill">> {
    await this.touchAlarm();
    const shieldCopy = useShield ? this.cdnCopy(SHIELD, file) : undefined;
    const { fill, ...outcome } = cdnLookup(this.cdnCopy(pop, file), shieldCopy, region, useShield, now);
    if (fill.edge) this.cdnStore(pop, file, fill.edge);
    if (fill.shield) this.cdnStore(SHIELD, file, fill.shield);
    return outcome;
  }

  /**
   * Marks the cached copies of `files` ("*" = all) as invalidated from region `from`. Each copy is
   * dropped once propagation reaches its PoP (lib/infra.ts servable). Only copies that exist get
   * marked, so nothing from the request body is stored. Returns the invalidation number and how
   * many copies it covers.
   */
  async cdnInvalidate(files: string[], from: string, now = Date.now()): Promise<{ id: number; copies: number }> {
    const mark = (where: string, ...args: string[]) =>
      this.sql.exec(`UPDATE cdn SET inv_at = ?, inv_from = ? ${where} RETURNING 1`, now, from, ...args).toArray().length;
    const copies = files.includes("*") ? mark("") : [...new Set(files)].reduce((n, f) => n + mark("WHERE file = ?", f), 0);
    const id = (this.ctx.storage.kv.get<number>("cdn_inv_seq") ?? 0) + 1;
    this.ctx.storage.kv.put("cdn_inv_seq", id);
    await this.touchAlarm();
    return { id, copies };
  }

  private cdnCopy(pop: string, file: string): CdnCopy | undefined {
    const row = this.sql
      .exec<{ stored_at: number; inv_at: number | null; inv_from: string | null }>(
        `SELECT stored_at, inv_at, inv_from FROM cdn WHERE pop = ? AND file = ?`,
        pop,
        file,
      )
      .toArray()[0];
    if (!row) return undefined;
    return { storedAt: row.stored_at, inv: row.inv_at === null || row.inv_from === null ? null : { at: row.inv_at, from: row.inv_from } };
  }

  private cdnStore(pop: string, file: string, copy: CdnCopy) {
    this.sql.exec(
      `INSERT OR REPLACE INTO cdn (pop, file, stored_at, inv_at, inv_from) VALUES (?, ?, ?, ?, ?)`,
      pop,
      file,
      copy.storedAt,
      copy.inv?.at ?? null,
      copy.inv?.from ?? null,
    );
  }

  /**
   * Sessions clean themselves up idleMs after their last use. Every public method calls this,
   * reads included (a cache HIT, a CDN HIT, a purge): a session that is only being read is still in
   * use, and must not be wiped in the middle of a test run.
   */
  private async touchAlarm() {
    await this.ctx.storage.setAlarm(Date.now() + this.idleMs);
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.migrate();
  }
}
