/**
 * The graphql-ws protocol (WebSocket subprotocol "graphql-transport-ws",
 * https://github.com/enisdenjo/graphql-ws/blob/master/PROTOCOL.md) on one socket.
 *
 * It runs inside the Worker request that accepted the socket, without a Durable Object:
 * subscriptions here are per connection (no shared rooms), so there is no state to share, and a
 * Worker has no duration billing on Workers Free while a Durable Object does.
 *
 * Limits, and why each exists:
 *   - Cloudflare does not document whether a plain Worker's 10 ms CPU limit counts per message
 *     or for the whole connection (checked 20 Dec 2026), so this layer assumes the whole
 *     connection and gives each connection a cost budget: every event (or query) spends 1 point
 *     plus the cost points its execution charged (the same points the HTTP endpoint limits per
 *     request), and every message from the client spends points by its length (MESSAGE_CHARS_PER_POINT),
 *     so pings and failing documents cannot be sent for free. graphql-ws clients reconnect after
 *     the close, and a reconnect is a new request with a fresh budget (and the rate limit counts it).
 *   - Connections end after the same 5 minutes /stream/sse allows.
 *
 * The socket and the timers come in as small interfaces so the unit tests can drive the whole
 * protocol with a fake socket and fake time.
 */
import { createSourceStream, execute, executeEvent, GraphQLError, prepare, type GraphQLRequest, type Schema } from "./graphql";

export const GRAPHQL_WS_PROTOCOL = "graphql-transport-ws";

export interface WsLimits {
  /** Close with 4408 if connection_init does not arrive in time (graphql-ws servers default to 3 s). */
  initTimeoutMs: number;
  /** Close the connection after this long, completing any running subscriptions first. */
  maxLifetimeMs: number;
  /** Subscriptions running at once on one connection. */
  maxSubscriptions: number;
  /** Cost points one connection may spend in total (see the CPU note above). */
  maxConnectionCost: number;
  /** Longest message accepted from the client, in characters. */
  maxMessageChars: number;
}

/** The slice of the Workers WebSocket API this layer uses. */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", listener: (ev: { data: unknown }) => void): void;
  addEventListener(type: "close" | "error", listener: () => void): void;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

type ClientMessage =
  | { type: "connection_init" | "ping" | "pong"; payload?: Record<string, unknown> | null }
  | { type: "subscribe"; id: string; payload: GraphQLRequest }
  | { type: "complete"; id: string };

/**
 * An inbound message costs 1 point plus 1 per this many characters, charged before it is parsed.
 * Reading a message is JSON.parse, and a subscribe also parses and validates its document: measured
 * warm in Node, a worst-case 16 KB document took up to ~1.3 ms to prepare (up to ~6 ms on its first run),
 * where a tick (1 point) costs ~4 µs. At 256 characters a point, a 16 KB message costs 65 points,
 * so the 200-point budget admits three of them; typical messages (a ~150-character subscribe, a
 * payload-less ping) cost 1 point.
 */
export const MESSAGE_CHARS_PER_POINT = 256;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const optional = (v: unknown, check: (x: unknown) => boolean) => v === undefined || v === null || check(v);

/** Parses and checks one client message; a string result is the reason for closing with 4400. */
function parseMessage(data: unknown, maxChars: number): ClientMessage | string {
  if (typeof data !== "string") return "Invalid message received: expected text";
  if (data.length > maxChars) return `Invalid message received: longer than ${maxChars} characters`;
  let m: unknown;
  try {
    m = JSON.parse(data);
  } catch {
    return "Invalid message received: not JSON";
  }
  if (!isObject(m) || typeof m.type !== "string") return 'Invalid message received: missing "type"';
  switch (m.type) {
    case "connection_init":
    case "ping":
    case "pong":
      return optional(m.payload, isObject) ? (m as ClientMessage) : `Invalid message received: "${m.type}" payload must be an object`;
    case "subscribe": {
      const p = m.payload;
      const ok =
        typeof m.id === "string" && m.id !== "" && isObject(p) && typeof p.query === "string" &&
        optional(p.variables, isObject) && optional(p.operationName, (x) => typeof x === "string") && optional(p.extensions, isObject);
      return ok ? (m as ClientMessage) : 'Invalid message received: "subscribe" needs an id and a payload with a query';
    }
    case "complete":
      return typeof m.id === "string" && m.id !== "" ? (m as ClientMessage) : 'Invalid message received: "complete" needs an id';
    default:
      return `Unexpected message of type ${m.type} received`;
  }
}

export interface WsContext<C> {
  /** A fresh execution context; one per event, so each event gets the full per-request budget. */
  make(): C;
  /** Cost points an execution charged to its context. */
  spent(ctx: C): number;
}

/** Speaks graphql-ws on an accepted socket until either side closes it or a limit is reached. */
export function serveGraphqlWs<C>(
  socket: SocketLike,
  schema: Schema<C>,
  context: WsContext<C>,
  limits: WsLimits,
  timers: Timers = realTimers,
): void {
  let phase: "waiting" | "ready" | "closed" = "waiting";
  /** Running subscriptions by client id; the value is the pending timer (null between ticks). */
  const subs = new Map<string, unknown>();
  let costSpent = 0;
  const overBudget = () => costSpent >= limits.maxConnectionCost;
  const budgetReason = `Connection cost budget (${limits.maxConnectionCost} points) spent; reconnect to continue`;

  const send = (msg: object) => {
    if (phase !== "closed") socket.send(JSON.stringify(msg));
  };
  const stopAll = () => {
    for (const handle of subs.values()) if (handle !== null) timers.clear(handle);
    subs.clear();
    timers.clear(initTimer);
    timers.clear(lifetimeTimer);
  };
  const close = (code: number, reason: string) => {
    if (phase === "closed") return;
    phase = "closed";
    stopAll();
    socket.close(code, reason);
  };
  /** Ends on a limit: tell each running subscription it is complete, then close normally. */
  const finish = (reason: string) => {
    for (const id of subs.keys()) send({ id, type: "complete" });
    close(1000, reason);
  };

  const initTimer = timers.set(() => {
    if (phase === "waiting") close(4408, "Connection initialisation timeout");
  }, limits.initTimeoutMs);
  const lifetimeTimer = timers.set(
    () => finish(`Connection time limit (${Math.round(limits.maxLifetimeMs / 1000)} s) reached; reconnect to continue`),
    limits.maxLifetimeMs,
  );

  const subscribe = (id: string, payload: GraphQLRequest) => {
    if (phase !== "ready") return close(4401, "Unauthorized");
    if (subs.has(id)) return close(4409, `Subscriber for ${id} already exists`);
    if (subs.size >= limits.maxSubscriptions) {
      const e = new GraphQLError(`At most ${limits.maxSubscriptions} subscriptions may run at once on one connection.`, {
        extensions: { code: "BAD_REQUEST" },
      });
      return send({ id, type: "error", payload: [e] });
    }
    const p = prepare(schema, payload);
    if ("errors" in p) return send({ id, type: "error", payload: p.errors });

    // graphql-ws also carries queries: one result, then complete.
    if (p.prepared.op.operation !== "subscription") {
      if (overBudget()) return finish(budgetReason);
      const ctx = context.make();
      const result = execute(schema, p.prepared, ctx);
      costSpent += 1 + context.spent(ctx);
      send({ id, type: "next", payload: result });
      return send({ id, type: "complete" });
    }

    const source = createSourceStream(schema, p.prepared, context.make());
    if ("errors" in source) return send({ id, type: "error", payload: source.errors });
    const { stream, fieldName } = source;
    subs.set(id, null);
    const tick = () => {
      if (phase === "closed" || !subs.has(id)) return;
      if (overBudget()) return finish(budgetReason);
      const event = stream.next();
      if (event === undefined) {
        subs.delete(id);
        return send({ id, type: "complete" });
      }
      const ctx = context.make();
      const result = executeEvent(schema, p.prepared, ctx, fieldName, event);
      costSpent += 1 + context.spent(ctx);
      send({ id, type: "next", payload: result });
      subs.set(id, timers.set(tick, stream.intervalMs));
    };
    tick(); // the first event goes out at once; later ones every intervalMs
  };

  socket.addEventListener("message", (ev) => {
    if (phase === "closed") return;
    costSpent += 1 + (typeof ev.data === "string" ? Math.floor(ev.data.length / MESSAGE_CHARS_PER_POINT) : 0);
    if (overBudget()) return finish(budgetReason);
    const msg = parseMessage(ev.data, limits.maxMessageChars);
    if (typeof msg === "string") return close(4400, msg);
    switch (msg.type) {
      case "connection_init":
        if (phase === "ready") return close(4429, "Too many initialisation requests");
        phase = "ready";
        timers.clear(initTimer);
        return send({ type: "connection_ack" });
      case "ping":
        return send(msg.payload ? { type: "pong", payload: msg.payload } : { type: "pong" });
      case "pong":
        return;
      case "subscribe":
        return subscribe(msg.id, msg.payload);
      case "complete": {
        const handle = subs.get(msg.id);
        if (handle !== undefined && handle !== null) timers.clear(handle);
        subs.delete(msg.id);
        return;
      }
    }
  });

  // The peer left. Only the timers need stopping: with compatibility dates from 2026-04-07 the
  // runtime answers the peer's close frame itself (web_socket_auto_reply_to_close).
  const onPeerGone = () => {
    phase = "closed";
    stopAll();
  };
  socket.addEventListener("close", onPeerGone);
  socket.addEventListener("error", onPeerGone);
}
