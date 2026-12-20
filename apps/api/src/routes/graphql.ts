import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../env";
import { DEFAULT_DATA_SEED } from "../lib/fake";
import { execute, GraphQLError, prepare, type ExecutionResult, type GraphQLRequest } from "../lib/graphql";
import { newContext, schema } from "../lib/graphqlSchema";
import { GRAPHQL_WS_PROTOCOL, serveGraphqlWs, type WsLimits } from "../lib/graphqlWs";
import { problem } from "../lib/problem";
import { MAX_STREAM_SECONDS } from "./stream";

/**
 * GraphQL endpoint (all under /v1):
 *   POST /graphql                  queries with variables (GraphQL over HTTP)
 *   POST /graphql?errors=partial   relation fields fail: partial data plus errors[], per the spec
 *   GET  /graphql + Upgrade        subscriptions orderUpdated and tickerPrice over graphql-ws
 *   GET  /graphql in a browser     GraphiQL sandbox (the Docs quick guide points here)
 *
 * Engine choice, measured 20 Dec 2026 (wrangler bundles timed in Node; the build machine was at
 * 100% CPU from parallel jobs, so read the ratios, not the absolute values; 9 fresh processes each,
 * medians, request times minus a plain Hono baseline, Node's own fetch classes warmed up first):
 *                       added bundle (raw / gzip)   first request   warm request
 *   graphql-js 17.1        +415 / +72 KiB            ~56 ms          ~1.1 ms
 *   GraphQL Yoga 6.2       +888 / +168 KiB           ~57 ms          ~0.8 ms
 *   hand-rolled (lib/)      +66 / +18 KiB            ~15 ms          ~0.6 ms
 * (graphql-js and Yoga sizes are the library alone; the hand-rolled size is every GraphQL file.)
 * The hand-rolled row runs the real schema and data; the other two ran trivial resolvers. A CPU
 * profile put about 80% of the hand-rolled warm time in data generation, not in the engine.
 * Bundle size does not matter (Workers Free allows 64 MiB uncompressed); first-request CPU on a
 * cold isolate does, against the 10 ms limit, so the engine is lib/graphql.ts, checked against
 * graphql-js for identical results (introspection round trip and a query corpus).
 */
export const graphql = new Hono<AppEnv>();

/** GraphiQL's introspection query is ~1.5 KB; 16 KB leaves room for any hand-written query. */
export const MAX_BODY_CHARS = 16_384;
/**
 * The same limit in bytes, for reading the body: a UTF-16 code unit takes at most 3 bytes in
 * UTF-8, so no body within MAX_BODY_CHARS is cut off. bodyLimit refuses a larger Content-Length
 * before reading anything, and stops reading a chunked body as soon as it passes this size, so an
 * oversized body is never read into memory (c.req.text() alone would read all of it first).
 */
const MAX_BODY_BYTES = MAX_BODY_CHARS * 3;
const tooLarge = (c: Context<AppEnv>) => problem(c, 413, "Body too large", `A GraphQL request may be at most ${MAX_BODY_CHARS} characters.`);

/**
 * WebSocket limits. maxConnectionCost keeps one connection's total CPU low even if Workers counts
 * the whole connection against the 10 ms limit (undocumented; see lib/graphqlWs.ts). Measured warm
 * per event (stream.next + execute + JSON): tickerPrice ~4 us, orderUpdated with user name ~13 us,
 * orderUpdated with a faker-built user (e.g. user { email }) ~80 us. An event spends 1 point plus
 * its cost points: a tick is 1 point, an order event with user { name } 2, with user { email } 3.
 * 200 points caps the costliest common case at ~67 faker events (~5 ms, plus a few ms for the
 * cold first event) and gives a tickerPrice stream 198 ticks (3 min 18 s) per connection: the
 * connection_init and subscribe messages cost a point each (lib/graphqlWs.ts MESSAGE_CHARS_PER_POINT).
 */
export const WS_LIMITS: WsLimits = {
  initTimeoutMs: 10_000,
  maxLifetimeMs: MAX_STREAM_SECONDS * 1000,
  maxSubscriptions: 5,
  maxConnectionCost: 200,
  maxMessageChars: MAX_BODY_CHARS,
};

/** Data seed rule shared with REST /users (routes/data.ts): the caller's _seed, else a fixed one. */
const dataSeed = (c: Context<AppEnv>) => {
  const sim = c.get("sim");
  return sim.seeded ? sim.seed : DEFAULT_DATA_SEED;
};

/** Checks the JSON body's shape. The Docs curl sample sends no Content-Type, so any type is read as JSON. */
export function parseGraphQLBody(text: string): GraphQLRequest | string {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return 'The body must be JSON: {"query": "...", "variables": {...}}.';
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return "The body must be a JSON object.";
  const { query, variables, operationName } = body as Record<string, unknown>;
  if (typeof query !== "string" || query.trim() === "") return '"query" must be a non-empty string.';
  if (variables != null && (typeof variables !== "object" || Array.isArray(variables))) return '"variables" must be an object.';
  if (operationName != null && typeof operationName !== "string") return '"operationName" must be a string.';
  return { query, variables: variables as Record<string, unknown> | null | undefined, operationName: operationName as string | null | undefined };
}

/**
 * GraphQL over HTTP (graphql.github.io/graphql-over-http): a client that accepts
 * application/graphql-response+json gets 400 for requests that never executed (parse,
 * validation, variables); a classic application/json client gets 200 with the errors.
 */
function respond(c: Context<AppEnv>, result: ExecutionResult, executed: boolean) {
  const modern = (c.req.header("accept") ?? "").includes("application/graphql-response+json");
  return c.body(JSON.stringify(result), modern && !executed ? 400 : 200, {
    "Content-Type": modern ? "application/graphql-response+json; charset=utf-8" : "application/json; charset=utf-8",
  });
}

graphql.post("/graphql", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge }), async (c) => {
  const errorsMode = c.req.query("errors");
  if (errorsMode !== undefined && errorsMode !== "partial") {
    return problem(c, 400, "Invalid query", "errors accepts only the value partial.");
  }
  const text = await c.req.text();
  if (text.length > MAX_BODY_CHARS) return tooLarge(c);
  const req = parseGraphQLBody(text);
  if (typeof req === "string") return problem(c, 400, "Invalid GraphQL request", req);

  const p = prepare(schema, req);
  if ("errors" in p) return respond(c, { errors: p.errors }, false);
  if (p.prepared.op.operation === "subscription") {
    const e = new GraphQLError("Subscriptions run over WebSocket: connect a graphql-ws client to this URL (wss://).", {
      extensions: { code: "BAD_REQUEST" },
    });
    return respond(c, { errors: [e] }, false);
  }
  const sim = c.get("sim");
  const ctx = newContext(dataSeed(c), sim.seed, errorsMode === "partial", sim.seeded);
  return respond(c, execute(schema, p.prepared, ctx), true);
});

graphql.get("/graphql", (c) => {
  if (c.req.header("upgrade")?.toLowerCase() === "websocket") return upgrade(c);
  if ((c.req.header("accept") ?? "").includes("text/html")) return c.html(SANDBOX_HTML);
  return problem(
    c,
    400,
    "Use POST or a WebSocket",
    "Send queries with POST /v1/graphql, connect a graphql-ws client for subscriptions, or open this URL in a browser for the GraphiQL sandbox.",
  );
});

function upgrade(c: Context<AppEnv>) {
  const offered = (c.req.header("sec-websocket-protocol") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (offered.length > 0 && !offered.includes(GRAPHQL_WS_PROTOCOL)) {
    // Refused at the handshake: a client that offers only other subprotocols (such as the legacy
    // "graphql-ws" of subscriptions-transport-ws) fails any handshake that does not pick one of
    // them (WHATWG WebSocket spec), so a 4406 close frame would never reach it. Measured: 1006.
    return problem(c, 400, "Unsupported WebSocket subprotocol", `Use the ${GRAPHQL_WS_PROTOCOL} subprotocol (the graphql-ws client library).`);
  }
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
  server.accept();
  const seed = dataSeed(c);
  const { seed: streamSeed, seeded } = c.get("sim");
  serveGraphqlWs(server, schema, { make: () => newContext(seed, streamSeed, false, seeded), spent: (ctx) => ctx.cost }, WS_LIMITS);
  // Echo the subprotocol only when the client offered it (plain wscat offers none).
  const headers: Record<string, string> = offered.length > 0 ? { "Sec-WebSocket-Protocol": GRAPHQL_WS_PROTOCOL } : {};
  return new Response(null, { status: 101, webSocket: client, headers });
}

/**
 * GraphiQL 3.9 from unpkg: the last major version with a UMD build, which bundles the graphql-ws
 * client, so subscriptions work from the sandbox too. The page talks to its own URL, query string
 * included, so /v1/graphql?_delay=800 or ?errors=partial apply to every request it sends.
 */
const SANDBOX_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ES.API.IO GraphQL sandbox</title>
<link rel="stylesheet" href="https://unpkg.com/graphiql@3.9.0/graphiql.min.css">
<style>html, body, #app { height: 100%; margin: 0; }</style>
</head>
<body>
<div id="app"></div>
<script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script crossorigin src="https://unpkg.com/graphiql@3.9.0/graphiql.min.js"></script>
<script>
  const url = location.href.split("#")[0];
  const fetcher = GraphiQL.createFetcher({ url, subscriptionUrl: url.replace(/^http/, "ws") });
  const defaultQuery = "query Users($after: String) {\\n  users(first: 3, after: $after) {\\n    totalCount\\n    pageInfo { hasNextPage endCursor }\\n    edges { node { id name orders { id status total } } }\\n  }\\n}\\n";
  ReactDOM.createRoot(document.getElementById("app")).render(React.createElement(GraphiQL, { fetcher, defaultQuery }));
</script>
</body>
</html>
`;
