import { learnLabels } from "../shared";
import { learn as th } from "../th/learn";
import type { LearnContent } from "../types";

// Learn page copy: design PAGE.ko in Learn.dc.html.
// Ported from the design's ko tables; content/th holds the Thai source rows.
// The design has the lessons and the path-card descriptions in Thai only
// (LESSONS table and markup), so those stay Thai here until translated.
export const learn: LearnContent = {
  copy: {
    ...learnLabels,
    h1: "API와 백엔드를 눈으로 배우기",
    sub: "레슨을 고른 뒤 한 단계씩 넘기거나 자동 재생으로 요청이 각 계층을 지나는 모습을 보세요. 모든 레슨은 짧은 질문과 직접 호출해 볼 엔드포인트로 끝납니다.",
    prev: "← 이전",
    next: "다음 →",
    play: "▶ 자동 재생",
    pause: "❚❚ 일시정지",
    tryIt: "직접 호출하기",
    correct: "정답: ",
    wrong: "아쉬워요: ",
    pathH2: "기초부터 글로벌 규모 시스템까지",
    stepOf: "단계 {a} / {b}",
    tryWith: "{x}로 해보기 →",
  },
  lessons: th.lessons,
  pathModules: {
    http: { title: "HTTP와 REST 기초", desc: th.pathModules.http.desc },
    data: { title: "데이터와 GraphQL", desc: th.pathModules.data.desc },
    scale: { title: "시스템 확장", desc: th.pathModules.scale.desc },
    realtime: { title: "복원력과 실시간", desc: th.pathModules.realtime.desc },
  },
};
