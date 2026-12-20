import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.zh in Learn.dc.html.
// Ported from the design's zh tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "可视化学习 API 与后端",
    sub: "选择一节课，逐步点击或自动播放，观看请求穿过系统的每一层。每节课最后都有一道小题和可真实调用的端点。",
    prev: "← 上一步",
    next: "下一步 →",
    play: "▶ 自动播放",
    pause: "❚❚ 暂停",
    tryIt: "实际调用",
    correct: "正确：",
    wrong: "还不对：",
    pathH2: "从基础到全球级系统",
    stepOf: "步骤 {a} / {b}",
    tryWith: "用 {x} 试试 →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "HTTP 与 REST 基础", desc: th.pathModules.http.desc },
    data: { title: "数据与 GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "系统扩展", desc: th.pathModules.scale.desc },
    realtime: { title: "韧性与实时", desc: th.pathModules.realtime.desc },
  },
};
