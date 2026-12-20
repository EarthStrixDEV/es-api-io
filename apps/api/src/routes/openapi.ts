import { Hono } from "hono";
import { buildOpenApi } from "@esapi/catalog";
import type { AppEnv } from "../env";

/**
 * GET /v1/openapi.json: the OpenAPI 3.1 document generated from the shared catalog
 * (packages/catalog). The web Docs can import the same buildOpenApi(), so both read one source.
 */
export const openapi = new Hono<AppEnv>();

// Built on the first request and kept for the isolate's life: the catalog cannot change at
// runtime, so building and serialising again on every call would only spend CPU (10 ms per
// request on Workers Free). Later requests send the cached string as is.
let body: string | undefined;

openapi.get("/openapi.json", (c) => {
  body ??= JSON.stringify(buildOpenApi());
  return c.body(body, 200, { "Content-Type": "application/json; charset=utf-8" });
});
