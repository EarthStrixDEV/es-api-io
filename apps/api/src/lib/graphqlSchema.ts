/**
 * The ES.API.IO GraphQL schema: User, Post, Product and Order with relations, Relay-style
 * connections, and two subscriptions (orderUpdated, tickerPrice). Run by the engine in graphql.ts.
 *
 * Data is computed, never stored: every object is a pure function of (seed, id), so the same
 * _seed always returns the same data. Users come from lib/fake.ts, so GraphQL user 3 is the
 * same person as GET /v1/users/3. Posts, products and orders use mulberry32 and small word
 * lists instead of faker, because faker costs ~0.1-0.2 ms per object and the CPU limit is 10 ms.
 *
 * Relations are arithmetic, so both directions are O(1) without any index:
 *   user u owns posts (u-1)*3+1 .. u*3   and orders (u-1)*2+1 .. u*2
 */
import { makeUser, MAX_USERS, nameFor, type User } from "./fake";
import { ExecutionAborted, GraphQLError, makeSchema, t, type ArgDef, type FieldDef, type NamedType, type ObjectType, type SourceStream } from "./graphql";
import { ANCHOR_MS } from "./markets";
import { mulberry32 } from "./sim";

export const POSTS_PER_USER = 3;
export const ORDERS_PER_USER = 2;
export const MAX_POSTS = MAX_USERS * POSTS_PER_USER;
export const MAX_ORDERS = MAX_USERS * ORDERS_PER_USER;
export const MAX_PRODUCTS = 100;

/** Same cap as REST GET /users?limit (25): measured there, 50 faker users went over 10 ms CPU. */
export const MAX_FIRST = 25;

/**
 * Cost budget per request (per event for subscriptions), in points:
 *   1 per data object (user, post, product, order) a resolver creates,
 *   +1 for each user whose fields beyond id and name are read (that builds the user with faker).
 * 50 points allows 25 full users, the same ceiling REST measured, or 50 cheap objects
 * (the brief's "never build more than 50 items per request").
 */
export const MAX_COST = 50;

export const TICKER_INTERVAL_MS = 1000;
export const ORDER_INTERVAL_MS = 2000;

export interface GqlCtx {
  /** Data seed: the caller's _seed, else a fixed seed so ids stay stable (the rule REST /users uses). */
  seed: number;
  /** Seed for event streams (ticker walk, order feed): the request's sim seed, random unless _seed is sent, as /stream/sse does. */
  streamSeed: number;
  /** The caller sent _seed: event timestamps then count from a fixed anchor, so the same seed gives the same bytes. */
  seeded: boolean;
  /** ?errors=partial: relation fields fail, so clients can test rendering partial data. */
  partial: boolean;
  /** Points spent so far against MAX_COST. */
  cost: number;
  /** Users already built with faker in this request, so each is built (and charged) once. */
  users: Map<number, User>;
}

export function newContext(seed: number, streamSeed: number, partial = false, seeded = false): GqlCtx {
  return { seed, streamSeed, seeded, partial, cost: 0, users: new Map() };
}

function charge(ctx: GqlCtx, points: number): void {
  ctx.cost += points;
  if (ctx.cost > MAX_COST) {
    throw new ExecutionAborted(
      `Query is too large: it needs more than ${MAX_COST} cost points (1 per user, post, product or order; ` +
        `a user with fields other than id and name counts 2). Ask for fewer items or less nesting.`,
      { extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_COST } },
    );
  }
}

const badInput = (message: string) => new GraphQLError(message, { extensions: { code: "BAD_USER_INPUT" } });

// ---------------------------------------------------------------------------------------------
// Deterministic data
// ---------------------------------------------------------------------------------------------

// Distinct salts so post 3, product 3 and order 3 do not share one random sequence.
const SALT = { post: 0x1b873593, product: 0x2c1b3c6d, order: 0x297a2d39, ticker: 0x68e31da4, feed: 0x5bd1e995 };
const rng = (seed: number, salt: number, id: number) => mulberry32((seed * 100_003 + id) ^ salt);
const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Dates fall in the 3 years before 1 Dec 2026, the same window fake.ts uses for users. */
const REF_MS = Date.UTC(2026, 11, 1);
const pastDate = (r: () => number) => new Date(REF_MS - Math.floor(r() * 3 * 365 * 86_400_000)).toISOString();

const WORDS = [
  "edge", "cache", "latency", "stream", "schema", "cursor", "region", "replica", "token", "socket",
  "retry", "timeout", "payload", "queue", "webhook", "header", "shard", "deploy", "metric", "trace",
] as const;
const ADJECTIVES = ["Quick", "Silent", "Bright", "Solid", "Smart", "Tiny", "Rapid", "Classic", "Urban", "Cosmic"] as const;
const NOUNS = ["Lamp", "Chair", "Backpack", "Mug", "Keyboard", "Speaker", "Notebook", "Bottle", "Jacket", "Watch"] as const;
const CATEGORIES = ["electronics", "home", "outdoor", "office", "apparel", "kitchen"] as const;
export const ORDER_STATUSES = ["pending", "processing", "filled", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const sentence = (r: () => number, words: number) => {
  const out: string[] = [];
  for (let i = 0; i < words; i++) out.push(pick(r, WORDS));
  const s = out.join(" ");
  return s[0]!.toUpperCase() + s.slice(1);
};

export interface Post {
  id: number;
  authorId: number;
  title: string;
  body: string;
  createdAt: string;
}
export function makePost(id: number, seed: number): Post {
  const r = rng(seed, SALT.post, id);
  return {
    id,
    authorId: Math.ceil(id / POSTS_PER_USER),
    title: sentence(r, 4),
    body: `${sentence(r, 9)}. ${sentence(r, 7)}.`,
    createdAt: pastDate(r),
  };
}

export interface Product {
  id: number;
  name: string;
  price: number;
  category: string;
  inStock: boolean;
}
export function makeProduct(id: number, seed: number): Product {
  const r = rng(seed, SALT.product, id);
  return {
    id,
    name: `${pick(r, ADJECTIVES)} ${pick(r, NOUNS)}`,
    price: round2(5 + r() * 495),
    category: pick(r, CATEGORIES),
    inStock: r() < 0.8,
  };
}

export interface OrderItem {
  productId: number;
  quantity: number;
  unitPrice: number;
}
export interface Order {
  id: string;
  userId: number;
  status: OrderStatus;
  items: OrderItem[];
  total: number;
  createdAt: string;
}

/** Order ids look like the Docs sample ("ord_8f2a"): "ord_" + 4 hex digits of the order number. */
export const orderId = (n: number) => `ord_${n.toString(16).padStart(4, "0")}`;
export function orderNumber(id: string): number | null {
  const m = /^ord_([0-9a-f]{4})$/.exec(id);
  const n = m ? parseInt(m[1]!, 16) : 0;
  return n >= 1 && n <= MAX_ORDERS ? n : null;
}

export function makeOrder(n: number, seed: number): Order {
  const r = rng(seed, SALT.order, n);
  const roll = r();
  // Mostly settled orders, some in flight: 60% filled, 15% processing, 15% pending, 10% cancelled.
  const status: OrderStatus = roll < 0.6 ? "filled" : roll < 0.75 ? "processing" : roll < 0.9 ? "pending" : "cancelled";
  const items: OrderItem[] = [];
  let total = 0;
  const count = 1 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const productId = 1 + Math.floor(r() * MAX_PRODUCTS);
    const quantity = 1 + Math.floor(r() * 4);
    const unitPrice = makeProduct(productId, seed).price; // the item costs what the product costs
    items.push({ productId, quantity, unitPrice });
    total += quantity * unitPrice;
  }
  return { id: orderId(n), userId: Math.ceil(n / ORDERS_PER_USER), status, items, total: round2(total), createdAt: pastDate(r) };
}

/** Numeric id parser for User, Post and Product ("3" or 3 both arrive as the string "3"). */
function numericId(id: string, max: number): number | null {
  if (!/^[1-9][0-9]{0,5}$/.test(id)) return null;
  const n = Number(id);
  return n <= max ? n : null;
}

// ---------------------------------------------------------------------------------------------
// Connections (Relay cursor pagination)
// ---------------------------------------------------------------------------------------------

/** Cursors are opaque to clients: base64 of the item's position. */
export const encodeCursor = (index: number) => btoa(`cursor:${index}`);
function decodeCursor(cursor: string, total: number): number {
  let raw = "";
  try {
    raw = atob(cursor);
  } catch {
    // not base64: falls through to the error below
  }
  const m = /^cursor:(\d{1,7})$/.exec(raw);
  const index = m ? Number(m[1]) : -1;
  if (index < 0 || index >= total) throw badInput(`Invalid cursor: ${JSON.stringify(cursor)}.`);
  return index;
}

interface ConnectionArgs {
  first: number;
  after?: string | null;
}
function connection<T>(ctx: GqlCtx, args: ConnectionArgs, total: number, node: (index: number) => T) {
  const { first } = args;
  if (first < 0 || first > MAX_FIRST) throw badInput(`first must be between 0 and ${MAX_FIRST}.`);
  const start = args.after == null ? 0 : decodeCursor(args.after, total) + 1;
  const end = Math.min(start + first, total);
  charge(ctx, end - start);
  const edges: { cursor: string; node: T }[] = [];
  for (let i = start; i < end; i++) edges.push({ cursor: encodeCursor(i), node: node(i) });
  return {
    edges,
    totalCount: total,
    pageInfo: {
      hasNextPage: end < total,
      hasPreviousPage: start > 0,
      startCursor: edges[0]?.cursor ?? null,
      endCursor: edges[edges.length - 1]?.cursor ?? null,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Subscription event streams (pure; the WebSocket layer calls next() on a timer)
// ---------------------------------------------------------------------------------------------

/** FNV-1a: turns the ticker symbol into a seed so each symbol walks its own path. */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export interface Ticker {
  symbol: string;
  price: number;
  change: number;
  at: string;
}

/**
 * A random walk of ±1% per tick, one tick per second; never ends on its own (the socket limits it).
 * `at` is the real time, except under _seed: then tick i is stamped ANCHOR_MS + i seconds (the
 * instant seeded market data stops its clock at), so a replayed seed sends identical events.
 */
export function tickerStream(symbol: string, streamSeed: number, seeded = false): SourceStream {
  const sym = symbol.toUpperCase();
  if (!/^[A-Z0-9.]{1,10}$/.test(sym)) throw badInput("symbol must be 1 to 10 letters, digits or dots.");
  const r = mulberry32((streamSeed ^ hashString(sym) ^ SALT.ticker) >>> 0);
  let price = round2(20 + r() * 480);
  let tick = 0;
  return {
    intervalMs: TICKER_INTERVAL_MS,
    next(): Ticker {
      const prev = price;
      price = Math.max(0.01, round2(price * (1 + (r() - 0.5) * 0.02)));
      const at = seeded ? ANCHOR_MS + tick++ * TICKER_INTERVAL_MS : Date.now();
      return { symbol: sym, price, change: round2(price - prev), at: new Date(at).toISOString() };
    },
  };
}

/**
 * orderUpdated(id): replays that order's life up to the status queries report for it
 * (pending → processing → filled, or pending → cancelled), then completes.
 * orderUpdated with no id: an endless feed of status changes on random orders.
 */
export function orderStream(id: string | null, dataSeed: number, streamSeed: number): SourceStream {
  if (id !== null) {
    const n = orderNumber(id);
    if (n === null) throw badInput(`No order with id ${JSON.stringify(id)}. Order ids run from ${orderId(1)} to ${orderId(MAX_ORDERS)}.`);
    const order = makeOrder(n, dataSeed);
    const life: Record<OrderStatus, OrderStatus[]> = {
      pending: ["pending"],
      processing: ["pending", "processing"],
      filled: ["pending", "processing", "filled"],
      cancelled: ["pending", "cancelled"],
    };
    const steps = life[order.status];
    let i = 0;
    return { intervalMs: ORDER_INTERVAL_MS, next: () => (i < steps.length ? { ...order, status: steps[i++] } : undefined) };
  }
  const r = mulberry32((streamSeed ^ SALT.feed) >>> 0);
  return {
    intervalMs: ORDER_INTERVAL_MS,
    next: () => ({ ...makeOrder(1 + Math.floor(r() * MAX_ORDERS), dataSeed), status: pick(r, ORDER_STATUSES) }),
  };
}

// ---------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------

type Field = FieldDef<GqlCtx>;
type Resolve = NonNullable<Field["resolve"]>;

/** Relation fields fail under ?errors=partial; the message matches the Docs sample ("orders unavailable"). */
function relation(name: string, resolve: Resolve): Resolve {
  return (parent, args, ctx) => {
    if (ctx.partial) throw new GraphQLError(`${name} unavailable`, { extensions: { code: "SIMULATED_ERROR" } });
    return resolve(parent, args, ctx);
  };
}

interface UserRef {
  id: number;
}
const userRef = (ctx: GqlCtx, id: number): UserRef => {
  charge(ctx, 1);
  return { id };
};
/** The faker-built user, built at most once per request and charged one extra point. */
function fullUser(u: UserRef, ctx: GqlCtx): User {
  let user = ctx.users.get(u.id);
  if (!user) {
    charge(ctx, 1);
    user = makeUser(u.id, ctx.seed);
    ctx.users.set(u.id, user);
  }
  return user;
}
const fromUser = (key: keyof User): Field["resolve"] => (u: UserRef, _a, ctx) => fullUser(u, ctx)[key];

const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

const firstAfter = (what: string): Record<string, ArgDef> => ({
  first: { type: t("Int"), defaultValue: 10, description: `How many ${what} to return (0 to ${MAX_FIRST}).` },
  after: { type: t("String"), description: "Return items after this cursor (pageInfo.endCursor of the previous page)." },
});

function connectionTypes(node: string): NamedType<GqlCtx>[] {
  return [
    {
      kind: "OBJECT",
      name: `${node}Connection`,
      description: `A page of ${node} objects (Relay cursor connection).`,
      fields: {
        edges: { type: t(`[${node}Edge!]!`) },
        pageInfo: { type: t("PageInfo!") },
        totalCount: { type: t("Int!"), description: "Items across all pages." },
      },
    },
    {
      kind: "OBJECT",
      name: `${node}Edge`,
      fields: { cursor: { type: t("String!") }, node: { type: t(`${node}!`) } },
    },
  ];
}

const Query: ObjectType<GqlCtx> = {
  kind: "OBJECT",
  name: "Query",
  fields: {
    user: {
      type: t("User"),
      args: { id: { type: t("ID!"), description: `1 to ${MAX_USERS}` } },
      resolve: (_p, a, ctx) => {
        const id = numericId(a.id, MAX_USERS);
        return id === null ? null : userRef(ctx, id);
      },
    },
    users: {
      type: t("UserConnection!"),
      args: firstAfter("users"),
      resolve: (_p, a, ctx) => connection(ctx, a as ConnectionArgs, MAX_USERS, (i) => ({ id: i + 1 })),
    },
    post: {
      type: t("Post"),
      args: { id: { type: t("ID!"), description: `1 to ${MAX_POSTS}` } },
      resolve: (_p, a, ctx) => {
        const id = numericId(a.id, MAX_POSTS);
        if (id === null) return null;
        charge(ctx, 1);
        return makePost(id, ctx.seed);
      },
    },
    posts: {
      type: t("PostConnection!"),
      args: firstAfter("posts"),
      resolve: (_p, a, ctx) => connection(ctx, a as ConnectionArgs, MAX_POSTS, (i) => makePost(i + 1, ctx.seed)),
    },
    product: {
      type: t("Product"),
      args: { id: { type: t("ID!"), description: `1 to ${MAX_PRODUCTS}` } },
      resolve: (_p, a, ctx) => {
        const id = numericId(a.id, MAX_PRODUCTS);
        if (id === null) return null;
        charge(ctx, 1);
        return makeProduct(id, ctx.seed);
      },
    },
    products: {
      type: t("ProductConnection!"),
      args: firstAfter("products"),
      resolve: (_p, a, ctx) => connection(ctx, a as ConnectionArgs, MAX_PRODUCTS, (i) => makeProduct(i + 1, ctx.seed)),
    },
    order: {
      type: t("Order"),
      args: { id: { type: t("ID!"), description: `${orderId(1)} to ${orderId(MAX_ORDERS)}` } },
      resolve: (_p, a, ctx) => {
        const n = orderNumber(a.id);
        if (n === null) return null;
        charge(ctx, 1);
        return makeOrder(n, ctx.seed);
      },
    },
    orders: {
      type: t("OrderConnection!"),
      args: firstAfter("orders"),
      resolve: (_p, a, ctx) => connection(ctx, a as ConnectionArgs, MAX_ORDERS, (i) => makeOrder(i + 1, ctx.seed)),
    },
  },
};

const Subscription: ObjectType<GqlCtx> = {
  kind: "OBJECT",
  name: "Subscription",
  fields: {
    orderUpdated: {
      type: t("Order!"),
      description: `Order status changes, one every ${ORDER_INTERVAL_MS / 1000} s. With id: that order's life, then complete.`,
      args: { id: { type: t("ID"), description: "Follow one order; omit for a feed of random orders." } },
      subscribe: (a, ctx) => orderStream(a.id ?? null, ctx.seed, ctx.streamSeed),
    },
    tickerPrice: {
      type: t("Ticker!"),
      description: `A simulated price, one tick every ${TICKER_INTERVAL_MS / 1000} s.`,
      args: { symbol: { type: t("String"), defaultValue: "ESAPI" } },
      subscribe: (a, ctx) => tickerStream(a.symbol ?? "ESAPI", ctx.streamSeed, ctx.seeded),
    },
  },
};

export const schema = makeSchema<GqlCtx>({
  query: "Query",
  subscription: "Subscription",
  types: [
    Query,
    Subscription,
    {
      kind: "OBJECT",
      name: "User",
      description: "The same users as GET /v1/users/{id}. id and name are cheap; other fields build the full user (counts 2).",
      fields: {
        id: { type: t("ID!") },
        name: { type: t("String!"), resolve: (u: UserRef, _a, ctx) => { const n = nameFor(u.id, ctx.seed); return `${n.first} ${n.last}`; } },
        username: { type: t("String!"), resolve: fromUser("username") },
        email: { type: t("String!"), resolve: fromUser("email") },
        phone: { type: t("String!"), resolve: fromUser("phone") },
        avatar: { type: t("String!"), resolve: fromUser("avatar") },
        company: { type: t("String!"), resolve: fromUser("company") },
        address: { type: t("Address!"), resolve: fromUser("address") },
        createdAt: { type: t("String!"), resolve: fromUser("createdAt") },
        posts: {
          type: t("[Post!]"),
          description: `The user's ${POSTS_PER_USER} posts.`,
          resolve: relation("posts", (u: UserRef, _a, ctx) => {
            charge(ctx, POSTS_PER_USER);
            return range((u.id - 1) * POSTS_PER_USER + 1, POSTS_PER_USER).map((id) => makePost(id, ctx.seed));
          }),
        },
        orders: {
          type: t("[Order!]"),
          description: `The user's ${ORDERS_PER_USER} orders.`,
          resolve: relation("orders", (u: UserRef, _a, ctx) => {
            charge(ctx, ORDERS_PER_USER);
            return range((u.id - 1) * ORDERS_PER_USER + 1, ORDERS_PER_USER).map((n) => makeOrder(n, ctx.seed));
          }),
        },
      },
    },
    {
      kind: "OBJECT",
      name: "Address",
      fields: { city: { type: t("String!") }, country: { type: t("String!") }, lat: { type: t("Float!") }, lng: { type: t("Float!") } },
    },
    {
      kind: "OBJECT",
      name: "Post",
      fields: {
        id: { type: t("ID!") },
        title: { type: t("String!") },
        body: { type: t("String!") },
        createdAt: { type: t("String!") },
        author: { type: t("User"), resolve: relation("author", (p: Post, _a, ctx) => userRef(ctx, p.authorId)) },
      },
    },
    {
      kind: "OBJECT",
      name: "Product",
      fields: {
        id: { type: t("ID!") },
        name: { type: t("String!") },
        price: { type: t("Float!") },
        category: { type: t("String!") },
        inStock: { type: t("Boolean!") },
      },
    },
    { kind: "ENUM", name: "OrderStatus", values: ORDER_STATUSES },
    {
      kind: "OBJECT",
      name: "Order",
      fields: {
        id: { type: t("ID!") },
        status: { type: t("OrderStatus!") },
        total: { type: t("Float!") },
        createdAt: { type: t("String!") },
        items: { type: t("[OrderItem!]!") },
        user: { type: t("User"), resolve: relation("user", (o: Order, _a, ctx) => userRef(ctx, o.userId)) },
      },
    },
    {
      kind: "OBJECT",
      name: "OrderItem",
      fields: {
        quantity: { type: t("Int!") },
        unitPrice: { type: t("Float!") },
        product: {
          type: t("Product"),
          resolve: relation("product", (i: OrderItem, _a, ctx) => {
            charge(ctx, 1);
            return makeProduct(i.productId, ctx.seed);
          }),
        },
      },
    },
    {
      kind: "OBJECT",
      name: "Ticker",
      fields: { symbol: { type: t("String!") }, price: { type: t("Float!") }, change: { type: t("Float!") }, at: { type: t("String!") } },
    },
    {
      kind: "OBJECT",
      name: "PageInfo",
      fields: {
        hasNextPage: { type: t("Boolean!") },
        hasPreviousPage: { type: t("Boolean!") },
        startCursor: { type: t("String") },
        endCursor: { type: t("String") },
      },
    },
    ...connectionTypes("User"),
    ...connectionTypes("Post"),
    ...connectionTypes("Product"),
    ...connectionTypes("Order"),
  ],
});
