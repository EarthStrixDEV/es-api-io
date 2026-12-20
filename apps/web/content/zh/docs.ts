import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.zh in Docs.dc.html.
// Ported from the design's zh tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "搜索文档",
    searchPh: "搜索路径、分类或描述，例如 cache",
    clear: "清除搜索",
    resultsLabel: "搜索结果",
    found: "找到 {n} 项",
    none: "无结果",
    noneHint: "没有匹配结果，试试 users、cache 或 sse",
    kbd: "↑ ↓ 选择 · Enter 打开 · Esc 关闭",
    groupTag: "分类",
    subIn: "{x} 的子分类",
    gettingStarted: "快速入门",
    categories: "分类",
    indexIntro: "在下方选择主分类，再进入子分类和所需路径。每个路径都有说明、快速指南和在线调试台。",
    mainCats: "主分类",
    mainCat: "主分类",
    qs: [
      "无需注册，可直接在浏览器或 curl 中调用。限制：每个 IP 每分钟 20 次、每天 1,000 次。",
      "分页列表返回 { data, meta, links } 结构的 JSON，错误遵循 RFC 9457（Problem Details）。",
      "在任意路径加上下方的控制参数，即可模拟延迟、错误或区域。",
    ],
    ctrlP: "适用于所有路径。以 _ 开头的 query 参数或 X-Mock-* 请求头传入，两者同时存在时以 query 参数为准。",
    openSub: "打开 {x} →",
    subOf: "{x} 的子分类",
    subTip: "先从 {x} 开始，再试本分类的其他路径。所有路径共用 _seed。",
    descCol: "说明",
    ctrlNote: "始终可以同时使用控制参数（_delay、_error、_region、_seed）。",
    respH: "响应示例",
    siblingsH: "{x} 中的其他路径",
    send: "发送请求",
    sendHint: "发送请求以查看边缘节点的响应",
    sampleTag: "示例值",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "股票与市场",
    science: "科学统计",
    trading: "交易",
  }),
};
