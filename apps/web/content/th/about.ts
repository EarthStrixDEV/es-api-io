import type { AboutContent } from "../types";

// About page copy (design: PAGE.th in About.dc.html, plus the per-row Thai text
// the design hard-codes in its markup).
export const about: AboutContent = {
  copy: {
    h1: "API ปลอมที่ทำตัวเหมือน infrastructure จริง",
    sub: "ES.API.IO เกิดจากปัญหาเดียว: mock API ทั่วไปตอบเร็วและสมบูรณ์เสมอ แต่ production ไม่เคยเป็นแบบนั้น เราจึงสร้าง mock ที่ช้าได้ พังได้ อยู่ไกลได้ และบอกตรงๆ ว่ากำลังจำลองอะไร",
    learnInteractive: "เรียนรู้แบบ interactive",
    traceCaption: "header จาก request ตัวอย่างหนึ่งครั้ง แถบลายคือ delay ที่จำลองตาม region (ค่าตัวอย่าง)",
    principlesH2: "หลักการ 4 ข้อ",
    howH2: "ทุก request ผ่านชั้นจำลองก่อนถึง handler",
    builtH2: "ใครใช้ ES.API.IO",
    contactH2: "พบปัญหาหรืออยากได้ endpoint ใหม่?",
    // [YOUR EMAIL] / [GITHUB REPO] are intentional: the spec lists them as values
    // to fill in before production, so they stay visible until then.
    contactP: "ติดต่อทีมได้ที่ [YOUR EMAIL] หรือเปิด issue บน [GITHUB REPO]",
    goLearn: "ไปที่หน้า Learn",
  },
  principles: [
    { title: "ซ้ำได้ทุกครั้ง", desc: "seed เดิมได้ข้อมูลเดิม เทสจึง reproducible และใช้ในบทเรียนได้" },
    { title: "จำลองแบบซื่อตรง", desc: "ทุก delay และ cache status ที่ใส่เพิ่ม ถูกเขียนไว้ใน header X-Mock-* และ Server-Timing" },
    // The design's text said "no key for the free tier", which implies a paid
    // keyed tier. The spec has no API keys at all, so it states the real rule:
    // no sign-up, limited per IP.
    { title: "เริ่มได้ใน 30 วินาที", desc: "ไม่ต้องสมัคร ยิงจาก browser ได้เลย จำกัด 20 ครั้ง/นาที และ 1,000 ครั้ง/วัน ต่อ IP" },
    { title: "สื่อที่ใช้ได้จริง", desc: "รูป วิดีโอ และเสียงทั้งหมดเป็น CC0 หรือสร้างเอง ใช้ในงานเดโมได้สบายใจ" },
  ],
  flowDescs: {
    edge: "เลือก PoP ใกล้ผู้ใช้ เช็ก edge cache และส่งสื่อจาก storage",
    sim: "ใส่ latency ตาม region, เลือก node ผ่าน LB และสุ่ม error ตามที่ขอ",
    handler: "สร้างข้อมูลตาม seed แล้วตอบพร้อม header อธิบายเส้นทาง",
  },
  audiences: [
    { title: "Frontend และ Mobile", desc: "ข้อมูลสมจริงและสื่อจริง สำหรับเทส UI, lazy-load และ player" },
    { title: "Backend และ QA", desc: "เทส retry, timeout, circuit breaker และ error 4xx/5xx" },
    { title: "DevOps และผู้เรียน Cloud", desc: "เห็น cache hit/miss, sticky session และ latency ข้ามภูมิภาค" },
    { title: "ผู้สอนและครีเอเตอร์", desc: "endpoint ที่คงที่ ใช้ในบทเรียนและคอนเทนต์ได้ซ้ำ" },
  ],
};
