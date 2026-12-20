import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppEnv } from "../env";
import { problem } from "../lib/problem";
import {
  candles, DAY, dividends, EXCHANGES, fee, findInstrument, INSTRUMENTS, INTERVAL_NAMES, isoUtc, listTrades,
  matchOrder, MAX_DEPTH, MAX_DIVIDEND_YEARS, MAX_TRADES_PAGE, orderBook, orderErrors, orderId, quote, worldFor,
  type Order, type Quote,
} from "../lib/markets";
import {
  climate, DISTRIBUTION_TYPES, experiment, MAX_LAMBDA, MAX_RUNS, MAX_SAMPLES, MAX_TRIALS, METRICS, MIN_RUNS,
  sample, STATIONS, UNITS, type Distribution,
} from "../lib/marketsScience";

/**
 * Stocks, science and trading endpoints (/stocks, /science, /orders, /trades, /orderbook).
 * This file only parses input and shapes responses; every number comes from the pure models in
 * lib/markets.ts and lib/marketsScience.ts (see there for why the data is deterministic and cheap).
 *
 * Seeds: without _seed the market endpoints share one live market on the real clock, so quotes,
 * candles and the order book agree across requests; with _seed the clock stops at a fixed anchor and
 * the same seed always returns the same body. /science/distributions is the exception: unseeded
 * calls are freshly random (they are "random samples"), and X-Mock-Seed tells you how to replay one.
 */
export const markets = new Hono<AppEnv>();

/** 400 with the first issue, naming the field so the caller knows which parameter to fix. */
function invalidQuery(c: Context, error: z.ZodError) {
  const issue = error.issues[0];
  const field = issue?.path.join(".");
  return problem(c, 400, "Invalid query", issue ? (field ? `${field}: ${issue.message}` : issue.message) : undefined);
}

const SYMBOL_LIST = INSTRUMENTS.map((i) => i.symbol).join(", ");
const unknownSymbol = (c: Context, symbol: string) =>
  problem(c, 404, "Unknown symbol", `No synthetic instrument "${symbol}". Known symbols: ${SYMBOL_LIST}.`);

/**
 * Largest request body read, in bytes. A valid order is under 200 bytes; the limit only stops a
 * client from making the Worker read and parse megabytes (bodyLimit refuses a larger Content-Length
 * without reading, and stops reading a chunked body once it passes this size).
 */
const MAX_BODY_BYTES = 16 * 1024;
const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => problem(c, 413, "Body too large", `The request body may be at most ${MAX_BODY_BYTES} bytes.`),
});

/** Query integers: coerce from the string, bound both ends, default when absent. */
const int = (min: number, max: number, dflt: number) => z.coerce.number().int().min(min).max(max).default(dflt);

/**
 * Times for from/to: a bare date (2026-12-10) or an ISO date-time with a zone. A bare date as `to`
 * means the end of that day, so to=2026-12-10 includes the 10th. Times before 1970 are refused by the
 * caller (MIN_TIME), not here, so the error can say so.
 */
function parseTime(raw: string, endOfDay: boolean): number | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const t = Date.parse(`${raw}T00:00:00Z`);
    return Number.isNaN(t) ? null : endOfDay ? t + DAY - 1 : t;
  }
  if (/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$/.test(raw)) {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

// --- stocks ---

/** A quotes request names at most this many symbols; the registry has fewer, so it only stops abuse. */
const MAX_QUOTE_SYMBOLS = 20;

const QuotesQuery = z.object({
  symbols: z.string().max(200).optional(),
  market: z.string().trim().toUpperCase().pipe(z.enum(["ALL", ...EXCHANGES])).default("ALL"),
});

/**
 * Unknown symbols do not fail the request: known ones are returned and the rest are listed in
 * meta.notFound, so a UI can render a partial table (a Docs Quick Guide case). `market` filters.
 */
markets.get("/stocks/quotes", (c) => {
  const parsed = QuotesQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const { symbols, market } = parsed.data;
  const wanted = symbols
    ? [...new Set(symbols.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))]
    : INSTRUMENTS.map((i) => i.symbol);
  if (wanted.length > MAX_QUOTE_SYMBOLS) {
    return problem(c, 400, "Invalid query", `symbols: at most ${MAX_QUOTE_SYMBOLS} symbols per request`);
  }
  const w = worldFor(c.get("sim"));
  const data: Quote[] = [];
  const notFound: string[] = [];
  for (const symbol of wanted) {
    const inst = findInstrument(symbol);
    if (!inst) notFound.push(symbol);
    else if (market === "ALL" || inst.market === market) data.push(quote(inst, w));
  }
  return c.json({ data, meta: { count: data.length, market: market === "ALL" ? "all" : market, notFound, asOf: isoUtc(w.now) } });
});

const CandlesQuery = z.object({
  interval: z.enum(INTERVAL_NAMES).default("1d"),
  from: z.string().optional(),
  to: z.string().optional(),
});

/**
 * The earliest from/to accepted: 1970-01-01. Monthly candles find month starts with Date.UTC, which
 * reads years 0 to 99 as 1900 to 1999, so from=0050-01-01 used to return 500 candles dated 1958 to
 * 1999. Nothing in the synthetic market is meant to exist before the Unix epoch anyway.
 */
const MIN_TIME = 0;
const beforeEpoch = (c: Context, field: string) => problem(c, 400, "Invalid query", `${field}: dates before 1970-01-01 are not supported`);

markets.get("/stocks/:sym/candles", (c) => {
  const inst = findInstrument(c.req.param("sym"));
  if (!inst) return unknownSymbol(c, c.req.param("sym"));
  const parsed = CandlesQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const { interval } = parsed.data;
  const w = worldFor(c.get("sim"));

  const to = parsed.data.to === undefined ? w.now : parseTime(parsed.data.to, true);
  if (to === null) return problem(c, 400, "Invalid query", "to: use a date (2026-12-10) or an ISO date-time with a zone");
  if (to < MIN_TIME) return beforeEpoch(c, "to");
  // Default window: the 30 days before `to`, as the Docs list (cut at MIN_TIME for a `to` in January 1970).
  const from = parsed.data.from === undefined ? Math.max(MIN_TIME, to - 30 * DAY) : parseTime(parsed.data.from, false);
  if (from === null) return problem(c, 400, "Invalid query", "from: use a date (2026-12-10) or an ISO date-time with a zone");
  if (from < MIN_TIME) return beforeEpoch(c, "from");
  if (from > to) return problem(c, 400, "Invalid query", "from must not be after to");

  const result = candles(inst, w, interval, from, to);
  return c.json({
    symbol: inst.symbol,
    interval,
    currency: inst.currency,
    candles: result.candles,
    meta: { count: result.candles.length, truncated: result.truncated, asOf: isoUtc(w.now) },
  });
});

const DividendsQuery = z.object({ years: int(0, MAX_DIVIDEND_YEARS, 5) });

markets.get("/stocks/:sym/dividends", (c) => {
  const inst = findInstrument(c.req.param("sym"));
  if (!inst) return unknownSymbol(c, c.req.param("sym"));
  const parsed = DividendsQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const w = worldFor(c.get("sim"));
  return c.json({ symbol: inst.symbol, currency: inst.currency, dividends: dividends(inst, w, parsed.data.years) });
});

// --- science ---

const ClimateQuery = z.object({
  station: z.string().trim().toUpperCase().default("BKK"),
  metric: z.enum(METRICS).default("temp"),
  agg: z.enum(["day", "month"]).default("day"),
});

markets.get("/science/climate", (c) => {
  const parsed = ClimateQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const { station, metric, agg } = parsed.data;
  const st = STATIONS[station];
  if (!st) return problem(c, 404, "Unknown station", `Stations: ${Object.keys(STATIONS).join(", ")}.`);
  const w = worldFor(c.get("sim"));
  return c.json({ station, name: st.name, metric, unit: UNITS[metric], agg, series: climate(station, metric, agg, w) });
});

const EXPERIMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ExperimentQuery = z.object({ runs: int(MIN_RUNS, MAX_RUNS, 10) });

/** Any well-formed id is a valid experiment: the id seeds what is measured, so exp-7 is always the same experiment. */
markets.get("/science/experiments/:id", (c) => {
  const id = c.req.param("id");
  if (!EXPERIMENT_ID.test(id)) return problem(c, 400, "Invalid id", "Experiment ids use letters, digits, dash and underscore, up to 64 characters.");
  const parsed = ExperimentQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  return c.json(experiment(id, worldFor(c.get("sim")).seed, parsed.data.runs));
});

// `n` is the sample count, so binomial takes its number of trials as `trials` instead.
const DistributionQuery = z.object({
  type: z.enum(DISTRIBUTION_TYPES).default("normal"),
  n: int(1, MAX_SAMPLES, 100),
  mu: z.coerce.number().min(-1e6).max(1e6).default(0),
  sigma: z.coerce.number().positive().max(1e6).default(1),
  rate: z.coerce.number().positive().max(1e6).default(1),
  lambda: z.coerce.number().positive().max(MAX_LAMBDA).default(4),
  trials: int(1, MAX_TRIALS, 10),
  p: z.coerce.number().min(0).max(1).default(0.5),
});

markets.get("/science/distributions", (c) => {
  const parsed = DistributionQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const q = parsed.data;
  const dist: Distribution =
    q.type === "normal" ? { type: "normal", mu: q.mu, sigma: q.sigma }
    : q.type === "exponential" ? { type: "exponential", rate: q.rate }
    : q.type === "poisson" ? { type: "poisson", lambda: q.lambda }
    : { type: "binomial", trials: q.trials, p: q.p };
  const { type, ...params } = dist;
  // The raw request seed, not the market world's: unseeded calls should differ every time.
  return c.json({ type, n: q.n, params, samples: sample(dist, q.n, c.get("sim").seed) });
});

// --- trading ---

const NewOrder = z.object({
  symbol: z.string().trim().min(1).max(12),
  side: z.enum(["buy", "sell"]),
  type: z.enum(["limit", "market"]).default("limit"),
  price: z.number().positive().max(1e6).optional(),
  qty: z.number().int().positive().max(100_000_000),
});

/**
 * Validates and answers like a real order but stores nothing (the Tech Stack doc forbids keeping
 * request bodies). The order is matched against the same synthetic book GET /orderbook shows, so a
 * limit buy under the best ask comes back "open", a market order "filled", and an order bigger than
 * the visible book "partial". A market order's price, if sent, is ignored.
 */
markets.post("/orders", limitBody, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = NewOrder.safeParse(body);
  if (!parsed.success) {
    return problem(c, 422, "Validation failed", undefined, {
      errors: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  const input = parsed.data;
  const inst = findInstrument(input.symbol);
  const errors = inst ? orderErrors(inst, input) : [{ field: "symbol", message: `unknown symbol; use one of: ${SYMBOL_LIST}` }];
  if (!inst || errors.length) return problem(c, 422, "Validation failed", undefined, { errors });

  // orderErrors guarantees a limit order has a price; the union makes that explicit for matchOrder.
  const order: Order = input.type === "limit"
    ? { type: "limit", side: input.side, qty: input.qty, price: input.price! }
    : { type: "market", side: input.side, qty: input.qty };
  const sim = c.get("sim");
  const w = worldFor(sim);
  const fill = matchOrder(order, orderBook(inst, w, MAX_DEPTH));
  return c.json({
    id: orderId(sim.seed),
    symbol: inst.symbol,
    side: order.side,
    type: order.type,
    price: order.type === "limit" ? order.price : null,
    qty: order.qty,
    status: fill.status,
    filledQty: fill.filledQty,
    avgFillPrice: fill.avgFillPrice,
    fee: fee(fill.notional),
    currency: inst.currency,
    createdAt: isoUtc(w.now),
    note: "Simulated: nothing was saved.",
  }, 201);
});

const TradesQuery = z.object({
  status: z.enum(["filled", "partial", "cancelled"]).default("filled"),
  limit: int(1, MAX_TRADES_PAGE, 20),
  cursor: z.coerce.number().int().min(0).optional(),
});

/** Newest first. links.next carries the cursor for infinite scroll; trades never shift under a cursor. */
markets.get("/trades", (c) => {
  const parsed = TradesQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const { status, limit, cursor } = parsed.data;
  const page = listTrades(worldFor(c.get("sim")), status, limit, cursor ?? null);
  const link = (at: number | null) => {
    const u = new URL(c.req.url);
    u.searchParams.set("status", status);
    u.searchParams.set("limit", String(limit));
    if (at === null) u.searchParams.delete("cursor");
    else u.searchParams.set("cursor", String(at));
    return `${u.pathname}${u.search}`;
  };
  return c.json({
    data: page.items,
    meta: { status, limit, count: page.items.length },
    links: { self: link(cursor ?? null), next: page.next === null ? null : link(page.next) },
  });
});

const BookQuery = z.object({ depth: int(1, MAX_DEPTH, 20) });

markets.get("/orderbook/:sym", (c) => {
  const inst = findInstrument(c.req.param("sym"));
  if (!inst) return unknownSymbol(c, c.req.param("sym"));
  const parsed = BookQuery.safeParse(c.req.query());
  if (!parsed.success) return invalidQuery(c, parsed.error);
  const w = worldFor(c.get("sim"));
  return c.json({ symbol: inst.symbol, currency: inst.currency, ...orderBook(inst, w, parsed.data.depth), asOf: isoUtc(w.now) });
});
