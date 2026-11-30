// 2級の出題範囲の台帳。登録のしかたは docs/grade2-intake.md。
// 範囲は公式の出題区分表と市販の教材から起こす（Claude の知識だけで足さない）。
// 長くなったら grade2/ に分けて、ここで束ねる。

import type { Ledger, Part, QuestionNo } from "./types";

/** 試験の形。受ける年度の区分表と教材で確かめる */
export const EXAM = {
  /** 2027-04 から改定後の区分表で出題される。改定後の教材で確かめたら書き換える */
  syllabus: "2022年度から適用の区分表（2026年度の試験まで）",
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
  /** 分析に使った教材（表紙と奥付から） */
  books: [],
  /** 論点（区分表の項目とテキストの目次から） */
  topics: [],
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
