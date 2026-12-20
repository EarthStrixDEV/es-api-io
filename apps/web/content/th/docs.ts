import { API_BASE, WS_BASE } from "@/lib/api";
import { docsLabels, docsSamples, E } from "../shared";
import type { DocsCategory, DocsContent } from "../types";

// API Docs copy and endpoint catalog (design: PAGE.th + CATS in Docs.dc.html).
//
// The rows keep the design's E(...) form (only the hard-coded hosts are swapped
// for constants from lib/api), so they read like the design source. Every docs
// URL, sidebar entry and search hit is derived from it: adding an endpoint means
// adding one E(...) row here and in content/en/docs.ts.
//
// Every parameter, default, cap and sample states what the API code does
// (apps/api/src/routes and lib); where the design promised more, the row was
// corrected to the code. Samples are real answers to the curl on the same row.

const U = API_BASE;

// ---------- Catalog (design CATS, corrected to the API) ----------
const catalog: DocsCategory[] = [
  { id: 'data', name: 'Data', desc: 'ข้อมูล JSON สังเคราะห์สำหรับเทส CRUD, pagination, กราฟ และระบบซื้อขาย ทุกชุดคงที่ตาม _seed', subs: [
    { id: 'users', name: 'Users', desc: 'ผู้ใช้ปลอมสำหรับเทส CRUD และ pagination', eps: [
      E('GET', '/users', 'List users', 'คืนรายชื่อผู้ใช้แบบแบ่งหน้า ข้อมูลคงที่เมื่อใช้ _seed เดิม', [['page', 'integer', '1', 'หน้าที่ต้องการ'], ['limit', 'integer', '10', 'จำนวนต่อหน้า สูงสุด 25'], ['q', 'string', '—', 'ค้นหาจากชื่อ ยาวสุด 64 ตัวอักษร']], ['ยิงโดยไม่ใส่พารามิเตอร์ ดูโครง data, meta และ links', 'ใส่ page กับ limit แล้วตาม links.next ไปหน้าถัดไป', 'เติม _seed=42 แล้วยิงซ้ำ ข้อมูลต้องเหมือนเดิมทุกครั้ง'], 'curl "' + U + '/users?limit=1&_seed=42"', docsSamples.usersList),
      E('GET', '/users/{id}', 'Get a user', 'คืนผู้ใช้หนึ่งคน ถ้า id เกินช่วงจะได้ 404 ตามรูปแบบ Problem Details', [['id', 'integer', '—', 'รหัสผู้ใช้ 1–500']], ['ยิง /users/1 แล้วดู field ทั้งหมด', 'ลอง /users/9999 เพื่อเทสหน้า not found ของแอป', 'เปลี่ยน _seed เพื่อได้ผู้ใช้คนอื่นใน id เดิม'], 'curl -i "' + U + '/users/1?_seed=42"', docsSamples.user),
      E('POST', '/users', 'Create a user', 'จำลองการสร้างผู้ใช้ ตอบ 201 พร้อม id ใหม่ แต่ไม่บันทึกจริง', [['name', 'string (body)', '—', 'ชื่อผู้ใช้ จำเป็น ยาวสุด 100 ตัวอักษร'], ['email', 'string (body)', '—', 'อีเมล จำเป็น ต้องมีรูปแบบถูกต้อง']], ['ส่ง body ที่ครบ แล้วดู 201 กับ Location header', 'ลบ email ออกเพื่อดู 422 พร้อมรายการ field ที่ผิด', 'ใส่ _error=500:1 เพื่อเทส UI ตอนบันทึกไม่สำเร็จ'], 'curl -X POST "' + U + '/users" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"name":"Mina","email":"mina@example.com"}\'', '{\n  "id": 501,\n  "name": "Mina",\n  "email": "mina@example.com",\n  "createdAt": "2026-12-20T06:04:14.453Z",\n  "note": "Simulated: nothing was saved."\n}', '201 Created')
    ] },
    { id: 'stocks', name: 'หุ้นและตลาด', desc: 'ราคาหุ้นสังเคราะห์ แท่งเทียน และปันผล สำหรับเทสกราฟและหน้า portfolio ไม่ใช่ราคาจริง', eps: [
      E('GET', '/stocks/quotes', 'Stock quotes', 'ราคาล่าสุด เปลี่ยนแปลง % ปริมาณ และสกุลเงินของหลายหุ้นในครั้งเดียว', [['symbols', 'string', '—', 'คั่นด้วยจุลภาค สูงสุด 20 เช่น PTT,AAPL ไม่ใส่จะได้ทั้ง 14 ตัว'], ['market', 'string', 'all', 'all, SET, NASDAQ หรือ NYSE']], ['ขอ 2–3 symbol แล้ววาดตารางราคา', 'ยิงซ้ำทุก 5 วินาทีเพื่อดูราคาขยับ (ใช้ _seed จะไม่ขยับ)', 'ใส่ symbol ที่ไม่มี จะอยู่ใน meta.notFound ส่วนตัวอื่นยังได้ครบ'], 'curl "' + U + '/stocks/quotes?symbols=PTT,AAPL&_seed=42"', '{\n  "data": [\n    { "symbol": "PTT", "name": "PTT PCL", "market": "SET", "currency": "THB", "price": 35.25,\n      "change": 0.25, "changePct": 0.71, "prevClose": 35, "volume": 12432400, "time": "2026-12-01T08:00:00Z" },\n    { "symbol": "AAPL", "name": "Apple Inc.", "market": "NASDAQ", "currency": "USD", "price": 245.02,\n      "change": 2.09, "changePct": 0.86, "prevClose": 242.93, "volume": 10798736, "time": "2026-12-01T08:00:00Z" }\n  ],\n  "meta": { "count": 2, "market": "all", "notFound": [], "asOf": "2026-12-01T08:00:00Z" }\n}'),
      E('GET', '/stocks/{sym}/candles', 'Candles (OHLCV)', 'แท่งเทียน open, high, low, close, volume ตามช่วงเวลา สำหรับเทส chart library ได้สูงสุด 500 แท่งต่อครั้ง', [['interval', 'string', '1d', '1m, 5m, 1h, 1d, 1w, 1M'], ['from', 'date', '−30 วัน', 'วันเริ่ม เช่น 2026-11-25'], ['to', 'date', 'ตอนนี้', 'วันสิ้นสุด (รวมวันนั้น)']], ['ขอ interval=1d ย้อน 30 วัน แล้ววาด candlestick', 'เปลี่ยนเป็น 1m จะได้แค่ 500 แท่งล่าสุด และ meta.truncated เป็น true', 'ใส่ช่วงที่มีเสาร์อาทิตย์ แท่ง 1m ถึง 1d จะข้ามไป ดูว่ากราฟจัดการช่องว่างอย่างไร'], 'curl "' + U + '/stocks/PTT/candles?interval=1d&from=2026-11-25&to=2026-11-26&_seed=42"', '{\n  "symbol": "PTT",\n  "interval": "1d",\n  "currency": "THB",\n  "candles": [\n    { "t": "2026-11-25", "o": 34.25, "h": 35, "l": 34.25, "c": 34.75, "v": 55893900 },\n    { "t": "2026-11-26", "o": 34.75, "h": 34.75, "l": 34.25, "c": 34.5, "v": 33364200 }\n  ],\n  "meta": { "count": 2, "truncated": false, "asOf": "2026-12-01T08:00:00Z" }\n}'),
      E('GET', '/stocks/{sym}/dividends', 'Dividends', 'ประวัติปันผลเรียงจากล่าสุด วัน XD วันจ่าย และอัตราต่อหุ้น', [['years', 'integer', '5', 'ย้อนหลังกี่ปี 0–10']], ['ดึงย้อนหลัง 5 ปี แล้วคำนวณ yield', 'จัดกลุ่มตามปีเพื่อเทสกราฟแท่ง', 'ใส่ years=0 (หรือขอ TSLA) เพื่อดู list ว่าง'], 'curl "' + U + '/stocks/PTT/dividends?years=1&_seed=42"', '{\n  "symbol": "PTT",\n  "currency": "THB",\n  "dividends": [\n    { "xd": "2026-08-24", "paid": "2026-09-11", "amount": 1.06 },\n    { "xd": "2026-04-10", "paid": "2026-04-24", "amount": 1.09 }\n  ]\n}')
    ] },
    { id: 'science', name: 'สถิติวิทยาศาสตร์', desc: 'อนุกรมเวลา ค่าวัดจากการทดลอง และการสุ่มจาก distribution สำหรับเทส dashboard และงานวิเคราะห์', eps: [
      E('GET', '/science/climate', 'Climate series', 'อุณหภูมิ ความชื้น หรือ CO₂ รายวัน (30 วันล่าสุด) หรือรายเดือน (12 เดือนล่าสุด) ของสถานีสังเคราะห์', [['station', 'string', 'BKK', 'BKK, CNX, HKT, KKC, SIN, TYO, LON, NYC'], ['metric', 'string', 'temp', 'temp, humidity, co2'], ['agg', 'string', 'day', 'day หรือ month']], ['ขอ agg=month แล้ววาดกราฟเส้นของทั้งปี', 'สลับ metric เพื่อเทสหน่วยที่ต่างกัน', 'ใส่ _seed เพื่อให้ snapshot test ไม่เปลี่ยน'], 'curl "' + U + '/science/climate?station=BKK&agg=month&_seed=42"', '{\n  "station": "BKK",\n  "name": "Bangkok",\n  "metric": "temp",\n  "unit": "°C",\n  "agg": "month",\n  "series": [\n    { "t": "2025-12", "value": 28 }, { "t": "2026-01", "value": 29.1 }, { "t": "2026-02", "value": 29.2 },\n    { "t": "2026-03", "value": 29.8 }, { "t": "2026-04", "value": 31.2 }, { "t": "2026-05", "value": 30.2 },\n    { "t": "2026-06", "value": 30.5 }, { "t": "2026-07", "value": 29 }, { "t": "2026-08", "value": 27.8 },\n    { "t": "2026-09", "value": 27.8 }, { "t": "2026-10", "value": 27 }, { "t": "2026-11", "value": 26.9 }\n  ]\n}'),
      E('GET', '/science/experiments/{id}', 'Experiment results', 'ค่าวัดหลายรอบ พร้อม mean, std, 95% CI และหน่วย', [['id', 'string', '—', 'รหัสใดก็ได้ (ตัวอักษร ตัวเลข - และ _) id เป็นตัวกำหนดสิ่งที่วัด'], ['runs', 'integer', '10', 'จำนวนรอบที่วัด 2–1000']], ['ดึงผลแล้วแสดง mean ± CI', 'เพิ่ม runs เพื่อดู CI แคบลง', 'นำ values ไปวาด box plot'], 'curl "' + U + '/science/experiments/exp-7?runs=3&_seed=42"', '{\n  "id": "exp-7",\n  "quantity": "response time",\n  "unit": "ms",\n  "runs": 3,\n  "values": [113, 113, 138],\n  "mean": 121.3, "std": 14.4, "ci95": [85.5, 157.2]\n}'),
      E('GET', '/science/distributions', 'Random samples', 'สุ่มตัวอย่างจาก normal, exponential, poisson หรือ binomial', [['type', 'string', 'normal', 'normal, exponential, poisson, binomial'], ['n', 'integer', '100', 'จำนวนตัวอย่าง สูงสุด 2,000'], ['mu, sigma', 'number', '0, 1', 'ค่าเฉลี่ยและ SD ของ normal'], ['rate', 'number', '1', 'rate ของ exponential'], ['lambda', 'number', '4', 'ค่าเฉลี่ยของ poisson สูงสุด 100'], ['trials, p', 'integer, number', '10, 0.5', 'จำนวนครั้ง (สูงสุด 100) และโอกาสสำเร็จของ binomial']], ['สุ่ม n=1000 แล้ววาด histogram', 'เปลี่ยน type เพื่อเทียบรูปทรง', 'ใช้ _seed ให้ผลสุ่มเหมือนเดิมในเทส'], 'curl "' + U + '/science/distributions?type=normal&n=3&_seed=7"', '{\n  "type": "normal",\n  "n": 3,\n  "params": { "mu": 0, "sigma": 1 },\n  "samples": [-0.3487, 0.4946, -0.4499]\n}')
    ] },
    { id: 'trading', name: 'การซื้อขาย', desc: 'คำสั่งซื้อขาย รายการที่จับคู่แล้ว และ orderbook สำหรับเทสระบบเทรดและ e-commerce', eps: [
      E('POST', '/orders', 'Place an order', 'ส่งคำสั่ง limit หรือ market จับคู่กับ order book จำลอง คืน order id และสถานะ ไม่บันทึกจริง', [['symbol', 'string (body)', '—', 'เช่น PTT, AAPL'], ['side', 'string (body)', '—', 'buy หรือ sell'], ['type', 'string (body)', 'limit', 'limit หรือ market'], ['price', 'number (body)', '—', 'ราคา limit ตาม tick size จำเป็นสำหรับ limit'], ['qty', 'integer (body)', '—', 'จำนวนหุ้น SET ทีละ 100 ส่วน NASDAQ และ NYSE ทีละ 1']], ['ส่ง limit order แล้วเก็บ order id', 'ส่ง market order เพื่อดูสถานะ filled ทันที', 'ส่ง qty=150 กับ PTT เพื่อดู 422 เรื่อง board lot'], 'curl -X POST "' + U + '/orders?_seed=42" \\\n  -d \'{"symbol":"PTT","side":"buy","type":"limit","price":33,"qty":100}\'', '{\n  "id": "ord_4484987a",\n  "symbol": "PTT",\n  "side": "buy",\n  "type": "limit",\n  "price": 33,\n  "qty": 100,\n  "status": "open",\n  "filledQty": 0,\n  "avgFillPrice": null,\n  "fee": 0,\n  "currency": "THB",\n  "createdAt": "2026-12-01T08:00:00Z",\n  "note": "Simulated: nothing was saved."\n}', '201 Created'),
      E('GET', '/trades', 'List trades', 'รายการซื้อขายที่จับคู่แล้ว เรียงจากล่าสุด พร้อมราคา จำนวน ค่าธรรมเนียม และเวลา', [['status', 'string', 'filled', 'filled, partial, cancelled'], ['limit', 'integer', '20', 'จำนวนต่อหน้า สูงสุด 50'], ['cursor', 'integer', '—', 'จุดที่จะไปต่อ เอามาจาก links.next']], ['ดึงรายการแล้วรวมยอดค่าธรรมเนียม', 'กรอง status=partial หรือ cancelled เพื่อเทส badge สถานะ', 'ใช้ cursor ใน links.next เพื่อเทส infinite scroll'], 'curl "' + U + '/trades?limit=2&_seed=42"', '{\n  "data": [\n    { "id": "tr_48143", "orderId": "ord_a6854898", "symbol": "TSLA", "side": "sell", "price": 277.65,\n      "qty": 5, "fee": 2.22, "currency": "USD", "status": "filled", "time": "2026-12-01T07:53:17Z" },\n    { "id": "tr_48141", "orderId": "ord_79291077", "symbol": "XOM", "side": "sell", "price": 103.04,\n      "qty": 3, "fee": 0.49, "currency": "USD", "status": "filled", "time": "2026-12-01T07:32:14Z" }\n  ],\n  "meta": { "status": "filled", "limit": 2, "count": 2 },\n  "links": {\n    "self": "/v1/trades?limit=2&_seed=42&status=filled",\n    "next": "/v1/trades?limit=2&_seed=42&status=filled&cursor=48140"\n  }\n}'),
      E('GET', '/orderbook/{sym}', 'Order book', 'ฝั่ง bid และ ask ตามระดับราคา สำหรับเทส depth chart', [['depth', 'integer', '20', 'จำนวนระดับราคาต่อฝั่ง สูงสุด 25']], ['ขอ depth=10 แล้ววาดตาราง bid/ask', 'ยิงซ้ำทุกไม่กี่วินาที ถ้าไม่ใส่ _seed book จะขยับตามราคา', 'ใส่ _delay=3000 เพื่อดูว่า UI รับข้อมูลช้าได้ไหม'], 'curl "' + U + '/orderbook/PTT?depth=2&_seed=42"', '{\n  "symbol": "PTT",\n  "currency": "THB",\n  "bids": [[35.25, 20500], [35, 36400]],\n  "asks": [[35.5, 11500], [35.75, 21500]],\n  "asOf": "2026-12-01T08:00:00Z"\n}')
    ] },
    { id: 'utilities', name: 'Utilities', desc: 'เครื่องมือช่วยเทส HTTP status และ request header', eps: [
      E('GET', '/status/{code}', 'Return a status', 'คืน HTTP status ตามที่ขอ พร้อม body {"status": code} ส่วน 204 และ 304 ไม่มี body', [['code', 'integer', '—', '200–599 เช่น 201, 404, 429, 503']], ['ยิง /status/429 เพื่อเทสข้อความ rate limit ของแอป', 'ยิง /status/503 เพื่อเทส retry with backoff', 'ยิง /status/204 เพื่อเทส response ที่ไม่มี body'], 'curl -i "' + U + '/status/429"', '{ "status": 429 }', '429 Too Many Requests'),
      E('GET', '/echo', 'Echo request', 'สะท้อน path, query, headers และ IP กลับมา (GET เท่านั้น ไม่มี body) ไม่สะท้อน Cookie และ Authorization', [], ['ยิงพร้อม header ที่แอปส่งจริง แล้วตรวจว่าครบ', 'ใช้เช็กว่า proxy หรือ SDK แก้ header อะไรระหว่างทาง', 'ส่ง key ซ้ำ (?x=1&x=2) ค่า query จะกลับมาเป็น array'], 'curl "' + U + '/echo?x=1" -H "X-Trace: demo"', '{\n  "method": "GET",\n  "path": "/v1/echo",\n  "query": { "x": ["1"] },\n  "headers": { "accept": "*/*", "user-agent": "curl/8.11.0", "x-trace": "demo" },\n  "ip": "203.0.113.7"\n}')
    ] }
  ] },
  { id: 'media', name: 'Media', desc: 'รูปภาพ วิดีโอ และเสียงที่สร้างเองทั้งหมด (CC0) สำหรับเทส player และ lazy-load', subs: [
    { id: 'image', name: 'Image', desc: 'ภาพ placeholder ขนาดสำเร็จรูปและภาพตาม seed เป็น JPEG ที่สร้างไว้ล่วงหน้า', eps: [
      E('GET', '/image/{w}x{h}', 'Placeholder image', 'ภาพ JPEG placeholder 6 ขนาดสำเร็จรูป ขนาดอื่นจะได้ 404 พร้อมรายการขนาด', [['{w}x{h}', 'string', '—', '128x128, 320x240, 640x480, 800x600, 1280x720, 1920x1080']], ['ขอ 800x600 ใส่ใน img แล้วเทส layout', 'ขอ 300x200 เพื่อดู 404 ที่บอกขนาดที่มี', 'ใส่ _delay=2000 เพื่อเทส skeleton ตอนโหลด'], 'curl -o hero.jpg "' + U + '/image/800x600"', '(binary) image/jpeg · 800×600'),
      E('GET', '/image/photo/{seed}', 'Photo by seed', 'ภาพสังเคราะห์ 4:3 ที่สร้างเอง (CC0) คงที่ตาม seed', [['seed', 'string', '—', 'ค่าใดก็ได้'], ['w', 'integer', '1200', 'ความกว้าง 400, 800, 1200 หรือ 1600 สูง = w × 3/4']], ['ใช้ seed เดียวกันในทุกหน้าเพื่อภาพคงที่', 'ขอ w=400, 800 และ 1600 เพื่อเทส srcset', 'ใส่ _delay=1500 เพื่อเทส placeholder ตอนโหลด'], 'curl -o p.jpg "' + U + '/image/photo/coffee?w=1200"', '(binary) image/jpeg · 1200×900')
    ] },
    { id: 'video', name: 'Video', desc: 'MP4 พร้อม Range และ HLS หลาย bitrate', eps: [
      E('GET', '/video/sample.mp4', 'MP4 with Range', 'วิดีโอ MP4 ยาว 10 วินาที รองรับ Range request ตอบ 206 Partial Content', [['Range', 'header', '—', 'เช่น bytes=0-1023']], ['เปิดใน video tag แล้วลาก seek', 'ส่ง Range เองเพื่อดู 206 และ Content-Range', 'ขอ range เกินท้ายไฟล์เพื่อดู 416'], 'curl -i -H "Range: bytes=0-1023" "' + U + '/video/sample.mp4"', 'Content-Range: bytes 0-1023/517286\n(binary) video/mp4', '206 Partial Content'),
      E('GET', '/video/hls/master.m3u8', 'HLS playlist', 'HLS หลาย bitrate 5 ระดับ 240p–1080p สำหรับเทส adaptive bitrate', [], ['เปิดด้วย hls.js หรือ Safari', 'จำกัดความเร็วเน็ตใน DevTools แล้วดู player ลด bitrate', 'เลิกจำกัดเพื่อดู player ขยับกลับ'], 'curl "' + U + '/video/hls/master.m3u8"', docsSamples.hlsMaster)
    ] },
    { id: 'audio', name: 'Audio', desc: 'เสียง sine tone และไฟล์ตัวอย่าง 3 ฟอร์แมต', eps: [
      E('GET', '/audio/tone', 'Generate a tone', 'ไฟล์ WAV เสียง sine (16-bit mono 44.1 kHz) ตามความถี่สำเร็จรูปและความยาวที่ขอ', [['freq', 'integer', '440', '110, 220, 440, 880, 1000, 2000 หรือ 4000 Hz'], ['dur', 'number', '3', 'วินาที สูงสุด 30']], ['เล่นด้วย audio tag', 'สลับ freq ระหว่างค่าที่มี เพื่อเทส visualizer', 'ใช้ dur สั้นเพื่อเทส UI ตอนจบเพลง'], 'curl -o a.wav "' + U + '/audio/tone?freq=440&dur=3"', '(binary) audio/wav · 3 s'),
      E('GET', '/audio/sample.{ext}', 'Sample files', 'ไฟล์เสียงตัวอย่าง mp3, wav และ ogg รองรับ Range', [['ext', 'string', '—', 'mp3, wav, ogg']], ['ลองทุก ext เพื่อเทส codec ของแต่ละ browser', 'ส่ง Range เพื่อเทส seek', 'ใส่ _delay เพื่อเทสสถานะตอนโหลด'], 'curl -i "' + U + '/audio/sample.mp3"', '(binary) audio/mpeg')
    ] }
  ] },
  { id: 'streaming', name: 'Streaming', desc: 'SSE และ WebSocket สำหรับเทส real-time', subs: [
    { id: 'sse', name: 'Server-Sent Events', desc: 'stream ทางเดียวจาก server ทั้งราคา tick และ token แบบ AI chat', eps: [
      E('GET', '/stream/sse', 'Event stream', 'ส่ง event tick ตามจำนวนและจังหวะที่กำหนด แล้วปิดท้ายด้วย event done', [['interval', 'integer', '1000', 'ms ระหว่าง event 100–10000'], ['count', 'integer', '10', 'จำนวน event 1–300 (count × interval ไม่เกิน 5 นาที)']], ['เปิดด้วย EventSource แล้วแสดงทีละ event', 'ปิด EventSource เมื่อได้ event done ไม่งั้นจะต่อใหม่แล้วเริ่มจาก 1', 'ใส่ _seed=42 เพื่อให้ราคาเหมือนเดิมทุกครั้ง'], 'curl -N "' + U + '/stream/sse?count=2&interval=100&_seed=42"', 'event: tick\ndata: {"seq":1,"price":100.2,"at":1797746699382}\nid: 1\n\nevent: tick\ndata: {"seq":2,"price":100.1,"at":1797746699488}\nid: 2\n\nevent: done\ndata: {"sent":2}'),
      E('GET', '/stream/llm', 'Token stream', 'จำลองการสตรีม token แบบ AI chat เป็น event chat.completion.chunk ของ OpenAI พร้อม field delta แบบแบน', [['tokens', 'integer', '100', 'จำนวน token สูงสุด 500'], ['tps', 'integer', '20', 'token ต่อวินาที สูงสุด 100']], ['render delta ต่อท้ายข้อความ', 'กดหยุดกลางทางเพื่อเทส AbortController', 'ลด tps เพื่อเทส typing indicator'], 'curl -N "' + U + '/stream/llm?tokens=1&_seed=42"', docsSamples.llm)
    ] },
    { id: 'ws', name: 'WebSocket', desc: 'ห้อง echo บน ' + WS_BASE, eps: [
      E('WS', '/ws/echo', 'Echo socket', 'ห้อง WebSocket ส่งข้อความอะไรไป ทุก socket ในห้องจะได้กลับมาเป็น JSON พร้อมเวลา server', [['room', 'string', 'lobby', 'ชื่อห้อง รับได้ 50 socket']], ['ต่อแล้วอ่านข้อความ welcome', 'ส่งข้อความ ดูว่าได้กลับมาเป็น JSON', 'เปิด socket ที่สองในห้องเดียวกัน ทั้งสองต้องได้ทุกข้อความ'], 'wscat -c "' + WS_BASE + '/ws/echo?room=lobby"', '< {"type":"welcome","sockets":1,"at":1797746933562}\n> hello\n< {"type":"message","data":"hello","at":1797746933788}', '101 Switching Protocols')
    ] }
  ] },
  { id: 'graphql', name: 'GraphQL', desc: 'schema User, Post, Product, Order พร้อม relation, pagination และ subscription', subs: [
    { id: 'queries', name: 'Queries', desc: 'query ข้อมูลแบบ Relay connection และเทส partial errors', eps: [
      E('POST', '/graphql', 'Query', 'endpoint หลักของ GraphQL รับ query และ variables', [['query', 'string (body)', '—', 'GraphQL document'], ['variables', 'object (body)', '{}', 'ตัวแปร'], ['operationName', 'string (body)', '—', 'operation ที่จะรัน เมื่อ document มีหลายตัว']], ['เปิด GET /graphql เพื่อใช้ Sandbox ดู schema', 'query users(first: 10) แล้วตาม pageInfo.endCursor', 'ใส่ _delay เพื่อเทส loading state ของ client'], 'curl -X POST "' + U + '/graphql" \\\n  -d \'{"query":"{ users(first: 2) { edges { node { name } } } }"}\'', '{\n  "data": { "users": { "edges": [ { "node": { "name": "Ova Emard" } }, { "node": { "name": "Shanon Fisher" } } ] } }\n}'),
      E('POST', '/graphql?errors=partial', 'Partial errors', 'คืน data บางส่วนพร้อม errors[] เพื่อเทสการแสดงผลบางส่วน', [], ['ยิง query เดิมพร้อม errors=partial', 'ตรวจว่า UI ยังแสดง field ที่ได้', 'แสดงข้อความ error ตาม path ใน errors[]'], 'curl -X POST "' + U + '/graphql?errors=partial" -d \'{"query":"{ users(first: 1) { edges { node { name orders { id } } } } }"}\'', '{\n  "data": { "users": { "edges": [ { "node": { "name": "Ova Emard", "orders": null } } ] } },\n  "errors": [\n    {\n      "message": "orders unavailable",\n      "locations": [ { "line": 1, "column": 41 } ],\n      "path": ["users", "edges", 0, "node", "orders"],\n      "extensions": { "code": "SIMULATED_ERROR" }\n    }\n  ]\n}')
    ] },
    { id: 'subscriptions', name: 'Subscriptions', desc: 'รับ event ต่อเนื่องผ่าน graphql-ws', eps: [
      E('WS', '/graphql', 'Subscribe', 'subscription orderUpdated และ tickerPrice ผ่านโปรโตคอล graphql-transport-ws (client graphql-ws)', [['payload.query', 'string (message)', '—', 'ในข้อความ subscribe: subscription { orderUpdated { id status } } หรือ tickerPrice'], ['Sec-WebSocket-Protocol', 'header', '—', 'graphql-transport-ws']], ['ต่อด้วย graphql-ws client แล้วส่ง connection_init ภายใน 10 วินาที', 'subscribe orderUpdated แล้วดู event ทุก 2 วินาที', 'connection อยู่ได้ไม่เกิน 5 นาที ตรวจว่า client ต่อใหม่และ resubscribe ได้'], 'wscat -s graphql-transport-ws -c "' + WS_BASE + '/graphql"\n> {"type":"connection_init"}\n> {"id":"1","type":"subscribe","payload":{"query":"subscription { orderUpdated { id status } }"}}', '< {"type":"connection_ack"}\n< {"id":"1","type":"next","payload":{"data":{"orderUpdated":{"id":"ord_00dd","status":"filled"}}}}', '101 Switching Protocols')
    ] }
  ] },
  { id: 'infra', name: 'Infra Simulation', desc: 'จำลอง Caching, Load Balancing, CDN และ latency ข้ามภูมิภาค พร้อม header อธิบายทุกขั้น', subs: [
    { id: 'caching', name: 'Caching', desc: 'cache แบบ TTL ต่อ session ตอบ MISS, HIT, STALE และ purge', eps: [
      E('GET', '/infra/cache/{key}', 'Cached read', 'อ่านค่าผ่าน cache จำลองต่อ session ครั้งแรก MISS ครั้งต่อไปภายใน TTL ได้ HIT และครั้งแรกหลังหมด TTL ได้ STALE', [['ttl', 'integer', '30', 'วินาที 1–3600']], ['ยิงครั้งแรกดู X-Mock-Cache: MISS', 'ยิงซ้ำทันทีดู HIT และ Age', 'รอเกิน TTL แล้วยิงอีกครั้งเพื่อดู STALE'], 'curl -i "' + U + '/infra/cache/demo?ttl=10"', 'X-Mock-Cache: MISS\nX-Cache: MISS\nAge: 0\n\n{\n  "data": { "key": "demo", "value": "value-of-demo", "storedAt": "2026-12-20T06:05:14.306Z" },\n  "cache": { "status": "MISS", "key": "demo", "ageSec": 0, "ttlSec": 10, "storedAt": 1797746714306 }\n}'),
      E('PURGE', '/infra/cache/{key}', 'Purge a key', 'ล้าง key ใน cache ของ session ทันที หรือทุก key ด้วย * ใช้ DELETE ก็ได้', [['key', 'string', '—', 'key หรือ * เพื่อล้างทุก key ใน session']], ['ยิง GET ให้เป็น HIT ก่อน', 'ยิง PURGE แล้ว GET อีกครั้งต้องเป็น MISS', 'ยิง PURGE /infra/cache/* เพื่อล้างทั้ง session'], 'curl -X PURGE "' + U + '/infra/cache/demo"', '{ "purged": 1 }')
    ] },
    { id: 'lb', name: 'Load Balancing', desc: 'round-robin, least-conn, ip-hash, weighted และ node ล่ม', eps: [
      E('GET', '/infra/lb', 'Balanced request', 'ส่ง request ผ่าน LB จำลอง คืน node ที่ถูกเลือกใน X-Mock-Backend และใน body', [['algo', 'string', 'round-robin', 'round-robin, least-conn, ip-hash, weighted'], ['w', 'string', '—', 'น้ำหนักสำหรับ weighted (จำเป็น) เช่น 5,3,1']], ['ยิง 6 ครั้งแล้วจด X-Mock-Backend', 'เปลี่ยนเป็น ip-hash ดูว่าติด node เดิม', 'ใส่ X-Mock-Session ของตัวเองเพื่อไม่ปนกับคนอื่น'], 'curl -i "' + U + '/infra/lb?algo=round-robin"', 'X-Mock-Backend: node-a\n\n{\n  "served": true,\n  "backend": "node-a",\n  "algo": "round-robin",\n  "nodes": {\n    "node-a": { "status": "up", "connections": 1 },\n    "node-b": { "status": "up", "connections": 0 },\n    "node-c": { "status": "up", "connections": 0 }\n  }\n}'),
      E('POST', '/infra/lb/nodes/{id}/down', 'Take a node down', 'เอา node จำลองออกจาก pool ของ session 2 นาที เพื่อดู failover', [['id', 'string', '—', 'node-a, node-b, node-c']], ['ปิด node-b', 'ยิง /infra/lb หลายครั้ง ต้องไม่มี node-b', 'ดู nodes ใน body ของ /infra/lb ว่า node-b เป็น down จนถึง downUntil'], 'curl -X POST "' + U + '/infra/lb/nodes/node-b/down"', '{ "node": "node-b", "status": "down", "downUntil": "2026-12-20T06:07:25.550Z" }')
    ] },
    { id: 'cdn', name: 'CDN', desc: 'edge PoP, origin shield และ invalidation', eps: [
      E('GET', '/infra/cdn/asset/{file}', 'Edge asset', 'ดึงไฟล์ผ่าน edge PoP ของ _region ที่เลือก แล้วอธิบายการส่งเป็น JSON (ไม่ส่งตัวไฟล์)', [['shield', 'string', 'off', 'on เพื่อให้ miss วิ่งผ่าน origin shield']], ['ยิงครั้งแรกดู MISS และ X-Mock-PoP', 'ยิงซ้ำดู HIT และ Age', 'เปิด shield=on ดู hop ที่เพิ่มใน route และ Server-Timing'], 'curl -i "' + U + '/infra/cdn/asset/logo.png?shield=on"', 'X-Mock-PoP: BKK1\nX-Mock-Cache: MISS\nAge: 0\n\n{\n  "file": "logo.png",\n  "pop": "BKK1",\n  "cache": "MISS",\n  "shield": "MISS",\n  "ageSec": 0,\n  "route": ["BKK1", "SIN1 (shield)", "us-east-1 (origin)"],\n  "simulated": true\n}'),
      E('POST', '/infra/cdn/invalidate', 'Invalidate', 'invalidate ตาม path และแสดงเวลา propagate ทีละ PoP', [['paths', 'array (body)', '—', '1–10 ไฟล์ เช่น /logo.png หรือ /* ทั้งหมด']], ['ยิง asset ให้เป็น HIT', 'invalidate path นั้น', 'ยิงอีกครั้งต้องเป็น MISS'], 'curl -X POST "' + U + '/infra/cdn/invalidate" -d \'{"paths":["/logo.png"]}\'', docsSamples.cdnInvalidate, '202 Accepted')
    ] },
    { id: 'latency', name: 'Region Latency', desc: 'latency จำลองระหว่าง region และ failover ข้ามภูมิภาค', eps: [
      E('GET', '/infra/latency', 'Region to region', 'ใส่ delay ตามตาราง RTT จำลองระหว่างสอง region พร้อม jitter', [['from', 'string', 'auto', 'region ต้นทาง auto คือ _region ที่ใช้อยู่'], ['to', 'string', '—', 'region ปลายทาง จำเป็น']], ['เทียบ ap-southeast-7 → ap-southeast-1 กับ → us-east-1', 'ดูตัวเลขแยกใน Server-Timing', 'ใส่ _seed เพื่อให้ jitter เท่าเดิมทุกครั้ง'], 'curl -i "' + U + '/infra/latency?from=ap-southeast-7&to=us-east-1&_seed=42"', 'Server-Timing: edge;dur=4, delay;dur=0, region;dur=228;desc="ap-southeast-7 to us-east-1", jitter;dur=19\n\n{ "from": "ap-southeast-7", "to": "us-east-1", "rttMs": 228, "jitterMs": 19, "simulated": true }'),
      E('GET', '/infra/failover', 'Region failover', 'region หลักล่มแล้วสลับไป secondary พร้อม latency ที่เพิ่มขึ้น', [['primary', 'string', '_region', 'region หลัก'], ['fail', 'boolean', 'false', 'จำลองให้ region หลักล่ม']], ['ยิงแบบ fail=false ดู region หลัก', 'เปลี่ยน fail=true ดู X-Mock-Region เปลี่ยน', 'เทียบ latency ก่อนและหลัง failover'], 'curl -i "' + U + '/infra/failover?primary=eu-west-1&fail=true"', 'X-Mock-Region: eu-central-1\n\n{\n  "servedBy": "eu-central-1",\n  "failover": true,\n  "primary": "eu-west-1",\n  "secondary": "eu-central-1",\n  "latencyMs": 374\n}')
    ] }
  ] }
];

export const docs: DocsContent = {
  // Page copy (design PAGE.th).
  copy: {
    ...docsLabels,
    searchLabel: "ค้นหาใน Docs",
    searchPh: "ค้นหา path, หมวด หรือคำอธิบาย เช่น cache, หุ้น",
    clear: "ล้างคำค้นหา",
    resultsLabel: "ผลการค้นหา",
    found: "พบ {n} รายการ",
    none: "ไม่พบรายการ",
    noneHint: "ไม่พบผลลัพธ์ ลองคำอื่น เช่น users, cache, sse, หุ้น",
    kbd: "↑ ↓ เลือก · Enter เปิด · Esc ปิด",
    groupTag: "หมวด",
    subIn: "หมวดย่อยใน {x}",
    gettingStarted: "เริ่มต้นใช้งาน",
    categories: "หมวดหมู่",
    indexIntro:
      "เลือกหมวดหลักด้านล่าง แล้วไล่ลงไปที่หมวดย่อยและ path ที่ต้องการ ทุก path มีคำอธิบาย Quick Guide และช่องลองยิงจริง",
    mainCats: "หมวดหลัก",
    mainCat: "หมวดหลัก",
    qs: [
      "ไม่ต้องสมัคร ยิงจาก browser หรือ curl ได้เลย จำกัด 20 request ต่อนาที และ 1,000 ต่อวัน ต่อ IP",
      "รายการแบบแบ่งหน้าตอบเป็น JSON รูปแบบ { data, meta, links } และ error ตาม RFC 9457 (Problem Details)",
      "เติม control parameters ด้านล่างเพื่อจำลอง delay, error หรือ region ได้ทุก path",
    ],
    ctrlP: "ใช้ได้กับทุก path ส่งเป็น query ที่ขึ้นต้นด้วย _ หรือ header X-Mock-* ถ้าส่งทั้งคู่ query มาก่อน",
    openSub: "เปิดหมวด {x} →",
    subOf: "หมวดย่อยของ {x}",
    subTip: "เริ่มจาก {x} ก่อน แล้วค่อยลอง path อื่นในหมวดนี้ ทุกตัวใช้ _seed ร่วมกันได้",
    descCol: "คำอธิบาย",
    ctrlNote: "ใช้ control parameters (_delay, _error, _region, _seed) ร่วมได้เสมอ",
    respH: "ตัวอย่าง response",
    siblingsH: "Path อื่นในหมวด {x}",
    send: "ส่ง request",
    sendHint: "กดส่ง request เพื่อดู response จาก edge",
    sampleTag: "ค่าตัวอย่าง",
  },
  // "Control parameters" table, EFFECT column (Thai only in the design markup).
  // One row per parameter the API reads (lib/sim.ts parseSimParams).
  controlEffects: {
    _delay: "หน่วงเพิ่มตาม ms ที่ระบุ (จำนวนเต็ม สูงสุด 30000)",
    _error: "คืน 503 ด้วยโอกาส 20%",
    _region: "บังคับ region และใส่ latency ตามระยะทาง",
    _seed: "ข้อมูลสุ่มที่คงที่",
  },
  catalog,
};
