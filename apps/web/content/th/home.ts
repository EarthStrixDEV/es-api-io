import type { HomeContent } from "../types";

// Home page copy (design: PAGE.th in Main.dc.html).
export const home: HomeContent = {
  copy: {
    heroH1: "API ปลอมที่ช้าได้ พังได้ และอยู่ไกลได้",
    heroSub:
      "Mock API สาธารณะสำหรับเทส REST และ GraphQL ทั้ง JSON รูปภาพ วิดีโอ เสียง และ Streaming พร้อมจำลอง Cache, Load Balancer, CDN และ latency ข้ามภูมิภาค ไม่ต้องสมัคร ยิงได้ทันที",
    btnStartDocs: "เริ่มอ่าน Docs",
    btnPlayground: "ลองจำลอง Infra",
    typesH2: "ข้อมูล 6 รูปแบบ ใช้พารามิเตอร์ชุดเดียวกัน",
    latH2: "เห็น latency ข้ามภูมิภาคก่อนขึ้น production",
    latP: "เลือก region ต้นทาง แล้วระบบจะใส่ delay ตามระยะทางจริงให้ทุก request ค่าใน Server-Timing แยก delay จำลองออกจาก latency จริงของ edge",
    latNote: "ตัวเลขในรายการเป็นค่าจำลองตัวอย่าง จาก Bangkok (ap-southeast-7)",
    pgH2: "ดู request วิ่งผ่าน CDN, Load Balancer และ node",
    pgP: "สลับ TTL, algorithm ของ LB, ปิด node หรือปิดทั้ง region แล้วดูผลใน header ทันที",
    pgBtn: "ลองจำลอง Infra",
    qsH2: "ไม่ต้องสมัคร ก๊อปไปยิงได้เลย",
    qsP: "ทุก endpoint รับ _delay, _error, _region, _seed ทั้งแบบ query และ header X-Mock-*",
    qsLink: "ดู control parameters ทั้งหมด →",
    footerNote: "สื่อทั้งหมดเป็น CC0 หรือสร้างเอง",
  },
  typeDescs: {
    json: "ข้อมูลปลอมแบบมีความสัมพันธ์ CRUD จำลอง pagination และ schema generator",
    image: "placeholder ทุกขนาด ภาพถ่าย CC0 ตาม seed ภาพ progressive และภาพเสีย",
    video: "MP4 พร้อม Range 206, HLS หลาย bitrate และ MPEG-DASH",
    audio: "สร้างเสียง tone ตามความถี่ ไฟล์ mp3 ogg wav flac และ HLS",
    stream: "SSE, NDJSON, chunked, WebSocket และ token stream แบบ AI chat",
    gql: "User, Post, Product, Order พร้อม subscription และ partial errors",
  },
};
