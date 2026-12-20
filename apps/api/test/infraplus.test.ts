import { describe, expect, it } from "vitest";
import {
  cdnLookup,
  CDN_TTL_SEC,
  EQUAL_WEIGHTS,
  failoverPlan,
  HOME_REGION,
  invalidationReport,
  invalidationTarget,
  jitterMs,
  latencyHops,
  lbPick,
  newLbState,
  NODE_DOWN_MS,
  parseWeights,
  rttMs,
  secondaryOf,
  takeNodeDown,
  totalMs,
  type Algo,
  type CdnCopy,
  type LbState,
} from "../src/lib/infra";
import { DEFAULT_REGION, parseSimParams, REGIONS, totalWaitMs } from "../src/lib/sim";

// The website's latency table (apps/web/content/shared.ts `regions`), round trips from Bangkok.
// The API must wait exactly these numbers, so the site and the API agree.
const SITE_RTT: Record<string, number> = {
  "ap-southeast-7": 4,
  "ap-southeast-1": 28,
  "ap-northeast-1": 72,
  "ap-south-1": 96,
  "eu-central-1": 178,
  "eu-west-1": 192,
  "us-west-2": 186,
  "us-east-1": 228,
  "sa-east-1": 318,
};

describe("regions", () => {
  it("defaults to Bangkok and waits the site's round trip for every region on the site", () => {
    expect(DEFAULT_REGION).toBe("ap-southeast-7");
    for (const [region, ms] of Object.entries(SITE_RTT)) {
      expect(totalWaitMs(parseSimParams((n) => (n === "_region" ? region : undefined)))).toBe(ms);
      expect(rttMs(HOME_REGION, region)).toBe(ms);
    }
  });

  it("has a symmetric round trip for every pair of regions", () => {
    const all = Object.keys(REGIONS);
    for (const a of all) {
      for (const b of all) {
        expect(rttMs(a, b)).toBeGreaterThan(0);
        expect(rttMs(a, b)).toBe(rttMs(b, a));
      }
    }
  });
});

describe("latency", () => {
  it("matches the catalog example: ap-southeast-7 to us-east-1 is region;dur=228", () => {
    expect(latencyHops("ap-southeast-7", "us-east-1", 1)[0]).toMatchObject({ name: "region", ms: 228 });
  });

  it("keeps jitter within 10% and repeats it for the same seed", () => {
    for (let seed = 0; seed < 50; seed++) {
      const j = jitterMs(228, seed);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThanOrEqual(23);
      expect(jitterMs(228, seed)).toBe(j);
    }
  });
});

describe("failover", () => {
  it("matches the catalog example: eu-west-1 fails over to eu-central-1", () => {
    expect(failoverPlan(HOME_REGION, "eu-west-1", true).servedBy).toBe("eu-central-1");
    expect(failoverPlan(HOME_REGION, "eu-west-1", false).servedBy).toBe("eu-west-1");
  });

  it("is slower after failover, even when the secondary is the nearer region", () => {
    // From Bangkok, Frankfurt (178) is nearer than Ireland (192); the refused attempt still costs a round trip.
    const before = totalMs(failoverPlan(HOME_REGION, "eu-west-1", false).hops);
    const after = totalMs(failoverPlan(HOME_REGION, "eu-west-1", true).hops);
    expect(before).toBe(192);
    expect(after).toBe(192 + 178);
  });

  it("gives every region a secondary other than itself", () => {
    for (const r of Object.keys(REGIONS)) expect(secondaryOf(r)).not.toBe(r);
  });
});

describe("load balancer", () => {
  const run = (algo: Algo, n: number, opts: { weights?: number[]; ip?: number; state?: LbState; now?: number } = {}) => {
    let state = opts.state ?? newLbState();
    const picks: (string | null)[] = [];
    for (let i = 0; i < n; i++) {
      // Connections close after 1 ms and requests arrive 10 ms apart, so none overlap.
      const r = lbPick(state, algo, opts.weights ?? EQUAL_WEIGHTS, opts.ip ?? 7, 1, (opts.now ?? 1_000) + i * 10);
      state = r.state;
      picks.push(r.outcome.backend);
    }
    return { picks, state };
  };

  it("round-robin starts at node-a and cycles", () => {
    expect(run("round-robin", 4).picks).toEqual(["node-a", "node-b", "node-c", "node-a"]);
  });

  it("weighted follows nginx's smooth sequence (5,1,1 gives a a b a c a a)", () => {
    expect(run("weighted", 7, { weights: [5, 1, 1] }).picks).toEqual(["node-a", "node-a", "node-b", "node-a", "node-c", "node-a", "node-a"]);
    const counts = run("weighted", 9, { weights: [5, 3, 1] }).picks.reduce<Record<string, number>>((m, p) => ({ ...m, [p!]: (m[p!] ?? 0) + 1 }), {});
    expect(counts).toEqual({ "node-a": 5, "node-b": 3, "node-c": 1 });
  });

  it("skips a downed node until it recovers", () => {
    const down = takeNodeDown(newLbState(), "node-b", 1_000);
    expect(run("round-robin", 6, { state: down }).picks).not.toContain("node-b");
    expect(run("round-robin", 3, { state: down, now: 1_000 + NODE_DOWN_MS }).picks).toContain("node-b");
  });

  it("answers no backend with the first recovery time when every node is down", () => {
    let s = takeNodeDown(newLbState(), "node-a", 1_000);
    s = takeNodeDown(s, "node-b", 2_000);
    s = takeNodeDown(s, "node-c", 3_000);
    expect(lbPick(s, "round-robin", EQUAL_WEIGHTS, 7, 1, 4_000).outcome).toMatchObject({ backend: null, retryAt: 1_000 + NODE_DOWN_MS });
  });

  it("ip-hash keeps one client on one node and moves on while it is down", () => {
    const { picks } = run("ip-hash", 5, { ip: 4 });
    expect(new Set(picks).size).toBe(1);
    const home = picks[0]!;
    const { picks: moved } = run("ip-hash", 3, { ip: 4, state: takeNodeDown(newLbState(), home as "node-a", 1_000) });
    expect(new Set(moved).size).toBe(1);
    expect(moved[0]).not.toBe(home);
  });

  it("least-conn avoids a node that still has an open connection", () => {
    // node-a holds a 500 ms request; the next requests in that window go to the free nodes.
    const first = lbPick(newLbState(), "least-conn", EQUAL_WEIGHTS, 7, 500, 1_000);
    expect(first.outcome.backend).toBe("node-a");
    const second = lbPick(first.state, "least-conn", EQUAL_WEIGHTS, 7, 500, 1_100);
    const third = lbPick(second.state, "least-conn", EQUAL_WEIGHTS, 7, 500, 1_200);
    expect([second.outcome.backend, third.outcome.backend]).toEqual(["node-b", "node-c"]);
    expect(third.outcome.nodes["node-a"].connections).toBe(1);
  });

  it("parses w as three weights from 1 to 100", () => {
    expect(parseWeights("5,3,1")).toEqual([5, 3, 1]);
    for (const bad of [undefined, "", "5,3", "5,3,1,1", "0,1,1", "101,1,1", "a,b,c", "1.5,1,1"]) expect(parseWeights(bad)).toBeNull();
  });
});

describe("cdn", () => {
  // A session's copies, keyed "pop/file", filled exactly as the Durable Object does from each lookup.
  const session = () => {
    const copies = new Map<string, CdnCopy>();
    const get = (file: string, pop: string, region: string, shield: boolean, now: number) => {
      const r = cdnLookup(copies.get(`${pop}/${file}`), shield ? copies.get(`shield/${file}`) : undefined, region, shield, now);
      if (r.fill.edge) copies.set(`${pop}/${file}`, r.fill.edge);
      if (r.fill.shield) copies.set(`shield/${file}`, r.fill.shield);
      return r;
    };
    const invalidate = (file: string, from: string, at: number) => {
      for (const [k, c] of copies) if (k.endsWith(`/${file}`)) copies.set(k, { ...c, inv: { at, from } });
    };
    return { get, invalidate };
  };

  it("misses first, then hits with Age, until the TTL runs out", () => {
    const s = session();
    expect(s.get("logo.png", "BKK1", "ap-southeast-7", false, 0)).toMatchObject({ cache: "MISS", ageSec: 0 });
    expect(s.get("logo.png", "BKK1", "ap-southeast-7", false, 42_000)).toMatchObject({ cache: "HIT", ageSec: 42, hops: [] });
    expect(s.get("logo.png", "BKK1", "ap-southeast-7", false, CDN_TTL_SEC * 1000)).toMatchObject({ cache: "MISS" });
  });

  it("with the shield on, a miss goes edge → SIN1 shield → us-east-1 origin, and other edges then hit the shield", () => {
    const s = session();
    const first = s.get("logo.png", "BKK1", "ap-southeast-7", true, 0);
    expect(first).toMatchObject({ cache: "MISS", shield: "MISS" });
    expect(first.hops.map((h) => [h.name, h.desc, h.ms])).toEqual([["shield", "SIN1", 28], ["origin", "us-east-1", 218]]);
    const tokyo = s.get("logo.png", "NRT1", "ap-northeast-1", true, 10_000);
    expect(tokyo).toMatchObject({ cache: "MISS", shield: "HIT", ageSec: 10 });
    expect(tokyo.hops.map((h) => h.name)).toEqual(["shield"]);
  });

  it("drops a copy once the invalidation reaches its PoP; a far PoP still hits until then", () => {
    const s = session();
    s.get("logo.png", "BKK1", "ap-southeast-7", false, 0);
    s.get("logo.png", "GRU1", "sa-east-1", false, 0);
    s.invalidate("logo.png", "ap-southeast-7", 1_000);
    expect(s.get("logo.png", "BKK1", "ap-southeast-7", false, 1_000).cache).toBe("MISS");
    const eta = invalidationReport("ap-southeast-7").etaMs.GRU1!;
    expect(s.get("logo.png", "GRU1", "sa-east-1", false, 1_000 + eta - 1).cache).toBe("HIT");
    expect(s.get("logo.png", "GRU1", "sa-east-1", false, 1_000 + eta).cache).toBe("MISS");
  });

  it("reports the sending PoP done and the others pending, as in the catalog example", () => {
    const { pops } = invalidationReport("ap-southeast-7");
    expect(pops.BKK1).toBe("done");
    expect(pops.SIN1).toBe("pending");
    expect(Object.keys(pops)).toHaveLength(Object.keys(REGIONS).length);
  });

  it("reads invalidation paths as file names, or * for all", () => {
    expect(["/logo.png", "logo.png", "/v1/infra/cdn/asset/logo.png"].map(invalidationTarget)).toEqual(["logo.png", "logo.png", "logo.png"]);
    expect(invalidationTarget("/*")).toBe("*");
    expect(invalidationTarget("/img/logo.png")).toBeNull();
  });
});
