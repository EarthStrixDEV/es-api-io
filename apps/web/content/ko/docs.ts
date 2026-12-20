import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.ko in Docs.dc.html.
// Ported from the design's ko tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "문서 검색",
    searchPh: "경로, 카테고리, 설명 검색 (예: cache)",
    clear: "검색어 지우기",
    resultsLabel: "검색 결과",
    found: "{n}개 결과",
    none: "결과 없음",
    noneHint: "일치하는 결과가 없습니다. users, cache, sse를 검색해 보세요",
    kbd: "↑ ↓ 선택 · Enter 열기 · Esc 닫기",
    groupTag: "그룹",
    subIn: "{x} 하위 카테고리",
    gettingStarted: "시작하기",
    categories: "카테고리",
    indexIntro: "아래에서 메인 카테고리를 고른 뒤 하위 카테고리와 원하는 경로로 들어가세요. 모든 경로에 설명, 퀵 가이드, 실시간 콘솔이 있습니다.",
    mainCats: "메인 카테고리",
    mainCat: "메인 카테고리",
    qs: [
      "가입 없이 브라우저나 curl에서 바로 호출할 수 있습니다. 제한: IP당 분당 20회, 하루 1,000회.",
      "페이지 목록은 { data, meta, links } 형태의 JSON으로 응답하며 오류는 RFC 9457(Problem Details)을 따릅니다.",
      "아래 제어 파라미터를 붙이면 모든 경로에서 지연, 오류, 리전을 시뮬레이션할 수 있습니다.",
    ],
    ctrlP: "모든 경로에서 사용할 수 있습니다. _로 시작하는 query 파라미터나 X-Mock-* 헤더로 보내며, 둘 다 있으면 query 파라미터가 우선합니다.",
    openSub: "{x} 열기 →",
    subOf: "{x} 하위 카테고리",
    subTip: "{x}부터 시작한 뒤 이 카테고리의 다른 경로를 시도하세요. 모두 _seed를 공유합니다.",
    descCol: "설명",
    ctrlNote: "제어 파라미터(_delay, _error, _region, _seed)도 항상 함께 쓸 수 있습니다.",
    respH: "응답 예시",
    siblingsH: "{x}의 다른 경로",
    send: "요청 보내기",
    sendHint: "요청을 보내 엣지의 응답을 확인하세요",
    sampleTag: "예시 값",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "주식·시장",
    science: "과학 통계",
    trading: "거래",
  }),
};
