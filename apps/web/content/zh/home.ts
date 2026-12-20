import type { HomeContent } from "../types";

// Home page copy: design PAGE.zh in Main.dc.html.
// Ported from the design's zh tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "会变慢、会出错、也会离你很远的模拟 API",
    heroSub: "公开的模拟 API，用于测试 REST 与 GraphQL：JSON、图片、视频、音频和流式数据，并可模拟缓存、负载均衡、CDN 与跨区域延迟。无需注册，立即调用。",
    btnStartDocs: "从文档开始",
    btnPlayground: "试用基础设施模拟",
    typesH2: "六种数据类型，同一套参数",
    latH2: "上线前先看清跨区域延迟",
    latP: "选择源区域，每个请求都会按真实距离加入延迟。Server-Timing 会把模拟延迟与边缘节点的真实延迟分开显示。",
    latNote: "列表中的数值为模拟示例，起点为曼谷 (ap-southeast-7)",
    pgH2: "观看请求穿过 CDN、负载均衡与节点",
    pgP: "切换 TTL、负载均衡算法，关闭节点或整个区域，立即在响应头中看到结果",
    pgBtn: "试用基础设施模拟",
    qsH2: "无需注册，复制请求即可调用",
    qsP: "所有端点都支持 _delay、_error、_region、_seed，可用 query 参数或 X-Mock-* 请求头传入。",
    qsLink: "查看全部控制参数 →",
    footerNote: "所有媒体均为 CC0 或自制",
  },
  typeDescs: {
    json: "带关联关系的模拟数据，支持 CRUD、分页和 schema 生成",
    image: "任意尺寸的占位图、按 seed 生成的 CC0 照片、渐进式与损坏图片",
    video: "支持 Range 206 的 MP4、多码率 HLS 与 MPEG-DASH",
    audio: "按频率生成音调，mp3/ogg/wav/flac 文件与 HLS",
    stream: "SSE、NDJSON、分块传输、WebSocket 以及 AI 聊天式 token 流",
    gql: "User、Post、Product、Order，支持订阅与部分错误",
  },
};
