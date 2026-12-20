import { describe, expect, it } from "vitest";
import { BASE_PATH, CATALOG } from "@esapi/catalog";
import { makeUser, listUsers, MAX_USERS } from "../src/lib/fake";
import { parseRange } from "../src/lib/range";
import { MAX_DELAY_MS, mulberry32, parseSimParams, REGIONS, SimParamError, totalWaitMs } from "../src/lib/sim";

const q = (o: Record<string, string>) => (n: string) => o[n];

describe("parseSimParams", () => {
  it("defaults to no delay, no error, Bangkok", () => {
    expect(parseSimParams(q({}))).toEqual({ delayMs: 0, errorStatus: null, errorRate: 1, region: "ap-southeast-7", seed: null });
  });
  it("reads query and falls back to X-Mock-* headers", () => {
    expect(parseSimParams(q({ _delay: "250", "x-mock-region": "eu-west-1", _seed: "42" }))).toMatchObject({
      delayMs: 250, region: "eu-west-1", seed: 42,
    });
  });
  it("parses _error with and without a rate", () => {
    expect(parseSimParams(q({ _error: "503" }))).toMatchObject({ errorStatus: 503, errorRate: 1 });
    expect(parseSimParams(q({ _error: "429:0.25" }))).toMatchObject({ errorStatus: 429, errorRate: 0.25 });
  });
  it.each([
    [{ _delay: String(MAX_DELAY_MS + 1) }],
    [{ _delay: "-5" }],
    [{ _delay: "1.5" }],
    [{ _error: "200" }],
    [{ _error: "503:2" }],
    [{ _region: "mars-1" }],
    [{ _seed: "abc" }],
  ])("rejects %o", (input) => {
    expect(() => parseSimParams(q(input))).toThrow(SimParamError);
  });
  it("adds round-trip region latency to the wait", () => {
    const p = parseSimParams(q({ _delay: "100", _region: "us-east-1" }));
    expect(totalWaitMs(p)).toBe(100 + 2 * REGIONS["us-east-1"]!.latencyMs);
  });
});

describe("mulberry32", () => {
  it("is deterministic per seed", () => {
    const a = mulberry32(7), b = mulberry32(7), c = mulberry32(8);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(c()).not.toBe(sa[0]);
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
  });
});

describe("fake users", () => {
  it("same id and seed give the same user", () => {
    expect(makeUser(3, 42)).toEqual(makeUser(3, 42));
    expect(makeUser(3, 42)).not.toEqual(makeUser(3, 43));
  });
  it("pages stay inside 1..MAX_USERS", () => {
    expect(listUsers(1, 10).map((u) => u.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(listUsers(MAX_USERS / 100, 100).at(-1)!.id).toBe(MAX_USERS);
    expect(listUsers(MAX_USERS / 100 + 1, 100)).toEqual([]);
  });
});

describe("catalog", () => {
  it("matches the Docs design: 5 categories, 16 subcategories, unique method+path", () => {
    expect(new Set(CATALOG.map((e) => e.category)).size).toBe(5);
    expect(new Set(CATALOG.map((e) => `${e.category}/${e.sub}`)).size).toBe(16);
    const keys = CATALOG.map((e) => `${e.method} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(BASE_PATH).toBe("/v1");
  });
});

describe("parseRange", () => {
  it("handles start-end, open end and suffix ranges", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=900-", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=0-5000", 1000)).toEqual({ start: 0, end: 999 }); // end clamps to size
  });
  it("answers 416 past the end, ignores what it cannot serve", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-1,5-9", 1000)).toBeNull(); // multi-range → whole file
    expect(parseRange("items=0-1", 1000)).toBeNull();
    expect(parseRange(undefined, 1000)).toBeNull();
  });
});
