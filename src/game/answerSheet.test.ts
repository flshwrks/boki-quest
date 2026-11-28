// 本番どおりの答案用紙（両側の入力欄・科目名の頭を選ぶ欄・当期純損失）と、損益と剰余金の配当の勘定記入
import { describe, expect, it } from "vitest";
import { parseAmount } from "@/engine/format";
import { isBalanced } from "@/engine/journal";
import { equityLedgerProblem, fixedAssetBookProblem, mixedSmallProblem, totalsTrialProblem, trialAfterProblem, worksheetProblem } from "@/content/mockExam";
import { seededRand } from "./random";
import { fillCorrect, isEmptyBlank, startPractice } from "./training";
import { newGame } from "./logic";
import type { FillCell, FillProblem, FillTable } from "./types";

const blankOf = (p: FillProblem, c: FillCell) => (typeof c === "string" ? null : p.blanks[c.blank]);
/** 金額の欄に書く数（空欄の答え。何も書かない欄・選ぶ欄は 0） */
const num = (p: FillProblem, c: FillCell) => {
  if (typeof c === "string") return parseAmount(c);
  const a = p.blanks[c.blank].answer;
  return typeof a === "number" ? a : 0;
};
const points = (p: FillProblem) => p.blanks.reduce((a, b) => a + b.points, 0);

describe("空欄の採点", () => {
  it("何も書かない欄は、空のときだけ正解", () => {
    const empty = { kind: "amount" as const, answer: "", points: 0 };
    expect(isEmptyBlank(empty)).toBe(true);
    expect(fillCorrect(empty, null)).toBe(true);
    expect(fillCorrect(empty, " ")).toBe(true);
    expect(fillCorrect(empty, "180,000")).toBe(false);
  });

  it("当期純損失は △ でも − でも答えられる", () => {
    const loss = { kind: "amount" as const, answer: -30000, points: 1, signed: true };
    for (const v of ["△30,000", "-30000", "−30,000", "▲30000"]) expect(fillCorrect(loss, v), v).toBe(true);
    expect(fillCorrect(loss, "30,000")).toBe(false);
    expect(parseAmount("12,000")).toBe(12000);
  });
});

describe("第3問：本番どおりの答案用紙", () => {
  it("決算整理後残高試算表：どの行も両側が入力欄で、金額を書くのは片側だけ。前払・未払などは頭を選ぶ。損失の年は△で答える", () => {
    let losses = 0;
    let names = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const p = trialAfterProblem(seededRand(seed));
      expect(points(p)).toBe(35);
      const [sheet, net] = p.sheet;
      for (const r of sheet.rows.slice(0, -1)) {
        expect(typeof r[0], JSON.stringify(r)).not.toBe("string");
        expect(typeof r[2], JSON.stringify(r)).not.toBe("string");
        const written = [r[0], r[2]].filter((c) => !isEmptyBlank(blankOf(p, c)!));
        expect(written.length, JSON.stringify(r)).toBe(1);
        const name = blankOf(p, r[1]);
        if (name) {
          names++;
          expect(name.kind).toBe("select");
          expect(name.options).toContain(name.answer);
          expect(String(name.answer)).toMatch(/^(前払|未払|未収|前受)/);
        } else expect(String(r[1])).not.toMatch(/^(前払(?!金)|未払(?!金)|未収(?!入金)|前受(?!金))/);
      }
      const answer = blankOf(p, net.rows[0][1])!;
      expect(answer.signed).toBe(true);
      if ((answer.answer as number) < 0) losses++;
    }
    expect(losses).toBeGreaterThan(10);
    expect(names).toBeGreaterThan(100);
  });

  it("精算表：修正記入欄から右はすべて入力欄。当期純利益・損失の名前を選び、損失の年は逆の側に書く", () => {
    let losses = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const p = worksheetProblem(seededRand(seed));
      expect(points(p)).toBe(35);
      const rows = p.sheet[0].rows;
      // 当期純利益の行の試算表欄・修正記入欄は、本番でも書く欄がない
      for (const r of rows.slice(0, -2)) for (let col = 3; col <= 8; col++) expect(typeof r[col], `${String(r[0])} ${col}`).not.toBe("string");
      const netRow = rows.at(-2)!;
      const label = blankOf(p, netRow[0])!;
      expect(label.kind).toBe("select");
      const [plDebit, plCredit, bsDebit, bsCredit] = [5, 6, 7, 8].map((col) => num(p, netRow[col]));
      if (label.answer === "当期純損失") {
        losses++;
        expect(plDebit + bsCredit).toBe(0);
        expect(plCredit).toBe(bsDebit);
      } else {
        expect(plCredit + bsDebit).toBe(0);
        expect(plDebit).toBe(bsCredit);
      }
    }
    expect(losses).toBeGreaterThan(5);
  });

  it("合計残高試算表：金額のない欄も入力欄（何も書かないのが正解）", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = totalsTrialProblem(seededRand(seed));
      for (const r of p.sheet[0].rows) for (const col of [0, 1, 3, 4]) expect(typeof r[col]).not.toBe("string");
    }
  });

  it("ガイドつきの演習では、何も書かない欄を1つずつ聞かない", () => {
    const s = { ...newGame("テスト商店", seededRand(1)), phase: { kind: "training" as const }, lessonsDone: ["closing" as const] };
    const next = startPractice(s, "trialAfter", seededRand(3));
    if (next.phase.kind !== "practice") throw new Error("演習が始まらない");
    const { problem, checks } = next.phase.practice;
    problem.blanks.forEach((b, i) => expect(checks![i]).toBe(isEmptyBlank(b) ? true : null));
  });
});

describe("第2問(1)：損益と剰余金の配当", () => {
  /** T字の勘定の左右の合計が、合計の行と一致する */
  const balanced = (p: FillProblem, t: FillTable) => {
    const body = t.rows.slice(0, -1);
    const total = t.rows.at(-1)!;
    for (const col of [2, 5]) expect(body.reduce((a, r) => a + num(p, r[col]), 0), `${t.title} ${col}`).toBe(num(p, total[col]));
    expect(num(p, total[2])).toBe(num(p, total[5]));
  };

  it("3つの勘定の左右がそろい、配点は10点。配当は損益勘定に出てこない。損失の年もある", () => {
    let losses = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const p = equityLedgerProblem(seededRand(seed));
      expect(points(p)).toBe(10);
      const [pl, reserve, retained] = p.sheet;
      for (const t of [pl, reserve, retained]) balanced(p, t);
      const memo = (c: FillCell) => (typeof c === "string" ? c : String(p.blanks[c.blank].answer));
      const plMemos = pl.rows.flatMap((r) => [memo(r[1]), memo(r[4])]);
      expect(plMemos).not.toContain("未払配当金");
      expect(plMemos).not.toContain("利益準備金");
      // 損失の年は、損益勘定の貸方に繰越利益剰余金
      if (pl.rows.some((r) => memo(r[4]) === "繰越利益剰余金")) {
        losses++;
        expect(plMemos).not.toContain("法人税、住民税及び事業税");
      }
      // 下書きの仕訳は貸借一致
      for (const s of p.steps!) expect(s.answer.debit.reduce((a, l) => a + l.amount, 0)).toBe(s.answer.credit.reduce((a, l) => a + l.amount, 0));
    }
    expect(losses).toBeGreaterThan(10);
  });
});

describe("第2問：固定資産台帳と小問", () => {
  it("固定資産台帳：各年度は 期首 − 償却 ＝ 期末 で次の年度の期首につながり、売却損益は売却の仕訳の差額。配点は10点", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = fixedAssetBookProblem(seededRand(seed));
      expect(points(p)).toBe(10);
      const [book, sale] = p.sheet;
      let prevClose: number | null = null;
      let prevAcc: number | null = null;
      for (const r of book.rows) {
        const [open, dep, close, accOpen, accClose] = [1, 2, 3, 4, 5].map((col) => num(p, r[col]));
        expect(dep).toBeGreaterThan(0);
        if (prevClose !== null) {
          expect(open).toBe(prevClose);
          expect(accOpen).toBe(prevAcc);
          expect(open - dep).toBe(close);
        }
        expect(accClose - accOpen).toBe(dep);
        expect(close).toBeGreaterThan(0);
        prevClose = close;
        prevAcc = accClose;
      }
      const amount = num(p, sale.rows[0][1]);
      const kind = blankOf(p, sale.rows[0][2])!.answer;
      const last = p.steps!.at(-1)!.answer;
      const gain = last.credit.find((l) => l.account === "固定資産売却益")?.amount ?? 0;
      const loss = last.debit.find((l) => l.account === "固定資産売却損")?.amount ?? 0;
      expect(amount).toBe(gain + loss);
      expect(kind).toBe(gain ? "益" : "損");
      expect(isBalanced(last)).toBe(true);
    }
  });

  it("小問：振替伝票と入金（出金）伝票を足すと取引全体の仕訳に戻る。配点は10点", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = mixedSmallProblem(seededRand(seed));
      expect(points(p)).toBe(10);
      const row = p.sheet[1].rows[0];
      const dr = String(blankOf(p, row[0])!.answer);
      const cr = String(blankOf(p, row[2])!.answer);
      const amount = num(p, row[1]);
      expect(num(p, row[3])).toBe(amount);
      const whole = p.steps![0].answer;
      // 取引全体の仕訳から、振替伝票の分を引いた残りは「現金と、伝票に書いた科目」の1組になる
      const rest = new Map<string, number>();
      for (const l of whole.debit) rest.set(l.account, (rest.get(l.account) ?? 0) + l.amount);
      for (const l of whole.credit) rest.set(l.account, (rest.get(l.account) ?? 0) - l.amount);
      rest.set(dr, (rest.get(dr) ?? 0) - amount);
      rest.set(cr, (rest.get(cr) ?? 0) + amount);
      const left = [...rest.entries()].filter(([, x]) => x !== 0);
      expect(left.length, JSON.stringify(left)).toBe(2);
      expect(left.map(([a]) => a)).toContain("現金");
      expect(left.reduce((a, [, x]) => a + x, 0)).toBe(0);
    }
  });
});
