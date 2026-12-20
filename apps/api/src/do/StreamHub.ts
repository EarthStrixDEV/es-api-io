import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";

/**
 * WebSocket room for /ws/echo. Uses the hibernation API, so idle sockets cost no duration.
 * Every message is echoed to all sockets in the room with a server timestamp.
 */
export class StreamHub extends DurableObject<Env> {
  static readonly MAX_SOCKETS = 50;

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    if (this.ctx.getWebSockets().length >= StreamHub.MAX_SOCKETS) {
      return new Response("Room is full", { status: 503 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "welcome", sockets: this.ctx.getWebSockets().length, at: Date.now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === "string" ? message.slice(0, 4096) : "[binary]";
    const out = JSON.stringify({ type: "message", data: text, at: Date.now() });
    for (const s of this.ctx.getWebSockets()) s.send(out);
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    ws.close(code, "closing");
  }
}
