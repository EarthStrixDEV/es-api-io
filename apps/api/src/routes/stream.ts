import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { AppEnv } from "../env";
import { mulberry32 } from "../lib/sim";
import { problem } from "../lib/problem";

export const MAX_STREAM_SECONDS = 300; // 5 minutes, per the Tech Stack doc

export const stream = new Hono<AppEnv>();

/**
 * Server-Sent Events: one "tick" event per interval. Waiting between events costs no CPU;
 * each event is a few bytes of JSON, well inside the 10 ms CPU budget.
 *   ?count=10      number of events (1..300)
 *   ?interval=1000 ms between events (100..10000); count*interval is capped at 5 minutes
 */
stream.get("/stream/sse", (c) => {
  const count = Math.min(Math.max(Number(c.req.query("count") ?? 10) | 0, 1), 300);
  const interval = Math.min(Math.max(Number(c.req.query("interval") ?? 1000) | 0, 100), 10_000);
  if (count * interval > MAX_STREAM_SECONDS * 1000) {
    return problem(c, 400, "Stream too long", `count × interval must be at most ${MAX_STREAM_SECONDS} s`);
  }
  const rand = mulberry32(c.get("sim").seed);

  return streamSSE(c, async (s) => {
    let price = 100;
    for (let i = 1; i <= count; i++) {
      if (s.aborted) break;
      price = Math.round((price + (rand() - 0.5) * 2) * 100) / 100;
      await s.writeSSE({ id: String(i), event: "tick", data: JSON.stringify({ seq: i, price, at: Date.now() }) });
      if (i < count) await s.sleep(interval);
    }
    await s.writeSSE({ event: "done", data: JSON.stringify({ sent: count }) });
  });
});

/** WebSocket echo room. ?room=name picks a room (default "lobby"). */
stream.get("/ws/echo", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") {
    return problem(c, 426, "Upgrade required", "Connect with a WebSocket client.");
  }
  const room = (c.req.query("room") ?? "lobby").slice(0, 64);
  return c.env.HUB.getByName(room).fetch(c.req.raw);
});
