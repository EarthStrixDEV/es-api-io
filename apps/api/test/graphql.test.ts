import { afterEach, describe, expect, it, vi } from "vitest";
import { makeUser } from "../src/lib/fake";
import { execute, prepare, type ExecutionResult } from "../src/lib/graphql";
import { makeOrder, MAX_COST, newContext, schema } from "../src/lib/graphqlSchema";
import { MESSAGE_CHARS_PER_POINT, serveGraphqlWs, type SocketLike, type Timers, type WsLimits } from "../src/lib/graphqlWs";
import { ANCHOR_MS } from "../src/lib/markets";
import { parseGraphQLBody } from "../src/routes/graphql";

/** Runs a query the way POST /v1/graphql does; JSON round trip so assertions see the wire shape. */
function run(query: string, opts: { variables?: Record<string, unknown>; seed?: number; partial?: boolean } = {}) {
  const p = prepare(schema, { query, variables: opts.variables });
  const result: ExecutionResult = "errors" in p ? { errors: p.errors } : execute(schema, p.prepared, newContext(opts.seed ?? 1, 7, opts.partial));
  return JSON.parse(JSON.stringify(result));
}

describe("POST /graphql queries (Docs catalog contract)", () => {
  it("answers the catalog sample with users that match REST /users", () => {
    const r = run(`{ users(first: 2) { edges { node { name } } } }`);
    expect(r.errors).toBeUndefined();
    expect(r.data.users.edges.map((e: { node: { name: string } }) => e.node.name)).toEqual([makeUser(1).name, makeUser(2).name]);
  });

  it("takes variables, coercing a numeric ID", () => {
    const r = run(`query One($id: ID!) { user(id: $id) { id email } }`, { variables: { id: 3 } });
    expect(r.data.user).toEqual({ id: "3", email: makeUser(3).email });
  });

  it("walks every page by following pageInfo.endCursor without gaps or repeats", () => {
    const seen: string[] = [];
    let after: string | null = null;
    for (let page = 0; page < 10; page++) {
      const r = run(`query P($after: String) { products(first: 25, after: $after) { totalCount pageInfo { hasNextPage endCursor } edges { node { id } } } }`, {
        variables: { after },
      });
      const conn = r.data.products;
      seen.push(...conn.edges.map((e: { node: { id: string } }) => e.node.id));
      if (!conn.pageInfo.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
    expect(seen).toEqual(Array.from({ length: 100 }, (_, i) => String(i + 1)));
  });

  it("keeps relations consistent in both directions", () => {
    const r = run(`{ user(id: 7) { id posts { author { id } } orders { id user { id } total items { quantity unitPrice product { price } } } } }`);
    const u = r.data.user;
    expect(u.posts.every((p: { author: { id: string } }) => p.author.id === "7")).toBe(true);
    for (const o of u.orders) {
      expect(o.user.id).toBe("7");
      for (const i of o.items) expect(i.unitPrice).toBe(i.product.price);
      const sum = o.items.reduce((s: number, i: { quantity: number; unitPrice: number }) => s + i.quantity * i.unitPrice, 0);
      expect(o.total).toBeCloseTo(sum, 2);
    }
  });

  it("returns the same data for the same _seed and different data for another", () => {
    const q = `{ orders(first: 3) { edges { node { id status total } } } posts(first: 2) { edges { node { title } } } }`;
    expect(run(q, { seed: 42 })).toEqual(run(q, { seed: 42 }));
    expect(run(q, { seed: 42 })).not.toEqual(run(q, { seed: 43 }));
  });

  it("returns null, not an error, for ids that do not exist", () => {
    const r = run(`{ user(id: 501) { id } post(id: "0") { id } order(id: "ord_zzzz") { id } }`);
    expect(r).toEqual({ data: { user: null, post: null, order: null } });
  });

  it("rejects a bad cursor and first above 25 as BAD_USER_INPUT", () => {
    expect(run(`{ users(after: "nope") { totalCount } }`).errors[0].extensions.code).toBe("BAD_USER_INPUT");
    expect(run(`{ users(first: 26) { totalCount } }`).errors[0].extensions.code).toBe("BAD_USER_INPUT");
  });
});

describe("POST /graphql?errors=partial", () => {
  it("nulls relation fields and reports each with its path, keeping the scalars", () => {
    const r = run(`{ users(first: 2) { edges { node { name orders { id } } } } }`, { partial: true });
    expect(r.data.users.edges).toEqual([
      { node: { name: makeUser(1).name, orders: null } },
      { node: { name: makeUser(2).name, orders: null } },
    ]);
    expect(r.errors.map((e: { message: string; path: unknown[] }) => [e.message, e.path])).toEqual([
      ["orders unavailable", ["users", "edges", 0, "node", "orders"]],
      ["orders unavailable", ["users", "edges", 1, "node", "orders"]],
    ]);
  });
});

describe("request errors (no data, spec section 7.1)", () => {
  it.each([
    ["{ users { nope } }", "GRAPHQL_VALIDATION_FAILED"],
    ["{ user { name } }", "GRAPHQL_VALIDATION_FAILED"], // missing required id
    ["{ user(id: 1) }", "GRAPHQL_VALIDATION_FAILED"], // object field without a selection
    ["{ user(id: 1) { ...F } } fragment F on User { ...G } fragment G on User { ...F }", "GRAPHQL_VALIDATION_FAILED"],
    ["mutation { x }", "GRAPHQL_VALIDATION_FAILED"],
    ["{ users(first: 2) ", "GRAPHQL_PARSE_FAILED"],
    [`${"{ a ".repeat(60)}${"}".repeat(60)}`, "GRAPHQL_PARSE_FAILED"], // nested deeper than MAX_DEPTH
  ])("%s → %s", (query, code) => {
    const r = run(query);
    expect(r.data).toBeUndefined();
    expect(r.errors[0].extensions.code).toBe(code);
  });

  it("reports a missing required variable as BAD_USER_INPUT", () => {
    const r = run(`query ($id: ID!) { user(id: $id) { id } }`);
    expect(r.data).toBeUndefined();
    expect(r.errors[0].extensions.code).toBe("BAD_USER_INPUT");
  });

  it("answers a doubling chain of fragments without expanding it", () => {
    // F0 spreads F1 twice, F1 spreads F2 twice...: 2^30 selections if expanded naively. Validation
    // walks each fragment once and execution collects each once per object, so it is 61 fields.
    const frags = Array.from({ length: 30 }, (_, i) => `fragment F${i} on User { a${i}: name ...F${i + 1} b${i}: name ...F${i + 1} }`).join("\n");
    const r = run(`{ user(id: 1) { ...F0 } }\n${frags}\nfragment F30 on User { id }`);
    expect(r.errors).toBeUndefined();
    expect(Object.keys(r.data.user)).toHaveLength(61);
    expect(r.data.user.a29).toBe(makeUser(1).name);
  });
});

describe("cost budget", () => {
  it(`allows 25 full users (${MAX_COST} points) and refuses more`, () => {
    expect(run(`{ users(first: 25) { edges { node { email } } } }`).errors).toBeUndefined();
    const r = run(`{ users(first: 25) { edges { node { email posts { id } } } } }`);
    expect(r.data).toBeNull();
    expect(r.errors[0].extensions).toMatchObject({ code: "QUERY_TOO_COMPLEX", limit: MAX_COST });
  });
});

describe("introspection", () => {
  it("describes the schema so GraphiQL and codegen can load it", () => {
    const r = run(`{ __schema { queryType { name } subscriptionType { name } types { name } } }`);
    const names = r.data.__schema.types.map((t: { name: string }) => t.name);
    expect(names).toEqual(expect.arrayContaining(["User", "Post", "Product", "Order", "UserConnection", "__Schema"]));
    expect(r.data.__schema.subscriptionType.name).toBe("Subscription");
  });

  it("does not mistake Object.prototype members for types or response keys", () => {
    expect(run(`{ __type(name: "constructor") { name } }`)).toEqual({ data: { __type: null } });
    const r = run(`{ __proto__: user(id: 1) { id } }`);
    expect(Object.keys(r.data)).toEqual(["__proto__"]);
  });
});

describe("parseGraphQLBody", () => {
  it("reads the Docs curl body (no Content-Type) and rejects malformed ones", () => {
    expect(parseGraphQLBody('{"query":"{ users(first: 2) { edges { node { name } } } }"}')).toEqual({
      query: "{ users(first: 2) { edges { node { name } } } }",
      variables: undefined,
      operationName: undefined,
    });
    for (const bad of ["query=x", "[]", '{"variables":{}}', '{"query":"{ a }","variables":[1]}']) {
      expect(typeof parseGraphQLBody(bad)).toBe("string");
    }
  });
});

// --- graphql-ws over a fake socket and fake time --------------------------------------------

afterEach(() => {
  vi.useRealTimers();
});

class FakeTimers implements Timers {
  now = 0;
  private next = 1;
  private pending = new Map<number, { at: number; fn: () => void }>();
  set(fn: () => void, ms: number) {
    const id = this.next++;
    this.pending.set(id, { at: this.now + ms, fn });
    return id;
  }
  clear(id: unknown) {
    this.pending.delete(id as number);
  }
  advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.pending.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = end;
  }
}

class FakeSocket implements SocketLike {
  sent: Record<string, unknown>[] = [];
  closed?: { code?: number; reason?: string };
  private onMessage?: (ev: { data: unknown }) => void;
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code?: number, reason?: string) {
    this.closed = { code, reason };
  }
  addEventListener(type: string, listener: (ev: { data: unknown }) => void) {
    if (type === "message") this.onMessage = listener;
  }
  receive(msg: unknown) {
    this.onMessage?.({ data: typeof msg === "string" ? msg : JSON.stringify(msg) });
  }
  ofType(type: string) {
    return this.sent.filter((m) => m.type === type);
  }
}

const LIMITS: WsLimits = { initTimeoutMs: 3000, maxLifetimeMs: 300_000, maxSubscriptions: 5, maxConnectionCost: 200, maxMessageChars: 16_384 };

function connect(limits = LIMITS, seeded = false) {
  const socket = new FakeSocket();
  const timers = new FakeTimers();
  serveGraphqlWs(socket, schema, { make: () => newContext(1, 7, false, seeded), spent: (ctx) => ctx.cost }, limits, timers);
  return { socket, timers };
}
function ready(limits = LIMITS, seeded = false) {
  const c = connect(limits, seeded);
  c.socket.receive({ type: "connection_init" });
  return c;
}

describe("WS /graphql (graphql-ws protocol)", () => {
  it("acknowledges connection_init and answers ping with pong", () => {
    const { socket } = ready();
    socket.receive({ type: "ping" });
    expect(socket.sent).toEqual([{ type: "connection_ack" }, { type: "pong" }]);
  });

  it.each([
    ["subscribe before init", (s: FakeSocket) => s.receive({ id: "1", type: "subscribe", payload: { query: "subscription { tickerPrice { price } }" } }), 4401],
    ["a second init", (s: FakeSocket) => (s.receive({ type: "connection_init" }), s.receive({ type: "connection_init" })), 4429],
    ["a message that is not JSON", (s: FakeSocket) => s.receive("{nope"), 4400],
    ["an unknown message type", (s: FakeSocket) => s.receive({ type: "start" }), 4400],
  ])("closes on %s with %i", (_name, act, code) => {
    const { socket } = connect();
    act(socket);
    expect(socket.closed?.code).toBe(code);
  });

  it("closes with 4408 when connection_init never arrives", () => {
    const { socket, timers } = connect();
    timers.advance(LIMITS.initTimeoutMs);
    expect(socket.closed?.code).toBe(4408);
  });

  it("closes with 4409 when a subscription id is reused while running", () => {
    const { socket } = ready();
    const sub = { id: "a", type: "subscribe", payload: { query: "subscription { tickerPrice { price } }" } };
    socket.receive(sub);
    socket.receive(sub);
    expect(socket.closed?.code).toBe(4409);
  });

  it("streams tickerPrice once per second until the client completes it", () => {
    const { socket, timers } = ready();
    socket.receive({ id: "t", type: "subscribe", payload: { query: `subscription { tickerPrice(symbol: "abc") { symbol price } }` } });
    expect(socket.ofType("next")).toHaveLength(1); // the first tick goes out at once
    timers.advance(3000);
    const ticks = socket.ofType("next");
    expect(ticks).toHaveLength(4);
    expect(ticks.every((m) => (m.payload as { data: { tickerPrice: { symbol: string } } }).data.tickerPrice.symbol === "ABC")).toBe(true);
    socket.receive({ id: "t", type: "complete" });
    timers.advance(10_000);
    expect(socket.ofType("next")).toHaveLength(4);
  });

  it("replays orderUpdated(id) up to the status a query reports, then completes", () => {
    const n = Array.from({ length: 50 }, (_, i) => i + 1).find((i) => makeOrder(i, 1).status === "filled")!;
    const id = makeOrder(n, 1).id;
    const { socket, timers } = ready();
    socket.receive({ id: "o", type: "subscribe", payload: { query: `subscription ($id: ID) { orderUpdated(id: $id) { id status } }`, variables: { id } } });
    timers.advance(10_000);
    const statuses = socket.ofType("next").map((m) => (m.payload as { data: { orderUpdated: { status: string } } }).data.orderUpdated.status);
    expect(statuses).toEqual(["pending", "processing", "filled"]);
    expect(socket.sent.at(-1)).toEqual({ id: "o", type: "complete" });
  });

  it("answers queries sent over the socket with one next and a complete", () => {
    const { socket } = ready();
    socket.receive({ id: "q", type: "subscribe", payload: { query: "{ user(id: 1) { name } }" } });
    expect(socket.sent.slice(1)).toEqual([
      { id: "q", type: "next", payload: { data: { user: { name: makeUser(1).name } } } },
      { id: "q", type: "complete" },
    ]);
  });

  it("reports invalid documents and unknown order ids as an error message for that id", () => {
    const { socket } = ready();
    socket.receive({ id: "x", type: "subscribe", payload: { query: "subscription { nope }" } });
    socket.receive({ id: "y", type: "subscribe", payload: { query: `subscription { orderUpdated(id: "ord_ffff") { id } }` } });
    expect(socket.ofType("error").map((m) => m.id)).toEqual(["x", "y"]);
    expect(socket.closed).toBeUndefined();
  });

  it("completes and closes normally once the connection cost budget is spent", () => {
    const { socket, timers } = ready({ ...LIMITS, maxConnectionCost: 5 });
    socket.receive({ id: "t", type: "subscribe", payload: { query: "subscription { tickerPrice { price } }" } });
    timers.advance(60_000);
    expect(socket.ofType("next")).toHaveLength(3); // connection_init and subscribe 1 point each, then 1 per tick
    expect(socket.sent.at(-1)).toEqual({ id: "t", type: "complete" });
    expect(socket.closed?.code).toBe(1000);
  });

  it("charges every client message, so pings alone spend the budget and close the connection", () => {
    const { socket } = ready({ ...LIMITS, maxConnectionCost: 10 });
    for (let i = 0; i < 50; i++) socket.receive({ type: "ping" });
    // connection_init is 1 point and each ping 1 more: the 9th ping reaches 10 and closes instead of answering.
    expect(socket.ofType("pong")).toHaveLength(8);
    expect(socket.closed?.code).toBe(1000);
  });

  it("charges documents that fail to prepare like any other message", () => {
    const { socket } = ready({ ...LIMITS, maxConnectionCost: 10 });
    for (let i = 0; i < 50; i++) socket.receive({ id: `x${i}`, type: "subscribe", payload: { query: "subscription { nope }" } });
    expect(socket.ofType("error")).toHaveLength(8);
    expect(socket.closed?.code).toBe(1000);
  });

  it("charges long messages by length and refuses ones over maxMessageChars", () => {
    const { socket } = ready();
    const ping = JSON.stringify({ type: "ping", payload: { pad: "x".repeat(16_000) } });
    for (let i = 0; i < 10; i++) socket.receive(ping);
    // 1 + floor(16,030 / 256) = 63 points each: three fit in 200 after connection_init, the fourth closes.
    expect(1 + Math.floor(ping.length / MESSAGE_CHARS_PER_POINT)).toBe(63);
    expect(socket.ofType("pong")).toHaveLength(3);
    expect(socket.closed?.code).toBe(1000);

    const big = ready();
    big.socket.receive(JSON.stringify({ type: "ping", payload: { pad: "x".repeat(LIMITS.maxMessageChars) } }));
    expect(big.socket.closed?.code).toBe(4400);
  });

  it("stamps tickerPrice events from a fixed anchor under _seed, so a replay sends the same bytes", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const events = (at: number) => {
      vi.setSystemTime(at);
      const { socket, timers } = ready(LIMITS, true);
      socket.receive({ id: "t", type: "subscribe", payload: { query: "subscription { tickerPrice { price at } }" } });
      timers.advance(2000);
      return socket.ofType("next");
    };
    const first = events(Date.UTC(2026, 11, 20, 8));
    expect(events(Date.UTC(2027, 5, 1, 12))).toEqual(first);
    const at = first.map((m) => (m.payload as { data: { tickerPrice: { at: string } } }).data.tickerPrice.at);
    expect(at).toEqual([0, 1, 2].map((i) => new Date(ANCHOR_MS + i * 1000).toISOString()));
  });

  it("completes and closes normally at the 5-minute lifetime", () => {
    const { socket, timers } = ready({ ...LIMITS, maxConnectionCost: 10_000 });
    socket.receive({ id: "f", type: "subscribe", payload: { query: "subscription { orderUpdated { id } }" } });
    timers.advance(LIMITS.maxLifetimeMs);
    expect(socket.closed?.code).toBe(1000);
    expect(socket.sent.at(-1)).toEqual({ id: "f", type: "complete" });
  });
});
