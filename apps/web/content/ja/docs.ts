import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.ja in Docs.dc.html.
// Ported from the design's ja tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "ドキュメント検索",
    searchPh: "パス・カテゴリ・説明を検索(例: cache)",
    clear: "検索をクリア",
    resultsLabel: "検索結果",
    found: "{n} 件",
    none: "該当なし",
    noneHint: "一致する結果がありません。users、cache、sse を試してください",
    kbd: "↑ ↓ 選択 · Enter 開く · Esc 閉じる",
    groupTag: "グループ",
    subIn: "{x} のサブカテゴリ",
    gettingStarted: "はじめに",
    categories: "カテゴリ",
    indexIntro: "下のメインカテゴリを選び、サブカテゴリと目的のパスへ進んでください。各パスに説明、クイックガイド、試せるコンソールがあります。",
    mainCats: "メインカテゴリ",
    mainCat: "メインカテゴリ",
    qs: [
      "登録不要。ブラウザや curl からすぐ呼び出せます。制限：IP ごとに毎分 20 回、1 日 1,000 回。",
      "ページ分割された一覧は { data, meta, links } 形式の JSON で返り、エラーは RFC 9457（Problem Details）に従います。",
      "下の制御パラメーターを付ければ、どのパスでも遅延・エラー・リージョンをシミュレートできます。",
    ],
    ctrlP: "すべてのパスで使えます。_ で始まる query パラメーターか X-Mock-* ヘッダーで送り、両方ある場合は query パラメーターが優先されます。",
    openSub: "{x} を開く →",
    subOf: "{x} のサブカテゴリ",
    subTip: "まず {x} から始め、このカテゴリの他のパスも試してください。すべて _seed を共有できます。",
    descCol: "説明",
    ctrlNote: "制御パラメーター（_delay、_error、_region、_seed）も常に併用できます。",
    respH: "レスポンス例",
    siblingsH: "{x} の他のパス",
    send: "リクエスト送信",
    sendHint: "リクエストを送信してエッジからのレスポンスを確認",
    sampleTag: "サンプル値",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "株式・マーケット",
    science: "科学統計",
    trading: "取引",
  }),
};
