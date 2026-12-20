import {
  BASE_PATH, CATALOG, CATEGORIES, CONTROL_PARAMS, RANGE_PARAM, SESSION_PARAMS,
  type CatalogEntry, type Method, type Param, type Reply, type Schema,
} from "./catalog";

/**
 * Builds the OpenAPI 3.1 document for the whole catalog. Pure: no I/O and no Workers APIs, so the
 * API serves it (GET /v1/openapi.json) and the web Docs can import the very same document at
 * build time instead of fetching it.
 *
 * Two things OpenAPI 3.1 cannot say, and how this document says them:
 *   - PURGE: path items only take the standard methods, so PURGE /infra/cache/{key} is listed
 *     under DELETE, which the API accepts as an alias, and marked `x-http-method: PURGE`.
 *   - WebSocket: there is no WebSocket operation, so a WS endpoint is listed as the GET that
 *     carries the Upgrade handshake, answering 101, and marked `x-websocket`, which also holds a
 *     sample message exchange (a 101 has no body to put an example in).
 */
export const OPENAPI_METHOD = { GET: "get", POST: "post", PURGE: "delete", WS: "get" } as const satisfies Record<Method, string>;
type OperationMethod = (typeof OPENAPI_METHOD)[Method];

export type Ref = { $ref: string };
export interface OpenApiParameter {
  name: string;
  in: "query" | "path" | "header";
  description: string;
  required?: boolean;
  schema: Schema;
  example?: unknown;
}
interface Header { description: string; schema: Schema }
interface MediaType { schema?: unknown; example?: unknown; examples?: Record<string, { summary: string; value: unknown }> }
export interface OpenApiResponse { description: string; headers?: Record<string, Header | Ref>; content?: Record<string, MediaType> }
export interface OpenApiOperation {
  operationId: string;
  summary: string;
  description: string;
  tags: string[];
  parameters: (OpenApiParameter | Ref)[];
  requestBody?: { required: boolean; content: Record<"application/json", MediaType> };
  responses: Record<string, OpenApiResponse | Ref>;
  "x-http-method"?: Method;
  "x-websocket"?: { messages?: unknown };
}
export type OpenApiPathItem = { parameters: Ref[] } & Partial<Record<OperationMethod, OpenApiOperation>>;
export interface OpenApiDocument {
  openapi: "3.1.0";
  info: { title: string; version: string; description: string };
  servers: { url: string; description: string }[];
  security: Record<string, string[]>[];
  tags: { name: string; description: string }[];
  "x-tagGroups": { name: string; tags: string[] }[];
  paths: Record<string, OpenApiPathItem>;
  components: {
    parameters: Record<string, OpenApiParameter>;
    headers: Record<string, Header>;
    responses: Record<string, OpenApiResponse>;
    schemas: Record<string, unknown>;
  };
}

const ref = (kind: keyof OpenApiDocument["components"], name: string): Ref => ({ $ref: `#/components/${kind}/${name}` });

/** A preset documents a variant of another entry (see CatalogEntry.path), not an operation of its own. */
const isPreset = (e: CatalogEntry) => e.path.includes("?");

/** getUsersById, purgeInfraCacheByKey, ...: stable, unique while method + path are (the unit test checks). */
function operationId(e: CatalogEntry): string {
  const words = e.path.replace(/\{(\w+)\}/g, " by $1 ").split(/[^A-Za-z0-9]+/).filter(Boolean);
  return e.method.toLowerCase() + words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
}

function parameter(p: Param): OpenApiParameter {
  if (p.in === "body") throw new Error(`${p.name} is a body field, not a parameter`);
  return { name: p.name, in: p.in, description: p.description, required: p.in === "path" || p.required, schema: p.schema, example: p.example };
}

/** Headers on every answer that went through the simulation middleware (not on 101: the socket answer is built apart). */
const COMMON_HEADERS = ["X-Mock-Region", "X-Mock-Seed", "Server-Timing", "X-RateLimit-Daily-Limit", "X-RateLimit-Daily-Remaining"];
const commonHeaders = (): Record<string, Header | Ref> => Object.fromEntries(COMMON_HEADERS.map((h) => [h, ref("headers", h)]));
const problemContent = { "application/problem+json": { schema: ref("schemas", "Problem") } };

function response(r: Reply): OpenApiResponse {
  const headers = r.status === 101 ? {} : commonHeaders();
  // Endpoint headers come last, so they win: /infra/failover's X-Mock-Region means the region that answered.
  for (const [name, description] of Object.entries(r.headers ?? {})) headers[name] = { description, schema: { type: "string" } };
  const out: OpenApiResponse = { description: r.description };
  if (Object.keys(headers).length > 0) out.headers = headers;
  // Binary media gets an empty media type object: the media type is the whole description.
  if (r.contentType) out.content = { [r.contentType]: r.example === undefined ? {} : { example: r.example } };
  return out;
}

function operation(e: CatalogEntry): OpenApiOperation {
  const parameters: (OpenApiParameter | Ref)[] = e.params.filter((p) => p.in !== "body").map(parameter);
  if (e.range) parameters.push(ref("parameters", RANGE_PARAM.name));
  if (e.session) parameters.push(...SESSION_PARAMS.map((p) => ref("parameters", p.name)));

  const responses: OpenApiOperation["responses"] = {};
  for (const r of [e.success, ...(e.alternatives ?? [])]) responses[r.status] = response(r);
  if (e.range) {
    responses[206] = {
      description: "Partial Content: the requested byte range.",
      headers: { ...commonHeaders(), "Content-Range": ref("headers", "Content-Range") },
      content: { [e.success.contentType!]: {} },
    };
    responses[416] = ref("responses", "RangeNotSatisfiable");
  }
  if (e.params.some((p) => p.in === "body")) responses[413] = ref("responses", "PayloadTooLarge");
  for (const [status, description] of Object.entries(e.errors ?? {})) responses[status] = { description, content: problemContent };
  responses[400] = ref("responses", "BadRequest");
  responses[429] = ref("responses", "TooManyRequests");
  responses.default = ref("responses", "Error");

  const op: OpenApiOperation = {
    operationId: operationId(e),
    summary: e.title,
    description: e.description,
    tags: [CATEGORIES[e.category].subs[e.sub]?.name ?? e.sub],
    parameters,
    responses,
  };

  const fields = e.params.filter((p) => p.in === "body");
  if (fields.length > 0) {
    const examples = fields.filter((f) => f.example !== undefined);
    op.requestBody = {
      required: fields.some((f) => f.required),
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: Object.fromEntries(fields.map((f) => [f.name, { ...f.schema, description: f.description }])),
            required: fields.filter((f) => f.required).map((f) => f.name),
          },
          example: examples.length > 0 ? Object.fromEntries(examples.map((f) => [f.name, f.example])) : undefined,
        },
      },
    };
  }
  if (e.method === "PURGE") op["x-http-method"] = "PURGE";
  if (e.method === "WS") op["x-websocket"] = { messages: e.success.example };
  return op;
}

/**
 * Folds a preset into the operation it varies: one more paragraph in the description and a second
 * named example on the success answer. Throws on a preset the generator cannot place, so a bad
 * catalog edit fails the unit test instead of shipping a wrong document.
 */
function addPreset(paths: OpenApiDocument["paths"], p: CatalogEntry) {
  const [bare, query] = p.path.split("?") as [string, string];
  const op = paths[bare]?.[OPENAPI_METHOD[p.method]];
  const media = (op?.responses[p.success.status] as OpenApiResponse | undefined)?.content?.[p.success.contentType ?? ""];
  if (!op || !media || p.params.length > 0) throw new Error(`Preset ${p.method} ${p.path} has no matching operation and success answer, or declares parameters`);
  op.description += `\n\n**${p.title}** (\`?${query}\`): ${p.description}`;
  media.examples = {
    [op.operationId]: { summary: op.summary, value: media.example },
    [operationId(p)]: { summary: p.title, value: p.success.example },
  };
  delete media.example;
}

export function buildOpenApi(): OpenApiDocument {
  const paths: OpenApiDocument["paths"] = {};
  for (const e of CATALOG.filter((x) => !isPreset(x))) {
    // The control parameters apply to every operation, so they sit once on each path item.
    const item = (paths[e.path] ??= { parameters: CONTROL_PARAMS.map((p) => ref("parameters", p.name)) });
    const method = OPENAPI_METHOD[e.method];
    if (item[method]) throw new Error(`Two catalog entries map to ${method.toUpperCase()} ${e.path}`);
    item[method] = operation(e);
  }
  for (const p of CATALOG.filter(isPreset)) addPreset(paths, p);

  const categories = Object.values(CATEGORIES);
  return {
    openapi: "3.1.0",
    info: {
      title: "ES.API.IO",
      version: "1.0.0",
      description: [
        "Public mock API for testing REST, GraphQL, media, streaming and cloud infra behaviour. No API keys.",
        "Every endpoint takes the control parameters _delay, _error, _region and _seed, as query parameters or X-Mock-* headers. Errors are RFC 9457 Problem Details.",
        "Limits per IP: 20 requests per minute and 1,000 per day.",
        "OpenAPI 3.1 has no PURGE and no WebSocket: PURGE /infra/cache/{key} is listed under DELETE (also accepted) with x-http-method, and WebSocket endpoints are the GET handshake answering 101, marked x-websocket.",
      ].join("\n\n"),
    },
    // Relative, so the document works on production, staging and wrangler dev alike.
    servers: [{ url: BASE_PATH, description: "This API, on the host serving this document." }],
    // No API keys anywhere: an empty list says so explicitly instead of leaving it unstated.
    security: [],
    tags: categories.flatMap((c) => Object.values(c.subs)),
    "x-tagGroups": categories.map((c) => ({ name: c.name, tags: Object.values(c.subs).map((s) => s.name) })),
    paths,
    components: {
      parameters: Object.fromEntries([...CONTROL_PARAMS, ...SESSION_PARAMS, RANGE_PARAM].map((p) => [p.name, parameter(p)])),
      headers: {
        "X-Mock-Region": { description: "Region the request entered at (_region).", schema: { type: "string" } },
        "X-Mock-Seed": { description: "Seed this answer used; send it as _seed to get the same answer again.", schema: { type: "integer" } },
        "Server-Timing": { description: "Simulated waits: region (round trip), delay (_delay), and any hops the endpoint adds.", schema: { type: "string" } },
        "X-RateLimit-Daily-Limit": { description: "Requests allowed per IP per day.", schema: { type: "integer" } },
        "X-RateLimit-Daily-Remaining": { description: "Requests left today for this IP (the day resets at 00:00 UTC).", schema: { type: "integer" } },
        "Retry-After": { description: "Seconds to wait before trying again.", schema: { type: "integer" } },
        "Content-Range": { description: "bytes start-end/size on 206; bytes */size on 416.", schema: { type: "string" } },
      },
      responses: {
        BadRequest: { description: "Invalid query, path, body or control parameter.", content: problemContent },
        TooManyRequests: {
          description: "Rate limited: 20 requests per minute or 1,000 per day per IP, or the service's daily budget is spent.",
          headers: { "Retry-After": ref("headers", "Retry-After") },
          content: problemContent,
        },
        RangeNotSatisfiable: { description: "The Range selects no byte of the file. Problem details; Content-Range gives the size.", headers: { "Content-Range": ref("headers", "Content-Range") }, content: problemContent },
        // Every route that takes a JSON body caps it with hono/body-limit (16 KiB; 48 KiB for /graphql).
        PayloadTooLarge: { description: "Request body over the size limit.", content: problemContent },
        Error: { description: "Any 4xx or 5xx forced with _error (the body then has simulated: true), or an unexpected error.", content: problemContent },
      },
      schemas: {
        Problem: {
          type: "object",
          description: "RFC 9457 Problem Details. Some errors add fields, e.g. errors[] on 422 or sizes on 404 from /image.",
          required: ["type", "title", "status", "instance"],
          properties: {
            type: { type: "string", description: "Always about:blank.", example: "about:blank" },
            title: { type: "string", example: "User not found" },
            status: { type: "integer", minimum: 400, maximum: 599, example: 404 },
            detail: { type: "string", example: "User ids run from 1 to 500." },
            instance: { type: "string", description: "The request path.", example: "/v1/users/9999" },
          },
          additionalProperties: true,
        },
      },
    },
  };
}
