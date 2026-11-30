// 出題範囲の台帳の型。範囲と形式の正本は、日商の出題区分表と市販の教材に置く。
// Claude の知識で論点を足さない。教材を分析した結果だけを登録する（docs/grade2-intake.md）。

export type Part = "商業簿記" | "工業簿記";
export type QuestionNo = 1 | 2 | 3 | 4 | 5;

/** 分析に使った教材 */
export interface Book {
  id: string;
  title: string;
  publisher: string;
  /** 例："2027年度版"。区分表の改定（2027-04）をまたぐので必ず書く */
  edition: string;
  kind: "テキスト" | "問題集" | "予想問題集" | "模試";
}

/** 論点（区分表の項目と、テキストの章の対応） */
export interface Topic {
  id: string;
  part: Part;
  /** 区分表の大きな項目（例：「有価証券」） */
  area: string;
  name: string;
  /** テキストの章（例："text-commerce:12"）。講義の並びをテキストに合わせるのに使う */
  chapter?: string;
}

/** 答案用紙の型。答案用紙の写真から起こす */
export interface AnswerFormat {
  id: string;
  name: string;
  /** 出る問（第何問か） */
  questions: QuestionNo[];
  /** 答案用紙の見た目（欄の並び・記入のしかた）。アプリの答案を本番どおりにするための記録 */
  sheet: string;
}

/** 教材の問題1問の分析。問題文そのものは写さない（アプリの問題は数字と設定を変えて自作する） */
export interface SourceRecord {
  /** 例："predicted-1:Q3"（教材の id と、その中の場所） */
  id: string;
  book: string;
  /** 教材の中の場所（例："第1回 第3問"、"問題12-3"） */
  place: string;
  question?: QuestionNo;
  format?: string;
  topics: string[];
  /** つまずきやすい点（その問題で、なぜ間違えやすいか） */
  traps: string[];
  /** ユーザーが解いたときの点（模試の採点結果をもらったら書く） */
  result?: { score: number; max: number };
}

/** アプリ側で、その論点・形式を練習できるもの */
export interface AppItem {
  kind: "講義" | "仕訳" | "形式演習";
  id: string;
  topics: string[];
  formats: string[];
}

export interface Ledger {
  books: Book[];
  topics: Topic[];
  formats: AnswerFormat[];
  sources: SourceRecord[];
  app: AppItem[];
}
