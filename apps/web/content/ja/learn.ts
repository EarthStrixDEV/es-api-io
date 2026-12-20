import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.ja in Learn.dc.html.
// Ported from the design's ja tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "API とバックエンドを目で見て学ぶ",
    sub: "レッスンを選び、1 ステップずつ進めるか自動再生で、リクエストが各層を通る様子を見てください。各レッスンの最後に短い問題と実際に試せるエンドポイントがあります。",
    prev: "← 戻る",
    next: "次へ →",
    play: "▶ 自動再生",
    pause: "❚❚ 一時停止",
    tryIt: "実際に試す",
    correct: "正解：",
    wrong: "惜しい：",
    pathH2: "基礎からグローバル規模のシステムまで",
    stepOf: "ステップ {a} / {b}",
    tryWith: "{x} で試す →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "HTTP と REST の基礎", desc: th.pathModules.http.desc },
    data: { title: "データと GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "システムのスケール", desc: th.pathModules.scale.desc },
    realtime: { title: "耐障害性とリアルタイム", desc: th.pathModules.realtime.desc },
  },
};
