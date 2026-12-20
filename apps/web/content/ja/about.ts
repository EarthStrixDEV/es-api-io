import { about as th } from "../th/about";
import type { AboutContent } from "../types";

// About page copy: design PAGE.ja in About.dc.html.
// Ported from the design's ja tables; content/th holds the Thai source rows.
// The design hard-codes the row descriptions in Thai in its markup, so they
// stay Thai here until translated. The one exception is the third principle:
// it states the rate limit, and the design already words that rule in this
// language (Docs PAGE.qs1), so that sentence is used.
export const about: AboutContent = {
  copy: {
    h1: "本物のインフラのように振る舞うモック API",
    sub: "ES.API.IO はひとつの問題から生まれました。一般的なモック API は常に速く完璧ですが、本番環境はそうではありません。だから、遅くなり、失敗し、遠くにあり、何をシミュレートしているかを正直に伝えるモックを作りました。",
    learnInteractive: "インタラクティブに学ぶ",
    traceCaption: "サンプルリクエスト 1 件のヘッダー。縞模様はリージョンに応じたシミュレーション遅延です(サンプル値)。",
    principlesH2: "4 つの原則",
    howH2: "すべてのリクエストはハンドラーの前にシミュレーション層を通過",
    builtH2: "ES.API.IO を使う人",
    contactH2: "問題を見つけた、または新しいエンドポイントが欲しい？",
    contactP: "[YOUR EMAIL] へ連絡するか、[GITHUB REPO] で issue を作成してください",
    goLearn: "学習ページへ",
  },
  principles: [
    { title: "毎回再現できる", desc: th.principles[0].desc },
    { title: "正直なシミュレーション", desc: th.principles[1].desc },
    { title: "30 秒で始められる", desc: "登録不要。ブラウザや curl からすぐ呼び出せます。制限：IP ごとに毎分 20 回、1 日 1,000 回。" },
    { title: "安心して使えるメディア", desc: th.principles[3].desc },
  ],
  flowDescs: th.flowDescs,
  audiences: [
    { title: "フロントエンド・モバイル", desc: th.audiences[0].desc },
    { title: "バックエンド・QA", desc: th.audiences[1].desc },
    { title: "DevOps・クラウド学習者", desc: th.audiences[2].desc },
    { title: "講師・クリエイター", desc: th.audiences[3].desc },
  ],
};
