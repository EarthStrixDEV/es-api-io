import type { HomeContent } from "../types";

// Home page copy: design PAGE.ja in Main.dc.html.
// Ported from the design's ja tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "遅くなり、失敗し、遠くにもあるモック API",
    heroSub: "REST と GraphQL をテストできる公開モック API。JSON、画像、動画、音声、ストリーミングに加え、キャッシュ、ロードバランサー、CDN、リージョン間レイテンシもシミュレートします。登録不要ですぐに使えます。",
    btnStartDocs: "ドキュメントから始める",
    btnPlayground: "インフラシミュレーションを試す",
    typesH2: "6 種類のデータ、共通のパラメーター",
    latH2: "本番前にリージョン間レイテンシを確認",
    latP: "送信元リージョンを選ぶと、すべてのリクエストに実際の距離に応じた遅延が加わります。Server-Timing でシミュレーションの遅延とエッジ本来のレイテンシを分けて確認できます。",
    latNote: "数値はバンコク (ap-southeast-7) からのシミュレーション例です",
    pgH2: "リクエストが CDN、ロードバランサー、ノードを通る様子を見る",
    pgP: "TTL や LB のアルゴリズムを切り替え、ノードやリージョンを停止して、結果をすぐにヘッダーで確認",
    pgBtn: "インフラシミュレーションを試す",
    qsH2: "登録不要。リクエストをコピーしてすぐ実行",
    qsP: "すべてのエンドポイントで _delay・_error・_region・_seed を query パラメーターまたは X-Mock-* ヘッダーで指定できます。",
    qsLink: "すべての制御パラメーターを見る →",
    footerNote: "すべてのメディアは CC0 または自作です",
  },
  typeDescs: {
    json: "リレーション付きのダミーデータ。CRUD、ページネーション、スキーマ生成に対応",
    image: "任意サイズのプレースホルダー、seed で決まる CC0 写真、プログレッシブ画像と壊れた画像",
    video: "Range 206 対応の MP4、マルチビットレート HLS、MPEG-DASH",
    audio: "周波数指定のトーン生成、mp3/ogg/wav/flac ファイルと HLS",
    stream: "SSE、NDJSON、chunked、WebSocket、AI チャット風のトークンストリーム",
    gql: "User・Post・Product・Order、サブスクリプションと部分エラーに対応",
  },
};
