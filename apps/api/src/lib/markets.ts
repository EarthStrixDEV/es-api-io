/**
 * Synthetic stock market behind /stocks, /orders, /trades and /orderbook. Nothing here is a real price.
 *
 * Every number is a pure function of (instrument, seed, time). That buys three things:
 *   - the same _seed always gives the same data, so snapshot tests stay green;
 *   - a quote, a candle chart and an order book read at the same moment agree with each other;
 *   - any timestamp costs O(1) to price, which keeps every request far under the 10 ms CPU limit.
 *
 * Why not a plain random walk? A walk has to replay every step from its origin to reach "now":
 * a 1-minute chart one year in would replay half a million steps per request. Prices here use
 * multi-scale value noise instead: a few layers of smoothly interpolated mulberry32-style hashes,
 * where slow layers swing further than fast ones (spread ~ sqrt(period), like a walk). On a chart it
 * reads as a walk, but any instant can be priced directly.
 *
 * No Workers APIs in this file, so it runs in plain unit tests.
 */

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

// ---------------------------------------------------------------------------------------------
// World: whose random numbers a request uses, and what time it is there.
// ---------------------------------------------------------------------------------------------

export interface World {
  seed: number;
  /** Epoch ms. Nothing is generated after this instant (no future candles or trades). */
  now: number;
}

/**
 * Seeded worlds stop the clock here, so the same _seed returns the same data on any day (the Docs
 * promise quotes "won't move" with _seed). 15:00 in Bangkok on a Tuesday, so "today" already has a
 * candle, a volume and a non-zero price change.
 */
export const ANCHOR_MS = Date.UTC(2026, 11, 1, 8, 0, 0);

/**
 * Without _seed every caller shares one live market on the real clock, instead of the random
 * per-request seed the middleware picks. Otherwise a quote and the candle chart fetched a second
 * later would describe two unrelated markets.
 */
export const LIVE_SEED = 1;

export function worldFor(sim: { seeded: boolean; seed: number }, now = Date.now()): World {
  return sim.seeded ? { seed: sim.seed, now: ANCHOR_MS } : { seed: LIVE_SEED, now };
}

// ---------------------------------------------------------------------------------------------
// Hashing: stateless random numbers, so any (key, index) can be read without replaying a stream.
// ---------------------------------------------------------------------------------------------

/** FNV-1a: turns a symbol or station code into a 32-bit key. */
export function strHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Maps three integers to [0, 1) with mulberry32's output mixer (the same mixer as lib/sim.ts).
 * `a` is usually seed ^ instrument key, `b` a time bucket, `c` a salt that separates uses.
 */
export function hash01(a: number, b: number, c: number): number {
  let t = ((a ^ Math.imul(b, 0x9e3779b1) ^ Math.imul(c, 0x85ebca77)) + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const smooth = (f: number) => f * f * (3 - 2 * f);
const cents = (x: number) => Math.round(x * 100) / 100;
const hex8 = (u: number) => Math.floor(u * 2 ** 32).toString(16).padStart(8, "0");

// Timestamps are formatted by hand because Date#toISOString measured ~2.6 µs a call in Node (vs ~0.5 µs
// here), which was the single largest cost of a 1,000-candle response. Second precision is enough.
const pad2 = (n: number) => (n < 10 ? "0" : "") + n;
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
/** "2026-12-10" */
export const isoDate = (t: number) => ymd(new Date(t));
/** "2026-12-10T09:15:00Z" */
export function isoUtc(t: number): string {
  const d = new Date(t);
  return `${ymd(d)}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}Z`;
}

// ---------------------------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------------------------

export type Exchange = "SET" | "NASDAQ" | "NYSE";
export const EXCHANGES: readonly Exchange[] = ["SET", "NASDAQ", "NYSE"];

interface InstrumentSpec {
  symbol: string;
  name: string;
  market: Exchange;
  /** Reference price the synthetic path wanders around. */
  base: number;
  /** Typical daily move as a fraction (0.015 = 1.5 %). */
  vol: number;
  /** Shares traded on a typical day; also sizes order-book levels. */
  dailyVolume: number;
  /** Months (0 = January) with an XD date; empty means the stock pays no dividend. */
  xdMonths: readonly number[];
  /** Yearly dividend as a fraction of the base price. */
  divYield: number;
}

export interface Instrument extends InstrumentSpec {
  currency: "THB" | "USD";
  /** Board lot: SET trades in multiples of 100 shares, US exchanges in single shares. */
  lot: number;
  /** strHash(symbol), mixed into every hash so symbols move independently. */
  key: number;
}

// Base prices are plausible round numbers, not market data. PTT sits at 33.25 to match the Docs samples.
const SPECS: InstrumentSpec[] = [
  { symbol: "PTT", name: "PTT PCL", market: "SET", base: 33.25, vol: 0.012, dailyVolume: 40_000_000, xdMonths: [3, 7], divYield: 0.06 },
  { symbol: "CPALL", name: "CP All PCL", market: "SET", base: 58.5, vol: 0.014, dailyVolume: 25_000_000, xdMonths: [3], divYield: 0.025 },
  { symbol: "KBANK", name: "Kasikornbank PCL", market: "SET", base: 152, vol: 0.013, dailyVolume: 8_000_000, xdMonths: [3, 7], divYield: 0.05 },
  { symbol: "AOT", name: "Airports of Thailand PCL", market: "SET", base: 61.25, vol: 0.016, dailyVolume: 30_000_000, xdMonths: [11], divYield: 0.015 },
  { symbol: "ADVANC", name: "Advanced Info Service PCL", market: "SET", base: 290, vol: 0.011, dailyVolume: 5_000_000, xdMonths: [3, 7], divYield: 0.045 },
  { symbol: "SCB", name: "SCB X PCL", market: "SET", base: 118.5, vol: 0.012, dailyVolume: 9_000_000, xdMonths: [3, 7], divYield: 0.07 },
  { symbol: "AAPL", name: "Apple Inc.", market: "NASDAQ", base: 232.5, vol: 0.015, dailyVolume: 50_000_000, xdMonths: [1, 4, 7, 10], divYield: 0.0045 },
  { symbol: "MSFT", name: "Microsoft Corp.", market: "NASDAQ", base: 468, vol: 0.014, dailyVolume: 20_000_000, xdMonths: [1, 4, 7, 10], divYield: 0.007 },
  { symbol: "NVDA", name: "NVIDIA Corp.", market: "NASDAQ", base: 141.2, vol: 0.028, dailyVolume: 200_000_000, xdMonths: [2, 5, 8, 11], divYield: 0.0003 },
  { symbol: "GOOGL", name: "Alphabet Inc.", market: "NASDAQ", base: 178, vol: 0.017, dailyVolume: 25_000_000, xdMonths: [2, 5, 8, 11], divYield: 0.005 },
  { symbol: "TSLA", name: "Tesla Inc.", market: "NASDAQ", base: 352, vol: 0.03, dailyVolume: 90_000_000, xdMonths: [], divYield: 0 },
  { symbol: "KO", name: "Coca-Cola Co.", market: "NYSE", base: 70.4, vol: 0.009, dailyVolume: 14_000_000, xdMonths: [2, 5, 8, 11], divYield: 0.029 },
  { symbol: "JPM", name: "JPMorgan Chase & Co.", market: "NYSE", base: 248, vol: 0.013, dailyVolume: 9_000_000, xdMonths: [0, 3, 6, 9], divYield: 0.02 },
  { symbol: "XOM", name: "Exxon Mobil Corp.", market: "NYSE", base: 112, vol: 0.014, dailyVolume: 16_000_000, xdMonths: [1, 4, 7, 10], divYield: 0.034 },
];

export const INSTRUMENTS: readonly Instrument[] = SPECS.map((s) => ({
  ...s,
  currency: s.market === "SET" ? "THB" : "USD",
  lot: s.market === "SET" ? 100 : 1,
  key: strHash(s.symbol),
}));

const BY_SYMBOL = new Map(INSTRUMENTS.map((i) => [i.symbol, i]));

export function findInstrument(symbol: string): Instrument | undefined {
  return BY_SYMBOL.get(symbol.trim().toUpperCase());
}

// ---------------------------------------------------------------------------------------------
// Ticks: every price this API returns sits on a valid exchange price step.
// ---------------------------------------------------------------------------------------------

/** SET minimum price steps by price level (main board spread table). US exchanges quote in cents. */
const SET_TICKS: readonly (readonly [below: number, tick: number])[] = [
  [2, 0.01], [5, 0.02], [10, 0.05], [25, 0.1], [100, 0.25], [200, 0.5], [400, 1], [Infinity, 2],
];

export function tickSize(market: Exchange, price: number): number {
  if (market !== "SET") return 0.01;
  return SET_TICKS.find(([below]) => price < below)![1];
}

/** Nearest valid price. Band edges (25, 100, ...) are multiples of both neighbouring ticks, so this stays on-grid. */
export function snap(market: Exchange, price: number): number {
  const t = tickSize(market, price);
  return cents(Math.round(price / t) * t);
}

/** Highest valid price at or below `price`. The epsilon stops 33.25 / 0.25 = 132.99999 from flooring a step down. */
function floorTick(market: Exchange, price: number): number {
  const t = tickSize(market, price);
  return cents(Math.floor(price / t + 1e-9) * t);
}

export function onTick(market: Exchange, price: number): boolean {
  const steps = price / tickSize(market, price);
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}

const roundLot = (inst: Instrument, shares: number) => Math.round(shares / inst.lot) * inst.lot;

// ---------------------------------------------------------------------------------------------
// Price model
// ---------------------------------------------------------------------------------------------

/**
 * Layers of the price path, from 180 days down to 10 minutes. Weight ~ sqrt(period in days) because a
 * random walk's spread grows with the square root of time; with vol = daily move, the 2-day layer
 * moves about one daily vol per day.
 */
const LAYERS = [180, 40, 9, 2, 1 / 2, 1 / 8, 1 / 32, 1 / 144].map((days) => ({ ms: days * DAY, weight: Math.sqrt(days) }));

/** The smooth "true" price at time t, before ticks and bid/ask bounce. */
function fairPrice(inst: Instrument, seed: number, t: number): number {
  const key = seed ^ inst.key;
  let x = 0;
  for (let layer = 0; layer < LAYERS.length; layer++) {
    const { ms, weight } = LAYERS[layer]!;
    const u = t / ms;
    const i = Math.floor(u);
    const a = hash01(key, i, layer);
    const b = hash01(key, i + 1, layer);
    x += weight * (2 * (a + (b - a) * smooth(u - i)) - 1);
  }
  return inst.base * Math.exp(inst.vol * x);
}

/** Last trades bounce between bid and ask; the bounce redraws every 5 s so a polling UI sees ticks move. */
const BOUNCE_MS = 5_000;

/**
 * Last traded price at time t: the best bid or the best ask of the order book at that instant, by a
 * coin flip per 5 s bucket. A fair coin (rather than "whichever side the fair price is nearer") means
 * each 5 s poll has a ~50 % chance to show a new price, as the Docs promise; measured with the
 * nearer-side rule, PTT sat unchanged for 30 s of polling.
 */
export function lastPrice(inst: Instrument, seed: number, t: number): number {
  const bid = floorTick(inst.market, fairPrice(inst, seed, t));
  const atAsk = hash01(seed ^ inst.key, Math.floor(t / BOUNCE_MS), 99) < 0.5;
  return atAsk ? cents(bid + tickSize(inst.market, bid)) : bid;
}

// ---------------------------------------------------------------------------------------------
// Calendar helpers (UTC). Exchanges are closed Saturday and Sunday, which is all the calendar models.
// ---------------------------------------------------------------------------------------------

/** 0 = Sunday. 1970-01-01 was a Thursday (4). */
const weekday = (t: number) => (((Math.floor(t / DAY) + 4) % 7) + 7) % 7;
const isWeekend = (t: number) => weekday(t) === 0 || weekday(t) === 6;
const dayStart = (t: number) => Math.floor(t / DAY) * DAY;

/** Midnight of the Saturday that starts the weekend containing t. */
const weekendStart = (t: number) => dayStart(t) - (weekday(t) === 0 ? DAY : 0);

/** Moves a date off a weekend to the following Monday, like an XD or payment date would. */
function weekdayOnOrAfter(t: number): number {
  const d = weekday(t);
  return d === 6 ? t + 2 * DAY : d === 0 ? t + DAY : t;
}

// ---------------------------------------------------------------------------------------------
// Candles
// ---------------------------------------------------------------------------------------------

export type IntervalName = "1m" | "5m" | "1h" | "1d" | "1w" | "1M";
export const INTERVAL_NAMES: readonly IntervalName[] = ["1m", "5m", "1h", "1d", "1w", "1M"];

interface Interval {
  /** Start of the bucket containing t. */
  start(t: number): number;
  /** Start of the following bucket. */
  next(start: number): number;
  /** Trading days per bucket, to scale volume and wick length. */
  days: number;
  /** Daily and longer buckets print as YYYY-MM-DD; intraday ones as full ISO times. */
  dateOnly: boolean;
  /** Intraday and daily buckets that start on a weekend are skipped, so charts show the weekend gap. */
  weekdaysOnly: boolean;
  /** Separates hash streams, so a 1d and a 1m candle starting at the same instant get different wicks. */
  salt: number;
}

const fixed = (ms: number, salt: number): Interval => ({
  start: (t) => Math.floor(t / ms) * ms,
  next: (s) => s + ms,
  days: ms / DAY,
  dateOnly: ms >= DAY,
  weekdaysOnly: true,
  salt,
});

const monthStart = (t: number, add: number) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1);
};

export const INTERVALS: Record<IntervalName, Interval> = {
  "1m": fixed(MIN, 200),
  "5m": fixed(5 * MIN, 210),
  "1h": fixed(HOUR, 220),
  "1d": fixed(DAY, 230),
  // Weeks start on Monday: 1970-01-05, four days after the epoch, was a Monday.
  "1w": { start: (t) => Math.floor((t - 4 * DAY) / WEEK) * WEEK + 4 * DAY, next: (s) => s + WEEK, days: 5, dateOnly: true, weekdaysOnly: false, salt: 240 },
  "1M": { start: (t) => monthStart(t, 0), next: (s) => monthStart(s, 1), days: 21, dateOnly: true, weekdaysOnly: false, salt: 250 },
};

export interface Candle { t: string; o: number; h: number; l: number; c: number; v: number }

/**
 * Most candles per response. A candle costs ~2 µs (two prices at ~0.4 µs, its timestamp, its JSON),
 * measured in Node: 1,000 candles took ~4 ms warm before the timestamp fix, too close to the 10 ms
 * limit once a cold start is added. 500 keeps the worst request (interval=1m) near 1 ms warm and is
 * still plenty of data for a chart test. Older candles past the cap are dropped and `truncated` is set.
 */
export const MAX_CANDLES = 500;

function candleAt(inst: Instrument, seed: number, iv: Interval, start: number, now: number): Candle {
  const full = iv.next(start);
  const end = Math.min(full, now);
  const o = lastPrice(inst, seed, start);
  const c = lastPrice(inst, seed, end);
  const key = seed ^ inst.key;
  const bucket = Math.floor(start / MIN);
  // Wicks reach past the body by up to ~0.6 of the move expected over the bucket.
  const reach = o * inst.vol * Math.sqrt(iv.days) * 0.6;
  const minTick = tickSize(inst.market, 0);
  const h = Math.max(o, c, snap(inst.market, Math.max(o, c) + reach * hash01(key, bucket, iv.salt)));
  const l = Math.min(o, c, Math.max(minTick, snap(inst.market, Math.min(o, c) - reach * hash01(key, bucket, iv.salt + 1))));
  // A bucket still in progress (the one holding "now") has only traded its elapsed share of volume.
  const elapsed = (end - start) / (full - start);
  const v = roundLot(inst, inst.dailyVolume * iv.days * (0.6 + 0.8 * hash01(key, bucket, iv.salt + 2)) * elapsed);
  return { t: iv.dateOnly ? isoDate(start) : isoUtc(start), o, h, l, c, v };
}

/**
 * Candles for every bucket from the one containing `from` to the one containing min(to, now),
 * oldest first. Walks backwards from the end so that, past MAX_CANDLES, the most recent candles
 * are the ones kept (what a chart shows first) and `truncated` says older ones were dropped.
 */
export function candles(
  inst: Instrument, w: World, name: IntervalName, from: number, to: number, max = MAX_CANDLES,
): { candles: Candle[]; truncated: boolean } {
  const iv = INTERVALS[name];
  const first = iv.start(from);
  const out: Candle[] = [];
  let truncated = false;
  let start = iv.start(Math.min(to, w.now));
  while (start >= first) {
    if (iv.weekdaysOnly && isWeekend(start)) {
      // Jump straight to Friday's last bucket instead of stepping through 2,880 weekend minutes.
      start = iv.start(weekendStart(start) - 1);
      continue;
    }
    if (out.length === max) {
      truncated = true;
      break;
    }
    out.push(candleAt(inst, w.seed, iv, start, w.now));
    start = iv.start(start - 1);
  }
  return { candles: out.reverse(), truncated };
}

// ---------------------------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------------------------

export interface Quote {
  symbol: string;
  name: string;
  market: Exchange;
  currency: "THB" | "USD";
  price: number;
  change: number;
  changePct: number;
  prevClose: number;
  volume: number;
  time: string;
}

/**
 * Quotes keep moving on weekends (the Docs tell people to poll every 5 s and watch prices move, and
 * that must work on a Saturday too). The previous close is the close of the last weekday's daily
 * candle, so on a Monday the change is measured against Friday, as a chart would show.
 */
export function quote(inst: Instrument, w: World): Quote {
  const today = dayStart(w.now);
  let prevDay = today - DAY;
  while (isWeekend(prevDay)) prevDay -= DAY;
  const price = lastPrice(inst, w.seed, w.now);
  const prevClose = lastPrice(inst, w.seed, prevDay + DAY);
  const change = cents(price - prevClose);
  const volume = candleAt(inst, w.seed, INTERVALS["1d"], today, w.now).v;
  return {
    symbol: inst.symbol, name: inst.name, market: inst.market, currency: inst.currency,
    price, change, changePct: cents((change / prevClose) * 100), prevClose, volume, time: isoUtc(w.now),
  };
}

// ---------------------------------------------------------------------------------------------
// Dividends
// ---------------------------------------------------------------------------------------------

export interface Dividend { xd: string; paid: string; amount: number }

/** Ten years of quarterly payers is 40 rows, inside the 50-item cap per request. */
export const MAX_DIVIDEND_YEARS = 10;

/** Dividends with an XD date in the last `years` years, newest first. years = 0 gives the empty list. */
export function dividends(inst: Instrument, w: World, years: number): Dividend[] {
  const out: Dividend[] = [];
  if (years === 0 || inst.xdMonths.length === 0) return out;
  const since = w.now - years * 365.25 * DAY;
  const key = w.seed ^ inst.key;
  const thisYear = new Date(w.now).getUTCFullYear();
  const perPayment = (inst.base * inst.divYield) / inst.xdMonths.length;
  for (let y = thisYear; y >= thisYear - years; y--) {
    for (let m = inst.xdMonths.length - 1; m >= 0; m--) {
      const xd = weekdayOnOrAfter(Date.UTC(y, inst.xdMonths[m]!, 5 + Math.floor(hash01(key, y, 500 + m) * 20)));
      if (xd > w.now || xd <= since) continue;
      const paid = weekdayOnOrAfter(xd + (14 + Math.floor(hash01(key, y, 510 + m) * 10)) * DAY);
      // Payouts grow ~3 % a year, so older ones are a little smaller; +-15 % noise per payment.
      const growth = 1 - 0.03 * (thisYear - y);
      const amount = Math.max(0.01, cents(perPayment * growth * (0.85 + 0.3 * hash01(key, y, 520 + m))));
      out.push({ xd: isoDate(xd), paid: isoDate(paid), amount });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Order book and matching
// ---------------------------------------------------------------------------------------------

export type Level = [price: number, qty: number];
export interface Book { bids: Level[]; asks: Level[] }

/** 25 levels a side keeps a full book at 50 rows, the per-request item cap. */
export const MAX_DEPTH = 25;

/**
 * Book around the fair price: best bid is the tick at or below it, best ask one tick above, and
 * each further level steps one tick (SET steps change size at band edges, e.g. 25.00 -> 24.90).
 * Sizes grow away from the touch and reshuffle every 5 s, like a live book; frozen under _seed.
 */
export function orderBook(inst: Instrument, w: World, depth: number): Book {
  const fair = fairPrice(inst, w.seed, w.now);
  const key = w.seed ^ inst.key ^ Math.floor(w.now / BOUNCE_MS);
  const unit = inst.dailyVolume / 2000;
  const size = (level: number, salt: number) =>
    Math.max(inst.lot, roundLot(inst, unit * (1 + 0.1 * level) * (0.3 + 1.4 * hash01(key, level, salt))));
  const bids: Level[] = [];
  const asks: Level[] = [];
  let bid = floorTick(inst.market, fair);
  let ask = cents(bid + tickSize(inst.market, bid));
  for (let i = 0; i < depth; i++) {
    if (bid > 0) bids.push([bid, size(i, 600)]);
    asks.push([ask, size(i, 601)]);
    bid = cents(bid - tickSize(inst.market, bid - 1e-9));
    ask = cents(ask + tickSize(inst.market, ask));
  }
  return { bids, asks };
}

export type Side = "buy" | "sell";
export type OrderStatus = "open" | "partial" | "filled";
export type Order =
  | { type: "market"; side: Side; qty: number }
  | { type: "limit"; side: Side; qty: number; price: number };

export interface Fill { status: OrderStatus; filledQty: number; avgFillPrice: number | null; notional: number }

/**
 * Fills an order against the book: a buy takes asks from the lowest up, a sell takes bids from the
 * highest down, stopping at the limit price. Whatever the book cannot fill stays unfilled, so a
 * resting limit order is "open", a big one "partial", and a marketable one "filled".
 */
export function matchOrder(order: Order, book: Book): Fill {
  const levels = order.side === "buy" ? book.asks : book.bids;
  let left = order.qty;
  let notional = 0;
  for (const [price, qty] of levels) {
    if (left === 0) break;
    if (order.type === "limit" && (order.side === "buy" ? price > order.price : price < order.price)) break;
    const take = Math.min(left, qty);
    left -= take;
    notional += take * price;
  }
  const filledQty = order.qty - left;
  return {
    status: filledQty === 0 ? "open" : left === 0 ? "filled" : "partial",
    filledQty,
    avgFillPrice: filledQty ? Math.round((notional / filledQty) * 10_000) / 10_000 : null,
    notional,
  };
}

/** Broker commission. 0.16 % reproduces the Docs sample: 100 x 33.25 -> fee 5.32. */
export const FEE_RATE = 0.0016;
export const fee = (notional: number) => cents(notional * FEE_RATE);

export interface FieldError { field: string; message: string }

/** Exchange rules a real broker would reject an order for. Shape and types are already checked by the route. */
export function orderErrors(inst: Instrument, order: { type: "limit" | "market"; qty: number; price?: number }): FieldError[] {
  const errors: FieldError[] = [];
  if (order.qty % inst.lot !== 0) {
    errors.push({ field: "qty", message: `qty must be a multiple of the ${inst.market} board lot (${inst.lot})` });
  }
  if (order.type === "limit") {
    if (order.price === undefined) errors.push({ field: "price", message: "price is required for limit orders" });
    else if (!onTick(inst.market, order.price)) {
      errors.push({ field: "price", message: `price must be a multiple of ${tickSize(inst.market, order.price)} at this price level` });
    }
  }
  return errors;
}

/** Order ids look random but come from the request seed, so a seeded POST returns the same id every time. */
export const orderId = (seed: number, n = 0) => `ord_${hex8(hash01(seed, n, 800))}`;

// ---------------------------------------------------------------------------------------------
// Trades: one account's fill history, one trade every ~10 minutes since TRADE_EPOCH.
// ---------------------------------------------------------------------------------------------

export const TRADE_EPOCH = Date.UTC(2026, 0, 1);
const TRADE_EVERY = 10 * MIN;
/** The trades endpoint returns at most 50 rows, the per-request item cap. */
export const MAX_TRADES_PAGE = 50;
/** Bounds the filter scan; at 15 % "partial" trades a full page needs ~330 checks on average. */
const MAX_SCAN = 2000;

export type TradeStatus = "filled" | "partial" | "cancelled";

export interface Trade {
  id: string;
  orderId: string;
  symbol: string;
  side: Side;
  price: number;
  qty: number;
  fee: number;
  currency: "THB" | "USD";
  status: TradeStatus;
  time: string;
}

// Trade #seq is fixed forever: its time is seq x 10 min after the epoch plus under 5 min of jitter,
// so times stay in order and a cursor (the next seq) keeps pointing at the same trades as new ones arrive.
const tradeTime = (seed: number, seq: number) => TRADE_EPOCH + seq * TRADE_EVERY + Math.floor(hash01(seed, seq, 701) * (TRADE_EVERY / 2));
const tradeStatus = (seed: number, seq: number): TradeStatus => (hash01(seed, seq, 700) < 0.85 ? "filled" : "partial");

export function tradeAt(seed: number, seq: number): Trade {
  const time = tradeTime(seed, seq);
  const inst = INSTRUMENTS[Math.floor(hash01(seed, seq, 702) * INSTRUMENTS.length)]!;
  const price = lastPrice(inst, seed, time);
  const qty = inst.lot * (1 + Math.floor(hash01(seed, seq, 703) * 50));
  return {
    id: `tr_${seq}`,
    orderId: `ord_${hex8(hash01(seed, seq, 704))}`,
    symbol: inst.symbol,
    side: hash01(seed, seq, 705) < 0.5 ? "buy" : "sell",
    price,
    qty,
    fee: fee(price * qty),
    currency: inst.currency,
    status: tradeStatus(seed, seq),
    time: isoUtc(time),
  };
}

/**
 * Newest-first page of trades with the given status, starting at trade #cursor (default: the newest
 * one at w.now). `next` is the cursor for the following page, or null at the start of the history.
 */
export function listTrades(
  w: World, status: TradeStatus, limit: number, cursor: number | null,
): { items: Trade[]; next: number | null } {
  let newest = Math.floor((w.now - TRADE_EPOCH) / TRADE_EVERY);
  if (newest >= 0 && tradeTime(w.seed, newest) > w.now) newest--;
  // A trade is an execution. An order cancelled before any fill never executed, so it left no trade:
  // the "cancelled" filter is the empty state the Docs Quick Guide asks people to test.
  if (status === "cancelled" || newest < 0) return { items: [], next: null };
  const items: Trade[] = [];
  let seq = Math.min(cursor ?? newest, newest);
  for (let scanned = 0; seq >= 0 && items.length < limit && scanned < MAX_SCAN; seq--, scanned++) {
    if (tradeStatus(w.seed, seq) === status) items.push(tradeAt(w.seed, seq));
  }
  return { items, next: seq >= 0 ? seq : null };
}
