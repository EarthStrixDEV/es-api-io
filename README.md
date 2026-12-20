# ES.API.IO

Public mock API for testing REST, GraphQL, media, streaming and cloud infra behaviour.
Runs on Cloudflare Workers Free, on `*.workers.dev` (decided 13 Dec 2026).

```
apps/api         Hono Worker: esapi-api.esapi.workers.dev/v1 (staging: esapi-api-staging.esapi.workers.dev)
apps/web         Next.js static export at esapi-web.esapi.workers.dev: Home, Docs (3 levels), Learn, About
packages/catalog Endpoint catalog shared by API and Docs, and the OpenAPI generator built from it
```

## Run locally

```bash
pnpm install
pnpm dev:api                                  # http://localhost:8787/v1
pnpm --filter web dev                         # http://localhost:3000
pnpm typecheck && pnpm test
pnpm --filter @esapi/api build:check          # bundle without deploying
```

Media lives in `apps/api/assets` (self-made CC0, see `apps/api/MEDIA_SOURCES.md`) and ships with
the Worker as Static Assets. `pnpm --filter @esapi/api media:make` rebuilds it (needs ffmpeg).

Smoke test (the deploy guide's step-6 checks): `bash apps/api/scripts/smoke.sh <base-url>`.

## What works today (34 of 34 endpoints)

`GET /v1/openapi.json` serves the full contract (parameters, limits, examples) as OpenAPI 3.1,
generated from `packages/catalog`. `apps/api/test/openapi.test.ts` fails if a registered route and
the document disagree, or if a documented limit drifts from the code.

**Data**
- `GET /v1/users`: `page`, `limit` (max 25), `q` name search, `links` for paging
- `GET /v1/users/{id}`: ids 1–500, 404 as Problem Details
- `POST /v1/users`: validates, answers 201 with `Location`, stores nothing
- `GET /v1/stocks/quotes`: up to 20 `symbols`, `market` filter; unknown symbols listed in `meta.notFound`
- `GET /v1/stocks/{sym}/candles`: `interval` 1m–1M, `from`/`to`; at most 500 candles (newest kept)
- `GET /v1/stocks/{sym}/dividends`: `years` 0–10
- `GET /v1/science/climate`: 8 stations, `metric` temp/humidity/co2, last 30 days or 12 months
- `GET /v1/science/experiments/{id}`: `runs` 2–1000, with mean, std and 95% CI
- `GET /v1/science/distributions`: normal, exponential, poisson, binomial; `n` max 2000
- `POST /v1/orders`: matched against the synthetic order book, board lot and tick size checked, stores nothing
- `GET /v1/trades`: `status`, `limit` max 50, cursor paging
- `GET /v1/orderbook/{sym}`: `depth` max 25
- `GET /v1/status/{code}`: any status 200–599
- `GET /v1/echo`: reflects method, query, headers (never cookies or auth)

The 14 synthetic symbols share one live market clock; with `_seed` the clock stops and answers repeat.

**Media** (pre-built Static Assets, single-range `Range` on every file)
- `GET /v1/image/{w}x{h}`: six preset JPEG sizes, 128x128 to 1920x1080
- `GET /v1/image/photo/{seed}`: same seed, same picture; `w` 400, 800, 1200 or 1600
- `GET /v1/video/sample.mp4`: Range sliced in the Worker
- `GET /v1/video/hls/master.m3u8`: 5 renditions, 240p–1080p, variant playlists and segments alongside
- `GET /v1/audio/tone`: WAV from 7 pre-built frequencies, `dur` max 30 s
- `GET /v1/audio/sample.{mp3,wav,ogg}`

**Streaming**
- `GET /v1/stream/sse`: `count` max 300, `interval` 100–10000 ms; at most 5 minutes
- `GET /v1/stream/llm`: OpenAI-style chunks; `tokens` max 500, `tps` max 100; at most 5 minutes
- `WS /v1/ws/echo`: `room`; hibernating Durable Object, 50 sockets per room

**GraphQL**
- `POST /v1/graphql`: queries with variables, Relay-style pagination; body max 16,384 characters
- `POST /v1/graphql?errors=partial`: partial data plus `errors[]`
- `WS /v1/graphql`: graphql-transport-ws subscriptions `orderUpdated`, `tickerPrice`; 5 per connection,
  5 minutes; a browser on the same URL gets GraphiQL

**Infra simulation** (cache, LB and CDN state per `X-Mock-Session`, one session per IP by default)
- `GET /v1/infra/cache/{key}`: `ttl` (default 30 s, max 3600); MISS → HIT → STALE
- `PURGE /v1/infra/cache/{key}`: `*` purges the whole session; DELETE also accepted
- `GET /v1/infra/lb`: round-robin, least-conn, ip-hash or weighted (`w`); node in `X-Mock-Backend`
- `POST /v1/infra/lb/nodes/{id}/down`: node out of the pool for 2 minutes
- `GET /v1/infra/cdn/asset/{file}`: edge PoP by `_region`, optional origin `shield`; describes the delivery, sends no file
- `POST /v1/infra/cdn/invalidate`: 1–10 paths, 202 with propagation per PoP
- `GET /v1/infra/latency`: simulated round trip plus jitter between two regions
- `GET /v1/infra/failover`: `fail=true` moves the request to the secondary region

Every endpoint accepts `_delay` (≤ 30000 ms), `_error` (`503` or `503:0.2`), `_region`, `_seed`,
as query parameters or `X-Mock-*` headers (the query parameter wins if both are sent). Errors use
RFC 9457 Problem Details.

## Limits (no API keys)

1. 20 requests per minute per IP (`RL_ANON` binding, approximate: counted per Cloudflare location)
2. 1,000 requests per day per IP (`DailyQuota` Durable Object, resets 00:00 UTC)
3. 90,000 requests per day for the whole service (stays under the 100,000/day free quota)

All answer 429 with `Retry-After`. `/health` is not counted.

## Rules from the free plan

- 10 ms CPU per request: never generate media on request; it ships pre-built as Static Assets
  (not R2, decided 19 Dec 2026: R2 activation needs a billing method and has no spend cap). A 50-user page
  measured 5–10 ms warm and 19 ms cold on production, so `limit` stops at 25.
- The Workers Cache API does nothing on `workers.dev`, so `/infra/cache` keeps its own store in a
  Durable Object.

## Deploy

```bash
cd apps/api
# D1 ids for esapi-db and esapi-db-staging are already in wrangler.jsonc (created 19 Dec 2026)
npx wrangler d1 migrations apply esapi-db --remote
pnpm run deploy:staging                     # esapi-api-staging (`pnpm deploy` is a pnpm builtin, so use `run`)
pnpm run deploy                             # production, only after staging passes smoke.sh
```
