import { API_BASE } from "@/lib/api";
import type { CommonCopy, DocsCategory, DocsEndpoint, Method } from "./types";

// Language-free content: data the design shows identically in every language
// (sample payloads, region codes, hard-coded English labels). Per-language text
// lives in content/<lang>/ and is keyed to the ids defined here, so the order
// and the invariant fields exist once.

// ---------- Navigation ----------
// The four top-level pages, in nav order. Header and footer both read this list;
// `label` names the CommonCopy key, so each language supplies its own word.
export const navItems = [
  { path: "/", label: "navHome" },
  { path: "/docs/", label: "navDocs" },
  { path: "/learn/", label: "navLearn" },
  { path: "/about/", label: "navAbout" },
] as const satisfies readonly { path: string; label: keyof CommonCopy }[];

export type NavPath = (typeof navItems)[number]["path"];

// ---------- Home ----------
// "Six data types" rows (design Main.dc.html `types`). Every row links to the
// docs landing, as in the design. The description is per language (typeDescs).
export const dataTypes = [
  { id: "json", name: "JSON", path: "GET /v1/users?limit=10" },
  { id: "image", name: "Image", path: "GET /v1/image/800x600" },
  { id: "video", name: "Video", path: "GET /v1/video/hls/master.m3u8" },
  { id: "audio", name: "Audio", path: "GET /v1/audio/tone?freq=440" },
  { id: "stream", name: "Streaming", path: "GET /v1/stream/llm?tokens=200" },
  { id: "gql", name: "GraphQL", path: "POST /v1/graphql" },
] as const;
export type DataTypeId = (typeof dataTypes)[number]["id"];

// Simulated round-trip from Bangkok (labelled as simulated on the page).
// The bar scale (330 ms = full width) and the 100 ms colour split are the design's.
export const regions = [
  { code: "ap-southeast-7", city: "Bangkok", ms: 4 },
  { code: "ap-southeast-1", city: "Singapore", ms: 28 },
  { code: "ap-northeast-1", city: "Tokyo", ms: 72 },
  { code: "ap-south-1", city: "Mumbai", ms: 96 },
  { code: "eu-central-1", city: "Frankfurt", ms: 178 },
  { code: "eu-west-1", city: "Ireland", ms: 192 },
  { code: "us-west-2", city: "Oregon", ms: 186 },
  { code: "us-east-1", city: "Virginia", ms: 228 },
  { code: "sa-east-1", city: "São Paulo", ms: 318 },
] as const;
export const LATENCY_SCALE_MS = 330;

// Sample response shown in the hero request panel (static, and the same in every
// language). It is the API's real answer to the panel's request
// (/v1/users?limit=3&_region=ap-southeast-7, no _seed, so the fixed default data
// seed), shortened: "…" marks the fields left out.
export const sampleResponse = `{
  "data": [
    { "id": 1, "name": "Ova Emard", "address": { "city": "New Nelsfield", … }, … },
    { "id": 2, "name": "Shanon Fisher", "address": { "city": "Gradystead", … }, … },
    { "id": 3, "name": "Tristin Bernier", "address": { "city": "Terre Haute", … }, … }
  ],
  "meta": { "page": 1, "limit": 3, "total": 500 },
  "links": { "next": "/v1/users?limit=3&_region=ap-southeast-7&page=2", … }
}`;

// Quick-start snippets, one per tab. Built from API_BASE so the deploy-time URL
// swap (spec step 8) updates them too.
export const snippets = [
  {
    id: "curl",
    label: "cURL",
    code: `curl "${API_BASE}/users?limit=3" \\\n  -H "X-Mock-Region: eu-west-1" \\\n  -H "X-Mock-Delay: 800" \\\n  -i`,
  },
  {
    id: "fetch",
    label: "fetch",
    code: `const res = await fetch(\n  "${API_BASE}/users?limit=3&_error=503:0.2"\n);\nconsole.log(res.headers.get("X-Mock-Seed"));\nconst users = await res.json();`,
  },
  {
    id: "python",
    label: "Python",
    code: `import requests\n\nr = requests.get(\n    "${API_BASE}/users",\n    params={"limit": 3, "_seed": 42},\n)\nprint(r.headers["Server-Timing"])`,
  },
  {
    id: "go",
    label: "Go",
    code: `req, _ := http.NewRequest("GET",\n  "${API_BASE}/stream/sse?count=20", nil)\nreq.Header.Set("X-Mock-Seed", "42")\nres, _ := http.DefaultClient.Do(req)`,
  },
] as const;

// ---------- About ----------
// One sample request, drawn as a waterfall. The headers are what the API sends
// for this request on a fresh session: the sim middleware waits the us-east-1
// round trip (2 × 114 ms) and the load balancer route renames it `edge`, then
// adds the node's service time (116 ms for _seed=42). `left`/`width` are
// percentages of the 344 ms total, so the bars line up with Server-Timing.
export type TraceFill = "soft" | "striped" | "accent";
export const traceRequest = {
  line: "GET /v1/infra/lb?_region=us-east-1&_seed=42",
  status: "200",
  total: "344 ms",
} as const;
export const traceRows: readonly { label: string; ms: number; left: number; width: number; fill: TraceFill }[] = [
  // The striped bar is the simulated region delay (the caption says so).
  { label: "edge", ms: 228, left: 0, width: 66.3, fill: "striped" },
  { label: "backend", ms: 116, left: 66.3, width: 33.7, fill: "accent" },
];
export const traceHeaders = `x-mock-region: us-east-1
x-mock-backend: node-a
server-timing: edge;dur=228, delay;dur=0, backend;dur=116;desc="node-a"`;

// Request path through the system. The titles are English in every language of
// the design; `highlight` marks the simulation layer, which the design draws
// with an accent border because it is the point of the page.
export const flowSteps = [
  { id: "edge", title: "1. Edge Worker", highlight: false },
  { id: "sim", title: "2. Simulation Layer", highlight: true },
  { id: "handler", title: "3. Mock Handler", highlight: false },
] as const;
export type FlowStepId = (typeof flowSteps)[number]["id"];

// ---------- Learn ----------
// "Learning path" cards under the player; `x` fills the "try with {x}" link.
// Every card links to the docs landing, as in the design.
export const pathModules = [
  { id: "http", x: "/users" },
  { id: "data", x: "/graphql" },
  { id: "scale", x: "/infra" },
  { id: "realtime", x: "/stream" },
] as const;
export type PathModuleId = (typeof pathModules)[number]["id"];

// Labels the design hard-codes in English in its markup, so every language
// shows them as-is. Spread into each language's copy so components read one object.
export const learnLabels = {
  lessonsLabel: "Lessons",
  checkpoint: "CHECKPOINT",
} as const;

// ---------- Docs ----------
export const docsLabels = {
  badge: "Docs v1",
  indexTitle: "API Docs",
  quickStartH: "Quick start",
  ctrlH: "Control parameters",
  quickGuideH: "Quick Guide",
  paramsH: "Parameters",
  tryIt: "Try it",
  // Fixed header the simulated response bar prints next to the sample status.
  // The rate-limit middleware sends it on every /v1 answer, so it is true for
  // every endpoint (the design's "PoP BKK1" and "X-Mock-Cache: MISS" were not).
  sampleHeader: "X-RateLimit-Daily-Limit: 1000",
  pathsUnit: "paths",
} as const;

// Rows of the "Control parameters" table on the docs landing. The effect column
// is per language (controlEffects). These four are all the API reads
// (apps/api/src/lib/sim.ts parseSimParams).
export const controlParams = [
  { query: "_delay", header: "X-Mock-Delay", example: "800" },
  { query: "_error", header: "X-Mock-Error", example: "503:0.2" },
  { query: "_region", header: "X-Mock-Region", example: "eu-west-1" },
  { query: "_seed", header: "X-Mock-Seed", example: "42" },
] as const;
export type ControlQuery = (typeof controlParams)[number]["query"];

// Example responses too long to repeat in both catalogs (th and en rows point
// here, so they cannot drift apart). Each is the API's real answer to the curl
// on its row, captured from the Worker (seed 42 unless the curl says otherwise).
const user42 = {
  id: 1,
  name: "Karson Crooks",
  username: "karson_crooks",
  email: "karson_crooks@example.com",
  phone: "+14878236984",
  avatar: "/v1/image/128x128?seed=1",
  company: "Bednar, Ryan and Dibbert",
  address: { city: "North Kody", country: "French Southern Territories", lat: 9.7872, lng: 109.6734 },
  createdAt: "2025-08-24T18:34:00.828Z",
};
const llmEvent = (delta: object, flat: string, finish: string | null) =>
  `data: ${JSON.stringify({
    id: "chatcmpl-16",
    object: "chat.completion.chunk",
    created: 1797746703,
    model: "esapi-mock-1",
    choices: [{ index: 0, delta, finish_reason: finish }],
    delta: flat,
  })}`;
export const docsSamples = {
  // GET /users?limit=1&_seed=42
  usersList: JSON.stringify(
    {
      data: [user42],
      meta: { page: 1, limit: 1, total: 500 },
      links: {
        self: "/v1/users?limit=1&_seed=42&page=1",
        first: "/v1/users?limit=1&_seed=42&page=1",
        last: "/v1/users?limit=1&_seed=42&page=500",
        next: "/v1/users?limit=1&_seed=42&page=2",
        prev: null,
      },
    },
    null,
    2,
  ),
  // GET /users/1?_seed=42
  user: JSON.stringify(user42, null, 2),
  // GET /video/hls/master.m3u8: five renditions, 240p to 1080p.
  hlsMaster: `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-STREAM-INF:BANDWIDTH=206800,AVERAGE-BANDWIDTH=188301,CODECS="avc1.4d401e",RESOLUTION=426x240,FRAME-RATE=24.000
240p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=359456,AVERAGE-BANDWIDTH=313735,CODECS="avc1.4d401e",RESOLUTION=640x360,FRAME-RATE=24.000
360p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=548208,AVERAGE-BANDWIDTH=491808,CODECS="avc1.4d401e",RESOLUTION=854x480,FRAME-RATE=24.000
480p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1000912,AVERAGE-BANDWIDTH=863296,CODECS="avc1.4d401f",RESOLUTION=1280x720,FRAME-RATE=24.000
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1651392,AVERAGE-BANDWIDTH=1509415,CODECS="avc1.4d4028",RESOLUTION=1920x1080,FRAME-RATE=24.000
1080p.m3u8`,
  // GET /stream/llm?tokens=1&_seed=42 (`created` is the clock time of the call).
  llm: [
    llmEvent({ role: "assistant", content: "" }, "", null),
    llmEvent({ content: "Markdown" }, "Markdown", null),
    llmEvent({}, "", "stop"),
    "data: [DONE]",
  ].join("\n\n"),
  // POST /infra/cdn/invalidate {"paths":["/logo.png"]}, entering at the Bangkok PoP.
  cdnInvalidate: `{
  "id": "inv_1",
  "paths": ["/logo.png"],
  "copies": 2,
  "pops": { "BKK1": "done", "SIN1": "pending", "SYD1": "pending", "NRT1": "pending", "BOM1": "pending",
            "DUB1": "pending", "FRA1": "pending", "IAD1": "pending", "PDX1": "pending", "GRU1": "pending" },
  "etaMs": { "BKK1": 0, "SIN1": 700, "SYD1": 3250, "NRT1": 1800, "BOM1": 2400,
             "DUB1": 4800, "FRA1": 4450, "IAD1": 5700, "PDX1": 4650, "GRU1": 7950 }
}`,
} as const;

// Extra search words per subcategory (design EXTRA_HAY): lets "stocks", 股票 or
// saham find subcategories whose names don't contain those words.
export const extraSearchWords: Record<string, string> = {
  stocks: "stocks markets 股票 주식 株式 saham acciones actions",
  science: "science statistics 科学 과학 科学統計 sains ciencia sciences",
  trading: "trading orders 交易 거래 取引 perdagangan comercio",
};

// The design's positional row builder (E in Docs.dc.html), so catalog rows read
// exactly like the design source and can be diffed against it.
type ParamRow = [name: string, type: string, def: string, desc: string];
export const E = (
  method: Method,
  path: string,
  title: string,
  summary: string,
  params: ParamRow[],
  guide: string[],
  curl: string,
  resp: string,
  status?: string,
): DocsEndpoint => ({
  method,
  path,
  title,
  summary,
  params: params.map(([name, type, def, desc]) => ({ name, type, def, desc })),
  guide,
  curl,
  resp,
  status: status || "200 OK",
});

// The design names three subcategories per language (PAGE.sub_stocks, ...) and
// shows the English catalog for every other field outside Thai. A language that
// reuses the English catalog passes its own names for these three here.
export type LocalizedSubId = "stocks" | "science" | "trading";
export const withSubNames = (
  catalog: readonly DocsCategory[],
  names: Record<LocalizedSubId, string>,
): DocsCategory[] =>
  catalog.map((cat) => ({
    ...cat,
    subs: cat.subs.map((sub) => (sub.id in names ? { ...sub, name: names[sub.id as LocalizedSubId] } : sub)),
  }));
