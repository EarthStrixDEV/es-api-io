import { API_BASE, API_HOST } from "@/lib/api";
import { learnLabels } from "../shared";
import type { DiagramNode, LearnContent, Lesson } from "../types";

const node = (icon: string, label: string, sub: string): DiagramNode => ({ icon, label, sub });

// API host shown in the HTTP lesson's Host header and DNS step. Derived from
// API_HOST so changing lib/api.ts updates the lesson too.
const host = new URL(API_HOST).host;

// The five lessons, in tab order. Content is the design's LESSONS table (Thai in
// every language of the design); URLs in code and "try it" lines are built from API_BASE.
const lessons: readonly Lesson[] = [
  {
    id: "http",
    label: "HTTP Request",
    title: "เส้นทางของ 1 request",
    nodes: [node("C", "Client", "browser"), node("D", "DNS", "lookup"), node("S", "Server", "router"), node("DB", "Database", "query")],
    tryIt: `curl -i ${API_BASE}/users?limit=3`,
    steps: [
      { at: 0, chip: "BUILD", title: "Client สร้าง request", text: "ทุก request มี method, path, header และอาจมี body กำกับว่าต้องการอะไรจาก server", code: `GET /v1/users?limit=3 HTTP/1.1\nHost: ${host}\nAccept: application/json` },
      { at: 1, chip: "DNS", title: "หาที่อยู่ของ server", text: "ชื่อโดเมนถูกแปลงเป็น IP ผ่าน DNS ผลลัพธ์มักถูก cache ไว้ตาม TTL ของ record", code: `${host}  →  A record (IP ของ edge)` },
      { at: 2, chip: "ROUTE", title: "Server จับคู่ route", text: "router ดู method และ path แล้วส่งต่อให้ handler ที่รับผิดชอบ พร้อมตรวจ input", code: "GET /v1/users  →  listUsers(page, limit)" },
      { at: 3, chip: "QUERY", title: "อ่านข้อมูลจาก database", text: "handler ดึงข้อมูลตามเงื่อนไข ใส่ LIMIT เสมอเพื่อไม่ให้ดึงทั้งตาราง", code: "SELECT id, name FROM users\nORDER BY id LIMIT 3 OFFSET 0;" },
      { at: 0, chip: "200 OK", title: "ส่ง response กลับ", text: "server ตอบด้วย status code, header และ body เป็น JSON client ต้องเช็ก status ก่อนใช้ข้อมูล", code: 'HTTP/1.1 200 OK\nContent-Type: application/json\n\n{ "data": [ … ], "meta": { "page": 1 } }' },
    ],
    quiz: {
      q: "ถ้า server หาข้อมูลไม่เจอ ควรตอบ status code อะไร",
      options: ["200 OK พร้อม body ว่าง", "404 Not Found", "500 Internal Server Error"],
      answer: 1,
      why: "404 บอก client ตรงๆ ว่า resource ไม่มีอยู่ ส่วน 500 หมายถึง server พังเอง",
    },
  },
  {
    id: "cache",
    label: "Caching",
    title: "Cache-aside กับ TTL",
    nodes: [node("C", "Client", "request"), node("$", "Cache", "ttl=60s"), node("S", "Origin", "compute"), node("DB", "Database", "source")],
    tryIt: `curl -i ${API_BASE}/infra/cache/demo?ttl=60`,
    steps: [
      { at: 1, chip: "MISS", alert: true, title: "ครั้งแรก: cache ว่าง", text: "request แรกเจอ cache MISS จึงต้องวิ่งต่อไปถึง origin ซึ่งช้ากว่า", code: "X-Mock-Cache: MISS" },
      { at: 3, chip: "FETCH", title: "Origin ไปเอาข้อมูลจริง", text: "origin คำนวณหรือ query database ส่วนนี้คือต้นทุนที่ cache ช่วยประหยัด", code: "Server-Timing: origin;dur=290" },
      { at: 1, chip: "STORE", title: "เก็บผลลง cache", text: "ผลลัพธ์ถูกเก็บพร้อม TTL ระหว่างนี้ request อื่นจะได้ข้อมูลชุดเดียวกัน", code: "SET cache:demo  ttl=60s" },
      { at: 0, chip: "HIT", title: "ครั้งถัดไป: HIT", text: "ภายใน TTL client ได้คำตอบจาก cache ทันที ไม่ต้องรบกวน origin เลย", code: "X-Mock-Cache: HIT\nAge: 12" },
    ],
    quiz: {
      q: "TTL ยาวมากมีข้อเสียอะไร",
      options: ["ข้อมูลอาจเก่า (stale) นานขึ้น", "cache MISS บ่อยขึ้น", "origin ทำงานหนักขึ้น"],
      answer: 0,
      why: "TTL ยาวลดภาระ origin แต่ผู้ใช้อาจเห็นข้อมูลเก่า จึงต้องมี purge หรือ stale-while-revalidate",
    },
  },
  {
    id: "lb",
    label: "Load Balancing",
    title: "Round-robin และ failover",
    nodes: [node("C", "Client", "traffic"), node("LB", "Load Balancer", "round-robin"), node("A", "node-a", "healthy"), node("B", "node-b", "healthy")],
    tryIt: `curl -i "${API_BASE}/infra/lb?algo=round-robin"`,
    steps: [
      { at: 1, chip: "ROUTE", title: "LB รับ traffic ทั้งหมด", text: "client ไม่รู้ว่ามี server กี่ตัว รู้แค่ที่อยู่ของ load balancer", code: "GET /v1/infra/lb" },
      { at: 2, chip: "node-a", title: "Request 1 ไป node-a", text: "round-robin ส่ง request วนตามลำดับ ทุก node ได้งานเท่าๆ กัน", code: "X-Mock-Backend: node-a" },
      { at: 3, chip: "node-b", title: "Request 2 ไป node-b", text: "request ถัดไปถูกส่งไป node ถัดไป ถ้า session ต้องติดเครื่องเดิมให้ใช้ ip-hash", code: "X-Mock-Backend: node-b" },
      { at: 2, chip: "FAILOVER", title: "node-b ล่ม: ส่งไป node-a", text: "health check พบว่า node-b ไม่ตอบ LB จึงตัดออกจากวง traffic ทั้งหมดไป node-a", code: "POST /v1/infra/lb/nodes/node-b/down\nX-Mock-Backend: node-a" },
    ],
    quiz: {
      q: "อัลกอริทึมไหนเหมาะเมื่อแต่ละ request ใช้เวลาไม่เท่ากัน",
      options: ["round-robin", "least-conn", "random"],
      answer: 1,
      why: "least-conn ส่งงานไป node ที่มี connection ค้างน้อยที่สุด จึงไม่ถมงานให้ node ที่ยังทำงานหนักอยู่",
    },
  },
  {
    id: "cdn",
    label: "CDN & Latency",
    title: "ทำไม edge ใกล้ผู้ใช้ถึงเร็ว",
    nodes: [node("U", "User", "Bangkok"), node("E", "Edge", "BKK1"), node("SH", "Shield", "SIN"), node("O", "Origin", "us-east-1")],
    tryIt: `curl -i "${API_BASE}/infra/cdn/asset/logo.png?shield=on"`,
    steps: [
      { at: 1, chip: "EDGE", title: "Request ถึง edge ที่ใกล้ที่สุด", text: "GeoDNS ส่งผู้ใช้ไป PoP ที่ใกล้ ระยะทางสั้นทำให้รอบไป-กลับสั้นตาม", code: "X-Mock-PoP: BKK1" },
      { at: 2, chip: "SHIELD", title: "Edge MISS: ถาม shield ก่อน", text: "origin shield รวม miss จากหลาย edge ไว้ที่จุดเดียว origin จึงโดนเรียกน้อยลง", code: "X-Mock-Cache: MISS (edge)\nshield=on" },
      { at: 3, chip: "FAR", title: "Shield MISS: ข้ามทวีปไป origin", text: "รอบนี้ไกลที่สุดจึงช้าที่สุด เลยต้องพยายามให้ cache ทำงานที่ edge ให้มากที่สุด", code: "GET /v1/infra/latency?from=ap-southeast-7&to=us-east-1" },
      { at: 0, chip: "CACHED", title: "ครั้งถัดไปตอบจาก edge", text: "ไฟล์ถูกเก็บที่ edge แล้ว ผู้ใช้คนถัดไปในเมืองเดียวกันได้คำตอบเร็วขึ้นมาก", code: "X-Mock-Cache: HIT\nX-Mock-PoP: BKK1" },
    ],
    quiz: {
      q: "origin shield ช่วยอะไร",
      options: ["ลดจำนวน request ที่ถึง origin", "เข้ารหัส traffic", "ทำให้ DNS เร็วขึ้น"],
      answer: 0,
      why: "shield เป็นชั้น cache กลาง เมื่อหลาย edge MISS พร้อมกัน origin จะโดนเรียกแค่ครั้งเดียว",
    },
  },
  {
    id: "stream",
    label: "Streaming",
    title: "SSE และการ reconnect",
    nodes: [node("C", "Client", "EventSource"), node("E", "Edge", "keep-alive"), node("S", "Stream", "server"), node("Q", "Events", "source")],
    tryIt: `curl -N "${API_BASE}/stream/sse?count=20&_drop=0.5"`,
    steps: [
      { at: 2, chip: "OPEN", title: "เปิด connection ค้างไว้", text: "SSE ใช้ HTTP ธรรมดาแต่ไม่ปิด connection server ส่ง event มาเรื่อยๆ ทางเดียว", code: "GET /v1/stream/sse\nAccept: text/event-stream" },
      { at: 0, chip: "EVENT", title: "Event ไหลมาที่ client", text: "แต่ละ event มี id กำกับ client จำ id ล่าสุดไว้ใช้ตอนเชื่อมใหม่", code: 'id: 7\nevent: tick\ndata: {"n":7}' },
      { at: 1, chip: "DROP", alert: true, title: "Connection หลุดกลางทาง", text: "เครือข่ายสะดุด connection ถูกตัด client ต้องรู้ตัวและรอก่อนต่อใหม่ (backoff)", code: "_drop=0.5  →  connection reset" },
      { at: 2, chip: "RESUME", title: "ต่อใหม่จาก event ล่าสุด", text: "client ส่ง Last-Event-ID server จึงส่งต่อจาก event ที่ 8 ไม่ซ้ำ ไม่หาย", code: "Last-Event-ID: 7\n→ id: 8" },
    ],
    quiz: {
      q: "ถ้าต้องส่งข้อมูลสองทางแบบ real-time ควรใช้อะไร",
      options: ["SSE", "WebSocket", "HTTP polling ทุก 1 นาที"],
      answer: 1,
      why: "SSE ส่งได้ทางเดียวจาก server ส่วน WebSocket ส่งได้ทั้งสองทางบน connection เดียว",
    },
  },
];

// Learn page copy (design: PAGE.th in Learn.dc.html).
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "เรียน API และ Back-end แบบเห็นภาพ",
    sub: "เลือกบทเรียน แล้วกดทีละขั้นหรือกดเล่นอัตโนมัติ ดู request วิ่งผ่านแต่ละชั้นของระบบ ทุกบทจบด้วยคำถามสั้นๆ และ endpoint ให้ลองยิงจริง",
    prev: "← ย้อน",
    next: "ถัดไป →",
    play: "▶ เล่นอัตโนมัติ",
    pause: "❚❚ หยุด",
    tryIt: "ลองยิงจริง",
    correct: "ถูกต้อง: ",
    wrong: "ยังไม่ใช่: ",
    pathH2: "เส้นทางจากพื้นฐานถึงระบบระดับโลก",
    stepOf: "ขั้น {a} / {b}",
    tryWith: "ลองกับ {x} →",
  },
  lessons,
  // "Learning path" cards (design: m1..m4 in PAGE.th; descriptions hard-coded in its markup).
  pathModules: {
    http: { title: "พื้นฐาน HTTP และ REST", desc: "method, status code, header, JSON, pagination และ error format" },
    data: { title: "ข้อมูลและ GraphQL", desc: "ออกแบบ schema, relation, cursor pagination และ partial errors" },
    scale: { title: "Scale ระบบ", desc: "caching, load balancing, CDN และ latency ข้ามภูมิภาค" },
    realtime: { title: "ความทนทานและ real-time", desc: "retry, timeout, circuit breaker, SSE และ WebSocket reconnect" },
  },
};
