// 2級の出題範囲の台帳。登録のしかたは docs/grade2-intake.md。
// 範囲は公式の出題区分表と市販の教材から起こす（Claude の知識だけで足さない）。
// 長い一覧は grade2/ に分けて、ここで束ねる。

import { TOPICS } from "./grade2/topics";
import type { Ledger, Part, QuestionNo } from "./types";

/** 試験の形。受ける年度の区分表と教材で確かめる */
export const EXAM = {
  /** 受ける試験（2027-04 以降）の区分表。商業簿記は2027年度版、工業簿記は2022年度版（2027年度も変更なし） */
  syllabus: "2027年度の区分表（2027年4月1日施行）",
  minutes: 90,
  pass: 70,
  questions: [
    { no: 1, part: "商業簿記", points: 20, note: "仕訳" },
    { no: 2, part: "商業簿記", points: 20, note: "個別の問題" },
    { no: 3, part: "商業簿記", points: 20, note: "総合問題" },
    { no: 4, part: "工業簿記", points: 28, note: "仕訳（12点）と個別の問題" },
    { no: 5, part: "工業簿記", points: 12, note: "個別の問題" },
  ] satisfies { no: QuestionNo; part: Part; points: number; note: string }[],
} as const;

export const GRADE2: Ledger = {
  /** 分析に使った教材（表紙と奥付から）と、日商の出題区分表 */
  books: [
    {
      id: "kubun-2027-commerce",
      title: "商工会議所簿記検定試験出題区分表（商業簿記・会計学）",
      publisher: "日本商工会議所",
      edition: "2026年7月31日最終制定・2027年4月1日施行",
      kind: "区分表",
    },
    {
      id: "kubun-2022-cost",
      title: "商工会議所簿記検定試験出題区分表（工業簿記・原価計算）",
      publisher: "日本商工会議所",
      edition: "2021年12月10日最終改定・2022年4月1日施行（2027年度も変更なし）",
      kind: "区分表",
    },
  ],
  /** 論点（区分表の2級の欄から。テキストの章は届いてから足す） */
  topics: TOPICS,
  /** 答案用紙の型（予想問題集・模試の答案用紙から） */
  formats: [],
  /** 教材の問題1問ずつの分析 */
  sources: [],
  /**
   * アプリで練習できるもの。手で並べず、2級の講義・取引・形式演習の型に topics・formats を持たせて
   * そこから組み立てる（並べた一覧と中身がずれないように）。中身を作るときに足す
   */
  app: [],
};
