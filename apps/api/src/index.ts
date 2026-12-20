import { Hono } from "hono";
import { cors } from "hono/cors";
import { BASE_PATH, CATALOG } from "@esapi/catalog";
import type { AppEnv } from "./env";
import { rateLimit } from "./middleware/rateLimit";
import { sim } from "./middleware/sim";
import { problem } from "./lib/problem";
import { data } from "./routes/data";
import { infra } from "./routes/infra";
import { media } from "./routes/media";
import { stream } from "./routes/stream";
import { markets } from "./routes/markets";
import { mediaPlus } from "./routes/mediaPlus";
import { graphql } from "./routes/graphql";
import { infraPlus } from "./routes/infraPlus";
import { openapi } from "./routes/openapi";

export { DailyQuota } from "./do/DailyQuota";
export { SimSession } from "./do/SimSession";
export { StreamHub } from "./do/StreamHub";

const app = new Hono<AppEnv>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "HEAD", "POST", "PURGE", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Mock-Delay", "X-Mock-Error", "X-Mock-Region", "X-Mock-Seed", "X-Mock-Session", "Range"],
    exposeHeaders: [
      "X-Mock-Region", "X-Mock-Seed", "X-Cache", "X-Mock-Cache", "X-Mock-Backend", "X-Mock-PoP", "Age", "Server-Timing", "Retry-After",
      "X-Total-Count", "X-RateLimit-Daily-Limit", "X-RateLimit-Daily-Remaining", "Content-Range",
    ],
    maxAge: 86400,
  }),
);

// Health check skips limits so uptime probes do not use the daily budget.
app.get("/health", (c) => c.json({ ok: true }));

const v1 = new Hono<AppEnv>();
v1.use("*", rateLimit);
v1.use("*", sim);

v1.get("/", (c) =>
  c.json({
    name: "ES.API.IO",
    // English docs: the site is language-prefixed (/{lang}/...), so /docs/ alone is a 404.
    docs: "https://esapi-web.esapi.workers.dev/en/docs/",
    limits: { perMinute: 20, perDayPerIp: Number(c.env.DAILY_CAP_IP) },
    endpoints: CATALOG.filter((e) => e.implemented).map((e) => `${e.method} ${BASE_PATH}${e.path}`),
  }),
);

v1.route("/", data);
v1.route("/", media);
v1.route("/", stream);
v1.route("/", infra);
v1.route("/", markets);
v1.route("/", mediaPlus);
v1.route("/", graphql);
v1.route("/", infraPlus);
v1.route("/", openapi);
app.route(BASE_PATH, v1);
app.get("/", (c) => c.redirect(BASE_PATH, 302));

app.notFound((c) => problem(c, 404, "Not found", "No such endpoint. See /v1 for the list."));
app.onError((err, c) => {
  console.error(err);
  return problem(c, 500, "Internal error", "Unexpected error (not simulated).");
});

export default app;
