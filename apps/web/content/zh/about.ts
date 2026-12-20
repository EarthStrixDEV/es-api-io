import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.zh in About.dc.html.
// Ported from the design's zh tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "表现得像真实基础设施的模拟 API",
    sub: "ES.API.IO 源于一个问题：普通模拟 API 总是又快又完美，但生产环境从来不是这样。所以我们做了会变慢、会出错、会离得很远，并且如实说明自己在模拟什么的 mock。",
    learnInteractive: "互动学习",
    traceCaption: "一次示例请求的响应头。条纹部分是按区域模拟的延迟（示例值）。",
    principlesH2: "四项原则",
    howH2: "每个请求都先经过模拟层再到处理器",
    builtH2: "谁在用 ES.API.IO",
    contactH2: "遇到问题或需要新的端点？",
    contactP: "请发邮件至 [YOUR EMAIL] 或在 [GITHUB REPO] 提交 issue",
    goLearn: "前往学习页",
  },
  principles: [
    { title: "每次都可复现", desc: th.principles[0].desc },
    { title: "诚实的模拟", desc: th.principles[1].desc },
    { title: "30 秒上手", desc: "无需注册，可直接在浏览器或 curl 中调用。限制：每个 IP 每分钟 20 次、每天 1,000 次。" },
    { title: "可放心使用的媒体", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "前端与移动端", desc: th.audiences[0].desc },
    { title: "后端与 QA", desc: th.audiences[1].desc },
    { title: "DevOps 与云计算学习者", desc: th.audiences[2].desc },
    { title: "讲师与创作者", desc: th.audiences[3].desc },
  ],
};
