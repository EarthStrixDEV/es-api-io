<div align="center">

# `{ }` ES.API.IO

**A public mock API that can be slow, fail, and sit far away — on purpose.**

Test your app against REST, GraphQL, media, streaming and simulated cloud infrastructure
(cache, load balancer, CDN, cross-region latency) without signing up for anything.

[![API](https://img.shields.io/badge/API-esapi--api.esapi.workers.dev-D4A373?style=flat-square)](https://esapi-api.esapi.workers.dev/v1)
[![Docs](https://img.shields.io/badge/Docs-8_languages-8A5A2B?style=flat-square)](https://esapi-web.esapi.workers.dev)
[![OpenAPI](https://img.shields.io/badge/OpenAPI-3.1-4F6B3A?style=flat-square)](https://esapi-api.esapi.workers.dev/v1/openapi.json)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[**Website**](https://esapi-web.esapi.workers.dev) ·
[**API Docs**](https://esapi-web.esapi.workers.dev/en/docs/) ·
[**OpenAPI**](https://esapi-api.esapi.workers.dev/v1/openapi.json) ·
[**Learn**](https://esapi-web.esapi.workers.dev/en/learn/)

</div>

---

## Try it in 10 seconds

No key, no sign-up. Every request works straight from a terminal or a browser.

```bash
# Fake users, the same every time you pass the same seed
curl "https://esapi-api.esapi.workers.dev/v1/users?limit=3&_seed=42"

# Make it slow, flaky and far away
curl -i "https://esapi-api.esapi.workers.dev/v1/users?_delay=800&_error=503:0.2&_region=us-east-1"

# Watch a simulated cache go MISS → HIT
curl -I "https://esapi-api.esapi.workers.dev/v1/infra/cache/demo"
curl -I "https://esapi-api.esapi.workers.dev/v1/infra/cache/demo"

# Stream tokens like an AI chat
curl -N "https://esapi-api.esapi.workers.dev/v1/stream/llm?tokens=20&tps=10"
```

```js
const res = await fetch("https://esapi-api.esapi.workers.dev/v1/users?limit=3");
console.log(res.headers.get("Server-Timing")); // region;dur=4, delay;dur=0
const { data, meta, links } = await res.json();
```

## Features

| | |
|---|---|
| 🧩 **34 endpoints, 5 categories** | Data, Media, Streaming, GraphQL and Infra Simulation, all under `/v1`. |
| 🎛️ **Control parameters everywhere** | `_delay`, `_error`, `_region`, `_seed` on every endpoint, as query params or `X-Mock-*` headers. |
| 🔁 **Deterministic** | The same `_seed` returns the same data, so tests and screenshots stay stable. |
| 🌏 **Simulated geography** | Ten regions with realistic round-trip times from Bangkok; `Server-Timing` separates simulated delay from real edge latency. |
| 🏗️ **Infra you can break** | Per-session cache, load balancer (round-robin, least-conn, ip-hash, weighted), CDN with shield and invalidation, region failover. |
| 🎞️ **Real media** | JPEG presets, seeded photos, MP4 with `Range`, a 5-rung HLS ladder, WAV tones, MP3/OGG/WAV samples. All self-made and CC0. |
| ⚡ **Streaming** | Server-Sent Events, OpenAI-style token streams, WebSocket echo rooms, GraphQL subscriptions (`graphql-transport-ws`). |
| 📜 **OpenAPI 3.1** | Generated from one shared catalog; a contract test fails if routes, docs or limits drift apart. |
| 🛡️ **Hardened for the public internet** | Rate limits, body limits, GraphQL validation and response budgets, RFC 9457 errors everywhere. |
| 🌐 **Docs in 8 languages** | ไทย · English · 中文 · 한국어 · 日本語 · Bahasa Indonesia · Español · Français, with dark mode. |

## Control parameters

Every endpoint accepts these. When both forms are sent, the query parameter wins.

| Query | Header | What it does | Example |
|---|---|---|---|
| `_delay` | `X-Mock-Delay` | Wait this many milliseconds before answering (max 30000). | `_delay=800` |
| `_error` | `X-Mock-Error` | Answer with this status, optionally only some of the time. | `_error=503`, `_error=503:0.2` |
| `_region` | `X-Mock-Region` | Add the simulated round trip from Bangkok to this region. | `_region=eu-west-1` |
| `_seed` | `X-Mock-Seed` | Make generated data and sampled errors repeatable. | `_seed=42` |

Infra endpoints also read `X-Mock-Session` (or `?session=`) to keep separate state per tester.

## Endpoints

The full contract, with every parameter, limit and an example response, lives in
[`/v1/openapi.json`](https://esapi-api.esapi.workers.dev/v1/openapi.json) and on the
[Docs site](https://esapi-web.esapi.workers.dev/en/docs/).

<details open>
<summary><b>Data</b> — users, markets, science, trading, utilities</summary>

| Method | Path | Notes |
|---|---|---|
| GET | `/users` | `page`, `limit` (max 25), `q` name search, paging `links` |
| GET | `/users/{id}` | ids 1–500; 404 as Problem Details |
| POST | `/users` | Validates and answers 201; stores nothing |
| GET | `/stocks/quotes` | Up to 20 `symbols`; unknown ones listed in `meta.notFound` |
| GET | `/stocks/{sym}/candles` | `interval` 1m–1M, `from`/`to`; at most 500 candles |
| GET | `/stocks/{sym}/dividends` | `years` 0–10 |
| GET | `/science/climate` | 8 stations; temperature, humidity or CO₂ |
| GET | `/science/experiments/{id}` | `runs` 2–1000 with mean, std and 95% CI |
| GET | `/science/distributions` | normal, exponential, poisson, binomial; `n` max 2000 |
| POST | `/orders` | Matched against the synthetic order book; board lot and tick checked |
| GET | `/trades` | `status`, `limit` max 50, cursor paging |
| GET | `/orderbook/{sym}` | `depth` max 25 |
| GET | `/status/{code}` | Any status from 200 to 599 |
| GET | `/echo` | Reflects method, query and headers (never cookies or auth) |

</details>

<details>
<summary><b>Media</b> — images, video, audio (single-range <code>Range</code> on every file)</summary>

| Method | Path | Notes |
|---|---|---|
| GET | `/image/{w}x{h}` | Six JPEG presets, 128×128 to 1920×1080 |
| GET | `/image/photo/{seed}` | Same seed, same picture; `w` 400, 800, 1200 or 1600 |
| GET | `/video/sample.mp4` | 10 s H.264/AAC with byte ranges |
| GET | `/video/hls/master.m3u8` | 5 renditions, 240p–1080p, 2 s segments |
| GET | `/audio/tone` | WAV at 7 frequencies, `dur` max 30 s |
| GET | `/audio/sample.{mp3,wav,ogg}` | Short sample files |

</details>

<details>
<summary><b>Streaming</b> — SSE, token streams, WebSocket</summary>

| Method | Path | Notes |
|---|---|---|
| GET | `/stream/sse` | `count` max 300, `interval` 100–10000 ms |
| GET | `/stream/llm` | OpenAI `chat.completion.chunk` events; `tokens` max 500, `tps` max 100 |
| WS | `/ws/echo` | Echo rooms (`room`), up to 50 sockets per room |

All streams stop after 5 minutes.

</details>

<details>
<summary><b>GraphQL</b> — queries, partial errors, subscriptions</summary>

| Method | Path | Notes |
|---|---|---|
| POST | `/graphql` | User, Post, Product, Order with relations; Relay paging (`first` max 25) |
| POST | `/graphql?errors=partial` | Relation fields return `null` with an `errors[]` entry each |
| WS | `/graphql` | `orderUpdated`, `tickerPrice` over `graphql-transport-ws` |

Open `/v1/graphql` in a browser for the GraphiQL sandbox.

</details>

<details>
<summary><b>Infra Simulation</b> — cache, load balancer, CDN, latency, failover</summary>

| Method | Path | Notes |
|---|---|---|
| GET | `/infra/cache/{key}` | `ttl` (default 30 s); MISS → HIT → STALE in `X-Mock-Cache` |
| PURGE | `/infra/cache/{key}` | `*` purges the whole session; DELETE also accepted |
| GET | `/infra/lb` | `algo` round-robin, least-conn, ip-hash or weighted; node in `X-Mock-Backend` |
| POST | `/infra/lb/nodes/{id}/down` | Takes a node out of the pool for 2 minutes |
| GET | `/infra/cdn/asset/{file}` | Edge PoP, optional origin shield, `Age`; describes the delivery |
| POST | `/infra/cdn/invalidate` | 1–10 paths; propagation status per PoP |
| GET | `/infra/latency` | Simulated round trip plus jitter between two regions |
| GET | `/infra/failover` | `fail=true` moves the request to the secondary region |

</details>

## Limits

There are no API keys. To keep the service inside the Cloudflare Workers free plan for everyone:

| Layer | Limit | How it is counted |
|---|---|---|
| Per minute | 20 requests per IP | Workers Rate Limiting binding (per Cloudflare location, so approximate) |
| Per day | 1,000 requests per IP | `DailyQuota` Durable Object, resets 00:00 UTC |
| Whole service | 90,000 requests per day | Stays under the 100,000/day free quota |

Every layer answers `429` with `Retry-After`. Request bodies are capped (16 KiB; GraphQL 16,384
characters), streams stop at 5 minutes, and nothing you send is stored.

## Architecture

```mermaid
flowchart LR
    client([Client]) --> web
    client --> api

    subgraph cf[Cloudflare · esapi.workers.dev]
        web[esapi-web<br/>Static Assets<br/>Next.js export, 8 languages]
        api[esapi-api<br/>Hono Worker]
        api --> rl[Rate limit<br/>binding]
        api --> quota[(DailyQuota<br/>Durable Object)]
        api --> sim[(SimSession<br/>Durable Object<br/>cache · LB · CDN)]
        api --> hub[(StreamHub<br/>Durable Object<br/>WebSocket rooms)]
        api --> assets[[Static Assets<br/>pre-built media]]
        api --> d1[(D1<br/>daily stats)]
        api --> ae[(Analytics Engine)]
    end
```

- **Every request** passes the rate limiter, then the simulation middleware (`_delay`, `_error`,
  `_region`, `_seed`), then its route.
- **Waiting is free:** delays use timers, which cost wall time, not CPU, so latency can be
  simulated within the free plan's 10 ms CPU budget.
- **Media is never generated on request.** It is built ahead of time with ffmpeg and shipped as
  Static Assets; the Worker slices byte ranges itself.
- **Only `/infra/*` keeps state**, in a per-session Durable Object that cleans itself up after an
  hour idle. The Workers Cache API does nothing on `workers.dev`, so the cache is simulated there.

## Repository layout

```
apps/
  api/                Hono Worker (esapi-api)
    src/routes/       one file per endpoint group
    src/lib/          pure logic: simulation, fake data, markets, GraphQL engine, ranges
    src/do/           Durable Objects: DailyQuota, SimSession, StreamHub
    assets/           pre-built CC0 media served as Static Assets
    scripts/          media.mjs (builds assets), smoke.sh (deploy checks)
    test/             unit, hardening and OpenAPI contract tests
  web/                Next.js 16 static export (esapi-web)
    app/[lang]/       Home, Docs (category → subcategory → endpoint), Learn, About
    content/<lang>/   typed copy for 8 languages
packages/
  catalog/            endpoint catalog + OpenAPI 3.1 generator, shared by API and tests
design/               original design files the website was built from
```

## Local development

Requires Node 22+ and pnpm 10.

```bash
pnpm install
pnpm dev:api                         # API on http://localhost:8787/v1
pnpm --filter web dev                # website on http://localhost:3000
```

```bash
pnpm typecheck                       # both apps
pnpm test                            # API unit, hardening and contract tests
pnpm --filter @esapi/api build:check # bundle the Worker without deploying
pnpm --filter web build              # static export into apps/web/out
```

Rebuild the media set (needs ffmpeg on `PATH`), then commit the changed files:

```bash
pnpm --filter @esapi/api media:make
```

## Deploy

Deploys go to Cloudflare with Wrangler. Staging first, then production.

```bash
cd apps/api
npx wrangler d1 migrations apply esapi-db --remote   # once per schema change
pnpm run deploy:staging                              # esapi-api-staging
bash scripts/smoke.sh https://esapi-api-staging.esapi.workers.dev
pnpm run deploy                                      # esapi-api (production)

cd ../web
pnpm run deploy                                      # build + esapi-web
```

> [!NOTE]
> Use `pnpm run deploy`, not `pnpm deploy`: the latter is a built-in pnpm command.
> To roll back, run `npx wrangler rollback` in the app's folder.

| Environment | URL |
|---|---|
| Website | https://esapi-web.esapi.workers.dev |
| API (production) | https://esapi-api.esapi.workers.dev/v1 |
| API (staging) | https://esapi-api-staging.esapi.workers.dev/v1 |

## Tech stack

**API** — [Hono](https://hono.dev) on Cloudflare Workers · Durable Objects (SQLite) · D1 ·
Static Assets · Analytics Engine · Zod · Faker · Vitest

**Website** — [Next.js 16](https://nextjs.org) static export · Tailwind CSS v4 · IBM Plex and
Noto Sans fonts

**Tooling** — TypeScript (strict) · pnpm workspaces · Turborepo · Wrangler · GitHub Actions

## Media license

Every image, video and audio file in [`apps/api/assets`](apps/api/assets) is generated by
[`scripts/media.mjs`](apps/api/scripts/media.mjs) from synthetic sources and released under
**CC0 1.0**. Details per file are in [`MEDIA_SOURCES.md`](apps/api/MEDIA_SOURCES.md).
