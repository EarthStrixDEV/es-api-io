import type { HomeContent } from "../types";

// Home page copy: design PAGE.en in Main.dc.html.
// Ported from the design's en tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "A mock API that can be slow, fail, and sit far away.",
    heroSub: "A public mock API for testing REST and GraphQL with JSON, images, video, audio and streaming, plus simulated caching, load balancers, CDN and cross-region latency. No sign-up, call it right away.",
    btnStartDocs: "Start with the docs",
    btnPlayground: "Try infra simulation",
    typesH2: "Six data types, one set of parameters",
    latH2: "See cross-region latency before production",
    latP: "Pick a source region and every request gets a delay based on real distance. Server-Timing separates the simulated delay from the edge's real latency.",
    latNote: "Figures are simulated examples from Bangkok (ap-southeast-7)",
    pgH2: "Watch a request travel through CDN, load balancer and nodes",
    pgP: "Change the TTL or LB algorithm, take down a node or a whole region, and see the effect in the headers right away",
    pgBtn: "Try infra simulation",
    qsH2: "No sign-up. Copy a request and run it.",
    qsP: "Every endpoint accepts _delay, _error, _region and _seed as query parameters or X-Mock-* headers.",
    qsLink: "See all control parameters →",
    footerNote: "All media is CC0 or self-made",
  },
  typeDescs: {
    json: "Relational fake data with simulated CRUD, pagination and a schema generator",
    image: "Placeholders in any size, CC0 photos by seed, progressive and broken images",
    video: "MP4 with Range 206, multi-bitrate HLS and MPEG-DASH",
    audio: "Generated tones by frequency, mp3/ogg/wav/flac files and HLS",
    stream: "SSE, NDJSON, chunked, WebSocket and AI-chat style token streams",
    gql: "User, Post, Product and Order with subscriptions and partial errors",
  },
};
