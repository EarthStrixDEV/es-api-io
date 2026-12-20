/**
 * Endpoint catalog shared by the API and the web Docs: the 34 entries of the Docs design
 * (5 categories, 16 subcategories), each with enough detail to describe itself in OpenAPI.
 * All paths sit under /v1. `buildOpenApi()` (./openapi.ts) turns this file into the document the
 * API serves at GET /v1/openapi.json.
 *
 * Where the numbers come from: the route code in apps/api is the truth for caps, defaults and
 * accepted values; the Docs catalog (apps/web/content/en/docs.ts) supplied the wording. Where the
 * two disagree this file follows the code. This package cannot import from apps/api (the API
 * depends on it, not the other way round), so the numbers are copied here and
 * apps/api/test/openapi.test.ts fails if a copy drifts from the code.
 */
export type Method = "GET" | "POST" | "PURGE" | "WS";
export type Category = "data" | "media" | "streaming" | "graphql" | "infra";

/** The slice of JSON Schema (2020-12, the dialect of OpenAPI 3.1) that parameters and bodies need. */
export interface Schema {
  type: "integer" | "number" | "string" | "boolean" | "array" | "object";
  enum?: readonly (string | number)[];
  default?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
}

export interface Param {
  name: string;
  /** "body" fields are gathered into one JSON request body: OpenAPI 3 has no body parameters. */
  in: "query" | "path" | "header" | "body";
  description: string;
  schema: Schema;
  /** Path parameters are always required; anything else is optional unless this says so. */
  required?: boolean;
  /** Every path parameter needs one (the route test builds a real URL from it); body examples make up the request example. */
  example?: unknown;
}

/** One non-error answer of an endpoint. */
export interface Reply {
  status: number;
  description: string;
  /** Absent when there is no body (101 Switching Protocols). */
  contentType?: string;
  /**
   * A JSON value, or the text itself for text formats (SSE, m3u8); absent for binary media.
   * For a WebSocket (101) it is the message exchange, which OpenAPI has no field for, so the
   * generator puts it in the operation's `x-websocket` extension.
   */
  example?: unknown;
  /** Headers this endpoint adds (name → meaning). The X-Mock-* headers every answer carries are added by the generator. */
  headers?: Readonly<Record<string, string>>;
}

export interface CatalogEntry {
  category: Category;
  sub: string;
  method: Method;
  /**
   * Docs path under /v1. A path with a query string (`/graphql?errors=partial`) is a preset: it
   * documents a variant of the entry with the same method and bare path, not a route of its own.
   */
  path: string;
  title: string;
  /** Every entry has been served since wave 1; the route test fails if one is not. Kept for the /v1 index. */
  implemented: boolean;
  description: string;
  params: readonly Param[];
  success: Reply;
  /** Other non-error answers of the same operation, e.g. GET /graphql serves GraphiQL to browsers. */
  alternatives?: readonly Reply[];
  /** Errors particular to this endpoint (status → when), all Problem Details. 400 and 429 apply to every endpoint and are not listed. */
  errors?: Readonly<Record<number, string>>;
  /** Serves a file with single-range support: the generator adds the Range header, 206 and 416. */
  range?: boolean;
  /** Keeps state in a simulation session (X-Mock-Session or ?session, one per IP by default): the generator adds both parameters. */
  session?: boolean;
}

export const BASE_PATH = "/v1";

// ---------- Values copied from apps/api (test/openapi.test.ts compares each with its source) ----------

/** lib/sim.ts REGIONS, in the same order. */
export const REGION_IDS = [
  "ap-southeast-7", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-south-1",
  "eu-west-1", "eu-central-1", "us-east-1", "us-west-2", "sa-east-1",
] as const;
/** lib/sim.ts DEFAULT_REGION (Bangkok). */
export const DEFAULT_REGION_ID = "ap-southeast-7";
/** lib/sim.ts MAX_DELAY_MS. */
export const MAX_DELAY_MS = 30_000;
/** lib/markets.ts INSTRUMENTS. */
export const SYMBOLS = ["PTT", "CPALL", "KBANK", "AOT", "ADVANC", "SCB", "AAPL", "MSFT", "NVDA", "GOOGL", "TSLA", "KO", "JPM", "XOM"] as const;
/** lib/marketsScience.ts STATIONS. */
export const STATION_IDS = ["BKK", "CNX", "HKT", "KKC", "SIN", "TYO", "LON", "NYC"] as const;
/** routes/media.ts IMAGE_SIZES: the only placeholder files that exist. */
export const IMAGE_PRESETS = ["128x128", "320x240", "640x480", "800x600", "1280x720", "1920x1080"] as const;

// ---------- Parameters shared by many endpoints (the generator emits each once, under components) ----------

const int = (minimum: number, maximum?: number, dflt?: number): Schema => ({ type: "integer", minimum, maximum, default: dflt });
const num = (extra: Omit<Schema, "type">): Schema => ({ type: "number", ...extra });
const str = (extra: Omit<Schema, "type"> = {}): Schema => ({ type: "string", ...extra });
const oneOf = (values: readonly (string | number)[], dflt?: string | number): Schema => ({
  type: typeof values[0] === "number" ? "integer" : "string",
  enum: values,
  default: dflt,
});

const query = (name: string, schema: Schema, description: string, example?: unknown): Param => ({ name, in: "query", schema, description, example });
const path = (name: string, schema: Schema, description: string, example: unknown): Param => ({ name, in: "path", required: true, schema, description, example });
const header = (name: string, schema: Schema, description: string, required = false): Param => ({ name, in: "header", schema, description, required });
const body = (name: string, schema: Schema, description: string, required: boolean, example?: unknown): Param => ({ name, in: "body", schema, description, required, example });

/** A control parameter is accepted as `_name` in the query or as an X-Mock-* header; the query wins when both are sent (lib/sim.ts parseSimParams). */
const control = (q: string, h: string, schema: Schema, description: string, example: unknown): Param[] => [
  { name: q, in: "query", schema, description, example },
  { name: h, in: "header", schema, description: `${description} Header form of ${q}; the query parameter wins if both are sent.`, example },
];

/** Accepted by every endpoint (the simulation middleware reads them before any route runs). */
export const CONTROL_PARAMS: readonly Param[] = [
  ...control("_delay", "X-Mock-Delay", int(0, MAX_DELAY_MS, 0), "Extra wait before the answer, in whole milliseconds. Waiting costs no CPU.", 800),
  ...control("_error", "X-Mock-Error", str(), "Answer with this status (400 to 599) as Problem Details instead; add :rate from 0 to 1 to fail only that share of calls.", "503:0.2"),
  ...control("_region", "X-Mock-Region", oneOf(REGION_IDS, DEFAULT_REGION_ID), "Edge region the request enters at. Its simulated round trip from Bangkok is added to the wait.", "eu-west-1"),
  ...control("_seed", "X-Mock-Seed", { type: "integer" }, "Same seed, same data: markets stop at a fixed time and random answers repeat. X-Mock-Seed in every answer names the seed used, so any call can be replayed.", 42),
];

/** routes/infra.ts and routes/infraPlus.ts read the header first, then the query. Longer ids are cut to 128 characters. */
export const SESSION_PARAMS: readonly Param[] = [
  header("X-Mock-Session", str(), "Names your simulation session, so cache, load-balancer and CDN state is yours alone. Default: one session per IP."),
  query("session", str(), "Query form of X-Mock-Session; the header wins if both are sent.", "my-test-run"),
];

export const RANGE_PARAM: Param = header(
  "Range",
  str(),
  "One byte range, e.g. bytes=0-1023, bytes=900- or bytes=-100. Several ranges at once get the whole file (200).",
);

/** Display names for the Docs' first two levels. The OpenAPI document uses subcategories as tags and categories as tag groups. */
export const CATEGORIES: Record<Category, { name: string; subs: Record<string, { name: string; description: string }> }> = {
  data: {
    name: "Data",
    subs: {
      users: { name: "Users", description: "Fake users for testing CRUD and pagination." },
      stocks: { name: "Stocks & markets", description: "Synthetic quotes, candles and dividends (not real prices)." },
      science: { name: "Scientific statistics", description: "Time series, experiment results and random samples." },
      trading: { name: "Trading", description: "Orders, matched trades and an order book." },
      utilities: { name: "Utilities", description: "HTTP status and request echo helpers." },
    },
  },
  media: {
    name: "Media",
    subs: {
      image: { name: "Image", description: "Preset-size placeholders and photos by seed, all pre-built." },
      video: { name: "Video", description: "MP4 with Range and multi-bitrate HLS." },
      audio: { name: "Audio", description: "Sine tones and sample files." },
    },
  },
  streaming: {
    name: "Streaming",
    subs: {
      sse: { name: "Server-Sent Events", description: "Event streams and LLM-style token streams." },
      ws: { name: "WebSocket", description: "Echo rooms." },
    },
  },
  graphql: {
    name: "GraphQL",
    subs: {
      queries: { name: "Queries", description: "Queries with Relay-style pagination and partial errors." },
      subscriptions: { name: "Subscriptions", description: "Live events over graphql-ws." },
    },
  },
  infra: {
    name: "Infra Simulation",
    subs: {
      caching: { name: "Caching", description: "A TTL cache that answers MISS, HIT or STALE, with purge." },
      lb: { name: "Load Balancing", description: "Round-robin, least-conn, ip-hash and weighted, with node failures." },
      cdn: { name: "CDN", description: "Edge PoPs, origin shield and invalidation." },
      latency: { name: "Region Latency", description: "Simulated latency between regions, and failover." },
    },
  },
};

// ---------- The catalog ----------

const e = (category: Category, sub: string, method: Method, p: string, title: string, spec: Omit<CatalogEntry, "category" | "sub" | "method" | "path" | "title" | "implemented">): CatalogEntry =>
  ({ category, sub, method, path: p, title, implemented: true, ...spec });

const json = (status: number, description: string, example: unknown, headers?: Record<string, string>): Reply =>
  ({ status, description, contentType: "application/json", example, headers });

const sym = path("sym", oneOf(SYMBOLS), "Symbol, case-insensitive. Others answer 404.", "PTT");

// Examples are real answers from the local Worker (mostly with _seed=42), shortened to a few items.
const USER = {
  id: 1, name: "Karson Crooks", username: "karson_crooks", email: "karson_crooks@example.com", phone: "+14878236984",
  avatar: "/v1/image/128x128?seed=1", company: "Bednar, Ryan and Dibbert",
  address: { city: "North Kody", country: "French Southern Territories", lat: 9.7872, lng: 109.6734 }, createdAt: "2025-08-24T18:34:00.828Z",
};

export const CATALOG: CatalogEntry[] = [
  // ----- data / users -----
  e("data", "users", "GET", "/users", "List users", {
    description: "Users page by page, with totals in `meta` and paging URLs in `links`. Without _seed a fixed seed is used, so the list is stable; the same _seed always gives the same users. `q` searches the names of all 500 users.",
    params: [
      query("page", int(1, undefined, 1), "Page to return."),
      query("limit", int(1, 25, 10), "Users per page. Capped at 25: a 50-user page measured over the 10 ms CPU limit of Workers Free."),
      query("q", str({ maxLength: 64 }), "Case-insensitive search in user names.", "karson"),
    ],
    success: json(200, "A page of users.", {
      data: [USER],
      meta: { page: 1, limit: 1, total: 500 },
      links: { self: "/v1/users?limit=1&_seed=42&page=1", first: "/v1/users?limit=1&_seed=42&page=1", last: "/v1/users?limit=1&_seed=42&page=500", next: "/v1/users?limit=1&_seed=42&page=2", prev: null },
    }, { "X-Total-Count": "Users matching the request (500 without q)." }),
  }),
  e("data", "users", "GET", "/users/{id}", "Get a user", {
    description: "One user by id. The same id and seed always give the same user.",
    params: [path("id", int(1, 500), "User id, 1 to 500.", 1)],
    success: json(200, "The user.", USER),
    errors: { 404: "No user with that id (ids run from 1 to 500)." },
  }),
  e("data", "users", "POST", "/users", "Create a user", {
    description: "Validates a new user and answers 201 as a real create would, with a Location header, but stores nothing: request bodies are never kept.",
    params: [
      body("name", str({ minLength: 1, maxLength: 100 }), "User name (trimmed).", true, "Mina"),
      body("email", str({ format: "email", maxLength: 200 }), "Email address.", true, "mina@example.com"),
    ],
    success: json(201, "The user as it would have been created.", { id: 501, name: "Mina", email: "mina@example.com", createdAt: "2026-12-20T06:04:14.453Z", note: "Simulated: nothing was saved." }, { Location: "URL of the new user, /v1/users/501." }),
    errors: { 422: "Validation failed; `errors` lists each invalid field." },
  }),

  // ----- data / stocks -----
  e("data", "stocks", "GET", "/stocks/quotes", "Stock quotes", {
    description: "Latest synthetic price, change, volume and currency for several symbols. Without _seed every market endpoint shares one live market on the real clock, so prices move between calls; with _seed the clock stops and answers repeat. Unknown symbols do not fail the call: they are listed in `meta.notFound`.",
    params: [
      query("symbols", str({ maxLength: 200 }), `Comma-separated symbols, at most 20, case-insensitive. Default: every known symbol (${SYMBOLS.join(", ")}).`, "PTT,AAPL"),
      query("market", oneOf(["ALL", "SET", "NASDAQ", "NYSE"], "ALL"), "Only symbols listed on this exchange; case-insensitive."),
    ],
    success: json(200, "Quotes for the known symbols.", {
      data: [
        { symbol: "PTT", name: "PTT PCL", market: "SET", currency: "THB", price: 35.25, change: 0.25, changePct: 0.71, prevClose: 35, volume: 12432400, time: "2026-12-01T08:00:00Z" },
        { symbol: "AAPL", name: "Apple Inc.", market: "NASDAQ", currency: "USD", price: 245.02, change: 2.09, changePct: 0.86, prevClose: 242.93, volume: 10798736, time: "2026-12-01T08:00:00Z" },
      ],
      meta: { count: 2, market: "all", notFound: [], asOf: "2026-12-01T08:00:00Z" },
    }),
  }),
  e("data", "stocks", "GET", "/stocks/{sym}/candles", "Candles (OHLCV)", {
    description: "Open, high, low, close and volume candles for one symbol, oldest first; 1m to 1d candles skip weekends. At most 500 candles: when the range holds more, the newest 500 are kept and `meta.truncated` is true.",
    params: [
      sym,
      query("interval", oneOf(["1m", "5m", "1h", "1d", "1w", "1M"], "1d"), "Candle length."),
      query("from", str(), "Start: a date (2026-12-10) or an ISO date-time with a zone. Default: 30 days before `to`.", "2026-11-25"),
      query("to", str(), "End: a date (that whole day is included) or an ISO date-time with a zone. Default: now (the frozen market time with _seed).", "2026-11-26"),
    ],
    success: json(200, "The candles.", {
      symbol: "PTT", interval: "1d", currency: "THB",
      candles: [{ t: "2026-11-25", o: 34.25, h: 35, l: 34.25, c: 34.75, v: 55893900 }, { t: "2026-11-26", o: 34.75, h: 34.75, l: 34.25, c: 34.5, v: 33364200 }],
      meta: { count: 2, truncated: false, asOf: "2026-12-01T08:00:00Z" },
    }),
    errors: { 404: "Unknown symbol." },
  }),
  e("data", "stocks", "GET", "/stocks/{sym}/dividends", "Dividends", {
    description: "Dividend history, newest first: ex-dividend date, pay date and amount per share. TSLA pays none.",
    params: [sym, query("years", int(0, 10, 5), "Years of history; 0 gives an empty list.")],
    success: json(200, "The dividends.", { symbol: "PTT", currency: "THB", dividends: [{ xd: "2026-08-24", paid: "2026-09-11", amount: 1.06 }, { xd: "2026-04-10", paid: "2026-04-24", amount: 1.09 }] }),
    errors: { 404: "Unknown symbol." },
  }),

  // ----- data / science -----
  e("data", "science", "GET", "/science/climate", "Climate series", {
    description: "A synthetic daily series (the last 30 days) or monthly series (the last 12 months) for one weather station.",
    params: [
      query("station", oneOf(STATION_IDS, "BKK"), "Station id, case-insensitive. Others answer 404."),
      query("metric", oneOf(["temp", "humidity", "co2"], "temp"), "temp (°C), humidity (%) or co2 (ppm)."),
      query("agg", oneOf(["day", "month"], "day"), "Daily or monthly values."),
    ],
    success: json(200, "The series.", { station: "BKK", name: "Bangkok", metric: "temp", unit: "°C", agg: "month", series: [{ t: "2025-12", value: 28 }, { t: "2026-01", value: 29.1 }] }),
    errors: { 404: "Unknown station." },
  }),
  e("data", "science", "GET", "/science/experiments/{id}", "Experiment results", {
    description: "Repeated measurements of one synthetic experiment, with mean, standard deviation and 95% confidence interval. Any well-formed id is valid: the id decides what is measured, so exp-7 is always the same experiment.",
    params: [
      path("id", str({ pattern: "^[A-Za-z0-9_-]{1,64}$" }), "Experiment id: letters, digits, dash and underscore, up to 64 characters.", "exp-7"),
      query("runs", int(2, 1000, 10), "Number of measurements."),
    ],
    success: json(200, "The measurements and their statistics.", { id: "exp-7", quantity: "response time", unit: "ms", runs: 3, values: [113, 113, 138], mean: 121.3, std: 14.4, ci95: [85.5, 157.2] }),
  }),
  e("data", "science", "GET", "/science/distributions", "Random samples", {
    description: "Random samples from a normal, exponential, Poisson or binomial distribution. Unseeded calls differ every time; send the X-Mock-Seed you got back as _seed to replay one.",
    params: [
      query("type", oneOf(["normal", "exponential", "poisson", "binomial"], "normal"), "Distribution."),
      query("n", int(1, 2000, 100), "Number of samples."),
      query("mu", num({ minimum: -1e6, maximum: 1e6, default: 0 }), "Mean (normal)."),
      query("sigma", num({ exclusiveMinimum: 0, maximum: 1e6, default: 1 }), "Standard deviation (normal)."),
      query("rate", num({ exclusiveMinimum: 0, maximum: 1e6, default: 1 }), "Rate (exponential)."),
      query("lambda", num({ exclusiveMinimum: 0, maximum: 100, default: 4 }), "Mean (poisson)."),
      query("trials", int(1, 100, 10), "Number of trials (binomial)."),
      query("p", num({ minimum: 0, maximum: 1, default: 0.5 }), "Success probability (binomial)."),
    ],
    success: json(200, "The samples.", { type: "normal", n: 3, params: { mu: 0, sigma: 1 }, samples: [-0.3487, 0.4946, -0.4499] }),
  }),

  // ----- data / trading -----
  e("data", "trading", "POST", "/orders", "Place an order", {
    description: "Validates an order and matches it against the book GET /orderbook/{sym} shows, then answers 201 as an exchange would; nothing is stored. A limit buy below the best ask comes back `open`, a market order `filled`, and an order larger than the visible book `partial`.",
    params: [
      body("symbol", str({ minLength: 1, maxLength: 12 }), "Symbol, case-insensitive.", true, "PTT"),
      body("side", oneOf(["buy", "sell"]), "Buy or sell.", true, "buy"),
      body("type", oneOf(["limit", "market"], "limit"), "Limit or market order.", false, "limit"),
      body("price", num({ exclusiveMinimum: 0, maximum: 1e6 }), "Limit price, on the exchange's tick size. Required for limit orders; ignored for market orders.", false, 33),
      body("qty", int(1, 100_000_000), "Shares, a multiple of the board lot (100 on SET, 1 on NASDAQ and NYSE).", true, 100),
    ],
    success: json(201, "The order as the exchange accepted it.", { id: "ord_4484987a", symbol: "PTT", side: "buy", type: "limit", price: 33, qty: 100, status: "open", filledQty: 0, avgFillPrice: null, fee: 0, currency: "THB", createdAt: "2026-12-01T08:00:00Z", note: "Simulated: nothing was saved." }),
    errors: { 422: "Validation failed (unknown symbol, board lot, tick size, missing price); `errors` lists each field." },
  }),
  e("data", "trading", "GET", "/trades", "List trades", {
    description: "One synthetic account's fills, newest first, with price, quantity, fee and time. `links.next` carries a cursor for infinite scroll; trades never shift under a cursor.",
    params: [
      query("status", oneOf(["filled", "partial", "cancelled"], "filled"), "Only trades with this status."),
      query("limit", int(1, 50, 20), "Trades per page."),
      query("cursor", int(0), "Where to continue, from `links.next`."),
    ],
    success: json(200, "A page of trades.", {
      data: [{ id: "tr_48143", orderId: "ord_a6854898", symbol: "TSLA", side: "sell", price: 277.65, qty: 5, fee: 2.22, currency: "USD", status: "filled", time: "2026-12-01T07:53:17Z" }],
      meta: { status: "filled", limit: 1, count: 1 },
      links: { self: "/v1/trades?limit=1&_seed=42&status=filled", next: "/v1/trades?limit=1&_seed=42&status=filled&cursor=48142" },
    }),
  }),
  e("data", "trading", "GET", "/orderbook/{sym}", "Order book", {
    description: "Bid and ask levels as [price, quantity] pairs, best first, from the same market as the quotes.",
    params: [sym, query("depth", int(1, 25, 20), "Price levels per side.")],
    success: json(200, "The book.", { symbol: "PTT", currency: "THB", bids: [[35.25, 20500], [35, 36400]], asks: [[35.5, 11500], [35.75, 21500]], asOf: "2026-12-01T08:00:00Z" }),
    errors: { 404: "Unknown symbol." },
  }),

  // ----- data / utilities -----
  e("data", "utilities", "GET", "/status/{code}", "Return a status", {
    description: "Answers with the status you ask for and the body {\"status\": code}, also for 4xx and 5xx (not Problem Details). 204 and 304 come with no body.",
    params: [path("code", int(200, 599), "Status to answer with, 200 to 599.", 200)],
    success: json(200, "The status from the path (here 200).", { status: 200 }),
  }),
  e("data", "utilities", "GET", "/echo", "Echo request", {
    description: "Reflects the request: method, path, query (every value as an array), headers and your IP. Cookie and Authorization headers are never reflected.",
    params: [],
    success: json(200, "What the API received.", { method: "GET", path: "/v1/echo", query: { x: ["1"] }, headers: { accept: "*/*", "x-trace": "demo" }, ip: "203.0.113.7" }),
  }),

  // ----- media -----
  e("media", "image", "GET", "/image/{w}x{h}", "Placeholder image", {
    description: `A pre-built JPEG placeholder in one of the preset sizes: ${IMAGE_PRESETS.join(", ")}. Nothing is rendered on request (Workers Free allows 10 ms of CPU), so other sizes answer 404 with the list.`,
    params: [
      path("w", oneOf([...new Set(IMAGE_PRESETS.map((s) => Number(s.split("x")[0])))]), "Width in pixels (preset sizes only).", 800),
      path("h", oneOf([...new Set(IMAGE_PRESETS.map((s) => Number(s.split("x")[1])))]), "Height in pixels (preset sizes only).", 600),
    ],
    success: { status: 200, description: "The image.", contentType: "image/jpeg" },
    errors: { 404: "Not a preset size; `sizes` lists them." },
    range: true,
  }),
  e("media", "image", "GET", "/image/photo/{seed}", "Photo by seed", {
    description: "A pre-built synthetic 4:3 picture chosen by seed: the same seed always shows the same picture.",
    params: [
      path("seed", str(), "Any text.", "coffee"),
      query("w", oneOf([400, 800, 1200, 1600], 1200), "Width in pixels; the height is w × 3/4."),
    ],
    success: { status: 200, description: "The picture.", contentType: "image/jpeg" },
    range: true,
  }),
  e("media", "video", "GET", "/video/sample.mp4", "MP4 with Range", {
    description: "A short MP4 sample. Send Range to get 206 Partial Content (one range; the Worker slices the file).",
    params: [],
    success: { status: 200, description: "The whole file.", contentType: "video/mp4" },
    range: true,
  }),
  e("media", "video", "GET", "/video/hls/master.m3u8", "HLS playlist", {
    description: "HLS master playlist with five renditions from 240p to 1080p. Its relative URIs (720p.m3u8, 720p_000.ts, ...) resolve to the same folder, which serves the variant playlists and MPEG-TS segments.",
    params: [],
    success: {
      status: 200,
      description: "The master playlist.",
      contentType: "application/vnd.apple.mpegurl",
      example: [
        "#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS",
        '#EXT-X-STREAM-INF:BANDWIDTH=206800,AVERAGE-BANDWIDTH=188301,CODECS="avc1.4d401e",RESOLUTION=426x240,FRAME-RATE=24.000', "240p.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=359456,AVERAGE-BANDWIDTH=313735,CODECS="avc1.4d401e",RESOLUTION=640x360,FRAME-RATE=24.000', "360p.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=548208,AVERAGE-BANDWIDTH=491808,CODECS="avc1.4d401e",RESOLUTION=854x480,FRAME-RATE=24.000', "480p.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=1000912,AVERAGE-BANDWIDTH=863296,CODECS="avc1.4d401f",RESOLUTION=1280x720,FRAME-RATE=24.000', "720p.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=1651392,AVERAGE-BANDWIDTH=1509415,CODECS="avc1.4d4028",RESOLUTION=1920x1080,FRAME-RATE=24.000', "1080p.m3u8",
        "",
      ].join("\n"),
    },
    range: true,
  }),
  e("media", "audio", "GET", "/audio/tone", "Generate a tone", {
    description: "A WAV sine tone (16-bit mono, 44.1 kHz) assembled from a pre-built one-second loop of that frequency.",
    params: [
      query("freq", oneOf([110, 220, 440, 880, 1000, 2000, 4000], 440), "Frequency in Hz; only these have a pre-built loop."),
      query("dur", num({ exclusiveMinimum: 0, maximum: 30, default: 3 }), "Length in seconds."),
    ],
    success: { status: 200, description: "The tone.", contentType: "audio/wav" },
    range: true,
  }),
  e("media", "audio", "GET", "/audio/sample.{ext}", "Sample files", {
    description: "A short audio sample as MP3 (audio/mpeg), WAV (audio/wav) or Ogg (audio/ogg).",
    params: [path("ext", oneOf(["mp3", "wav", "ogg"]), "File format.", "mp3")],
    success: { status: 200, description: "The file.", contentType: "audio/*" },
    errors: { 404: "Unsupported format." },
    range: true,
  }),

  // ----- streaming -----
  e("streaming", "sse", "GET", "/stream/sse", "Event stream", {
    description: "Server-Sent Events: one `tick` event per interval (a random-walk price), then a `done` event. Out-of-range values are clamped, and count × interval may be at most 5 minutes.",
    params: [
      query("count", int(1, 300, 10), "Number of tick events."),
      query("interval", int(100, 10_000, 1000), "Milliseconds between events."),
    ],
    success: {
      status: 200,
      description: "The event stream.",
      contentType: "text/event-stream",
      example: 'event: tick\ndata: {"seq":1,"price":100.2,"at":1797746699382}\nid: 1\n\nevent: tick\ndata: {"seq":2,"price":100.1,"at":1797746699488}\nid: 2\n\nevent: done\ndata: {"sent":2}\n\n',
    },
  }),
  e("streaming", "sse", "GET", "/stream/llm", "Token stream", {
    description: "A simulated chat-model reply streamed token by token as OpenAI chat.completion.chunk events (data-only, ending with `data: [DONE]`), plus a flat `delta` string on every event. The text mixes Thai, English, Markdown and emoji; the same _seed gives the same text. tokens ÷ tps may be at most 5 minutes.",
    params: [
      query("tokens", int(1, 500, 100), "Number of tokens. Capped at 500 so the whole stream fits one request's CPU budget."),
      query("tps", int(1, 100, 20), "Tokens per second."),
    ],
    success: {
      status: 200,
      description: "The token stream.",
      contentType: "text/event-stream",
      example: [
        'data: {"id":"chatcmpl-16","object":"chat.completion.chunk","created":1797746703,"model":"esapi-mock-1","choices":[{"index":0,"delta":{"role":"assistant","content":""},"finish_reason":null}],"delta":""}',
        'data: {"id":"chatcmpl-16","object":"chat.completion.chunk","created":1797746703,"model":"esapi-mock-1","choices":[{"index":0,"delta":{"content":"Markdown"},"finish_reason":null}],"delta":"Markdown"}',
        'data: {"id":"chatcmpl-16","object":"chat.completion.chunk","created":1797746703,"model":"esapi-mock-1","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"delta":""}',
        "data: [DONE]",
        "",
      ].join("\n\n"),
    },
  }),
  e("streaming", "ws", "WS", "/ws/echo", "Echo socket", {
    description: "A WebSocket room: every message is sent back, with a server timestamp, to every socket in the room, yours included. A room holds up to 50 sockets.",
    params: [
      header("Upgrade", oneOf(["websocket"]), "Must be websocket.", true),
      query("room", str({ default: "lobby" }), "Room to join; names longer than 64 characters are cut.", "lobby"),
    ],
    success: {
      status: 101,
      description: "Switching Protocols: the socket is open.",
      example: [
        { receive: { type: "welcome", sockets: 1, at: 1797746933562 } },
        { send: "hello" },
        { receive: { type: "message", data: "hello", at: 1797746933788 } },
      ],
    },
    errors: { 426: "Not a WebSocket upgrade." },
  }),

  // ----- graphql -----
  e("graphql", "queries", "POST", "/graphql", "Query", {
    description: "GraphQL over HTTP: users, posts, products and orders with relations and Relay-style pagination. The body is read as JSON whatever its Content-Type. A client that accepts application/graphql-response+json gets 400 for a request that never executed (parse or validation errors); others get 200 with `errors`. Subscriptions run over WebSocket on GET /graphql.",
    params: [
      query("errors", oneOf(["partial"]), "partial makes relation fields fail, to test partial data with errors[]."),
      body("query", str({ minLength: 1 }), "GraphQL document.", true, "{ users(first: 2) { edges { node { name } } } }"),
      body("variables", { type: "object" }, "Variables.", false),
      body("operationName", str(), "Operation to run when the document has several.", false),
    ],
    success: json(200, "The GraphQL result.", { data: { users: { edges: [{ node: { name: "Karson Crooks" } }, { node: { name: "Robin Emard" } }] } } }),
    errors: { 413: "Body over 16,384 characters." },
  }),
  e("graphql", "queries", "POST", "/graphql?errors=partial", "Partial errors", {
    description: "Relation fields such as orders fail with a SIMULATED_ERROR, so the answer has partial data plus errors[] with paths, as the GraphQL spec describes.",
    params: [],
    success: json(200, "Partial data with errors.", {
      data: { users: { edges: [{ node: { name: "Karson Crooks", orders: null } }] } },
      errors: [{ message: "orders unavailable", locations: [{ line: 1, column: 41 }], path: ["users", "edges", 0, "node", "orders"], extensions: { code: "SIMULATED_ERROR" } }],
    }),
  }),
  e("graphql", "subscriptions", "WS", "/graphql", "Subscribe", {
    description: "Subscriptions orderUpdated and tickerPrice over the graphql-transport-ws protocol (the graphql-ws client library). Send connection_init within 10 seconds. Per connection: up to 5 subscriptions, 5 minutes, and a cost budget of 200 points. The same URL opened in a browser serves the GraphiQL sandbox.",
    params: [
      header("Upgrade", oneOf(["websocket"]), "websocket to open a subscription socket. Without it, a browser (Accept: text/html) gets GraphiQL."),
      header("Sec-WebSocket-Protocol", oneOf(["graphql-transport-ws"]), "Offer graphql-transport-ws, or nothing. Other subprotocols are refused with 400."),
    ],
    success: {
      status: 101,
      description: "Switching Protocols: the graphql-transport-ws socket is open.",
      example: [
        { send: { type: "connection_init" } },
        { receive: { type: "connection_ack" } },
        { send: { id: "1", type: "subscribe", payload: { query: "subscription { orderUpdated { id status } }" } } },
        { receive: { id: "1", type: "next", payload: { data: { orderUpdated: { id: "ord_00dd", status: "filled" } } } } },
        { send: { id: "1", type: "complete" } },
      ],
    },
    alternatives: [{ status: 200, description: "The GraphiQL sandbox, for a browser (Accept: text/html).", contentType: "text/html" }],
  }),

  // ----- infra -----
  e("infra", "caching", "GET", "/infra/cache/{key}", "Cached read", {
    description: "Reads a key through a simulated cache kept per session: the first read is a MISS, reads within ttl are a HIT, and the first read after ttl is a STALE refresh that starts a new ttl.",
    params: [
      path("key", str({ pattern: "^[A-Za-z0-9._-]{1,128}$" }), "Cache key: letters, digits, dot, dash and underscore, up to 128 characters.", "demo"),
      query("ttl", int(1, 3600, 30), "Seconds a stored value stays fresh. Out-of-range values are clamped."),
    ],
    success: json(200, "The value and what the cache did.", {
      data: { key: "demo", value: "value-of-demo", storedAt: "2026-12-20T06:05:14.306Z" },
      cache: { status: "MISS", key: "demo", ageSec: 0, ttlSec: 10, storedAt: 1797746714306 },
    }, {
      "X-Mock-Cache": "HIT, MISS or STALE.",
      "X-Cache": "Same as X-Mock-Cache, for older clients.",
      Age: "Seconds since the value was stored.",
      "Cache-Control": "max-age set to the ttl.",
    }),
    session: true,
  }),
  e("infra", "caching", "PURGE", "/infra/cache/{key}", "Purge a key", {
    description: "Removes one key from your session's cache, or every key with *. DELETE is accepted too.",
    params: [path("key", str({ pattern: "^([A-Za-z0-9._-]{1,128}|\\*)$" }), "Cache key, or * for every key in the session.", "demo")],
    success: json(200, "How many keys were removed.", { purged: 1 }),
    session: true,
  }),
  e("infra", "lb", "GET", "/infra/lb", "Balanced request", {
    description: "Sends the request through a simulated load balancer in front of node-a, node-b and node-c. The chosen node is in X-Mock-Backend and the body. Each node takes 20 to 200 ms (from the seed) to answer, which is what least-conn reacts to.",
    params: [
      query("algo", oneOf(["round-robin", "least-conn", "ip-hash", "weighted"], "round-robin"), "Balancing algorithm."),
      query("w", str(), "Weights for algo=weighted, required there: a whole number from 1 to 100 per node, in node order.", "5,3,1"),
    ],
    success: json(200, "The node that served the request and the pool's state.", {
      served: true, backend: "node-a", algo: "round-robin",
      nodes: { "node-a": { status: "up", connections: 1 }, "node-b": { status: "up", connections: 0 }, "node-c": { status: "up", connections: 0 } },
    }, { "X-Mock-Backend": "The node that served the request." }),
    errors: { 503: "Every node is down; Retry-After says when the first one is back." },
    session: true,
  }),
  e("infra", "lb", "POST", "/infra/lb/nodes/{id}/down", "Take a node down", {
    description: "Takes a node out of your session's pool for 2 minutes, until its simulated health check passes again.",
    params: [path("id", oneOf(["node-a", "node-b", "node-c"]), "Node to take down.", "node-b")],
    success: json(200, "The node and when it comes back.", { node: "node-b", status: "down", downUntil: "2026-12-20T06:07:25.550Z" }),
    errors: { 404: "Unknown node." },
    session: true,
  }),
  e("infra", "cdn", "GET", "/infra/cdn/asset/{file}", "Edge asset", {
    description: "Fetches a file through the edge PoP of the _region you enter at, optionally via an origin shield, and describes the delivery: cache status, route and the simulated wait (also in Server-Timing). No file bytes are sent.",
    params: [
      path("file", str({ pattern: "^[A-Za-z0-9._-]{1,128}$" }), "File name: letters, digits, dot, dash and underscore, up to 128 characters.", "logo.png"),
      query("shield", oneOf(["on", "off"], "off"), "on routes edge misses through the origin shield."),
    ],
    success: json(200, "How the file was delivered.", {
      file: "logo.png", pop: "BKK1", cache: "MISS", shield: "MISS", ageSec: 0,
      route: ["BKK1", "SIN1 (shield)", "us-east-1 (origin)"], simulated: true,
    }, {
      "X-Mock-PoP": "Edge PoP that answered.",
      "X-Mock-Cache": "HIT or MISS at that PoP.",
      Age: "Seconds the PoP has held the file.",
      "Cache-Control": "public, max-age=3600.",
    }),
    session: true,
  }),
  e("infra", "cdn", "POST", "/infra/cdn/invalidate", "Invalidate", {
    description: "Invalidates files in your session's CDN cache and reports each PoP's propagation: done at the PoP you entered at, pending elsewhere with an ETA that grows with distance.",
    params: [
      body("paths", { type: "array", items: str({ maxLength: 256 }), minItems: 1, maxItems: 10 }, "Files to invalidate, like /logo.png (a /v1/infra/cdn/asset/ prefix is accepted), or /* for all.", true, ["/logo.png"]),
    ],
    success: json(202, "Accepted; propagation per PoP.", {
      id: "inv_1", paths: ["/logo.png"], copies: 2,
      pops: { BKK1: "done", SIN1: "pending", SYD1: "pending", NRT1: "pending", BOM1: "pending", DUB1: "pending", FRA1: "pending", IAD1: "pending", PDX1: "pending", GRU1: "pending" },
      etaMs: { BKK1: 0, SIN1: 700, SYD1: 3250, NRT1: 1800, BOM1: 2400, DUB1: 4800, FRA1: 4450, IAD1: 5700, PDX1: 4650, GRU1: 7950 },
    }),
    errors: { 422: "paths missing, more than 10, or not file names." },
    session: true,
  }),
  e("infra", "latency", "GET", "/infra/latency", "Region to region", {
    description: "Waits a simulated round trip between two regions plus seeded jitter, and reports both (also in Server-Timing).",
    params: [
      query("from", oneOf(["auto", ...REGION_IDS], "auto"), "Source region; auto is the _region edge you entered at."),
      { ...query("to", oneOf(REGION_IDS), "Destination region.", "us-east-1"), required: true },
    ],
    success: json(200, "The simulated round trip.", { from: "ap-southeast-7", to: "us-east-1", rttMs: 228, jitterMs: 19, simulated: true }),
  }),
  e("infra", "latency", "GET", "/infra/failover", "Region failover", {
    description: "Routes to a primary region. With fail=true the primary is down, so the request fails over to its secondary and the failed attempt's time is added. X-Mock-Region names the region that answered.",
    params: [
      query("primary", oneOf(REGION_IDS), "Primary region. Default: the _region edge you entered at.", "eu-west-1"),
      query("fail", { type: "boolean", default: false }, "Simulate the primary region failing."),
    ],
    success: json(200, "Which region served the request, and the simulated latency.", { servedBy: "eu-central-1", failover: true, primary: "eu-west-1", secondary: "eu-central-1", latencyMs: 374 }, {
      "X-Mock-Region": "The region that served the request.",
    }),
  }),
];

