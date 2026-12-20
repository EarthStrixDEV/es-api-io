import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import {
  BASE_PATH, buildOpenApi, CATALOG, DEFAULT_REGION_ID, IMAGE_PRESETS, MAX_DELAY_MS, OPENAPI_METHOD, REGION_IDS, STATION_IDS, SYMBOLS,
  type OpenApiParameter, type Ref, type Schema,
} from "@esapi/catalog";
import app from "../src/index";
import { MAX_USERS } from "../src/lib/fake";
import { ALGOS, NODES } from "../src/lib/infra";
import { INSTRUMENTS, INTERVAL_NAMES, MAX_CANDLES, MAX_DEPTH, MAX_DIVIDEND_YEARS, MAX_TRADES_PAGE } from "../src/lib/markets";
import { DISTRIBUTION_TYPES, MAX_LAMBDA, MAX_RUNS, MAX_SAMPLES, MAX_TRIALS, METRICS, MIN_RUNS, STATIONS } from "../src/lib/marketsScience";
import { DEFAULT_REGION, MAX_DELAY_MS as SIM_MAX_DELAY_MS, REGIONS } from "../src/lib/sim";
import { AUDIO_EXTS, IMAGE_SIZES } from "../src/routes/media";
import { MAX_BODY_CHARS } from "../src/routes/graphql";
import { LLM_MAX_TOKENS, LLM_MAX_TPS, PHOTO_WIDTHS, TONE_FREQS, TONE_MAX_SECONDS } from "../src/routes/mediaPlus";

// src/index.ts re-exports the Durable Object classes, which extend DurableObject from
// "cloudflare:workers", a module that only exists inside workerd. Registering routes never touches
// a Durable Object, so an empty base class is enough here (vi.mock is hoisted above the imports).
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

const doc = buildOpenApi();

/** Follows a local $ref ("#/components/parameters/_delay") to what it names. */
function resolve<T>(x: T | Ref): T {
  if (typeof x !== "object" || x === null || !("$ref" in x)) return x as T;
  const target = x.$ref.slice(2).split("/").reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], doc);
  if (target === undefined) throw new Error(`Unresolved ${x.$ref}`);
  return target as T;
}

const operations = Object.entries(doc.paths).flatMap(([path, item]) =>
  (["get", "post", "delete"] as const).flatMap((method) => {
    const op = item[method];
    if (!op) return [];
    return [{ path, method, op, params: [...item.parameters, ...op.parameters].map((p) => resolve<OpenApiParameter>(p)) }];
  }),
);

// ---------- routes the Worker really registers ----------

// Hono lists middleware (app.use: cors, rate limit, simulation) as method ALL; those are not
// endpoints. There is no OPTIONS route to skip: the cors middleware answers preflights itself.
// A route with inline middleware, e.g. post("/graphql", bodyLimit(...), handler), is listed once
// per handler, so routes are compared by "METHOD path", not by entry.
const routeKeys = [...new Set(app.routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${r.path}`))];

/**
 * Registered routes left out of the document on purpose, each with why. Two cases need no entry
 * because their route is already documented: /video/hls/{file} serves master.m3u8 and also the
 * variant playlists and segments it links to, and GraphiQL shares GET /graphql with the WebSocket
 * handshake (it is that operation's 200 answer).
 */
const UNDOCUMENTED: Record<string, string> = {
  "GET /health": "uptime probe outside /v1; skips the rate limit and is not part of the API",
  "GET /": "redirect to /v1",
  "GET /v1": "the index, which lists the catalog itself",
  "GET /v1/openapi.json": "this document",
};

/**
 * The same route table, answering with the key of the route that matched. URLs are matched by
 * Hono's own router (same patterns, same first-match order) without running real handlers or
 * middleware, which need Workers bindings.
 */
const router = new Hono();
for (const key of routeKeys) {
  const [method, path] = key.split(" ") as [string, string];
  router.on(method, path, (c) => c.text(key));
}
async function routeFor(method: string, url: string): Promise<string | undefined> {
  const res = await router.request(url, { method });
  return res.status === 200 ? res.text() : undefined;
}

/** A real URL for an operation: each {param} replaced by its documented example. */
function sampleUrl(path: string, params: OpenApiParameter[]): string {
  return BASE_PATH + path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const p = params.find((x) => x.in === "path" && x.name === name);
    if (p?.example === undefined) throw new Error(`${path}: no example for {${name}}`);
    return encodeURIComponent(String(p.example));
  });
}

// Every operation is requested with its OpenAPI method and, for PURGE, the real one too.
const probes = await Promise.all(
  operations.flatMap(({ path, method, op, params }) =>
    [method.toUpperCase(), op["x-http-method"]].filter((m) => m !== undefined).map(async (m) => {
      const url = sampleUrl(path, params);
      return { request: `${m} ${url}`, route: await routeFor(m, url) };
    }),
  ),
);

describe("OpenAPI document vs registered routes", () => {
  it("serves every documented operation", () => {
    expect(probes.filter((p) => p.route === undefined).map((p) => p.request)).toEqual([]);
  });

  it("documents every public route", () => {
    const covered = new Set(probes.map((p) => p.route));
    expect(routeKeys.filter((k) => !covered.has(k) && !(k in UNDOCUMENTED))).toEqual([]);
  });

  it("keeps no stale exception", () => {
    expect(Object.keys(UNDOCUMENTED).filter((k) => !routeKeys.includes(k))).toEqual([]);
  });

  it("has one operation per catalog entry, with presets folded into theirs", () => {
    for (const e of CATALOG) {
      const [bare] = e.path.split("?");
      const op = doc.paths[bare!]?.[OPENAPI_METHOD[e.method]];
      expect(op, `${e.method} ${e.path}`).toBeDefined();
      if (!e.path.includes("?")) expect(op!.summary).toBe(e.title);
    }
    expect(operations.length).toBe(CATALOG.filter((e) => !e.path.includes("?")).length);
  });
});

describe("OpenAPI document structure", () => {
  it("is OpenAPI 3.1 served relative to /v1", () => {
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers[0]!.url).toBe(BASE_PATH);
    expect(doc.info.title && doc.info.version).toBeTruthy();
  });

  it("resolves every $ref", () => {
    const refs: string[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) k === "$ref" ? refs.push(v as string) : walk(v);
      }
    };
    walk(doc);
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) expect(() => resolve({ $ref: r }), r).not.toThrow();
  });

  it("declares each path parameter once, required, with an example", () => {
    for (const { path, method, params } of operations) {
      const where = `${method} ${path}`;
      const inTemplate = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      const declared = params.filter((p) => p.in === "path");
      expect(declared.map((p) => p.name).sort(), where).toEqual(inTemplate);
      for (const p of declared) expect(p.required && p.example !== undefined, `${where} {${p.name}}`).toBe(true);
      const keys = params.map((p) => `${p.in}:${p.name}`);
      expect(new Set(keys).size, where).toBe(keys.length);
    }
  });

  it("describes every parameter and body field with a typed schema", () => {
    for (const { path, method, op, params } of operations) {
      for (const p of params) expect(Boolean(p.description && p.schema.type), `${method} ${path} ${p.name}`).toBe(true);
      const body = op.requestBody?.content["application/json"].schema as { properties: Record<string, Schema>; required: string[] } | undefined;
      for (const name of body?.required ?? []) expect(body!.properties[name], `${method} ${path} body.${name}`).toBeDefined();
    }
  });

  it("gives every operation a success answer and the shared error answers", () => {
    for (const { path, method, op } of operations) {
      const codes = Object.keys(op.responses);
      expect(codes.some((c) => /^[12]\d\d$/.test(c)), `${method} ${path}`).toBe(true);
      expect(codes, `${method} ${path}`).toEqual(expect.arrayContaining(["400", "429", "default"]));
    }
  });

  it("uses unique operationIds and only declared tags", () => {
    const ids = operations.map((o) => o.op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    const tags = new Set(doc.tags.map((t) => t.name));
    expect(operations.flatMap((o) => o.op.tags).filter((t) => !tags.has(t))).toEqual([]);
  });
});

// The catalog cannot import from the API (the dependency runs the other way), so it carries
// copies of the API's limits. Each row compares a copy with the constant the code enforces; the
// copy is read inside the test, so a missing entry fails its row instead of the whole file.
describe("documented limits match the code", () => {
  const schema = (method: string, path: string, name: string): Schema => {
    const p = CATALOG.find((e) => e.method === method && e.path === path)?.params.find((x) => x.name === name);
    if (!p) throw new Error(`No ${name} on ${method} ${path}`);
    return p.schema;
  };

  it.each([
    ["regions", () => REGION_IDS, Object.keys(REGIONS)],
    ["default region", () => DEFAULT_REGION_ID, DEFAULT_REGION],
    ["_delay cap", () => MAX_DELAY_MS, SIM_MAX_DELAY_MS],
    ["symbols", () => SYMBOLS, INSTRUMENTS.map((i) => i.symbol)],
    ["stations", () => STATION_IDS, Object.keys(STATIONS)],
    ["image presets", () => IMAGE_PRESETS, IMAGE_SIZES],
    ["user id max", () => schema("GET", "/users/{id}", "id").maximum, MAX_USERS],
    ["candle intervals", () => schema("GET", "/stocks/{sym}/candles", "interval").enum, INTERVAL_NAMES],
    ["candle cap", () => CATALOG.find((e) => e.path === "/stocks/{sym}/candles")?.description.includes(`At most ${MAX_CANDLES} candles`), true],
    ["dividend years max", () => schema("GET", "/stocks/{sym}/dividends", "years").maximum, MAX_DIVIDEND_YEARS],
    ["climate metrics", () => schema("GET", "/science/climate", "metric").enum, METRICS],
    ["experiment runs", () => [schema("GET", "/science/experiments/{id}", "runs").minimum, schema("GET", "/science/experiments/{id}", "runs").maximum], [MIN_RUNS, MAX_RUNS]],
    ["distribution types", () => schema("GET", "/science/distributions", "type").enum, DISTRIBUTION_TYPES],
    ["distribution n max", () => schema("GET", "/science/distributions", "n").maximum, MAX_SAMPLES],
    ["poisson lambda max", () => schema("GET", "/science/distributions", "lambda").maximum, MAX_LAMBDA],
    ["binomial trials max", () => schema("GET", "/science/distributions", "trials").maximum, MAX_TRIALS],
    ["trades limit max", () => schema("GET", "/trades", "limit").maximum, MAX_TRADES_PAGE],
    ["order book depth max", () => schema("GET", "/orderbook/{sym}", "depth").maximum, MAX_DEPTH],
    ["photo widths", () => schema("GET", "/image/photo/{seed}", "w").enum, PHOTO_WIDTHS],
    ["tone frequencies", () => schema("GET", "/audio/tone", "freq").enum, TONE_FREQS],
    ["tone length max", () => schema("GET", "/audio/tone", "dur").maximum, TONE_MAX_SECONDS],
    ["audio formats", () => schema("GET", "/audio/sample.{ext}", "ext").enum, Object.keys(AUDIO_EXTS)],
    ["LLM tokens max", () => schema("GET", "/stream/llm", "tokens").maximum, LLM_MAX_TOKENS],
    ["LLM tps max", () => schema("GET", "/stream/llm", "tps").maximum, LLM_MAX_TPS],
    ["GraphQL body cap", () => CATALOG.find((e) => e.method === "POST" && e.path === "/graphql")?.errors?.[413]?.includes(MAX_BODY_CHARS.toLocaleString("en-US")), true],
    ["LB algorithms", () => schema("GET", "/infra/lb", "algo").enum, ALGOS],
    ["LB nodes", () => schema("POST", "/infra/lb/nodes/{id}/down", "id").enum, NODES],
  ] as [string, () => unknown, unknown][])("%s", (_, documented, code) => {
    expect(documented()).toEqual(code);
  });
});
