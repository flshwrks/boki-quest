import { describe, expect, it } from "vitest";
import { type Category, categoryOf, isAccountName } from "@/engine/accounts";
import { ledgerErrors, ledgerGaps } from "./check";
import { type AccountGroup, GRADE2_ACCOUNTS } from "./grade2/accounts";
import { EXAM, GRADE2 } from "./grade2";
import type { Ledger } from "./types";

const sample = (): Ledger => ({
  books: [{ id: "pred", title: "予想問題集", publisher: "某社", edition: "2027年度版", kind: "予想問題集" }],
  topics: [
    { id: "lease", part: "商業簿記", area: "リース", item: "15", name: "リース取引", source: "pred" },
    { id: "sec", part: "商業簿記", area: "有価証券", item: "2", name: "売買目的有価証券", source: "pred" },
  ],
  formats: [{ id: "ledger", name: "勘定記入", questions: [2], sheet: "勘定の T 字" }],
  sources: [
    { id: "pred:1-2", book: "pred", place: "第1回 第2問", question: 2, format: "ledger", topics: ["lease", "sec"], traps: [] },
    { id: "pred:2-1", book: "pred", place: "第2回 第1問", question: 1, topics: ["sec"], traps: [] },
  ],
  app: [
    { kind: "講義", id: "l-sec", topics: ["sec"], formats: [] },
    { kind: "形式演習", id: "x-sec", topics: ["sec"], formats: ["ledger"] },
  ],
});

describe("台帳の点検", () => {
  it("2級の台帳に登録の誤りがない", () => {
    expect(ledgerErrors(GRADE2)).toEqual([]);
  });

  it("試験の配点は合わせて100点", () => {
    expect(EXAM.questions.reduce((sum, q) => sum + q.points, 0)).toBe(100);
  });

  it("重複とない参照を見つける", () => {
    const l = sample();
    l.topics.push({ id: "sec", part: "商業簿記", area: "有価証券", item: "2", name: "重複", source: "pred" });
    l.sources.push({ id: "x:1", book: "nobook", place: "?", format: "noformat", topics: ["notopic"], traps: [] });
    expect(ledgerErrors(l)).toEqual([
      "論点の id が重複：sec",
      "出典 x:1：教材 nobook が台帳にない",
      "出典 x:1：論点 notopic が台帳にない",
      "出典 x:1：形式 noformat が台帳にない",
    ]);
  });

  it("アプリで練習できない論点・形式・組み合わせを出す", () => {
    expect(ledgerGaps(sample())).toEqual({
      noLesson: ["lease"],
      noPractice: ["lease"],
      noFormat: [],
      noCombo: [{ topic: "lease", format: "ledger", sources: ["pred:1-2"] }],
    });
  });
});

describe("2級の勘定科目（公式の科目表）", () => {
  it("同じ科目が2度載っていない", () => {
    const names = GRADE2_ACCOUNTS.map((a) => a.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("3級の科目マスタにもある科目は、区分が食い違わない", () => {
    const expected: Record<AccountGroup, Category[]> = {
      資産: ["asset", "contra"],
      負債: ["liability"],
      純資産: ["equity"],
      収益: ["revenue"],
      費用: ["expense"],
      その他: ["asset", "contra", "liability", "equity", "revenue", "expense", "suspense"],
    };
    const wrong = GRADE2_ACCOUNTS.filter((a) => isAccountName(a.name) && !expected[a.group].includes(categoryOf(a.name)));
    expect(wrong).toEqual([]);
  });
});
