import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { AppEnv, SimVars } from "../src/env";
import { execute, MAX_FIELD_ERRORS, MAX_RESPONSE_FIELDS, MAX_VALIDATION_ERRORS, prepare, type ExecutionResult } from "../src/lib/graphql";
import { newContext, schema } from "../src/lib/graphqlSchema";
import { ANCHOR_MS } from "../src/lib/markets";
import { SimSession } from "../src/do/SimSession";
import { data } from "../src/routes/data";
import { graphql } from "../src/routes/graphql";
import { infraPlus } from "../src/routes/infraPlus";
import { markets } from "../src/routes/markets";
import { media } from "../src/routes/media";
import { mediaPlus } from "../src/routes/mediaPlus";

/**
 * Regression tests for the pre-deploy security review of the 22 new endpoints. Each block names
 * the finding it covers; every test here failed (or hung) on the code before the fix.
 */

// SimSession extends DurableObject from "cloudflare:workers", which only exists inside workerd.
// The base class only has to keep ctx and env (vi.mock is hoisted above the imports).
vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

/** Runs a query the way POST /v1/graphql does; JSON round trip so assertions see the wire shape. */
function run(query: string, opts: { variables?: Record<string, unknown>; partial?: boolean } = {}) {
  const p = prepare(schema, { query, variables: opts.variables });
  const result: ExecutionResult = "errors" in p ? { errors: p.errors } : execute(schema, p.prepared, newContext(1, 7, opts.partial));
  return JSON.parse(JSON.stringify(result));
}
const rep = (n: number, s: string) => Array.from({ length: n }, () => s).join(" ");
const aliases = (n: number, field: string) => Array.from({ length: n }, (_, i) => `a${i.toString(36)}:${field}`).join(" ");

/** A route file mounted the way src/index.ts mounts it, with the sim middleware's variables set. */
function mount(router: Hono<AppEnv>, sim: Partial<SimVars> = {}) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("sim", { seed: 42, seeded: true, region: "ap-southeast-7", startedAt: 0, ...sim });
    c.set("clientIp", "203.0.113.7");
    await next();
  });
  app.route("/", router);
  return app;
}

describe("#1 subscription fragments cannot hang validation", () => {
  it("reports a self-spreading fragment instead of expanding it", () => {
    // Before: the single-root-field check expanded ...F ...F to depth 40 (2^40 steps) before the
    // cycle check ran, so this 74-character document never returned.
    const r = run(`subscription { ...F } fragment F on Subscription { ...F ...F }`);
    expect(r.data).toBeUndefined();
    expect(r.errors[0]).toMatchObject({ message: 'Cannot spread fragment "F" within itself.', extensions: { code: "GRAPHQL_VALIDATION_FAILED" } });
  });

  it("expands a doubling chain of 40 subscription fragments once each", () => {
    const defs = Array.from({ length: 40 }, (_, i) =>
      i < 39 ? `fragment F${i} on Subscription { ...F${i + 1} ...F${i + 1} }` : `fragment F${i} on Subscription { tickerPrice { price } }`,
    );
    const p = prepare(schema, { query: `subscription { ...F0 } ${defs.join(" ")}` });
    expect("prepared" in p).toBe(true);
  });
});

describe("#2 validation work is bounded by the document, not by its fragment spreads", () => {
  it(`stops at ${MAX_VALIDATION_ERRORS} errors, as graphql-js does`, () => {
    // The review's 13.5 KB document: before, 1,500 spreads re-walked 1,500 duplicate arguments
    // (2,999 errors, each locating itself by rescanning the source): 5.6 s.
    const r = run(`{${rep(1500, "...F")}} fragment F on Query{__typename(${rep(1500, "a:1")})}`);
    expect(r.errors).toHaveLength(MAX_VALIDATION_ERRORS + 1);
    expect(r.errors.at(-1).message).toBe("Too many validation errors, error limit reached. Validation aborted.");
  });

  it("refuses a repeated @include on one field (directives are unique per location)", () => {
    const r = run(`{ __typename @include(if: true) @include(if: true) }`);
    expect(r.errors.map((e: { message: string }) => e.message)).toEqual(['The directive "@include" can only be used once at this location.']);
  });

  it("validates any of the review's worst-case 16 KB documents in a few milliseconds", () => {
    const docs = [
      `{${rep(1500, "...F")}} fragment F on Query{__typename(${rep(1500, "a:1")})}`,
      `{${rep(1500, "...F")}} fragment F on Query{__typename ${rep(1500, "@x")}}`,
      `{${rep(1100, "...F")}} fragment F on Query{__typename ${rep(600, "@include(if:true)")}}`,
      `{${rep(5000, "x")}}`,
      `{${" ".repeat(12000)}${rep(1000, "x")}}`,
      Array.from({ length: 450 }, (_, i) => `query q${i}($v:ID!){...F}`).join(" ") + ` fragment F on Query{${Array.from({ length: 60 }, (_, i) => `u${i}:user(id:$v){id}`).join(" ")}}`,
    ];
    for (const query of docs) {
      expect(query.length).toBeLessThanOrEqual(16_384);
      prepare(schema, { query }); // warm up
      const t0 = performance.now();
      prepare(schema, { query });
      // Measured ~0.2-1.5 ms warm; before the fix up to 2.2 s. The bound leaves room for a loaded CI machine.
      expect(performance.now() - t0).toBeLessThan(50);
    }
  });

  it("still checks variables used inside fragments against each operation that spreads them", () => {
    const r = run(`query A($id: ID!) { ...F } query B { ...F } query C($id: Int) { ...F } fragment F on Query { user(id: $id) { id } }`);
    expect(r.errors.map((e: { message: string }) => e.message)).toEqual([
      'Variable "$id" is not defined.',
      'Variable "$id" of type "Int" used in position expecting type "ID!".',
    ]);
  });

  it("locates errors on the right line after \\r\\n, \\n and lone \\r line breaks", () => {
    const r = run("{\r\n  a\r\n  b\r  c\n  d }");
    expect(r.errors.map((e: { locations: unknown[] }) => e.locations[0])).toEqual([
      { line: 2, column: 3 },
      { line: 3, column: 3 },
      { line: 4, column: 3 },
      { line: 5, column: 3 },
    ]);
  });
});

describe("#3 execution counts every response field and field error", () => {
  it(`aborts a response with more than ${MAX_RESPONSE_FIELDS} fields (aliases count)`, () => {
    // Before: 1,500 aliases of a cheap introspection scalar on every field object, 2.7 MB of JSON.
    const r = run(`{__schema{types{fields{${aliases(1500, "name")}}}}}`);
    expect(r.data).toBeNull();
    expect(r.errors).toEqual([expect.objectContaining({ extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_RESPONSE_FIELDS } })]);
  });

  it(`aborts ?errors=partial responses with more than ${MAX_FIELD_ERRORS} field errors`, () => {
    // 21 aliases of a failing relation on 25 users: 525 errors before, at ~37 µs each.
    const r = run(`{users(first:25){edges{node{${aliases(21, "orders{id}")}}}}}`, { partial: true });
    expect(r.data).toBeNull();
    expect(r.errors).toEqual([expect.objectContaining({ extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_FIELD_ERRORS } })]);
  });

  it("keeps the largest legitimate partial response (125 relation errors) and GraphiQL's introspection", () => {
    const partial = run(`{ users(first:25){edges{node{posts{id} orders{id}}}} orders(first:25){edges{node{user{id} items{product{id}}}}} }`, {
      partial: true,
    });
    expect(partial.data.users.edges).toHaveLength(25);
    expect(partial.errors).toHaveLength(125);
    const intro = run(`{ __schema { types { name fields { name args { name type { name ofType { name } } } type { name ofType { name ofType { name } } } } } } }`);
    expect(intro.errors).toBeUndefined();
  });
});

// --- #4 SimSession against a real SQLite (node:sqlite), with deleteAll() as workerd does it ----

// tsconfig carries only the Workers types (no @types/node), so node:sqlite is imported untyped.
type Row = Record<string, unknown>;
interface SqliteDb {
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): { changes: number | bigint } };
  exec(sql: string): void;
}
const { DatabaseSync } = (await import("node:sqlite" as string)) as { DatabaseSync: new (path: string) => SqliteDb };

/** The slice of DurableObjectState SimSession uses: SQL, KV, the alarm and deleteAll(). */
function fakeState() {
  const db = new DatabaseSync(":memory:");
  const kv = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    sql: {
      exec(query: string, ...bindings: unknown[]) {
        const stmt = db.prepare(query);
        if (/^\s*select\b|\breturning\b/i.test(query)) {
          const rows = stmt.all(...bindings);
          return { toArray: () => rows, rowsWritten: /\breturning\b/i.test(query) ? rows.length : 0 };
        }
        const { changes } = stmt.run(...bindings);
        return { toArray: () => [], rowsWritten: Number(changes) };
      },
    },
    kv: { get: (k: string) => kv.get(k), put: (k: string, v: unknown) => void kv.set(k, v) },
    setAlarm: async (at: number) => {
      alarm = at;
    },
    getAlarm: async () => alarm,
    // A SQLite-backed Durable Object drops every table, not only the rows (the review reproduced
    // this in workerd: the next query failed with "no such table").
    deleteAll: async () => {
      for (const { name } of db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all()) db.exec(`DROP TABLE "${String(name)}"`);
      kv.clear();
      alarm = null;
    },
  };
  return { storage, alarm: () => alarm };
}
const session = (storage: ReturnType<typeof fakeState>["storage"]) => new SimSession({ storage } as never, {} as never);
const HOUR = 3_600_000;
const MIN20 = HOUR / 3;

describe("#4 SimSession survives its idle alarm and stays alive while used", () => {
  it("answers after alarm() wiped the session, instead of failing with 'no such table'", async () => {
    const { storage } = fakeState();
    const s = session(storage);
    expect((await s.lookup("/a", 60)).status).toBe("MISS");
    expect((await s.cdnGet("logo.png", "BKK1", "ap-southeast-7", true)).cache).toBe("MISS");
    await s.alarm();
    // Wiped: a fresh MISS from the same instance, for both tables.
    expect((await s.lookup("/a", 60)).status).toBe("MISS");
    expect((await s.cdnGet("logo.png", "BKK1", "ap-southeast-7", true)).cache).toBe("MISS");
  });

  it("pushes the idle alarm back on reads: a cache HIT, a CDN HIT and a purge", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.UTC(2026, 11, 20, 8);
    vi.setSystemTime(t0);
    const { storage, alarm } = fakeState();
    const s = session(storage);
    await s.lookup("/a", 7200);
    await s.cdnGet("logo.png", "BKK1", "ap-southeast-7", false);
    expect(alarm()).toBe(t0 + HOUR);

    // Twenty minutes apart, inside the 1-hour CDN TTL, so the CDN read is a HIT too.
    vi.setSystemTime(t0 + MIN20);
    expect((await s.lookup("/a", 7200)).status).toBe("HIT");
    expect(alarm()).toBe(t0 + MIN20 + HOUR);

    vi.setSystemTime(t0 + 2 * MIN20);
    expect((await s.cdnGet("logo.png", "BKK1", "ap-southeast-7", false)).cache).toBe("HIT");
    expect(alarm()).toBe(t0 + 2 * MIN20 + HOUR);

    vi.setSystemTime(t0 + 3 * MIN20);
    await s.purge("/nothing-here");
    expect(alarm()).toBe(t0 + 3 * MIN20 + HOUR);
  });
});

// --- #6 request body limits -------------------------------------------------------------------

/** A chunked body of `total` bytes (no Content-Length) that counts how many 1 KiB chunks were read. */
function countedBody(total = 4 * 1024 * 1024) {
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      pulled++;
      ctrl.enqueue(new Uint8Array(1024).fill(0x20));
      if (pulled * 1024 >= total) ctrl.close();
    },
  });
  return { init: { method: "POST", body: stream, duplex: "half" } as RequestInit, pulled: () => pulled };
}

describe("#6 POST bodies are limited and never read past the limit", () => {
  it.each([
    ["POST /orders", markets, "/orders", 16 * 1024],
    ["POST /users", data, "/users", 16 * 1024],
    ["POST /infra/cdn/invalidate", infraPlus, "/infra/cdn/invalidate", 16 * 1024],
    ["POST /graphql", graphql, "/graphql", 16_384 * 3],
  ] as const)("%s answers 413 problem+json and stops reading a 4 MB chunked body early", async (_name, router, path, limit) => {
    const body = countedBody();
    const res = await mount(router).request(path, body.init);
    expect(res.status).toBe(413);
    expect(res.headers.get("content-type")).toBe("application/problem+json");
    expect(((await res.json()) as { status: number }).status).toBe(413);
    // Read up to the limit (1 KiB chunks) plus the stream's one-chunk read-ahead, not 4,096 chunks.
    expect(body.pulled()).toBeLessThanOrEqual(limit / 1024 + 2);
  });

  it("refuses a declared Content-Length over the limit without reading the body", async () => {
    const body = countedBody();
    const res = await mount(markets).request("/orders", { ...body.init, headers: { "content-length": String(4 * 1024 * 1024) } });
    expect(res.status).toBe(413);
    expect(body.pulled()).toBeLessThanOrEqual(1);
  });

  it("still accepts normal bodies", async () => {
    const order = await mount(markets).request("/orders", { method: "POST", body: JSON.stringify({ symbol: "PTT", side: "buy", type: "market", qty: 100 }) });
    expect(order.status).toBe(201);
    const user = await mount(data).request("/users", { method: "POST", body: JSON.stringify({ name: "Ann", email: "ann@example.com" }) });
    expect(user.status).toBe(201);
    const gql = await mount(graphql).request("/graphql", { method: "POST", body: JSON.stringify({ query: "{ user(id: 1) { id } }" }) });
    expect(await gql.json()).toEqual({ data: { user: { id: "1" } } });
  });
});

describe("#7 candles refuse times before 1970", () => {
  it.each([
    ["from=0050-01-01&to=0099-12-31&interval=1M", "to: dates before 1970-01-01 are not supported"],
    ["from=0050-01-01&interval=1M", "from: dates before 1970-01-01 are not supported"],
    ["from=1969-12-31&to=1970-02-01", "from: dates before 1970-01-01 are not supported"],
  ])("%s → 400", async (query, detail) => {
    // Before: Date.UTC read years 0-99 as 1900-1999, so the first one returned 500 candles dated 1958-1999.
    const res = await mount(markets).request(`/stocks/PTT/candles?${query}`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { detail: string }).detail).toBe(detail);
  });

  it("starts the default 30-day window at 1970-01-01 for a `to` early in January 1970", async () => {
    const res = await mount(markets).request(`/stocks/PTT/candles?to=1970-01-09`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { candles: { t: string }[] }).candles[0]!.t).toBe("1970-01-01");
  });
});

describe("#8 /stream/llm is byte-identical for the same _seed", () => {
  const read = async (sim: Partial<SimVars>) => (await mount(mediaPlus, sim).request("/stream/llm?tokens=3&tps=100")).text();

  it("stamps `created` with the seeded anchor, whatever the clock says", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 8));
    const first = await read({ seeded: true, seed: 42 });
    vi.setSystemTime(Date.UTC(2027, 5, 1, 12));
    expect(await read({ seeded: true, seed: 42 })).toBe(first);
    expect(first).toContain(`"created":${ANCHOR_MS / 1000},`);
  });

  it("keeps the real time without _seed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.UTC(2027, 5, 1, 12);
    vi.setSystemTime(now);
    expect(await read({ seeded: false, seed: 42 })).toContain(`"created":${now / 1000},`);
  });
});

describe("#9 unsatisfiable ranges answer problem+json and keep Content-Range", () => {
  /** env.ASSETS returning `size` bytes for any key, as Static Assets answers (200, no Range support). */
  const assets = (size: number) => ({ ASSETS: { fetch: async () => new Response(new Uint8Array(size), { headers: { "content-type": "image/jpeg", etag: '"a"' } }) } });

  it.each([
    ["GET /image/128x128 (media.ts)", media, "/image/128x128", 1000, 1000],
    ["GET /audio/tone (mediaPlus.ts)", mediaPlus, "/audio/tone?freq=440&dur=1", 88_200, 44 + 88_200],
  ] as const)("%s", async (_name, router, path, assetBytes, servedBytes) => {
    const res = await mount(router).request(path, { headers: { range: "bytes=99999999-" } }, assets(assetBytes));
    expect(res.status).toBe(416);
    expect(res.headers.get("content-type")).toBe("application/problem+json");
    expect(res.headers.get("content-range")).toBe(`bytes */${servedBytes}`);
    expect(await res.json()).toMatchObject({ status: 416, title: "Range not satisfiable" });
  });
});
