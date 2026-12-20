import type { HomeContent } from "../types";

// Home page copy: design PAGE.ko in Main.dc.html.
// Ported from the design's ko tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "느려지고, 실패하고, 멀리 있을 수도 있는 Mock API",
    heroSub: "REST와 GraphQL을 테스트하는 공개 Mock API. JSON, 이미지, 동영상, 오디오, 스트리밍은 물론 캐시, 로드 밸런서, CDN, 리전 간 지연까지 시뮬레이션합니다. 가입 없이 바로 호출하세요.",
    btnStartDocs: "문서부터 시작",
    btnPlayground: "인프라 시뮬레이션 체험",
    typesH2: "6가지 데이터 형식, 같은 파라미터",
    latH2: "프로덕션 전에 리전 간 지연을 확인하세요",
    latP: "출발 리전을 고르면 모든 요청에 실제 거리 기반 지연이 더해집니다. Server-Timing에서 시뮬레이션 지연과 엣지의 실제 지연을 구분해 볼 수 있습니다.",
    latNote: "목록의 수치는 방콕(ap-southeast-7) 기준 시뮬레이션 예시입니다",
    pgH2: "요청이 CDN, 로드 밸런서, 노드를 지나는 모습을 보세요",
    pgP: "TTL·LB 알고리즘을 바꾸거나 노드나 리전 전체를 내리고 헤더에서 바로 결과를 확인하세요",
    pgBtn: "인프라 시뮬레이션 체험",
    qsH2: "가입 없이 요청을 복사해 바로 호출하세요",
    qsP: "모든 엔드포인트가 _delay, _error, _region, _seed를 query 파라미터나 X-Mock-* 헤더로 받습니다.",
    qsLink: "모든 제어 파라미터 보기 →",
    footerNote: "모든 미디어는 CC0 또는 자체 제작입니다",
  },
  typeDescs: {
    json: "관계가 있는 가짜 데이터, CRUD·페이지네이션·스키마 생성기 시뮬레이션",
    image: "모든 크기의 플레이스홀더, seed 기반 CC0 사진, 프로그레시브·깨진 이미지",
    video: "Range 206 지원 MP4, 멀티 비트레이트 HLS, MPEG-DASH",
    audio: "주파수별 톤 생성, mp3/ogg/wav/flac 파일과 HLS",
    stream: "SSE, NDJSON, chunked, WebSocket, AI 채팅식 토큰 스트림",
    gql: "User, Post, Product, Order와 구독 및 부분 오류",
  },
};
