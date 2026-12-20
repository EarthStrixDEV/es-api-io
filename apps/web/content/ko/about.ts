import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.ko in About.dc.html.
// Ported from the design's ko tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "실제 인프라처럼 동작하는 Mock API",
    sub: "ES.API.IO는 한 가지 문제에서 시작했습니다. 일반 Mock API는 항상 빠르고 완벽하지만 프로덕션은 결코 그렇지 않죠. 그래서 느려질 수도, 실패할 수도, 멀리 있을 수도 있고 무엇을 시뮬레이션하는지 솔직히 알려 주는 Mock을 만들었습니다.",
    learnInteractive: "인터랙티브로 배우기",
    traceCaption: "예시 요청 1건의 헤더. 줄무늬 막대는 리전별로 시뮬레이션한 지연입니다 (예시 값).",
    principlesH2: "네 가지 원칙",
    howH2: "모든 요청은 핸들러 전에 시뮬레이션 레이어를 거칩니다",
    builtH2: "누가 ES.API.IO를 쓰나요",
    contactH2: "문제가 있거나 새 엔드포인트가 필요하신가요?",
    contactP: "[YOUR EMAIL]로 연락하거나 [GITHUB REPO]에 이슈를 남겨 주세요",
    goLearn: "학습 페이지로",
  },
  principles: [
    { title: "언제나 재현 가능", desc: th.principles[0].desc },
    { title: "정직한 시뮬레이션", desc: th.principles[1].desc },
    { title: "30초 만에 시작", desc: "가입 없이 브라우저나 curl에서 바로 호출할 수 있습니다. 제한: IP당 분당 20회, 하루 1,000회." },
    { title: "마음껏 쓸 수 있는 미디어", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "프론트엔드·모바일", desc: th.audiences[0].desc },
    { title: "백엔드·QA", desc: th.audiences[1].desc },
    { title: "DevOps·클라우드 학습자", desc: th.audiences[2].desc },
    { title: "강사·크리에이터", desc: th.audiences[3].desc },
  ],
};
