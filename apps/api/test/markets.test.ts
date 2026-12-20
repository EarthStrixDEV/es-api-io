import { describe, expect, it } from "vitest";
import {
  ANCHOR_MS, candles, DAY, dividends, findInstrument, LIVE_SEED, listTrades, matchOrder, MAX_CANDLES,
  orderBook, orderErrors, quote, tickSize, worldFor, type World,
} from "../src/lib/markets";
import { climate, experiment, sample, summarize, tCritical95 } from "../src/lib/marketsScience";

const PTT = findInstrument("ptt")!;
const AAPL = findInstrument("AAPL")!;
// Sunday 20 Dec 2026, 07:00 UTC: exercises the weekend paths.
const sunday: World = { seed: 42, now: Date.UTC(2026, 11, 20, 7) };
const weekday = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();

describe("worlds and determinism", () => {
  it("stops the clock under _seed and shares one live market without it", () => {
    expect(worldFor({ seeded: true, seed: 7 }, 123)).toEqual({ seed: 7, now: ANCHOR_MS });
    expect(worldFor({ seeded: false, seed: 999 }, 123)).toEqual({ seed: LIVE_SEED, now: 123 });
  });
  it("gives the same quote for the same seed and a different one for another seed", () => {
    expect(quote(PTT, sunday)).toEqual(quote(PTT, { ...sunday }));
    expect(quote(PTT, sunday).price).not.toBe(quote(PTT, { ...sunday, seed: 43 }).price);
  });
  it("moves live prices when polled every 5 s, even on a coarse SET tick", () => {
    const polls = Array.from({ length: 12 }, (_, i) => quote(PTT, { seed: LIVE_SEED, now: sunday.now + i * 5_000 }).price);
    const changes = polls.filter((p, i) => i > 0 && p !== polls[i - 1]).length;
    expect(changes).toBeGreaterThanOrEqual(3);
  });
});

describe("ticks and the order book", () => {
  it("uses the SET spread table and cents in the US", () => {
    expect(tickSize("SET", 33.25)).toBe(0.25);
    expect(tickSize("SET", 24.9)).toBe(0.1);
    expect(tickSize("SET", 25)).toBe(0.25);
    expect(tickSize("NASDAQ", 232.5)).toBe(0.01);
  });
  it("builds a one-tick spread with sorted sides, and the last price is the bid or the ask", () => {
    const book = orderBook(PTT, sunday, 25);
    expect(book.bids).toHaveLength(25);
    expect(book.asks).toHaveLength(25);
    const [bid] = book.bids[0]!;
    const [ask] = book.asks[0]!;
    expect(ask - bid).toBeCloseTo(tickSize("SET", bid), 9);
    for (let i = 1; i < 25; i++) {
      expect(book.bids[i]![0]).toBeLessThan(book.bids[i - 1]![0]);
      expect(book.asks[i]![0]).toBeGreaterThan(book.asks[i - 1]![0]);
    }
    for (const [, qty] of [...book.bids, ...book.asks]) expect(qty % 100).toBe(0);
    expect([bid, ask]).toContain(quote(PTT, sunday).price);
  });
});

describe("matchOrder", () => {
  const book = orderBook(PTT, sunday, 25);
  const bestAsk = book.asks[0]![0];
  const askLiquidity = book.asks.reduce((s, [, q]) => s + q, 0);
  it("rests a limit buy below the best ask", () => {
    expect(matchOrder({ type: "limit", side: "buy", qty: 100, price: book.bids[0]![0] }, book)).toMatchObject({ status: "open", filledQty: 0, avgFillPrice: null });
  });
  it("fills a small market buy at the best ask", () => {
    expect(matchOrder({ type: "market", side: "buy", qty: 100 }, book)).toMatchObject({ status: "filled", filledQty: 100, avgFillPrice: bestAsk });
  });
  it("partially fills an order bigger than the whole book", () => {
    expect(matchOrder({ type: "market", side: "buy", qty: askLiquidity + 100 }, book)).toMatchObject({ status: "partial", filledQty: askLiquidity });
  });
  it("stops a marketable limit order at its price", () => {
    const limit = book.asks[2]![0];
    const reachable = book.asks.slice(0, 3).reduce((s, [, q]) => s + q, 0);
    expect(matchOrder({ type: "limit", side: "buy", qty: askLiquidity, price: limit }, book).filledQty).toBe(reachable);
  });
});

describe("orderErrors", () => {
  it("rejects odd lots, off-tick prices and limit orders without a price", () => {
    expect(orderErrors(PTT, { type: "limit", qty: 150, price: 33.1 }).map((e) => e.field)).toEqual(["qty", "price"]);
    expect(orderErrors(PTT, { type: "limit", qty: 100 }).map((e) => e.field)).toEqual(["price"]);
    expect(orderErrors(AAPL, { type: "limit", qty: 7, price: 232.51 })).toEqual([]);
    expect(orderErrors(PTT, { type: "market", qty: 100 })).toEqual([]);
  });
});

describe("candles", () => {
  it("skips weekends, keeps wicks around the body and ends at the current price", () => {
    const { candles: list, truncated } = candles(PTT, sunday, "1d", Date.UTC(2026, 10, 30), sunday.now);
    expect(truncated).toBe(false);
    expect(list.map((c) => c.t)).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11",
      "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18",
    ]);
    for (const c of list) {
      expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c));
      expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c));
    }
    const monday = { ...sunday, now: Date.UTC(2026, 11, 21, 7) };
    const live = candles(PTT, monday, "1d", monday.now - 3 * DAY, monday.now).candles.at(-1)!;
    expect(live.c).toBe(quote(PTT, monday).price);
    // Monday's change is measured from Friday's close, not from the weekend.
    expect(quote(PTT, monday).prevClose).toBe(list.at(-1)!.c);
  });
  it("caps a 1-minute request at the most recent candles and says so", () => {
    const { candles: list, truncated } = candles(PTT, sunday, "1m", sunday.now - 30 * DAY, sunday.now);
    expect(list).toHaveLength(MAX_CANDLES);
    expect(truncated).toBe(true);
    expect(list.at(-1)!.t).toBe("2026-12-18T23:59:00Z"); // Friday's last minute; the weekend has none
    expect(list.every((c) => ![0, 6].includes(weekday(c.t)))).toBe(true);
  });
});

describe("dividends", () => {
  it("returns nothing for years=0 or a stock that pays none", () => {
    expect(dividends(PTT, sunday, 0)).toEqual([]);
    expect(dividends(findInstrument("TSLA")!, sunday, 5)).toEqual([]);
  });
  it("lists two payments a year for PTT, newest first, all in the past and paid after XD", () => {
    const list = dividends(PTT, sunday, 5);
    expect(list.length).toBeGreaterThanOrEqual(9);
    expect(list.length).toBeLessThanOrEqual(10);
    for (const d of list) {
      expect(Date.parse(d.xd)).toBeLessThanOrEqual(sunday.now);
      expect(d.paid > d.xd).toBe(true);
      expect([0, 6]).not.toContain(weekday(d.xd));
    }
    expect([...list].sort((a, b) => (a.xd < b.xd ? 1 : -1))).toEqual(list);
  });
});

describe("listTrades", () => {
  it("returns the empty state for cancelled trades", () => {
    expect(listTrades(sunday, "cancelled", 20, null)).toEqual({ items: [], next: null });
  });
  it("pages newest first by cursor with no gaps or overlaps, and keeps trades fixed as time passes", () => {
    const first = listTrades(sunday, "filled", 20, null);
    expect(first.items).toHaveLength(20);
    expect(first.items.every((t) => t.status === "filled")).toBe(true);
    const second = listTrades(sunday, "filled", 20, first.next);
    const ids = [...first.items, ...second.items].map((t) => Number(t.id.slice(3)));
    expect(new Set(ids).size).toBe(40);
    expect([...ids].sort((a, b) => b - a)).toEqual(ids);
    const later = listTrades({ ...sunday, now: sunday.now + DAY }, "filled", 20, first.next);
    expect(later.items).toEqual(second.items);
  });
  it("charges 0.16 % fees", () => {
    for (const t of listTrades(sunday, "partial", 10, null).items) expect(t.fee).toBeCloseTo(t.price * t.qty * 0.0016, 2);
  });
});

describe("science", () => {
  it("uses Student t critical values", () => {
    expect(tCritical95(2)).toBe(4.303);
    expect(tCritical95(9)).toBe(2.262);
    expect(tCritical95(60)).toBeCloseTo(2.0003, 3);
    expect(tCritical95(1e6)).toBeCloseTo(1.96, 3);
  });
  it("summarizes the Docs sample values", () => {
    expect(summarize([4.1, 3.9, 4.4], 2)).toEqual({ mean: 4.13, std: 0.25, ci95: [3.51, 4.76] });
  });
  it("keeps earlier runs when more are requested, so the CI narrows", () => {
    const ten = experiment("exp-7", 1, 10);
    const hundred = experiment("exp-7", 1, 100);
    expect(hundred.values.slice(0, 10)).toEqual(ten.values);
    expect(hundred.unit).toBe(ten.unit);
    expect(hundred.ci95[1] - hundred.ci95[0]).toBeLessThan(ten.ci95[1] - ten.ci95[0]);
  });
  it("samples each distribution within its support and repeats per seed", () => {
    const normal = sample({ type: "normal", mu: 5, sigma: 2 }, 2000, 7);
    expect(normal).toHaveLength(2000);
    expect(Math.abs(normal.reduce((s, x) => s + x, 0) / 2000 - 5)).toBeLessThan(0.15);
    expect(sample({ type: "normal", mu: 5, sigma: 2 }, 2000, 7)).toEqual(normal);
    expect(sample({ type: "poisson", lambda: 4 }, 500, 1).every((k) => Number.isInteger(k) && k >= 0)).toBe(true);
    expect(sample({ type: "binomial", trials: 10, p: 0.3 }, 500, 1).every((k) => k >= 0 && k <= 10)).toBe(true);
    expect(sample({ type: "binomial", trials: 10, p: 1 }, 5, 1)).toEqual([10, 10, 10, 10, 10]);
    expect(sample({ type: "exponential", rate: 2 }, 500, 1).every((x) => x >= 0)).toBe(true);
  });
  it("returns 30 complete days or 12 complete months of climate", () => {
    const days = climate("BKK", "temp", "day", sunday);
    expect(days).toHaveLength(30);
    expect(days.at(-1)!.t).toBe("2026-12-19");
    const months = climate("BKK", "humidity", "month", sunday);
    expect(months.map((p) => p.t)).toEqual([
      "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
      "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
    ]);
    expect(months.every((p) => p.value >= 0 && p.value <= 100)).toBe(true);
  });
});
