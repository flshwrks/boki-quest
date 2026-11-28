// 模擬試験の第2問・第3問。数字は毎回変わり、答えは仕訳エンジンで計算する（手で答えを書かない）

import { type AccountName, type Side, categoryOf, homeSide, inMasterOrder, opposite, statementLabel } from "@/engine/accounts";
import { type Entry, entry, sumAmounts } from "@/engine/journal";
import {
  type Pair,
  type WorksheetRow,
  contrasUnder,
  retainedEarnings,
  statements,
  totalsOf,
  trialBalance,
  trialBalanceTotals,
  worksheet,
} from "@/engine/ledger";
import { fmt } from "@/engine/format";
import { type Rand, shuffle } from "@/game/random";
import type { FillBlank, FillCell, FillProblem, FillTable, PracticeStep } from "@/game/types";
import { pick } from "./eventKit";

/** lo 以上 hi 以下の整数 */
const ri = (rand: Rand, lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

/** unit 円単位の金額（lo〜hi 倍） */
const amt = (rand: Rand, unit: number) => (lo: number, hi: number) => unit * ri(rand, lo, hi);

/** 借方・貸方が1行ずつの仕訳 */
const flow = (debit: AccountName, credit: AccountName, amount: number) => entry([[debit, amount]], [[credit, amount]]);

/**
 * 空欄を作りながら答案用紙を組み立てる。配点は最後に合計点から割り振る。
 * scored が false の空欄は、本番の答案用紙と同じく自分で埋める欄だが、配点はない（0点）
 */
function blanks() {
  const list: (FillBlank & { scored: boolean })[] = [];
  const add = (b: Omit<FillBlank, "points">, prefix?: string, scored = true): FillCell => {
    list.push({ ...b, points: 0, scored });
    return { blank: list.length - 1, prefix };
  };
  /** 金額の空欄。scored が false なら配点なし */
  const cell = (scored: boolean, answer: number, prefix?: string, why?: string) => add({ kind: "amount", answer, why }, prefix, scored);
  return {
    cell,
    amount: (answer: number, prefix?: string, why?: string) => cell(true, answer, prefix, why),
    /** 当期純利益の金額（損失ならマイナス）を答える欄 */
    signed: (answer: number, why?: string) => add({ kind: "amount", answer, why, signed: true }),
    /** 何も書かないのが正解の欄（配点なし）。本番の答案用紙と同じく両側に入力欄を置き、書く側を自分で決めさせる */
    empty: (why: string) => add({ kind: "amount", answer: "", why }, undefined, false),
    /** 表の合計の欄。scored を渡さなければ配点なし */
    total: (x: number, scored = false) => cell(scored, x, undefined, `この列の金額をすべて足した合計${fmt(x)}円。借方と貸方の合計が一致することを確かめる。`),
    select: (answer: string, options: string[], why?: string, scored = true) => add({ kind: "select", answer, options, why }, undefined, scored),
    multi: (answer: string[], options: string[], why?: string) => add({ kind: "multi", answer, options, why }),
    /**
     * total 点を配点のある空欄になるべく均等に割り振る（端数は前の空欄から1点ずつ）。
     * 配点のある空欄が total より多いのは作る側の誤り。ただし thin を渡した表（決算整理事項の数が回ごとに変わる第3問）は、
     * 表の上から下まで均等に間引いた total 個に1点ずつ配る
     */
    score(total: number, thin = false): FillBlank[] {
      const n = list.filter((b) => b.scored).length;
      let points: (i: number) => number;
      if (n <= total) {
        const base = Math.floor(total / n);
        points = (i) => base + (i < total % n ? 1 : 0);
      } else if (thin) {
        const picked = new Set(Array.from({ length: total }, (_, i) => Math.floor((i * n) / total)));
        points = (i) => (picked.has(i) ? 1 : 0);
      } else throw new Error(`配点のある空欄が${n}個あり、${total}点では1点ずつ配れない`);
      let k = 0;
      return list.map(({ scored, ...b }) => (scored ? { ...b, points: points(k++) } : b));
    },
  };
}

type Blanks = ReturnType<typeof blanks>;

const sideName = (side: Side) => (side === "debit" ? "借方" : "貸方");

const ACCRUAL_HEADS = ["前払", "未払", "未収", "前受"] as const;
const ACCRUAL_WHY: Record<(typeof ACCRUAL_HEADS)[number], string> = {
  前払: "先に払った翌期の分の費用なので「前払」（資産）。",
  未払: "当期に負担する分なのに、まだ払っていないので「未払」（負債）。",
  未収: "当期の収益なのに、まだ受け取っていないので「未収」（資産）。",
  前受: "先に受け取った翌期の分の収益なので「前受」（負債）。",
};

/**
 * 決算整理で出てくる「前払」「未払」「未収」「前受」で始まる科目は、本番の答案用紙と同じく頭の2文字を選ぶ欄にする。
 * それ以外の科目（前払金・前受金も）は名前を印刷する
 */
function nameCell(b: Blanks, account: AccountName): FillCell {
  const head = accrualHead(account);
  if (!head) return account;
  const rest = account.slice(head.length);
  return b.select(account, ACCRUAL_HEADS.map((h) => h + rest), ACCRUAL_WHY[head]);
}

/** 頭を選ばせる科目なら、その頭（前払金・前受金・未払金・未収入金は期中の取引の科目なので除く） */
const accrualHead = (account: AccountName) =>
  ["前払金", "前受金", "未払金", "未収入金"].includes(account) ? undefined : ACCRUAL_HEADS.find((h) => account.startsWith(h));

const NET_LABELS = ["当期純利益", "当期純損失"];

/** 当期純利益か当期純損失かを選ぶ欄（本番の「当期純（　）」） */
const netLabel = (b: Blanks, net: number) =>
  b.select(
    net >= 0 ? "当期純利益" : "当期純損失",
    NET_LABELS,
    net >= 0 ? "収益の合計が費用の合計より多いので、当期純利益。" : "費用の合計が収益の合計より多いので、当期純損失。損失の年もある。",
  );

/** 求め方に、つまずきやすい点を付ける。「⚠ 」から後ろは画面で目立たせて出す（components/Why.tsx） */
const withTrap = (why: string, ...traps: (string | false | undefined)[]) =>
  [why, ...traps.filter((t): t is string => !!t).map((t) => `⚠ ${t}`)].join(" ");

/**
 * 決算整理後の金額の求め方：「決算整理前の〇〇は X円。決算整理事項3で＋Y円 → Z円」。
 * 増える側（資産・費用は借方、負債・純資産・収益・控除科目は貸方）に書かれたら足し、反対側なら引く
 */
function adjustedWhy(trial: Entry, steps: PracticeStep[]) {
  const before = new Map(trialBalance([trial]).map((r) => [r.account, r]));
  return (account: AccountName): string => {
    const r = before.get(account);
    const home = homeSide(categoryOf(account)) ?? (r && r.credit > r.debit ? "credit" : "debit");
    const start = r ? (home === "debit" ? r.debit - r.credit : r.credit - r.debit) : 0;
    const moves = steps.flatMap((s) =>
      (["debit", "credit"] as const).flatMap((side) =>
        s.answer[side]
          .filter((l) => l.account === account)
          .map((l) => ({ label: s.label ?? "決算整理", amount: side === home ? l.amount : -l.amount, trap: s.trap })),
      ),
    );
    const end = start + moves.reduce((a, m) => a + m.amount, 0);
    const head = r ? `決算整理前の${account}は${fmt(start)}円。` : `${account}は決算整理前の試算表にない科目。`;
    if (moves.length === 0) return `${head}決算整理で変わらないので、そのまま${fmt(end)}円。`;
    const list = moves.map((m) => `${m.label}で${m.amount > 0 ? "＋" : "−"}${fmt(Math.abs(m.amount))}円`).join("、");
    return withTrap(`${head}${list} → ${fmt(end)}円。`, ...new Set(moves.map((m) => m.trap)));
  };
}

const FISCAL = "当社（会計期間は4月1日から3月31日までの1年間）";

/** 勘定（T字）の表。最後に左右の合計の行をつける */
const ledgerTable = (title: string, rows: FillCell[][], total: number): FillTable => ({
  title,
  head: ["日付", "摘要", "金額", "日付", "摘要", "金額"],
  rows: [...rows, ["", "", fmt(total), "", "", fmt(total)]],
});

/** 摘要の選択肢：締め切りの言葉、費用の勘定、経過勘定、支払った口座 */
const ledgerOptions = (expense: AccountName, accrual: AccountName) => ["前期繰越", "次期繰越", "損益", expense, accrual, "普通預金"];

/** 第2問(1)の問題文の形。どちらの勘定記入も、最後の1文は共通 */
const ledgerProblemOf = (lead: string[], sheet: FillTable[], b: ReturnType<typeof blanks>, steps: PracticeStep[]): FillProblem => ({
  title: "第2問(1) 勘定記入",
  short: "第2問(1)",
  lesson: "ledgerclose",
  lead: [...lead, "次の各勘定の空欄に、適切な摘要または金額を記入しなさい。"],
  sheet,
  blanks: b.score(10),
  steps,
});

// ───────── 第2問(1) 勘定記入 ─────────

/** 保険料の前払い：支払保険料勘定と前払保険料勘定 */
function prepaidLedger(rand: Rand): FillProblem {
  const m = ri(rand, 6, 12);
  const prev = 12000 * ri(rand, 3, 6);
  const now = prev + 12000 * ri(rand, 0, 2);
  // 4月から支払月の前月までが、翌期の分（前払い）
  const months = m - 4;
  const x0 = (prev * months) / 12;
  const x1 = (now * months) / 12;
  const b = blanks();
  const opts = ledgerOptions("支払保険料", "前払保険料");
  const sheet = [
    ledgerTable(
      "支払保険料",
      [
        [
          "4/1",
          b.select("前払保険料", opts, "期首の再振替仕訳は（借）支払保険料／（貸）前払保険料。支払保険料の借方に書くので、摘要は相手の科目「前払保険料」。"),
          fmt(x0),
          "3/31",
          "前払保険料",
          b.amount(x1, undefined, `決算の仕訳（借）前払保険料／（貸）支払保険料の金額。翌期の${months}か月分：${fmt(now)} × ${months}/12 = ${fmt(x1)}円。`),
        ],
        [
          `${m}/1`,
          "普通預金",
          fmt(now),
          "3/31",
          "損益",
          b.amount(
            x0 + now - x1,
            undefined,
            `当期の費用（勘定の残高）を「損益」に振り替える。借方の${fmt(x0)} + ${fmt(now)}から、貸方の前払分${fmt(x1)}を引いて${fmt(x0 + now - x1)}円。これで左右の合計がそろう。`,
          ),
        ],
      ],
      x0 + now,
    ),
    ledgerTable(
      "前払保険料",
      [
        ["4/1", b.select("前期繰越", opts, "前期末に繰り越した残高は、期首に「前期繰越」として借方（資産の増える側）に書く。"), fmt(x0), "4/1", "支払保険料", fmt(x0)],
        [
          "3/31",
          "支払保険料",
          b.amount(x1, undefined, `決算の仕訳（借）前払保険料 ${fmt(x1)}円を借方に書く。摘要は相手の科目「支払保険料」。`),
          "3/31",
          b.select("次期繰越", opts, "期末に残った前払保険料は、「次期繰越」として貸方に書いて締め切る（翌期首に前期繰越になる）。"),
          fmt(x1),
        ],
      ],
      x0 + x1,
    ),
  ];
  return ledgerProblemOf(
    [
      `${FISCAL}は、毎年${m}月1日に向こう1年分の保険料を普通預金口座から支払っている。前期の支払額は${fmt(prev)}円、当期の支払額は${fmt(now)}円である。`,
      "決算では前払分を月割で前払保険料勘定に振り替え、翌期首に再振替仕訳を行っている。",
    ],
    sheet,
    b,
    [
      {
        text: "4月1日（期首）：前期末に計上した前払保険料を、支払保険料勘定に戻す（再振替仕訳）。",
        answer: flow("支払保険料", "前払保険料", x0),
        note: `前期に払った${fmt(prev)}円のうち、当期の4月〜${m - 1}月の${months}か月分が前払いだった。${fmt(prev)} × ${months}/12 = ${fmt(x0)}円。`,
        trap: `再振替の金額は、前期末に計上した前払分。だから前期の支払額${fmt(prev)}円をもとに計算する${now !== prev ? `（当期の支払額${fmt(now)}円ではない）` : ""}。`,
      },
      { text: `${m}月1日：向こう1年分の保険料${fmt(now)}円を普通預金口座から支払った。`, answer: flow("支払保険料", "普通預金", now) },
      {
        text: "3月31日（決算）：当期に支払った保険料のうち、翌期の分を前払保険料勘定に振り替える。",
        answer: flow("前払保険料", "支払保険料", x1),
        note: `翌期の4月〜${m - 1}月の${months}か月分。${fmt(now)} × ${months}/12 = ${fmt(x1)}円。支払保険料勘定の残り${fmt(x0 + now - x1)}円は「損益」に振り替えて締め切り、前払保険料勘定は「次期繰越」で締め切る。`,
        trap: `「損益」に振り替える金額は、当期の支払額${fmt(now)}円ではない。期首に戻した前期分${fmt(x0)}円を足し、翌期分${fmt(x1)}円を引いた、当期12か月分の${fmt(x0 + now - x1)}円。`,
      },
    ],
  );
}

const MONTH_END: Record<number, number> = { 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };

/** 利息の未払い：支払利息勘定と未払利息勘定 */
function accruedLedger(rand: Rand): FillProblem {
  const loan = pick(rand, [1200000, 2400000, 3600000]);
  const rate = pick(rand, [2, 3]);
  const m = ri(rand, 6, 11);
  const paid = (loan * rate) / 100;
  // 支払月の翌月から3月までが、まだ払っていない分
  const x = (paid * (15 - m)) / 12;
  const b = blanks();
  const opts = ledgerOptions("支払利息", "未払利息");
  const sheet = [
    ledgerTable(
      "支払利息",
      [
        [`${m}/${MONTH_END[m]}`, "普通預金", fmt(paid), "4/1", "未払利息", fmt(x)],
        [
          "3/31",
          b.select("未払利息", opts, "決算の仕訳は（借）支払利息／（貸）未払利息。支払利息の借方に書くので、摘要は相手の科目「未払利息」。"),
          fmt(x),
          "3/31",
          "損益",
          b.amount(paid, undefined, `当期の費用（勘定の残高）を「損益」に振り替える。借方の${fmt(paid)} + ${fmt(x)}から、貸方の再振替${fmt(x)}を引いて${fmt(paid)}円。`),
        ],
      ],
      paid + x,
    ),
    ledgerTable(
      "未払利息",
      [
        [
          "4/1",
          b.select("支払利息", opts, "期首の再振替仕訳は（借）未払利息／（貸）支払利息。未払利息の借方に書くので、摘要は相手の科目「支払利息」。"),
          fmt(x),
          "4/1",
          b.select("前期繰越", opts, "前期末に繰り越した未払利息（負債）は、期首に「前期繰越」として貸方（負債の増える側）に書く。"),
          fmt(x),
        ],
        [
          "3/31",
          "次期繰越",
          fmt(x),
          "3/31",
          "支払利息",
          b.amount(x, undefined, `決算の仕訳（貸）未払利息の金額。${m + 1}月〜3月の${15 - m}か月分：${fmt(loan)} × ${rate}% × ${15 - m}/12 = ${fmt(x)}円。`),
        ],
      ],
      x * 2,
    ),
  ];
  return ledgerProblemOf(
    [
      `${FISCAL}は、前期から借入金${fmt(loan)}円（年利${rate}％）があり、毎年${m}月末日に過去1年分の利息を普通預金口座から支払っている。`,
      "決算では未払分を月割で未払利息勘定に計上し、翌期首に再振替仕訳を行っている。借入金の額と利率は前期から変わっていない。",
    ],
    sheet,
    b,
    [
      {
        text: "4月1日（期首）：前期末に計上した未払利息を、支払利息勘定に戻す（再振替仕訳）。",
        answer: flow("未払利息", "支払利息", x),
        note: `前期末の未払分は、${m + 1}月〜3月の${15 - m}か月分。${fmt(loan)} × ${rate}% × ${15 - m}/12 = ${fmt(x)}円。`,
        trap: `再振替で、支払利息は貸方（減る側）に来る。${m}月末に払う1年分${fmt(paid)}円には前期の${15 - m}か月分も含まれているので、その分を先に引いておくため。`,
      },
      { text: `${m}月${MONTH_END[m]}日：過去1年分の利息${fmt(paid)}円を普通預金口座から支払った。`, answer: flow("支払利息", "普通預金", paid) },
      {
        text: "3月31日（決算）：利息の未払分を月割で計上する。",
        answer: flow("支払利息", "未払利息", x),
        note: `当期も${m + 1}月〜3月の${15 - m}か月分が未払いで${fmt(x)}円。支払利息勘定の残高は ${fmt(paid)} + ${fmt(x)} − ${fmt(x)} = ${fmt(paid)}円で、「損益」に振り替えて締め切る。`,
      },
    ],
  );
}

/** 家賃の前受け：受取家賃勘定と前受家賃勘定（収益の側の経過勘定） */
function unearnedLedger(rand: Rand): FillProblem {
  const m = ri(rand, 6, 12);
  const monthly = 1000 * ri(rand, 8, 20);
  const raise = 1000 * ri(rand, 0, 3);
  // 4月から受取月の前月までが、翌期の分（前受け）
  const months = m - 4;
  const x0 = monthly * months;
  const now = (monthly + raise) * 12;
  const x1 = (monthly + raise) * months;
  const b = blanks();
  const opts = ledgerOptions("受取家賃", "前受家賃");
  const sheet = [
    ledgerTable(
      "受取家賃",
      [
        [
          "3/31",
          b.select("前受家賃", opts, "決算の仕訳は（借）受取家賃／（貸）前受家賃。受取家賃の借方に書くので、摘要は相手の科目「前受家賃」。"),
          b.amount(x1, undefined, `翌期の${months}か月分は当期の収益ではないので、前受家賃に振り替える：月額${fmt(monthly + raise)} × ${months}か月 = ${fmt(x1)}円。`),
          "4/1",
          "前受家賃",
          fmt(x0),
        ],
        [
          "3/31",
          "損益",
          b.amount(
            x0 + now - x1,
            undefined,
            `当期の収益（勘定の残高）を「損益」に振り替える。貸方の${fmt(x0)} + ${fmt(now)}から、借方の前受分${fmt(x1)}を引いて${fmt(x0 + now - x1)}円。`,
          ),
          `${m}/1`,
          "普通預金",
          fmt(now),
        ],
      ],
      x0 + now,
    ),
    ledgerTable(
      "前受家賃",
      [
        [
          "4/1",
          b.select("受取家賃", opts, "期首の再振替仕訳は（借）前受家賃／（貸）受取家賃。前受家賃の借方に書くので、摘要は相手の科目「受取家賃」。"),
          fmt(x0),
          "4/1",
          b.select("前期繰越", opts, "前期末に繰り越した前受家賃（負債）は、期首に「前期繰越」として貸方（負債の増える側）に書く。"),
          fmt(x0),
        ],
        [
          "3/31",
          b.select("次期繰越", opts, "期末に残った前受家賃は、「次期繰越」として借方に書いて締め切る。"),
          fmt(x1),
          "3/31",
          "受取家賃",
          b.amount(x1, undefined, `決算の仕訳（貸）前受家賃 ${fmt(x1)}円を貸方に書く。摘要は相手の科目「受取家賃」。`),
        ],
      ],
      x0 + x1,
    ),
  ];
  return ledgerProblemOf(
    [
      `${FISCAL}は、所有する建物の一部を賃貸しており、毎年${m}月1日に向こう1年分の家賃を普通預金口座で受け取っている。前期の家賃は月額${fmt(monthly)}円、当期は月額${fmt(monthly + raise)}円である。`,
      "決算では前受分を月割で前受家賃勘定に振り替え、翌期首に再振替仕訳を行っている。",
    ],
    sheet,
    b,
    [
      {
        text: "4月1日（期首）：前期末に計上した前受家賃を、受取家賃勘定に戻す（再振替仕訳）。",
        answer: flow("前受家賃", "受取家賃", x0),
        note: `前期に受け取った1年分のうち、当期の4月〜${m - 1}月の${months}か月分が前受けだった。${fmt(monthly)} × ${months}か月 = ${fmt(x0)}円。`,
        trap: `再振替の金額は、前期末に計上した前受分なので、前期の月額${fmt(monthly)}円で計算する${raise ? `（当期の月額${fmt(monthly + raise)}円ではない）` : ""}。`,
      },
      { text: `${m}月1日：向こう1年分の家賃${fmt(now)}円を普通預金口座で受け取った。`, answer: flow("普通預金", "受取家賃", now) },
      {
        text: "3月31日（決算）：当期に受け取った家賃のうち、翌期の分を前受家賃勘定に振り替える。",
        answer: flow("受取家賃", "前受家賃", x1),
        note: `翌期の4月〜${m - 1}月の${months}か月分。${fmt(monthly + raise)} × ${months}か月 = ${fmt(x1)}円。受取家賃勘定の残り${fmt(x0 + now - x1)}円は「損益」に振り替えて締め切る。`,
      },
    ],
  );
}

export const ledgerProblem = (rand: Rand) => pick(rand, [prepaidLedger, accruedLedger, unearnedLedger])(rand);

const TAX = "法人税、住民税及び事業税" as const;

/** 法人税等の流れ：未払法人税等の納付 → 中間納付 → 決算で計上 → 損益勘定から繰越利益剰余金へ */
export function taxLedgerProblem(rand: Rand): FillProblem {
  const prev = 10000 * ri(rand, 30, 90);
  const purchases = 100000 * ri(rand, 30, 60);
  const salaries = 100000 * ri(rand, 8, 15);
  const rent = 10000 * ri(rand, 24, 48);
  const pretax = 100000 * ri(rand, 20, 60);
  const sales = pretax + purchases + salaries + rent;
  const tax = (pretax * 30) / 100;
  const interim = 10000 * Math.floor((tax * ri(rand, 30, 60)) / 100 / 10000);
  const due = tax - interim;
  const net = pretax - tax;
  const im = pick(rand, [11, 12]);
  const b = blanks();
  const opts = ["前期繰越", "次期繰越", "損益", "諸口", "現金", "普通預金", TAX, "仮払法人税等", "未払法人税等", "繰越利益剰余金"];
  const sheet = [
    ledgerTable(
      TAX,
      [
        [
          "3/31",
          b.select(
            "諸口",
            opts,
            withTrap(
              "決算の仕訳は（借）法人税等／（貸）仮払法人税等・未払法人税等。相手の科目が2つ以上あるときは、摘要に「諸口」と書く。",
              "相手の科目を1つだけ書くと誤り。",
            ),
          ),
          b.amount(tax, undefined, `税引前当期純利益 ${fmt(pretax)}円 × 30% = ${fmt(tax)}円。`),
          "3/31",
          "損益",
          fmt(tax),
        ],
      ],
      tax,
    ),
    ledgerTable(
      "仮払法人税等",
      [
        [
          `${im}/30`,
          "普通預金",
          fmt(interim),
          "3/31",
          b.select(TAX, opts, "決算の仕訳（貸）仮払法人税等。相手は「法人税、住民税及び事業税」。中間納付の分を消して、法人税等の一部にあてる。"),
          fmt(interim),
        ],
      ],
      interim,
    ),
    ledgerTable(
      "未払法人税等",
      [
        [
          "5/25",
          "現金",
          fmt(prev),
          "4/1",
          b.select("前期繰越", opts, "前期の決算で計上した未払法人税等（負債）は、期首に「前期繰越」として貸方に書く。"),
          fmt(prev),
        ],
        [
          "3/31",
          b.select("次期繰越", opts, "期末に残った未払法人税等は、「次期繰越」として借方に書いて締め切る。"),
          fmt(due),
          "3/31",
          TAX,
          b.amount(
            due,
            undefined,
            withTrap(
              `法人税等${fmt(tax)}円から、中間納付の${fmt(interim)}円を引いた${fmt(due)}円。`,
              `法人税等の全額${fmt(tax)}円ではない。払い済みの仮払法人税等を差し引く。`,
            ),
          ),
        ],
      ],
      prev + due,
    ),
    ledgerTable(
      "損益",
      [
        ["3/31", "仕入", fmt(purchases), "3/31", "売上", fmt(sales)],
        ["〃", "給料", fmt(salaries), "", "", ""],
        ["〃", "支払家賃", fmt(rent), "", "", ""],
        ["〃", b.select(TAX, opts, "法人税等の勘定の残高を、損益勘定の借方に振り替える（（借）損益／（貸）法人税等）。"), fmt(tax), "", "", ""],
        [
          "〃",
          b.select(
            "繰越利益剰余金",
            opts,
            "損益勘定の貸借の差額＝当期純利益。これを繰越利益剰余金に振り替えて締め切る（（借）損益／（貸）繰越利益剰余金）。",
          ),
          b.amount(
            net,
            undefined,
            withTrap(
              `売上${fmt(sales)}円 −（仕入・給料・支払家賃・法人税等の合計${fmt(sales - net)}円）= ${fmt(net)}円。`,
              "法人税等を引いたあとの金額（税引後）。税引前の利益をそのまま振り替えると、左右の合計が合わない。",
            ),
          ),
          "",
          "",
          "",
        ],
      ],
      sales,
    ),
  ];
  return ledgerProblemOf(
    [
      `${FISCAL}の、当期の法人税、住民税及び事業税に関する取引は次のとおりである。`,
      `5月25日：前期の確定申告を行い、前期末に計上した未払法人税等${fmt(prev)}円を現金で納付した。`,
      `${im}月30日：中間申告を行い、${fmt(interim)}円を普通預金口座から納付した。`,
      "3月31日：決算において、税引前当期純利益の30％を法人税、住民税及び事業税として計上した。収益と費用は損益勘定に振り替え、当期純利益を繰越利益剰余金勘定に振り替える。なお、税引前当期純利益は、答案用紙の損益勘定に記入されている収益と費用から求めること。",
    ],
    sheet,
    b,
    [
      {
        text: `5月25日：前期末に計上した未払法人税等${fmt(prev)}円を現金で納付した。`,
        answer: flow("未払法人税等", "現金", prev),
        trap: "前期の法人税等は前期の決算で費用にしてある。納付のときは未払法人税等を減らすだけで、法人税等（費用）は使わない。",
      },
      {
        text: `${im}月30日：中間申告を行い、${fmt(interim)}円を普通預金口座から納付した。`,
        answer: flow("仮払法人税等", "普通預金", interim),
        note: "当期の税額はまだ決まっていないので、仮払法人税等（資産）にしておく。",
      },
      {
        text: "3月31日（決算）：税引前当期純利益の30％を法人税、住民税及び事業税として計上する。（税引前当期純利益は、答案用紙の損益勘定の数字から計算する）",
        answer: entry(
          [[TAX, tax]],
          [
            ["仮払法人税等", interim],
            ["未払法人税等", due],
          ],
        ),
        note: `損益勘定の収益 − 費用（法人税等の前）が税引前当期純利益：${fmt(sales)} − ${fmt(purchases)} − ${fmt(salaries)} − ${fmt(rent)} = ${fmt(pretax)}円。× 30% = ${fmt(tax)}円。`,
        trap: `税引前当期純利益は問題文に書かれていない。損益勘定の売上から仕入・給料・支払家賃を引いて自分で出す。中間納付の${fmt(interim)}円は仮払法人税等を消すのにあて、残りの${fmt(due)}円が未払。`,
      },
      { text: "3月31日（決算）：法人税等の勘定の残高を、損益勘定に振り替える。", answer: flow("損益", TAX, tax) },
      {
        text: "3月31日（決算）：損益勘定で計算した当期純利益を、繰越利益剰余金勘定に振り替える。",
        answer: flow("損益", "繰越利益剰余金", net),
        trap: `振り替えるのは法人税等を引いたあとの当期純利益${fmt(net)}円。税引前の${fmt(pretax)}円ではない。`,
      },
    ],
  );
}

/** 経過期間の月数（取得月を含めて ×5年3月まで）。当期は×5年4月1日〜×6年3月31日 */
const monthsBefore = (year: number, month: number) => (5 - year) * 12 + (4 - month);

/** m月1日から3月31日（期末）までの月数。m月も1か月に数える（10月なら6か月、1月なら3か月） */
const monthsToMarch = (m: number) => (m >= 4 ? 16 - m : 4 - m);

/** 固定資産：備品勘定・備品減価償却累計額勘定・減価償却費勘定。前期繰越の累計額は取得日から自分で計算する */
export function assetLedgerProblem(rand: Rand): FillProblem {
  const life = pick(rand, [5, 6, 8]);
  const ay = ri(rand, 1, 3);
  const am = pick(rand, [4, 7, 10]);
  const cost = life * 12 * 1000 * ri(rand, 4, 10);
  const annual = cost / life;
  const past = monthsBefore(ay, am);
  const before = (annual * past) / 12;
  const bm = pick(rand, [8, 9, 10, 11, 12, 1]);
  const used = monthsToMarch(bm);
  const extra = life * 12 * 1000 * ri(rand, 2, 6);
  const extraDep = ((extra / life) * used) / 12;
  const dep = annual + extraDep;
  const by = bm >= 4 ? 5 : 6;
  const b = blanks();
  const opts = ["前期繰越", "次期繰越", "損益", "未払金", "普通預金", "備品", "減価償却費", "備品減価償却累計額"];
  const sheet = [
    ledgerTable(
      "備品",
      [
        [
          "4/1",
          "前期繰越",
          fmt(cost),
          "3/31",
          b.select("次期繰越", opts, "期末に残っている備品は、「次期繰越」として貸方に書いて締め切る。"),
          b.amount(
            cost + extra,
            undefined,
            withTrap(
              `前からある${fmt(cost)}円＋当期に買った${fmt(extra)}円 = ${fmt(cost + extra)}円。`,
              "間接法なので、減価償却をしても備品の勘定は取得原価のまま（減らさない）。",
            ),
          ),
        ],
        [
          `${bm}/1`,
          b.select("未払金", opts, "（借）備品／（貸）未払金。摘要は相手の科目。商品ではないので、後払いは買掛金ではなく未払金。"),
          fmt(extra),
          "",
          "",
          "",
        ],
      ],
      cost + extra,
    ),
    ledgerTable(
      "備品減価償却累計額",
      [
        [
          "3/31",
          "次期繰越",
          b.amount(before + dep, undefined, `前期繰越${fmt(before)}円＋当期の減価償却費${fmt(dep)}円 = ${fmt(before + dep)}円。`),
          "4/1",
          "前期繰越",
          b.amount(
            before,
            undefined,
            withTrap(
              `×${ay}年${am}月から×5年3月までの${past}か月分：${fmt(annual)}円 × ${past}/12 = ${fmt(before)}円。`,
              `取得した年度は月割（${am}月〜3月の${monthsToMarch(am)}か月）。年数だけで数えると、ずれる。`,
            ),
          ),
        ],
        [
          "",
          "",
          "",
          "3/31",
          b.select("減価償却費", opts, "決算の仕訳（借）減価償却費／（貸）備品減価償却累計額。摘要は相手の科目「減価償却費」。"),
          b.amount(
            dep,
            undefined,
            withTrap(
              `前からある備品${fmt(annual)}円（1年分）＋${bm}月に買った備品 ${fmt(extra)} ÷ ${life}年 × ${used}/12 = ${fmt(extraDep)}円。合計${fmt(dep)}円。`,
              `${bm}月に買った分は、${bm}月〜3月の${used}か月分だけ。`,
            ),
          ),
        ],
      ],
      before + dep,
    ),
    ledgerTable(
      "減価償却費",
      [["3/31", "備品減価償却累計額", fmt(dep), "3/31", b.select("損益", opts, "費用の勘定は、残高を「損益」に振り替えて締め切る。"), fmt(dep)]],
      dep,
    ),
  ];
  return ledgerProblemOf(
    [
      `当社（会計期間は4月1日から3月31日までの1年間、当期は×5年4月1日から×6年3月31日まで）は、備品の減価償却を定額法（残存価額ゼロ、耐用年数${life}年）、間接法で行っている。取得した年度の減価償却費は月割で計算する。`,
      `期首の備品は、×${ay}年${am}月1日に取得した${fmt(cost)}円だけである。`,
      `×${by}年${bm}月1日に備品${fmt(extra)}円を購入し、代金は翌月末に支払うこととした（同日から使用）。`,
    ],
    sheet,
    b,
    [
      { text: `×${by}年${bm}月1日：備品${fmt(extra)}円を購入し、代金は翌月末に支払う。`, answer: flow("備品", "未払金", extra) },
      {
        text: "3月31日（決算）：当期の減価償却費を計上する。",
        answer: flow("減価償却費", "備品減価償却累計額", dep),
        note: `前からある備品は1年分${fmt(annual)}円、${bm}月に買った備品は${used}か月分${fmt(extraDep)}円。`,
        trap: `当期に買った備品を1年分償却しない。${bm}月も1か月に数えて${used}か月分。`,
      },
      { text: "3月31日（決算）：減価償却費の勘定の残高を、損益勘定に振り替える。", answer: flow("損益", "減価償却費", dep) },
    ],
  );
}

/** 貸倒引当金：前期繰越 → 前期分の貸倒れで取り崩し → 決算で差額補充。当期分の貸倒れは引当金を使わない */
export function allowanceLedgerProblem(rand: Rand): FillProblem {
  const opening = 1000 * ri(rand, 12, 30);
  const used = 1000 * ri(rand, 3, opening / 1000 - 4);
  const lossNow = 1000 * ri(rand, 2, 9);
  const rate = pick(rand, [2, 3]);
  const ending = 100000 * ri(rand, 15, 30);
  const target = (ending * rate) / 100;
  const add = target - (opening - used);
  const m1 = ri(rand, 5, 9);
  const m2 = pick(rand, [10, 11, 12, 1, 2]);
  const d1 = `${m1}/${ri(rand, 5, 25)}`;
  const d2 = `${m2}/${ri(rand, 5, 25)}`;
  const b = blanks();
  const opts = ["前期繰越", "次期繰越", "損益", "売掛金", "貸倒引当金", "貸倒引当金繰入", "貸倒損失"];
  const sheet = [
    ledgerTable(
      "貸倒引当金",
      [
        [
          d1,
          b.select("売掛金", opts, "前期の売掛金の貸倒れは（借）貸倒引当金／（貸）売掛金。摘要は相手の科目「売掛金」。"),
          b.amount(used, undefined, `前期に販売した分の貸倒れ${fmt(used)}円だけ、引当金を取り崩す。`),
          "4/1",
          "前期繰越",
          fmt(opening),
        ],
        [
          "3/31",
          b.select("次期繰越", opts, "期末の残高は「次期繰越」として借方に書いて締め切る。"),
          b.amount(target, undefined, `売掛金の期末残高${fmt(ending)}円 × ${rate}% = ${fmt(target)}円。決算後の引当金の残高はちょうどこの額になる。`),
          "3/31",
          b.select("貸倒引当金繰入", opts, "決算の仕訳（借）貸倒引当金繰入／（貸）貸倒引当金。摘要は相手の科目。"),
          b.amount(
            add,
            undefined,
            withTrap(
              `見積額${fmt(target)}円 −（前期繰越${fmt(opening)} − 取り崩し${fmt(used)} = ${fmt(opening - used)}円）= ${fmt(add)}円（差額補充法）。`,
              `期首の${fmt(opening)}円ではなく、期中に取り崩したあとの残高${fmt(opening - used)}円との差額。`,
            ),
          ),
        ],
      ],
      used + target,
    ),
    ledgerTable(
      "貸倒損失",
      [
        [
          d2,
          "売掛金",
          b.amount(
            lossNow,
            undefined,
            withTrap(
              `当期に販売した分の貸倒れ${fmt(lossNow)}円は、全額を貸倒損失にする。`,
              "当期に生じた売掛金には引当金が設定されていないので、貸倒引当金は使わない。",
            ),
          ),
          "3/31",
          b.select("損益", opts, "費用の勘定は、残高を「損益」に振り替えて締め切る。"),
          fmt(lossNow),
        ],
      ],
      lossNow,
    ),
  ];
  return ledgerProblemOf(
    [
      `${FISCAL}の、貸倒れと貸倒引当金に関する資料は次のとおりである。期首の貸倒引当金の残高は${fmt(opening)}円であった。`,
      `${m1}月：得意先が倒産し、前期に販売した商品の売掛金${fmt(used)}円が貸し倒れた。`,
      `${m2}月：別の得意先が倒産し、当期に販売した商品の売掛金${fmt(lossNow)}円が貸し倒れた。`,
      `3月31日：売掛金の期末残高${fmt(ending)}円に対して${rate}％の貸倒引当金を、差額補充法により設定する。`,
    ],
    sheet,
    b,
    [
      {
        text: `${m1}月：前期に販売した商品の売掛金${fmt(used)}円が貸し倒れた。`,
        answer: flow("貸倒引当金", "売掛金", used),
        note: "前期末に備えておいた貸倒引当金を取り崩す。",
      },
      {
        text: `${m2}月：当期に販売した商品の売掛金${fmt(lossNow)}円が貸し倒れた。`,
        answer: flow("貸倒損失", "売掛金", lossNow),
        trap: "当期に生じた売掛金の貸倒れには、引当金を使わない（引当金は前期末の売掛金に備えたもの）。貸倒引当金の勘定には出てこない。",
      },
      {
        text: "3月31日（決算）：貸倒引当金を差額補充法で設定する。",
        answer: flow("貸倒引当金繰入", "貸倒引当金", add),
        note: `見積額${fmt(target)}円と、取り崩したあとの残高${fmt(opening - used)}円との差額${fmt(add)}円を繰り入れる。`,
        trap: `差額は、期首の${fmt(opening)}円ではなく、${m1}月に取り崩したあとの${fmt(opening - used)}円から計算する。`,
      },
    ],
  );
}

/** T字の勘定。左右の行を横に並べ、最後に左右の合計の行（入力欄・配点なし）をつける */
function tAccount(b: Blanks, title: string, left: FillCell[][], right: FillCell[][], total: number): FillTable {
  return {
    title,
    head: ["日付", "摘要", "金額", "日付", "摘要", "金額"],
    rows: [...zip(left, right, [3, 3]), ["", "", b.total(total), "", "", b.total(total)]],
  };
}

/**
 * 損益・利益準備金・繰越利益剰余金：株主総会での剰余金の配当と、決算の損益振替。
 * 売上原価（仕入勘定で計算）と法人税等は資料から自分で出す。4回に1回ほどは損失の年（損益勘定の貸方から繰越利益剰余金へ）
 */
export function equityLedgerProblem(rand: Rand): FillProblem {
  const k = amt(rand, 10000);
  const opening = k(60, 150);
  const purchases = k(800, 1400);
  const ending = k(80, 180);
  const cogs = opening + purchases - ending;
  const other = k(250, 500);
  const fee = k(20, 80);
  const loss = rand() < 0.25;
  const pretax = loss ? -k(5, 40) : k(40, 150);
  const sales = pretax + cogs + other - fee;
  const tax = loss ? 0 : (pretax * 30) / 100;
  const net = pretax - tax;
  const dividend = k(10, 30);
  const reserve = dividend / 10;
  const reserveOpen = k(20, 60);
  const retainedOpen = dividend + reserve + k(10, 50) + (loss ? -net : 0);
  const retainedEnd = retainedOpen - dividend - reserve + net;
  const day = `6/${ri(rand, 20, 28)}`;
  const dayText = `${day.replace("/", "月")}日`;
  const pretaxText = `${fmt(sales)} ＋ ${fmt(fee)} − ${fmt(cogs)} − ${fmt(other)} = ${fmt(pretax)}円`;
  const b = blanks();
  const opts = ["前期繰越", "次期繰越", "損益", "仕入", "売上", "未払配当金", "利益準備金", "繰越利益剰余金", TAX];
  const sel = (answer: string, why: string, scored = false) => b.select(answer, opts, why, scored);
  const toRetained = sel(
    "繰越利益剰余金",
    loss
      ? "損益勘定の差額（当期純損失）は、繰越利益剰余金に振り替えて締め切る（（借）繰越利益剰余金／（貸）損益）。損失なので損益勘定の貸方に書く。"
      : "損益勘定の差額（当期純利益）は、繰越利益剰余金に振り替えて締め切る（（借）損益／（貸）繰越利益剰余金）。",
    true,
  );
  const netWhy = loss
    ? withTrap(
        `費用の合計（仕入${fmt(cogs)} ＋ その他の費用${fmt(other)}）− 収益の合計（売上${fmt(sales)} ＋ 受取手数料${fmt(fee)}）= ${fmt(-net)}円の損失。`,
        "損失のときは法人税等を計上しない。損益勘定は貸方が足りないので、貸方に繰越利益剰余金を書いて左右をそろえる。",
      )
    : withTrap(
        `税引前当期純利益${fmt(pretax)}円 − 法人税等${fmt(tax)}円 = ${fmt(net)}円。損益勘定の左右の合計（${fmt(sales + fee)}円）がこれでそろう。`,
        "配当金や利益準備金は損益勘定に書かない。配当は株主総会で決める繰越利益剰余金の使いみちで、費用ではない。",
      );
  const cogsCell = b.amount(
    cogs,
    undefined,
    withTrap(
      `仕入勘定で計算した売上原価：期首${fmt(opening)} ＋ 当期の仕入${fmt(purchases)} − 期末${fmt(ending)} = ${fmt(cogs)}円。`,
      `期末商品棚卸高${fmt(ending)}円をそのまま書かない。損益勘定に振り替えるのは、仕入勘定で出した売上原価。`,
    ),
  );
  const pl = tAccount(
    b,
    "損益",
    [
      ["3/31", "仕入", cogsCell],
      ["〃", "その他の費用", fmt(other)],
      ...(loss
        ? []
        : [
            [
              "〃",
              sel(TAX, "法人税等の勘定の残高を、損益勘定の借方に振り替える（（借）損益／（貸）法人税等）。"),
              b.amount(
                tax,
                undefined,
                withTrap(
                  `税引前当期純利益は、損益勘定の収益 − 費用（法人税等の前）：${pretaxText}。× 30% = ${fmt(tax)}円。`,
                  "売上原価を出してから計算する。仕入勘定の残高（整理前）のまま引くと、利益がずれる。",
                ),
              ),
            ],
            ["〃", toRetained, b.amount(net, undefined, netWhy)],
          ]),
    ],
    [
      ["3/31", "売上", fmt(sales)],
      ["〃", "受取手数料", fmt(fee)],
      ...(loss ? [["〃", toRetained, b.amount(-net, undefined, netWhy)]] : []),
    ],
    loss ? cogs + other : sales + fee,
  );
  const reserveSheet = tAccount(
    b,
    "利益準備金",
    [
      [
        "3/31",
        sel("次期繰越", "期末の残高は「次期繰越」として借方に書いて締め切る（利益準備金は純資産なので、残高は貸方にある）。"),
        b.amount(reserveOpen + reserve, undefined, `前期繰越${fmt(reserveOpen)}円 ＋ 積立て${fmt(reserve)}円 = ${fmt(reserveOpen + reserve)}円。`),
      ],
    ],
    [
      ["4/1", "前期繰越", fmt(reserveOpen)],
      [
        day,
        sel("繰越利益剰余金", "株主総会の仕訳（借）繰越利益剰余金／（貸）未払配当金・利益準備金。利益準備金の貸方に書くので、摘要は相手の科目「繰越利益剰余金」。", loss),
        b.amount(reserve, undefined, `株主総会で決めた利益準備金の積立て${fmt(reserve)}円。`),
      ],
    ],
    reserveOpen + reserve,
  );
  const fromPl = sel(
    "損益",
    loss ? "決算の仕訳（借）繰越利益剰余金／（貸）損益。繰越利益剰余金の借方に書くので、摘要は相手の科目「損益」。" : "決算の仕訳（借）損益／（貸）繰越利益剰余金。繰越利益剰余金の貸方に書くので、摘要は相手の科目「損益」。",
    true,
  );
  const plAmount = b.amount(Math.abs(net), undefined, `損益勘定で出した当期純${loss ? "損失" : "利益"}${fmt(Math.abs(net))}円。`);
  const retainedSheet = tAccount(
    b,
    "繰越利益剰余金",
    [
      [day, "未払配当金", fmt(dividend)],
      ["〃", sel("利益準備金", "株主総会の仕訳の相手の科目。配当金のほかに、利益準備金の積立ての分も繰越利益剰余金から減る。"), b.amount(reserve, undefined, `利益準備金の積立て${fmt(reserve)}円。`)],
      ...(loss ? [["3/31", fromPl, plAmount]] : []),
      [
        "3/31",
        sel("次期繰越", "期末の残高は「次期繰越」として借方に書いて締め切る。"),
        b.amount(
          retainedEnd,
          undefined,
          withTrap(
            `前期繰越${fmt(retainedOpen)} − 配当金${fmt(dividend)} − 利益準備金${fmt(reserve)} ${loss ? "−" : "＋"} 当期純${loss ? "損失" : "利益"}${fmt(Math.abs(net))} = ${fmt(retainedEnd)}円。`,
            "左右の合計が一致するように、差額で求める。",
          ),
        ),
      ],
    ],
    [["4/1", "前期繰越", fmt(retainedOpen)], ...(loss ? [] : [["3/31", fromPl, plAmount]])],
    loss ? retainedOpen : retainedOpen + net,
  );
  return ledgerProblemOf(
    [
      `${FISCAL}の、純資産と決算に関する資料は次のとおりである。`,
      `${dayText}：株主総会で、繰越利益剰余金を財源として次のとおり配当等を行うことを決議した（配当金の支払いは翌月以降）。配当金：${fmt(dividend)}円　利益準備金の積立て：${fmt(reserve)}円`,
      `3月31日：決算を行った。売上原価は仕入勘定で算定する。期首商品棚卸高${fmt(opening)}円、決算整理前の仕入勘定の残高${fmt(purchases)}円、期末商品棚卸高${fmt(ending)}円。「その他の費用」は、仕入と法人税等以外の費用をまとめたものである。`,
      "税引前当期純利益の30％を法人税、住民税及び事業税として計上する（税引前当期純損失のときは計上しない）。収益と費用は損益勘定に振り替え、損益勘定の差額は繰越利益剰余金勘定に振り替える。",
    ],
    [pl, reserveSheet, retainedSheet],
    b,
    [
      {
        text: `${dayText}：株主総会で、配当金${fmt(dividend)}円と利益準備金の積立て${fmt(reserve)}円を決議した。`,
        answer: entry(
          [["繰越利益剰余金", dividend + reserve]],
          [
            ["未払配当金", dividend],
            ["利益準備金", reserve],
          ],
        ),
        note: "配当金はまだ払っていないので未払配当金（負債）。",
        trap: "配当は繰越利益剰余金の使いみちで、費用ではない。だから損益勘定には出てこない。",
      },
      {
        label: "売上原価①",
        text: "3月31日（決算）：期首商品を仕入勘定に振り替える。",
        answer: flow("仕入", "繰越商品", opening),
        note: `期首の在庫${fmt(opening)}円を仕入に足す（しーくり）。`,
      },
      {
        label: "売上原価②",
        text: "3月31日（決算）：期末商品を仕入勘定から繰越商品に振り替える。",
        answer: flow("繰越商品", "仕入", ending),
        note: `仕入勘定の残高 ＝ ${fmt(opening)} ＋ ${fmt(purchases)} − ${fmt(ending)} = ${fmt(cogs)}円が売上原価。`,
        trap: `損益勘定に書く仕入は、この売上原価${fmt(cogs)}円。資料の期末商品棚卸高や、整理前の仕入勘定の残高ではない。`,
      },
      {
        text: "3月31日（決算）：収益の勘定（売上・受取手数料）を損益勘定に振り替える。",
        answer: entry(
          [
            ["売上", sales],
            ["受取手数料", fee],
          ],
          [["損益", sales + fee]],
        ),
      },
      {
        text: "3月31日（決算）：仕入勘定の残高（売上原価）を損益勘定に振り替える。（その他の費用の振替は省略）",
        answer: flow("損益", "仕入", cogs),
      },
      ...(loss
        ? []
        : [
            {
              text: "3月31日（決算）：税引前当期純利益の30％を法人税等として計上する（相手は未払法人税等とする）。",
              answer: flow(TAX, "未払法人税等", tax),
              note: `税引前当期純利益 ＝ ${pretaxText}。× 30% = ${fmt(tax)}円。`,
            },
            { text: "3月31日（決算）：法人税等を損益勘定に振り替える。", answer: flow("損益", TAX, tax) },
          ]),
      {
        text: `3月31日（決算）：損益勘定の差額（当期純${loss ? "損失" : "利益"}）を繰越利益剰余金勘定に振り替える。`,
        answer: loss ? flow("繰越利益剰余金", "損益", -net) : flow("損益", "繰越利益剰余金", net),
        trap: loss
          ? "損失のときは、繰越利益剰余金が減る（借方）。損益勘定は貸方に書いて締め切る。"
          : `振り替えるのは法人税等を引いたあとの${fmt(net)}円。税引前の${fmt(pretax)}円ではない。`,
      },
    ],
  );
}

// ───────── 第2問(1)（別形式） 固定資産台帳 ─────────

const YEARS = ["X5年度", "X6年度", "X7年度", "X8年度"];

/**
 * 固定資産台帳：取得した年度（月割）から当期（X8年度）までの、期首・期末の帳簿価額と減価償却累計額、当年度の償却額。
 * 翌期（X9年度）に売却したときの売却損益も答える（期首の売却か、期中の売却で月割の償却をしてからの売却）
 */
export function fixedAssetBookProblem(rand: Rand): FillProblem {
  const life = pick(rand, [4, 5, 6, 8]);
  // 耐用年数4年で4月に取得すると、X8年度末で償却が終わってしまうので、4月以外にする
  const am = life === 4 ? pick(rand, [7, 10, 1]) : pick(rand, [4, 7, 10, 1]);
  const cost = life * 12 * 1000 * ri(rand, 3, 10);
  const annual = cost / life;
  const firstMonths = monthsToMarch(am);
  const first = (annual * firstMonths) / 12;
  const deps = [first, annual, annual, annual];
  // 各年度の期首・期末の減価償却累計額（償却額の累計）
  let acc = 0;
  const opens = deps.map((d) => (acc += d) - d);
  const acq = `X${am >= 4 ? 5 : 6}年${am}月1日`;
  // 売却：X9年度の期首か、期中（月末）
  const sm = pick(rand, [0, 0, 6, 9, 12]);
  const used = sm ? sm - 3 : 0;
  const saleDep = (annual * used) / 12;
  const closingAcc = acc;
  const bookAtSale = cost - closingAcc - saleDep;
  // 売却額は帳簿価額と必ず違う額（損か益が出る）。帳簿価額より下げてマイナスになるときは、上に振る
  const offset = 1000 * ri(rand, 1, 20);
  const price = rand() < 0.5 && bookAtSale - offset > 0 ? bookAtSale - offset : bookAtSale + offset;
  const diff = price - bookAtSale;
  const saleDate = sm ? `X9年${sm}月${MONTH_END[sm]}日` : "X9年4月1日（期首）";
  const b = blanks();
  // 配点：1年目と2年目の償却額、3年目の期末帳簿価額、当期末の累計額、当期首の帳簿価額、売却損益（金額と損益）
  const scoredAt = new Set(["0-1", "1-1", "2-2", "3-4", "3-0"]);
  const yearRows: FillCell[][] = YEARS.map((y, i) => {
    const open = opens[i];
    const close = open + deps[i];
    const cells: [number, string][] = [
      [cost - open, `前年度の期末帳簿価額と同じ。取得原価${fmt(cost)} − 期首の累計額${fmt(open)} = ${fmt(cost - open)}円。`],
      [
        deps[i],
        i === 0
          ? withTrap(`1年分 ${fmt(cost)} ÷ ${life}年 = ${fmt(annual)}円を、取得した${am}月〜3月の${firstMonths}か月分だけ：${fmt(annual)} × ${firstMonths}/12 = ${fmt(first)}円。`, "取得した年度は月割。取得した月も1か月に数える。")
          : `取得原価 ÷ 耐用年数 = ${fmt(cost)} ÷ ${life} = ${fmt(annual)}円（1年分）。`,
      ],
      [cost - close, `期首帳簿価額${fmt(cost - open)} − 当年度償却額${fmt(deps[i])} = ${fmt(cost - close)}円。取得原価 − 期末の累計額でも同じ。`],
      [open, "前年度の期末減価償却累計額と同じ。"],
      [close, `期首の累計額${fmt(open)} ＋ 当年度償却額${fmt(deps[i])} = ${fmt(close)}円。これまでに償却した合計。`],
    ];
    return [
      y,
      ...cells.map(([x, why], col): FillCell => (i === 0 && (col === 0 || col === 3) ? "－" : b.cell(scoredAt.has(`${i}-${col}`), x, undefined, why))),
    ];
  });
  const gainWhy = withTrap(
    `${sm ? `売却した年度も、${sm}月までの${used}か月分を償却する：${fmt(annual)} × ${used}/12 = ${fmt(saleDep)}円。` : "期首に売ったので、X9年度の償却はない。"}売却時の帳簿価額は 取得原価${fmt(cost)} − 累計額${fmt(closingAcc)}${sm ? ` − 当年度の償却${fmt(saleDep)}` : ""} = ${fmt(bookAtSale)}円。売却額${fmt(price)} − ${fmt(bookAtSale)} = ${diff > 0 ? "" : "△"}${fmt(Math.abs(diff))}円。`,
    sm ? "期中に売ったときは、売る月までの償却を先にする。これを忘れると、帳簿価額が大きいまま計算してしまう。" : "取得原価と比べない。比べるのは帳簿価額（取得原価 − 減価償却累計額）。",
  );
  const lossGain = diff > 0 ? "益" : "損";
  return {
    title: "第2問(1) 固定資産台帳",
    short: "第2問(1)",
    lesson: "ledgerclose",
    lead: [
      `次の備品の固定資産台帳を完成させ、下記の問に答えなさい。当社の決算日は毎年3月31日で、当期（X8年度）はX8年4月1日からX9年3月31日までである。期中に取得・売却した年度の減価償却費は月割で計算する。`,
      `問：X9年度の${saleDate}に、この備品を${fmt(price)}円で売却し、代金は現金で受け取った。この売却で生じた固定資産売却損益を答えなさい。`,
    ],
    given: [
      {
        title: "固定資産台帳（備品）",
        head: ["取得年月日", "取得原価", "償却方法", "耐用年数", "残存価額"],
        rows: [[acq, fmt(cost), "定額法", `${life}年`, "ゼロ"]],
      },
    ],
    sheet: [
      { title: "固定資産台帳", head: ["年度", "期首帳簿価額", "当年度償却額", "期末帳簿価額", "期首減価償却累計額", "期末減価償却累計額"], rows: yearRows },
      {
        title: "固定資産売却損益",
        head: ["", "金額", "損益"],
        rows: [["固定資産売却", b.amount(Math.abs(diff), undefined, gainWhy), b.select(lossGain, ["損", "益"], `売却額が帳簿価額より${diff > 0 ? "多いので益" : "少ないので損"}。`)]],
      },
    ],
    blanks: b.score(10),
    steps: [
      ...deps.map((d, i) => ({
        label: YEARS[i],
        text: `${YEARS[i]}の決算：減価償却費を計上する（間接法）。`,
        answer: flow("減価償却費", "備品減価償却累計額", d),
        note: i === 0 ? `取得した年度は${firstMonths}か月分の月割。` : "1年分。",
      })),
      {
        label: "売却",
        text: `${saleDate}：備品を${fmt(price)}円で売却し、代金は現金で受け取った。`,
        answer: entry(
          [
            ["備品減価償却累計額", closingAcc],
            ...(saleDep ? ([["減価償却費", saleDep]] as Lines) : []),
            ["現金", price],
            ...(diff < 0 ? ([["固定資産売却損", -diff]] as Lines) : []),
          ],
          [["備品", cost], ...(diff > 0 ? ([["固定資産売却益", diff]] as Lines) : [])],
        ),
        note: `帳簿価額${fmt(bookAtSale)}円と売却額${fmt(price)}円の差が売却${lossGain}。`,
        trap: "備品は取得原価のまま消し、累計額も消す。差額が売却損益。",
      },
    ],
  };
}

// ───────── 第2問(2)（別形式） 小問の組み合わせ ─────────

/**
 * 本番の第2問(2)によくある、小問の組み合わせ：取引ごとの補助簿の選択・一部現金取引の振替伝票・月割の減価償却費。
 * 伝票は、入金伝票（出金伝票）の科目から起票の方法（取引を分けたか、全額を掛けにしたか）を読み取る
 */
export function mixedSmallProblem(rand: Rand): FillProblem {
  const k = amt(rand, 10000);
  const b = blanks();
  // 問1：補助簿（3つの取引）
  const bookRows = subBookRows(b, rand, 1, 2);
  // 問2：一部現金取引の振替伝票
  const sale = rand() < 0.5;
  const total = k(15, 40);
  const cash = k(3, total / 10000 - 5);
  const whole = rand() < 0.5;
  const goods: AccountName = sale ? "売上" : "仕入";
  const credit: AccountName = sale ? "売掛金" : "買掛金";
  const slipKind = sale ? "入金伝票" : "出金伝票";
  const slipAccount = whole ? credit : goods;
  const transfer = whole ? total : total - cash;
  const [dr, cr]: AccountName[] = sale ? [credit, goods] : [goods, credit];
  const opts = ["現金", "売掛金", "買掛金", "売上", "仕入", "普通預金"];
  /** 取引全体の仕訳の、代金の側（現金と掛け） */
  const split: Lines = [
    ["現金", cash],
    [credit, total - cash],
  ];
  const slipWhy = withTrap(
    whole
      ? `${slipKind}の科目が「${slipAccount}」なので、いったん全額を掛けで${sale ? "売り上げ" : "仕入れ"}、そのうち${fmt(cash)}円をすぐ${sale ? "回収した" : "支払った"}ことにする方法。振替伝票は全額の${fmt(total)}円。`
      : `${slipKind}の科目が「${slipAccount}」なので、取引を現金の部分（${fmt(cash)}円）と掛けの部分に分けて起票する方法。振替伝票は掛けの${fmt(transfer)}円だけ。`,
    "確かめ：振替伝票と入金（出金）伝票の仕訳を足すと、もとの取引の仕訳に戻る。",
  );
  // 問3：月割の減価償却費（月次決算で1か月分）
  const life = pick(rand, [4, 5, 6]);
  const equipment = life * 12 * 1000 * ri(rand, 3, 9);
  const monthly = equipment / life / 12;
  return {
    title: "第2問(2) 小問（補助簿・伝票・減価償却）",
    short: "第2問(2)",
    lesson: "slips",
    lead: [
      "次の各問に答えなさい。商品売買は3分法で処理し、3伝票制を採用している。",
      `問2：商品${fmt(total)}円を${sale ? "売り上げ" : "仕入れ"}、代金のうち${fmt(cash)}円は現金で${sale ? "受け取り" : "支払い"}、残額は掛けとした。${slipKind}を「${slipAccount} ${fmt(cash)}円」と作成したとき、振替伝票を作成しなさい。`,
      `問3：当月1日に備品${fmt(equipment)}円を購入した。残存価額ゼロ、耐用年数${life}年の定額法で、月次決算において当月分の減価償却費を月割で計上する。その金額を答えなさい。`,
    ],
    sheet: [
      { title: "問1 記入する補助簿（すべて選ぶ）", head: ["", "取引", "補助簿"], rows: bookRows },
      {
        title: "問2 振替伝票",
        head: ["借方科目", "金額", "貸方科目", "金額"],
        rows: [
          [
            b.select(dr, opts, slipWhy),
            b.amount(transfer, undefined, slipWhy),
            b.select(cr, opts, slipWhy, false),
            b.cell(false, transfer, undefined, slipWhy),
          ],
        ],
      },
      {
        title: "問3 当月分の減価償却費",
        head: ["", "金額"],
        rows: [
          [
            "減価償却費",
            b.amount(
              monthly,
              undefined,
              withTrap(`1年分 ${fmt(equipment)} ÷ ${life}年 = ${fmt(equipment / life)}円。月次決算なので1か月分：÷ 12 = ${fmt(monthly)}円。`, "1年分を計上しない。月次決算はその月の分だけ。"),
            ),
          ],
        ],
      },
    ],
    blanks: b.score(10),
    steps: [
      {
        label: "伝票",
        text: `問2の取引全体を仕訳しなさい（伝票に分ける前）。`,
        answer: sale ? entry(split, [[goods, total]]) : entry([[goods, total]], split),
        note: `この仕訳から、${slipKind}の分（${sale ? `現金／${slipAccount}` : `${slipAccount}／現金`} ${fmt(cash)}円）を除いた残りが振替伝票になる。`,
      },
    ],
  };
}

// ───────── 第2問(2) 補助簿の選択 ─────────

export const SUB_BOOKS = [
  "現金出納帳",
  "当座預金出納帳",
  "仕入帳",
  "売上帳",
  "商品有高帳",
  "売掛金元帳",
  "買掛金元帳",
  "受取手形記入帳",
  "支払手形記入帳",
  "固定資産台帳",
];

/** 取引と、記入する補助簿（答え）と、その仕訳と、つまずきやすい点。補助簿は仕訳に出る科目から決まる */
/** 補助簿の選択の1問：取引・記入する補助簿（答え）・その仕訳・つまずきやすい点 */
type SubBookCase = [text: string, books: string[], journal: string, trap: string];

export const SUB_BOOK_CASES: SubBookCase[] = [
  ["商品80,000円を仕入れ、代金のうち半額は約束手形を振り出して支払い、残額は掛けとした。", ["仕入帳", "商品有高帳", "支払手形記入帳", "買掛金元帳"], "（借）仕入 80,000／（貸）支払手形 40,000・買掛金 40,000", "支払い方が2つ（手形と掛け）なので、支払手形記入帳と買掛金元帳の両方に書く。商品を仕入れたので仕入帳・商品有高帳も。"],
  ["商品120,000円を売り上げ、代金は得意先振出しの約束手形で受け取った。", ["売上帳", "商品有高帳", "受取手形記入帳"], "（借）受取手形 120,000／（貸）売上 120,000", "掛けではないので売掛金元帳には書かない。受け取った手形は受取手形記入帳。商品が出ていくので商品有高帳にも書く。"],
  ["売掛金60,000円が当座預金口座に振り込まれた。", ["当座預金出納帳", "売掛金元帳"], "（借）当座預金 60,000／（貸）売掛金 60,000", "商品は動いていないので、売上帳・商品有高帳には書かない（売り上げたときにもう書いてある）。"],
  ["備品250,000円を購入し、代金は月末に支払うこととした。", ["固定資産台帳"], "（借）備品 250,000／（貸）未払金 250,000（未払金を記入する補助簿はない）", "備品は商品ではないので仕入帳・商品有高帳には書かない。後払いでも買掛金ではなく未払金なので、買掛金元帳にも書かない。"],
  ["掛けで仕入れた商品のうち5,000円を品違いのため返品した。", ["仕入帳", "商品有高帳", "買掛金元帳"], "（借）買掛金 5,000／（貸）仕入 5,000", "返品も仕入帳と商品有高帳に書く（商品が出ていく）。掛けで仕入れた分が減るので、買掛金元帳にも書く。"],
  ["商品90,000円を売り上げ、代金のうち30,000円は現金で受け取り、残額は掛けとした。", ["現金出納帳", "売上帳", "商品有高帳", "売掛金元帳"], "（借）現金 30,000・売掛金 60,000／（貸）売上 90,000", "現金で受け取った分は現金出納帳、残りの掛けは売掛金元帳。代金の受け取り方ごとに、両方の帳簿に書く。"],
  ["買掛金45,000円を小切手を振り出して支払った。", ["当座預金出納帳", "買掛金元帳"], "（借）買掛金 45,000／（貸）当座預金 45,000", "小切手を振り出して払った＝当座預金が減る。現金出納帳ではなく当座預金出納帳に書く。"],
  ["かねて受け取っていた約束手形70,000円が満期となり、当座預金口座に入金された。", ["当座預金出納帳", "受取手形記入帳"], "（借）当座預金 70,000／（貸）受取手形 70,000", "手形の満期は受取手形記入帳（てん末の欄）。売掛金元帳ではない（売掛金は手形を受け取ったときに、もう減っている）。"],
  ["商品50,000円を掛けで仕入れ、引取運賃2,000円は現金で支払った。", ["現金出納帳", "仕入帳", "商品有高帳", "買掛金元帳"], "（借）仕入 52,000／（貸）買掛金 50,000・現金 2,000", "現金で払った引取運賃があるので、現金出納帳にも書く。運賃は仕入の原価に含めるので、仕入帳・商品有高帳の金額も運賃込み。"],
  ["備品（取得原価300,000円、減価償却累計額180,000円）を100,000円で売却し、代金は現金で受け取った。", ["現金出納帳", "固定資産台帳"], "（借）備品減価償却累計額 180,000・現金 100,000・固定資産売却損 20,000／（貸）備品 300,000", "売却した備品は固定資産台帳から消す記入をする。売却損の補助簿はない。代金を現金で受け取ったので現金出納帳も。"],
  ["かねて振り出していた約束手形40,000円が満期となり、当座預金口座から支払われた。", ["当座預金出納帳", "支払手形記入帳"], "（借）支払手形 40,000／（貸）当座預金 40,000", "手形の満期は支払手形記入帳（てん末の欄）。買掛金元帳ではない（買掛金は手形を振り出したときに、もう減っている）。"],
  ["掛けで売り上げた商品のうち8,000円が品違いのため返品された。", ["売上帳", "商品有高帳", "売掛金元帳"], "（借）売上 8,000／（貸）売掛金 8,000", "返品された商品が戻ってくるので、商品有高帳にも書く。売上帳には返品として書き、売掛金元帳では得意先の売掛金を減らす。"],
  ["商品の注文にあたり、手付金20,000円を現金で支払った。", ["現金出納帳"], "（借）前払金 20,000／（貸）現金 20,000（商品はまだ受け取っていないので仕入ではない。前払金の補助簿はない）", "まだ商品を受け取っていないので、仕入帳・商品有高帳には書かない。前払金の補助簿はない。"],
];

/** 本番レベルの取引：支払い方が3つ以上に分かれる・送料込み・現金過不足の判明・小切手の種類など、帳簿を取り違えやすいもの */
export const SUB_BOOK_HARD: SubBookCase[] = [
  [
    "商品400,000円を仕入れ、注文時に支払っていた内金40,000円を差し引いた残額のうち、150,000円は約束手形を振り出して支払い、残額は月末に支払うこととした。",
    ["仕入帳", "商品有高帳", "支払手形記入帳", "買掛金元帳"],
    "（借）仕入 400,000／（貸）前払金 40,000・支払手形 150,000・買掛金 210,000",
    "内金（前払金）には補助簿がない。手形を振り出した分は支払手形記入帳、月末払いの分は買掛金元帳。仕入は内金を含めた400,000円で、仕入帳・商品有高帳に書く。",
  ],
  [
    "商品250,000円（送料込み）を売り渡し、代金のうち180,000円は得意先振出しの約束手形で受け取り、残額は月末に受け取ることとした。なお、発送費3,000円（費用処理する）は現金で支払った。",
    ["現金出納帳", "売上帳", "商品有高帳", "受取手形記入帳", "売掛金元帳"],
    "（借）受取手形 180,000・売掛金 70,000・発送費 3,000／（貸）売上 250,000・現金 3,000",
    "代金の受け取り方が手形と掛けの2つ、さらに発送費を現金で払っているので、5つの帳簿に書く。発送費の補助簿はないが、現金が減るので現金出納帳に書く。",
  ],
  [
    "以前に現金の実際有高が帳簿残高より9,000円不足していたため現金過不足で処理していたが、本日、買掛金の支払額12,000円と、手数料の受取額3,000円の記帳漏れであることが判明した。",
    ["買掛金元帳"],
    "（借）買掛金 12,000／（貸）受取手数料 3,000・現金過不足 9,000",
    "現金は、不足を見つけた日にもう実際の額に直してある。今日の仕訳に現金は出てこないので、現金出納帳には書かない。買掛金が減るので買掛金元帳だけ。",
  ],
  [
    "得意先から売掛金90,000円を、同店振出しの小切手で回収した。",
    ["現金出納帳", "売掛金元帳"],
    "（借）現金 90,000／（貸）売掛金 90,000",
    "他人が振り出した小切手は現金（通貨代用証券）。当座預金出納帳ではなく現金出納帳に書く。",
  ],
  [
    "得意先から売掛金60,000円を、当社が以前に振り出した小切手で回収した。",
    ["当座預金出納帳", "売掛金元帳"],
    "（借）当座預金 60,000／（貸）売掛金 60,000",
    "自分が振り出した小切手が戻ってきたら、当座預金を増やす。現金出納帳ではなく当座預金出納帳に書く。",
  ],
  [
    "備品300,000円を購入し、代金のうち100,000円は小切手を振り出して支払い、残額は翌月末に支払うこととした。",
    ["当座預金出納帳", "固定資産台帳"],
    "（借）備品 300,000／（貸）当座預金 100,000・未払金 200,000",
    "備品の後払いは未払金で、補助簿はない（買掛金元帳に書かない）。小切手の分は当座預金出納帳、備品は固定資産台帳。",
  ],
  [
    "前期に貸倒れとして処理した売掛金15,000円を、現金で回収した。",
    ["現金出納帳"],
    "（借）現金 15,000／（貸）償却債権取立益 15,000",
    "売掛金は前期に貸倒れで消してあるので、売掛金元帳には書かない。償却債権取立益の補助簿はない。",
  ],
  [
    "得意先から、売掛金の回収として同店振出しの約束手形120,000円を受け取った。",
    ["受取手形記入帳", "売掛金元帳"],
    "（借）受取手形 120,000／（貸）売掛金 120,000",
    "商品は動いていないので売上帳・商品有高帳には書かない。売掛金が手形に置きかわるので、売掛金元帳と受取手形記入帳。",
  ],
  [
    "商品180,000円を仕入れ、代金のうち50,000円は小切手を振り出して支払い、残額は掛けとした。なお、引取運賃2,000円は現金で支払った。",
    ["現金出納帳", "当座預金出納帳", "仕入帳", "商品有高帳", "買掛金元帳"],
    "（借）仕入 182,000／（貸）当座預金 50,000・買掛金 130,000・現金 2,000",
    "支払い方が小切手・掛け・現金の3つ。それぞれ当座預金出納帳・買掛金元帳・現金出納帳に書く。運賃込みの仕入は仕入帳と商品有高帳。",
  ],
  [
    "当期に掛けで販売した商品の売掛金20,000円が、得意先の倒産により貸し倒れた。",
    ["売掛金元帳"],
    "（借）貸倒損失 20,000／（貸）売掛金 20,000",
    "商品は戻ってこないので、売上帳・商品有高帳には書かない（返品とちがう）。得意先の売掛金が減るので売掛金元帳だけ。",
  ],
];

/** 補助簿の選択の行：本番レベルの取引 hard 個と基本の取引 basic 個を混ぜて並べる */
function subBookRows(b: Blanks, rand: Rand, hard: number, basic: number): FillCell[][] {
  const picked = shuffle([...shuffle(SUB_BOOK_HARD, rand).slice(0, hard), ...shuffle(SUB_BOOK_CASES, rand).slice(0, basic)], rand);
  return picked.map(([text, books, journal, trap], i) => [
    `(${i + 1})`,
    text,
    b.multi(
      books,
      SUB_BOOKS,
      withTrap(
        `仕訳は ${journal}。仕訳に出てくる科目から選ぶと「${books.join("・")}」。${books.includes("商品有高帳") ? "商品が出入りするので商品有高帳にも書く。" : ""}`,
        trap,
      ),
    ),
  ]);
}

export function subBookProblem(rand: Rand): FillProblem {
  const b = blanks();
  // 本番は4〜5つの取引のうち、ほとんどが複合した取引。本番レベルを3つ、基本を2つ
  const rows = subBookRows(b, rand, 3, 2);
  return {
    title: "第2問(2) 補助簿の選択",
    short: "第2問(2)",
    lesson: "subbooks",
    lead: [
      "次の各取引は、どの補助簿に記入されるか。記入される補助簿をすべて選びなさい（各問すべて正しく選んで正解）。",
      "なお、売掛金元帳は「得意先元帳」、買掛金元帳は「仕入先元帳」とも呼ばれ、本番ではどちらの名前でも出る。",
    ],
    sheet: [{ head: ["", "取引", "記入する補助簿"], rows }],
    blanks: b.score(10),
  };
}

// ───────── 第3問 決算整理後の財務諸表 ─────────

type Lines = [AccountName, number][];

interface ClosingCase {
  trial: Entry;
  items: string[];
  adjustments: Entry[];
  /** 決算整理事項ごとの決算整理仕訳（売上原価は2つ） */
  steps: PracticeStep[];
  /** 答え合わせで空欄にする科目（決算整理で金額が変わるもの） */
  focus: Set<AccountName>;
}

/**
 * 決算整理前残高試算表と決算整理事項を作る（本番と同じく、未処理事項・当座借越・消費税・期中取得の月割償却なども出る）。
 * 利益がほどよい額になるよう売上を決め、最後に貸借の差を普通預金で埋める
 */
function closingCase(rand: Rand): ClosingCase {
  const d: Partial<Record<AccountName, number>> = {};
  const c: Partial<Record<AccountName, number>> = {};
  const items: string[] = [];
  // 決算整理仕訳は steps だけに持ち、adjustments はそこから作る（2つの配列がずれないように）
  const steps: PracticeStep[] = [];
  const adj = () => steps.map((s) => s.answer);
  /** 直前に items へ足した決算整理事項の仕訳。trap はつまずきやすい点。売上原価のように2つあるときは mark（①②）で分ける */
  const post = (e: Entry, note: string, trap?: string, suffix = "", mark = "") =>
    steps.push({ label: `決算整理事項${items.length}${mark}`, text: `${items.at(-1)}${suffix}`, answer: e, note, trap });
  /** 売掛金を減らした決算整理事項（貸倒引当金の説明で、試算表の売掛金とずれる理由として出す） */
  const receivableCuts: string[] = [];
  const focus = new Set<AccountName>([
    "仕入",
    "繰越商品",
    "貸倒引当金",
    "減価償却費",
    "備品減価償却累計額",
    "支払保険料",
    "前払保険料",
    "支払利息",
    "未払利息",
    "法人税、住民税及び事業税",
    "未払法人税等",
  ]);

  d.現金 = 10000 * ri(rand, 15, 40);
  const receivable = 10000 * ri(rand, 40, 90);
  d.売掛金 = receivable;
  d.繰越商品 = 10000 * ri(rand, 15, 35);
  // 建物と備品（本番では2つ以上の固定資産を償却することが多い）
  const buildingLife = pick(rand, [20, 25, 30]);
  const buildingDep = 10000 * ri(rand, 4, 12);
  d.建物 = buildingDep * buildingLife;
  c.建物減価償却累計額 = buildingDep * ri(rand, 2, buildingLife - 5);
  const life = pick(rand, [4, 5, 6, 8]);
  const dep = 10000 * ri(rand, 8, 20);
  d.備品 = dep * life;
  c.備品減価償却累計額 = dep * ri(rand, 1, life - 2);
  c.買掛金 = 10000 * ri(rand, 30, 70);
  const loan = pick(rand, [600000, 1200000, 2400000]);
  c.借入金 = loan;
  c.資本金 = 1000000;
  c.貸倒引当金 = 1000 * ri(rand, 2, 6);
  c.受取手数料 = 1000 * ri(rand, 20, 80);
  d.仕入 = 10000 * ri(rand, 250, 450);
  d.給料 = 10000 * ri(rand, 120, 240);
  d.支払家賃 = 10000 * ri(rand, 24, 60);
  d.水道光熱費 = 1000 * ri(rand, 80, 200);
  d.通信費 = 1000 * ri(rand, 20, 60);
  d.旅費交通費 = 1000 * ri(rand, 20, 60);
  const premium = 12000 * ri(rand, 3, 8);
  const pm = ri(rand, 6, 12);
  // 期首の再振替（前期の前払分）＋当期に払った1年分
  d.支払保険料 = (premium * (12 + pm - 4)) / 12;
  // 売掛金の期末残高（未処理の回収・仮受金の判明で減る。貸倒引当金のもと）
  let receivableEnd = receivable;
  // 受取手形もあれば、売上債権（受取手形＋売掛金）の両方に貸倒引当金をつける
  const notesHeld = rand() < 0.5 ? 10000 * ri(rand, 20, 60) : 0;
  if (notesHeld) d.受取手形 = notesHeld;
  // 当座預金：貸方残高（当座借越）か、ふつうの借方残高か。借方残高なら、訂正仕訳や未処理の建物の購入（小切手払い）が出る
  const overdraft = rand() < 0.35;
  const correction = !overdraft && rand() < 0.45 ? { amount: 10000 * ri(rand, 3, 9), ownCheck: rand() < 0.5 } : null;
  const nbm = pick(rand, [10, 11, 12, 1, 2]);
  const newBuilding = !overdraft && rand() < 0.4 ? buildingLife * 12 * 1000 * ri(rand, 5, 12) : 0;
  const newBuildingUsed = monthsToMarch(nbm);
  const newBuildingDep = ((newBuilding / buildingLife) * newBuildingUsed) / 12;
  if (!overdraft) d.当座預金 = newBuilding + 10000 * ri(rand, 30, 70);

  // 0. 訂正（本番では決算整理事項の最初に出ることが多い）
  if (correction) {
    const x = correction.amount;
    if (correction.ownCheck) {
      items.push(`得意先から売掛金${fmt(x)}円を当社振出しの小切手で回収した際に、借方を現金と記帳していたことが判明した。`);
      post(
        flow("当座預金", "現金", x),
        `誤り（現金／売掛金）を正しい仕訳（当座預金／売掛金）に直す。売掛金は両方に出て変わらないので、（借）当座預金／（貸）現金だけを書く。`,
        `自分が振り出した小切手は、振り出したときに当座預金を減らしている。戻ってきたら当座預金を増やす（現金ではない）。訂正で現金が${fmt(x)}円減り、当座預金が${fmt(x)}円増える。売掛金は正しく減らしてあるので動かない。`,
      );
    } else {
      items.push(`得意先から売掛金${fmt(x)}円を同店振出しの小切手で回収した際に、借方を当座預金と記帳していたことが判明した。`);
      post(
        flow("現金", "当座預金", x),
        `誤り（当座預金／売掛金）を正しい仕訳（現金／売掛金）に直す。売掛金は両方に出て変わらないので、（借）現金／（貸）当座預金だけを書く。`,
        `他店振出しの小切手は、すぐ換金できるので現金（通貨代用証券）。訂正で現金が${fmt(x)}円増え、当座預金が${fmt(x)}円減る。売掛金は正しく減らしてあるので、貸倒引当金のもとは変わらない。`,
      );
    }
    focus.add("現金").add("当座預金");
  }
  // 0'. 未処理の固定資産の購入（減価償却は月割になる）
  if (newBuilding) {
    items.push(`当期の${nbm}月1日に建物${fmt(newBuilding)}円を購入し、代金は小切手を振り出して支払い、同日から使用していたが、未処理である。`);
    post(
      flow("建物", "当座預金", newBuilding),
      "記帳していなかった購入を、まず正しく記帳する。建物が増え、小切手を振り出したので当座預金が減る。",
      `試算表の建物${fmt(d.建物)}円には、この建物が入っていない。貸借対照表の建物は ${fmt(d.建物)} + ${fmt(newBuilding)} = ${fmt(d.建物 + newBuilding)}円。このあとの減価償却でも、${nbm}月〜3月の${newBuildingUsed}か月分を忘れずに足す。`,
    );
    focus.add("建物").add("当座預金");
  }

  // 1. 未処理事項（本番では決算整理事項の前に出ることが多い）
  const pending = rand();
  if (pending < 0.25) {
    const paid = 10000 * ri(rand, 3, 9);
    receivableEnd -= paid;
    items.push(`得意先から売掛金${fmt(paid)}円が普通預金口座に振り込まれていたが、未処理であった。`);
    post(
      entry([["普通預金", paid]], [["売掛金", paid]]),
      "記帳していなかった取引は、決算でまず正しく記帳する（未処理事項）。普通預金が増え、売掛金が減る。",
      `売掛金が${fmt(paid)}円減る。このあとの貸倒引当金は、試算表の売掛金${fmt(receivable)}円ではなく、この分を引いた残高で計算する。`,
    );
    receivableCuts.push(`決算整理事項${items.length}の振込${fmt(paid)}円`);
    focus.add("普通預金").add("売掛金");
  } else if (pending < 0.45) {
    const paid = 10000 * ri(rand, 3, 9);
    items.push(`普通預金口座から買掛金${fmt(paid)}円を支払ったが、この取引の記帳がまだ行われていない。`);
    post(
      flow("買掛金", "普通預金", paid),
      "記帳していなかった支払いを、まず正しく記帳する。買掛金が減り（借方）、普通預金が減る（貸方）。",
      `整理後の試算表では、普通預金も買掛金も「試算表の金額 − ${fmt(paid)}円」の1つの数字にする。借方と貸方の両方に金額を書かない（1行に書く金額は1つだけ）。`,
    );
    focus.add("普通預金").add("買掛金");
  } else if (pending < 0.7) {
    const advance = 10000 * ri(rand, 3, 6);
    const spent = advance - 1000 * ri(rand, 2, 9);
    d.仮払金 = advance;
    items.push(
      `仮払金${fmt(advance)}円は、従業員の出張にあたり旅費の概算額を渡したものである。出張から戻った従業員から旅費${fmt(spent)}円の報告を受け、残額を現金で受け取っていたが、未処理であった。`,
    );
    post(
      entry(
        [
          ["旅費交通費", spent],
          ["現金", advance - spent],
        ],
        [["仮払金", advance]],
      ),
      `概算で渡した仮払金${fmt(advance)}円を取り崩す。使った${fmt(spent)}円は旅費交通費、戻ってきた${fmt(advance - spent)}円は現金。`,
      `旅費交通費は仮払金の${fmt(advance)}円ではなく、実際に使った${fmt(spent)}円。戻ってきた現金${fmt(advance - spent)}円を書き忘れると、貸借が合わない。`,
    );
    focus.add("旅費交通費").add("現金");
  }
  // 2. 現金過不足
  if (rand() < 0.5) {
    const diff = 1000 * ri(rand, 3, 8);
    const found = 1000 * ri(rand, 1, diff / 1000 - 1);
    d.現金過不足 = diff;
    items.push(
      `現金過不足${fmt(diff)}円（借方残高）のうち${fmt(found)}円は、通信費の記入漏れと判明した。残額は原因が不明のため、雑損として処理する。`,
    );
    post(
      entry(
        [
          ["通信費", found],
          ["雑損", diff - found],
        ],
        [["現金過不足", diff]],
      ),
      `借方残高の現金過不足は、実際の現金が帳簿より少なかった分。判明した通信費${fmt(found)}円を計上し、原因不明の${fmt(diff - found)}円は雑損にする。現金過不足は貸方に書いてゼロにする。`,
      "試算表で借方にある現金過不足は、反対の貸方に書いて消す。現金が足りなかった（損をした）ので、原因不明の分は雑益ではなく雑損。",
    );
    focus.add("通信費").add("雑損");
  }
  // 3. 仮受金
  if (rand() < 0.5) {
    const collected = 10000 * ri(rand, 2, 8);
    receivableEnd -= collected;
    c.仮受金 = collected;
    items.push(`仮受金${fmt(collected)}円は、得意先からの売掛金の回収であることが判明した。`);
    post(
      entry([["仮受金", collected]], [["売掛金", collected]]),
      "内容が分かったので仮受金を減らし、売掛金を減らす。",
      `売掛金が${fmt(collected)}円減る。このあとの貸倒引当金は、試算表の売掛金${fmt(receivable)}円ではなく、この分を引いた残高で計算する。`,
    );
    receivableCuts.push(`決算整理事項${items.length}の仮受金${fmt(collected)}円`);
    focus.add("売掛金");
  }
  // 4. 当座借越（当座預金が貸方残高になっている）
  if (overdraft) {
    const owed = 10000 * ri(rand, 5, 20);
    c.当座預金 = owed;
    items.push(`当座預金勘定の貸方残高${fmt(owed)}円を、当座借越勘定に振り替える。`);
    post(
      entry([["当座預金", owed]], [["当座借越", owed]]),
      `当座預金の貸方残高は、預金を超えて引き出した分（銀行からの借入れ）。決算では負債の「当座借越」に振り替え、当座預金はゼロにする。`,
      "試算表で当座預金が貸方に載っているのは、残高がマイナス（銀行に借りている）という意味。貸方にあるので、借方に書いてゼロにする。貸借対照表には当座預金ではなく、負債の当座借越として出る。",
    );
    focus.add("当座借越");
  }
  // 5. 売上原価（期末商品の棚卸）。「仕入」の行で計算するか、「売上原価」の行（勘定）で計算するか
  const ending = 10000 * ri(rand, 15, 35);
  const cogs = d.仕入 + d.繰越商品 - ending;
  const viaCogsAccount = rand() < 0.3;
  items.push(`期末商品の棚卸高は${fmt(ending)}円である。売上原価は「${viaCogsAccount ? "売上原価" : "仕入"}」の行で計算すること。`);
  if (viaCogsAccount) {
    const viaCogs = `売上原価の行で計算するときは、期首の在庫・当期の仕入を売上原価に集め、期末の在庫を売上原価から引く（3本）。`;
    post(
      entry([["売上原価", d.繰越商品]], [["繰越商品", d.繰越商品]]),
      `試算表の繰越商品${fmt(d.繰越商品)}円は期首の在庫。売れた分の原価に含めるため、売上原価に振り替える。`,
      `${viaCogs}「仕入」の行で計算するときの「しーくり」と取り違えて、借方を仕入にしない。期首の在庫は問題文ではなく試算表の繰越商品${fmt(d.繰越商品)}円。`,
      "（この整理事項は仕訳が3本いる。ここは1本目：期首の在庫の分）",
      "①",
    );
    post(
      entry([["売上原価", d.仕入]], [["仕入", d.仕入]]),
      `当期に仕入れた${fmt(d.仕入)}円の全額を、仕入から売上原価に振り替える。仕入の行はゼロになる。`,
      `${viaCogs}この2本目を忘れやすい。仕入の${fmt(d.仕入)}円を売上原価に移さないと、損益計算書に仕入と売上原価が両方残ってしまう。`,
      "（2本目：当期の仕入の分）",
      "②",
    );
    post(
      entry([["繰越商品", ending]], [["売上原価", ending]]),
      `売れ残った期末の在庫${fmt(ending)}円を売上原価から引き、繰越商品にする。売上原価 = ${fmt(d.繰越商品)} + ${fmt(d.仕入)} − ${fmt(ending)} = ${fmt(cogs)}円。`,
      `期末の在庫は、仕入ではなく売上原価から引く。精算表や決算整理後残高試算表では、仕入の行はゼロ、売上原価の行が${fmt(cogs)}円になる。貸借対照表の商品は、期末の${fmt(ending)}円。`,
      "（3本目：期末の在庫の分）",
      "③",
    );
    focus.add("売上原価");
  } else {
    post(
      entry([["仕入", d.繰越商品]], [["繰越商品", d.繰越商品]]),
      `試算表の繰越商品${fmt(d.繰越商品)}円は期首の在庫。売れた分の原価に含めるため、仕入に足す（しーくり）。`,
      `問題文の${fmt(ending)}円は「期末」の在庫で、①の金額ではない。期首の在庫は問題文に書かれていないので、試算表の繰越商品${fmt(d.繰越商品)}円を使う（決算整理前の繰越商品は、前期末に繰り越した在庫＝期首の在庫のまま）。`,
      "（この整理事項は仕訳が2本いる。ここは1本目：期首の在庫の分）",
      "①",
    );
    post(
      entry([["繰越商品", ending]], [["仕入", ending]]),
      `売れ残った期末の在庫${fmt(ending)}円を仕入から引き、繰越商品にする（くりしー）。売上原価 = ${fmt(d.仕入)} + ${fmt(d.繰越商品)} − ${fmt(ending)} = ${fmt(cogs)}円。`,
      `試算表の仕入${fmt(d.仕入)}円は「当期に仕入れた分」で、売上原価ではない。①で期首の在庫を足し、②で期末の在庫を引いて、はじめて仕入の行が売上原価${fmt(cogs)}円になる。貸借対照表の商品は、期末の${fmt(ending)}円。`,
      "（2本目：期末の在庫の分）",
      "②",
    );
  }
  // 6. 貸倒引当金（差額補充法）
  const rate = pick(rand, [2, 3]);
  const allowance = ((notesHeld + receivableEnd) * rate) / 100;
  items.push(`${notesHeld ? "受取手形と" : ""}売掛金の期末残高に対して${rate}％の貸倒引当金を、差額補充法により設定する。`);
  const gap = allowance - c.貸倒引当金;
  const allowanceBase = notesHeld ? `（受取手形${fmt(notesHeld)}円 ＋ 売掛金の期末残高${fmt(receivableEnd)}円）` : `売掛金の期末残高${fmt(receivableEnd)}円`;
  const allowanceNote = `${allowanceBase} × ${rate}% = ${fmt(allowance)}円。試算表の貸倒引当金${fmt(c.貸倒引当金)}円との差額だけを`;
  const allowanceTrap = `${notesHeld ? `受取手形${fmt(notesHeld)}円も貸倒れに備える売上債権なので、見積もりのもとに含める（売掛金だけで計算しない）。貸借対照表では、受取手形と売掛金のそれぞれの下に、その残高 × ${rate}%の引当金を書く。` : ""}${
    receivableCuts.length > 0
      ? `表（試算表）の売掛金は${fmt(receivable)}円だが、${receivableCuts.join("と")}で売掛金が減っている。期末残高は ${fmt(receivable)} − ${fmt(receivable - receivableEnd)} = ${fmt(receivableEnd)}円。回収済みの分は貸し倒れる心配がないので、引当金のもとに含めない。`
      : `この問題では売掛金を減らす決算整理事項がないので、試算表の売掛金${fmt(receivable)}円をそのまま使う（未処理の回収や仮受金の判明があれば、その分を引いてから計算する）。`
  }また、仕訳の金額は見積額${fmt(allowance)}円そのものではなく、すでにある${fmt(c.貸倒引当金)}円との差額（差額補充法）。`;
  if (gap > 0) post(entry([["貸倒引当金繰入", gap]], [["貸倒引当金", gap]]), `${allowanceNote}繰り入れる（${fmt(gap)}円）。`, allowanceTrap);
  if (gap < 0) post(entry([["貸倒引当金", -gap]], [["貸倒引当金戻入", -gap]]), `${allowanceNote}戻し入れる（${fmt(-gap)}円）。`, allowanceTrap);
  focus.add(gap >= 0 ? "貸倒引当金繰入" : "貸倒引当金戻入");
  // 7. 減価償却（建物と備品。備品の一部は期中に買ったもので月割）
  let equipmentDep = dep;
  let newNote = "";
  let newText = "";
  let newTrap = "";
  if (newBuilding) {
    newText = `なお、当期に取得した建物も同様に減価償却を行うが、月割計算による。`;
    newTrap = `試算表の建物${fmt(d.建物)}円（1年分）とは別に、未処理だった${nbm}月取得の建物${fmt(newBuilding)}円を、${nbm}月〜3月の${newBuildingUsed}か月分だけ償却する（買った${nbm}月も1か月に数える）。`;
  } else if (rand() < 0.5) {
    const bm = pick(rand, [10, 11, 12, 1, 2]);
    const used = monthsToMarch(bm);
    const newCost = life * 12 * 1000 * ri(rand, 2, 6);
    const newDep = (newCost / life) * (used / 12);
    d.備品 += newCost;
    equipmentDep += newDep;
    newText = `なお、備品のうち${fmt(newCost)}円は当期の${bm}月1日に購入したもので、減価償却費は月割で計算する。`;
    newNote = `期中に買った備品は使った月数分だけ：${fmt(newCost)} ÷ ${life}年 × ${used}/12 = ${fmt(newDep)}円。`;
    newTrap = `試算表の備品${fmt(d.備品)}円には、期中に買った${fmt(newCost)}円が含まれている。全部をまとめて1年分償却せず、前からある${fmt(d.備品 - newCost)}円（1年分）と、期中に買った分（${bm}月〜3月の${used}か月分。買った${bm}月も1か月に数える）に分けて計算する。`;
  }
  items.push(
    `建物について定額法（残存価額ゼロ、耐用年数${buildingLife}年）、備品について定額法（残存価額ゼロ、耐用年数${life}年）により減価償却を行う。${newText}`,
  );
  const buildingNote = newBuilding
    ? `建物：前からある${fmt(d.建物)} ÷ ${buildingLife}年 = ${fmt(buildingDep)}円と、当期取得の${fmt(newBuilding)} ÷ ${buildingLife}年 × ${newBuildingUsed}/12 = ${fmt(newBuildingDep)}円で、合計${fmt(buildingDep + newBuildingDep)}円。`
    : `建物：${fmt(d.建物)} ÷ ${buildingLife}年 = ${fmt(buildingDep)}円。`;
  post(
    entry(
      [["減価償却費", buildingDep + newBuildingDep + equipmentDep]],
      [
        ["建物減価償却累計額", buildingDep + newBuildingDep],
        ["備品減価償却累計額", equipmentDep],
      ],
    ),
    `${buildingNote}備品：${newNote ? `前期からある${fmt(dep * life)}円は ÷ ${life}年 = ${fmt(dep)}円。${newNote}合計${fmt(equipmentDep)}円。` : `${fmt(d.備品)} ÷ ${life}年 = ${fmt(dep)}円。`}間接法なので、建物・備品は減らさず、それぞれの減価償却累計額を増やす。`,
    `${newTrap}試算表の減価償却累計額（建物${fmt(c.建物減価償却累計額)}円・備品${fmt(c.備品減価償却累計額)}円）は、前期までに償却した合計。今年の償却費の計算には使わず、取得原価（試算表の建物・備品の金額）÷ 耐用年数で計算する。`,
  );
  focus.add("建物減価償却累計額");
  // 8. 郵便切手・収入印紙の未使用分
  const storage = rand();
  if (storage < 0.3) {
    const stamps = 1000 * ri(rand, 2, 8);
    items.push(`購入時に通信費として処理した郵便切手のうち、${fmt(stamps)}円分が未使用である。`);
    post(
      entry([["貯蔵品", stamps]], [["通信費", stamps]]),
      "未使用の切手はまだ使える資産なので、通信費から差し引いて貯蔵品にする。",
      `買ったときに全額を通信費にしているので、試算表の通信費には未使用の${fmt(stamps)}円も入っている。その分を通信費から引く（通信費は減る＝貸方）。`,
    );
    focus.add("通信費").add("貯蔵品");
  } else if (storage < 0.6) {
    const unusedStamps = 1000 * ri(rand, 3, 12);
    d.租税公課 = 1000 * ri(rand, 60, 150);
    items.push(`購入時に費用処理していた収入印紙の未使用高が${fmt(unusedStamps)}円あるため、貯蔵品へ振り替える。`);
    post(
      entry([["貯蔵品", unusedStamps]], [["租税公課", unusedStamps]]),
      "収入印紙は、買ったときに租税公課（費用）にしている。未使用の分はまだ使える資産なので、租税公課から差し引いて貯蔵品にする。",
      `収入印紙の費用は租税公課（通信費ではない。通信費は切手・はがき）。整理後の租税公課は ${fmt(d.租税公課)} − ${fmt(unusedStamps)} = ${fmt(d.租税公課 - unusedStamps)}円の1つの数字で、貸方に${fmt(unusedStamps)}円を書くのではない。`,
    );
    focus.add("租税公課").add("貯蔵品");
  }
  // 9. 消費税（税抜方式）
  if (rand() < 0.6) {
    d.仮払消費税 = 10000 * ri(rand, 20, 40);
    c.仮受消費税 = 10000 * ri(rand, 45, 80);
    const due = c.仮受消費税 - d.仮払消費税;
    items.push("消費税の処理（税抜方式）を行う。");
    post(
      entry(
        [["仮受消費税", c.仮受消費税]],
        [
          ["仮払消費税", d.仮払消費税],
          ["未払消費税", due],
        ],
      ),
      `受け取った消費税（仮受消費税${fmt(c.仮受消費税)}円）から払った消費税（仮払消費税${fmt(d.仮払消費税)}円）を差し引いた${fmt(due)}円が、これから国に納める未払消費税。仮受・仮払はどちらもゼロにする。`,
      "問題文に金額は書かれていない。試算表の仮払消費税（借方）と仮受消費税（貸方）の金額を使い、それぞれ反対側に書いて消す。差額は国に納める分なので、未払消費税（負債）。",
    );
    focus.add("未払消費税");
  }
  // 9'. 家賃の前払い（試算表の支払家賃が13か月分）
  if (rand() < 0.4) {
    const rentMonth = 1000 * ri(rand, 20, 50);
    d.支払家賃 = rentMonth * 13;
    items.push("支払家賃の残高は13か月分であるため、1か月分を前払計上する。");
    post(
      entry([["前払家賃", rentMonth]], [["支払家賃", rentMonth]]),
      `1か月分は ${fmt(d.支払家賃)} ÷ 13 = ${fmt(rentMonth)}円。翌期の分なので、支払家賃から差し引いて前払家賃（資産）にする。`,
      `整理後の支払家賃は ${fmt(d.支払家賃)} − ${fmt(rentMonth)} = ${fmt(d.支払家賃 - rentMonth)}円（12か月分）。前払にする金額は13か月分の全額ではなく、1か月分だけ。`,
    );
    focus.add("支払家賃").add("前払家賃");
  }
  // 9''. 手数料の前受け（期中に1年分を受け取った）か未収
  const feeCase = rand();
  if (feeCase < 0.35) {
    const fm = pick(rand, [10, 11, 12, 1, 2, 3]);
    const feeMonth = 1000 * ri(rand, 3, 9);
    const earned = monthsToMarch(fm);
    c.受取手数料 = feeMonth * 12;
    const ahead = feeMonth * (12 - earned);
    items.push(`受取手数料は、全額が当期の${fm}月1日に向こう1年分の手数料を受け取ったものである。前受額を月割で計上する。`);
    post(
      entry([["受取手数料", ahead]], [["前受手数料", ahead]]),
      `1年分${fmt(c.受取手数料)}円のうち、当期の分は${fm}月〜3月の${earned}か月だけ。残りの${12 - earned}か月分 ${fmt(feeMonth)} × ${12 - earned} = ${fmt(ahead)}円は翌期の分なので、前受手数料（負債）にする。`,
      `先に受け取ったのは「前受」（未収ではない。未収は、まだ受け取っていないとき）。整理後の受取手数料は ${fmt(c.受取手数料)} − ${fmt(ahead)} = ${fmt(c.受取手数料 - ahead)}円の1つの数字で、借方に${fmt(ahead)}円を書くのではない。`,
    );
    focus.add("受取手数料").add("前受手数料");
  } else if (feeCase < 0.6) {
    const due = 1000 * ri(rand, 5, 20);
    items.push(`手数料の未収分が${fmt(due)}円ある。`);
    post(
      entry([["未収手数料", due]], [["受取手数料", due]]),
      `まだ受け取っていないが、当期の収益なので受取手数料に${fmt(due)}円を足し、未収手数料（資産）にする。`,
      `受け取っていない分は「未収」（前受ではない）。整理後の受取手数料は ${fmt(c.受取手数料)} + ${fmt(due)} = ${fmt(c.受取手数料 + due)}円。`,
    );
    focus.add("受取手数料").add("未収手数料");
  }
  // 10. 保険料の前払い
  const prepaid = (premium * (pm - 4)) / 12;
  items.push(`支払保険料は、毎年${pm}月1日に向こう1年分（毎年同額）を支払っているものである。前払分を月割で計上する。`);
  post(
    entry([["前払保険料", prepaid]], [["支払保険料", prepaid]]),
    `${pm}月1日に払った1年分のうち、翌期の4月〜${pm - 1}月の${pm - 4}か月分が前払い。${fmt(premium)} × ${pm - 4}/12 = ${fmt(prepaid)}円。`,
    `表（試算表）の支払保険料${fmt(d.支払保険料)}円は1年分ではない。期首の再振替で戻した前期の前払分（当期の4月〜${pm - 1}月の${pm - 4}か月分）と、${pm}月1日に払った1年分の合計で、${pm + 8}か月分。1年分は ${fmt(d.支払保険料)} ÷ ${pm + 8}か月 × 12 = ${fmt(premium)}円で、前払分はこの1年分から計算する。整理後の支払保険料は${fmt(d.支払保険料)} − ${fmt(prepaid)} = ${fmt(d.支払保険料 - prepaid)}円で、ちょうど12か月分になる。`,
  );
  // 11. 利息の未払い（当期に借り入れ、利息は返済時に支払う）
  const lm = pick(rand, [10, 11, 12, 1, 2]);
  const months = monthsToMarch(lm);
  const loanRate = pick(rand, [2, 3]);
  const accrued = (((loan * loanRate) / 100) * months) / 12;
  if (rand() < 0.5) {
    items.push(
      `借入金は${lm}月1日に借入期間1年、年利${loanRate}％で借り入れたもので、利息は返済時に元金とともに支払う。利息の未払分を月割で計上する。`,
    );
    post(
      entry([["支払利息", accrued]], [["未払利息", accrued]]),
      `${lm}月1日から3月31日までの${months}か月分の利息がまだ払われていない。${fmt(loan)} × ${loanRate}% × ${months}/12 = ${fmt(accrued)}円。`,
      `月数は、借りた${lm}月も1か月に数えて${lm}月〜3月の${months}か月。1年分（${fmt((loan * loanRate) / 100)}円）ではなく、当期に経過した分だけを計上する。借入期間の残りは翌期の費用。`,
    );
  } else {
    // 前期から借りていて、毎年1回、過去1年分の利息を後払いしている。試算表の支払利息は「1年分 − 期首の再振替」で12か月分ではない
    const monthly = (loan * loanRate) / 100 / 12;
    const payMonth = lm === 1 ? 12 : lm - 1;
    d.支払利息 = monthly * (12 - months);
    items.push(
      `借入金は前期の${lm}月1日に借入期間2年で借り入れたもので、利息は毎年${payMonth}月末日に過去1年分を支払っている。利息の未払分を月割で計上する。`,
    );
    post(
      entry([["支払利息", accrued]], [["未払利息", accrued]]),
      `${lm}月〜3月の${months}か月分が未払い。1か月分は ${fmt(d.支払利息)} ÷ ${12 - months}か月 = ${fmt(monthly)}円なので、${fmt(monthly)} × ${months}か月 = ${fmt(accrued)}円。`,
      `問題文に利率は書かれていない。表（試算表）の支払利息${fmt(d.支払利息)}円は1年分ではなく、${payMonth}月末に払った12か月分から、期首の再振替で戻した前期の未払分（${months}か月分）を引いた${12 - months}か月分。ここから1か月分${fmt(monthly)}円を逆算する。整理後の支払利息は${fmt(d.支払利息 + accrued)}円で、ちょうど12か月分になる。`,
    );
  }

  // 12. 家賃の経過勘定（前受か未収のどちらか）
  const monthlyRent = 1000 * ri(rand, 5, 12);
  if (rand() < 0.5) {
    // 毎年 rm 月1日に向こう1年分を受け取る。試算表には期首の再振替分（rm−4か月）と当期の1年分が入っている
    const rm = ri(rand, 6, 12);
    const ahead = monthlyRent * (rm - 4);
    c.受取家賃 = monthlyRent * 12 + ahead;
    items.push(`受取家賃は、毎年${rm}月1日に向こう1年分（毎年同額）を受け取っているものである。前受分を月割で計上する。`);
    post(
      entry([["受取家賃", ahead]], [["前受家賃", ahead]]),
      `${rm}月1日に受け取った1年分のうち、翌期の4月〜${rm - 1}月の${rm - 4}か月分は前受け。${fmt(monthlyRent)} × ${rm - 4}か月 = ${fmt(ahead)}円。`,
      `問題文に月額は書かれていない。表（試算表）の受取家賃${fmt(c.受取家賃)}円は1年分ではなく、期首の再振替で戻した前期の前受分（当期の4月〜${rm - 1}月の${rm - 4}か月分）と、${rm}月1日に受け取った1年分の合計で、${rm + 8}か月分。月額は ${fmt(c.受取家賃)} ÷ ${rm + 8}か月 = ${fmt(monthlyRent)}円。`,
    );
    focus.add("受取家賃").add("前受家賃");
  } else {
    const unpaid = ri(rand, 1, 3);
    c.受取家賃 = monthlyRent * (12 - unpaid);
    items.push(`受取家賃は月額${fmt(monthlyRent)}円であり、${unpaid}か月分が未収である。`);
    post(
      entry([["未収家賃", monthlyRent * unpaid]], [["受取家賃", monthlyRent * unpaid]]),
      `まだ受け取っていない当期分も収益に含める。${fmt(monthlyRent)} × ${unpaid}か月 = ${fmt(monthlyRent * unpaid)}円を未収家賃（資産）にする。`,
      `表（試算表）の受取家賃${fmt(c.受取家賃)}円は、受け取った${12 - unpaid}か月分だけ。まだ受け取っていない${unpaid}か月分も当期の収益なので足し、整理後は${fmt(monthlyRent * 12)}円（12か月分）になる。`,
    );
    focus.add("受取家賃").add("未収家賃");
  }

  // 税引前当期純利益がほどよい額になるよう、売上を決める。4回に1回ほどは損失の年（本番でも当期純損失を答えさせる問題が出る）
  const pretaxWithoutSales = statements([entry(linesOf(d), linesOf({ ...c, 売上: 0 })), ...adj()]).netIncome;
  const loss = rand() < 0.25;
  const target = loss ? -10000 * ri(rand, 3, 40) : 10000 * ri(rand, 30, 120);
  c.売上 = target - pretaxWithoutSales;
  // 繰越利益剰余金は、損失を引いてもプラスに残る額にする
  c.繰越利益剰余金 = 10000 * ri(rand, 10, 60) + (loss ? -target : 0);
  // 13. 法人税等（中間納付は仮払法人税等）。損失の年は計上しない
  if (!loss) {
    const tax = (target * 30) / 100;
    d.仮払法人税等 = 1000 * Math.floor((tax * ri(rand, 30, 60)) / 100 / 1000);
    items.push("法人税、住民税及び事業税として、税引前当期純利益の30％を計上する。なお、中間納付額は仮払法人税等で処理している。");
    post(
      entry(
        [["法人税、住民税及び事業税", tax]],
        [
          ["仮払法人税等", d.仮払法人税等],
          ["未払法人税等", tax - d.仮払法人税等],
        ],
      ),
      `ほかの決算整理をすべて済ませると、税引前当期純利益は${fmt(target)}円（収益 − 費用）。× 30% = ${fmt(tax)}円。中間納付の${fmt(d.仮払法人税等)}円を差し引いた${fmt(tax - d.仮払法人税等)}円が未払法人税等。`,
      `税引前当期純利益は、表（試算表）の収益 − 費用ではない。ここまでの決算整理（売上原価・減価償却・経過勘定など）をすべて反映したあとの金額で計算するので、法人税等はいちばん最後に処理する。また、法人税等${fmt(tax)}円の全額を未払にせず、払い済みの仮払法人税等${fmt(d.仮払法人税等)}円を差し引く。`,
    );
  }

  // 貸借の差を普通預金で埋める（少なすぎるときは、資本金を増やした会社にする）
  const sum = (x: typeof d) => linesOf(x).reduce((a, [, v]) => a + v, 0);
  d.普通預金 = 0;
  d.普通預金 = sum(c) - sum(d);
  while (d.普通預金 < 300000) {
    d.普通預金 += 1000000;
    c.資本金 += 1000000;
  }
  return {
    trial: entry(linesOf(d), linesOf(c)),
    items,
    adjustments: adj(),
    steps,
    focus,
  };
}

/** 勘定科目マスタの並びで、0でない科目だけを仕訳の行にする */
function linesOf(x: Partial<Record<AccountName, number>>): Lines {
  return inMasterOrder(Object.keys(x) as AccountName[])
    .filter((a) => x[a])
    .map((a) => [a, x[a] as number]);
}

export function closingProblem(rand: Rand): FillProblem {
  const { trial, items, adjustments, steps, focus } = closingCase(rand);
  const s = statements([trial, ...adjustments]);
  const b = blanks();
  const adjusted = adjustedWhy(trial, steps);
  const shown = (account: AccountName) => {
    const label = statementLabel(account);
    const contra = categoryOf(account) === "contra" ? "差し引く資産のすぐ下、内側の列に書く。" : "";
    return `${label !== account ? `表では「${label}」と表示する。` : ""}${contra}${adjusted(account)}`;
  };
  const cell = (account: AccountName, amount: number, prefix?: string): FillCell => b.cell(focus.has(account), amount, prefix, shown(account));
  const revenue = sumAmounts(s.revenues);
  const expense = sumAmounts(s.expenses);

  // 損益計算書（勘定式）：左に費用、右に収益。当期純利益は左（費用の側）、当期純損失は右（収益の側）に書いて左右をそろえる
  const net = s.netIncome;
  const left: FillCell[][] = s.expenses.map((r) => [statementLabel(r.account), cell(r.account, r.amount)]);
  const right: FillCell[][] = s.revenues.map((r) => [statementLabel(r.account), cell(r.account, r.amount)]);
  const netRow: FillCell[] = [
    netLabel(b, net),
    b.amount(
      Math.abs(net),
      undefined,
      net >= 0
        ? `収益の合計${fmt(revenue)}円 − 費用の合計${fmt(expense)}円 = ${fmt(net)}円。左右の合計をそろえるため、費用の側（左）に書く。`
        : `費用の合計${fmt(expense)}円 − 収益の合計${fmt(revenue)}円 = ${fmt(-net)}円の損失。損失は左右の合計をそろえるため、収益の側（右）に書く。`,
    ),
  ];
  (net >= 0 ? left : right).push(netRow);
  const plTotal = Math.max(revenue, expense);

  // 貸借対照表（勘定式）：本番の答案用紙と同じく、資産の側は2列。
  // 控除科目（貸倒引当金・減価償却累計額）のある資産は、内側の列に元の金額と控除額を縦に並べ、外側の列に差し引いた額を書く（配点は外側）。
  // 控除科目のない資産は、はじめから外側の列に書く。受取手形と売掛金の両方があれば、貸倒引当金は残高の割合でそれぞれの下に分かれる（contrasUnder）
  const under = contrasUnder(s);
  const allowanceSplit = s.assets.filter((a) => a.account === "受取手形" || a.account === "売掛金").length > 1;
  const contraWhy = (asset: AccountName, k: { account: AccountName; amount: number }) =>
    allowanceSplit && k.account === "貸倒引当金"
      ? withTrap(
          `${asset}の期末残高 × 率 = ${fmt(k.amount)}円。貸倒引当金は、受取手形と売掛金の残高ごとに分けて、それぞれの下に書く。`,
          "合計の金額を売掛金の下にまとめて書かない。受取手形の下にも、その分の引当金を書く。",
        )
      : shown(k.account);
  const assets: FillCell[][] = s.assets
    .filter((a) => categoryOf(a.account) === "asset")
    .flatMap((a) => {
      const ks = under.get(a.account) ?? [];
      if (ks.length === 0) return [[statementLabel(a.account), "", cell(a.account, a.amount)]];
      const net = a.amount - sumAmounts(ks);
      const scored = focus.has(a.account) || ks.some((k) => focus.has(k.account));
      const netWhy = withTrap(
        `${statementLabel(a.account)} ${fmt(a.amount)}円 − ${ks.map((k) => `${statementLabel(k.account)} ${fmt(k.amount)}円`).join(" − ")} = ${fmt(net)}円。差し引いたあとの金額を外側の列に書く。`,
        "資産の合計に入るのは外側の列だけ。内側の列の金額まで足すと、二重に数えてしまう。",
      );
      return [
        [statementLabel(a.account), b.cell(false, a.amount, undefined, `${shown(a.account)} 差し引く前の金額なので、内側の列に書く。`), ""],
        ...ks.map((k, i): FillCell[] => [
          statementLabel(k.account),
          b.cell(false, k.amount, undefined, contraWhy(a.account, k)),
          i === ks.length - 1 ? b.cell(scored, net, undefined, netWhy) : "",
        ]),
      ];
    });
  const claims: FillCell[][] = [
    ...s.liabilities.map((l): FillCell[] => [statementLabel(l.account), cell(l.account, l.amount)]),
    ...s.equity.map((e): FillCell[] =>
      e.account === "繰越利益剰余金"
        ? [
            e.account,
            b.amount(
              retainedEarnings(s),
              undefined,
              net >= 0
                ? `試算表の繰越利益剰余金${fmt(e.amount)}円 ＋ 当期純利益${fmt(net)}円 = ${fmt(retainedEarnings(s))}円（当期のもうけが純資産に加わる）。`
                : `試算表の繰越利益剰余金${fmt(e.amount)}円 − 当期純損失${fmt(-net)}円 = ${fmt(retainedEarnings(s))}円（損失の分だけ純資産が減る）。`,
            ),
          ]
        : [e.account, cell(e.account, e.amount)],
    ),
  ];
  const bsTotal = sumAmounts(s.assets) - sumAmounts(s.contras);

  return {
    title: "第3問 決算整理後の財務諸表",
    short: "第3問",
    lesson: "closing",
    lead: [`次の決算整理前残高試算表と決算整理事項にもとづいて、${FISCAL}の損益計算書と貸借対照表の空欄を埋めなさい。`],
    given: [trialTable("決算整理前残高試算表", [trial])],
    items,
    sheet: [
      {
        title: "損益計算書",
        head: ["費用", "金額", "収益", "金額"],
        rows: [...zip(left, right), ["", b.total(plTotal), "", b.total(plTotal)]],
      },
      {
        title: "貸借対照表",
        head: ["資産", "（内訳）", "金額", "負債及び純資産", "金額"],
        rows: [...zip(assets, claims, [3, 2]), ["", "", b.total(bsTotal), "", b.total(bsTotal)]],
      },
    ],
    blanks: b.score(35, true),
    steps,
  };
}

/** 左右の表を1行ずつ横に並べる（短いほうは空欄で埋める）。widths は左右の表の列の数 */
function zip(left: FillCell[][], right: FillCell[][], [leftWidth, rightWidth] = [2, 2]): FillCell[][] {
  const none = (n: number): FillCell[] => Array.from({ length: n }, () => "");
  return Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [...(left[i] ?? none(leftWidth)), ...(right[i] ?? none(rightWidth))]);
}

/**
 * 残高試算表の表（借方・勘定科目・貸方）。blank を渡すと、本番の答案用紙と同じく金額と合計をすべて入力欄にする。
 * どの行も借方・貸方の両方に入力欄があり、残高のある側に1つだけ書く（反対側は何も書かないのが正解）。
 * 配点は focus の科目だけ。why はその欄の求め方
 */
function trialTable(
  title: string,
  entries: Entry[],
  blank?: { b: Blanks; focus: Set<AccountName>; why: (account: AccountName) => string },
): FillTable {
  const tb = trialBalance(entries);
  const total = trialBalanceTotals(tb).debit;
  const head = ["借方", "勘定科目", "貸方"];
  if (!blank) {
    const show = (x: number) => (x ? fmt(x) : "");
    return { title, head, rows: [...tb.map((r) => [show(r.debit), r.account, show(r.credit)]), [fmt(total), "合計", fmt(total)]] };
  }
  const { b, focus, why } = blank;
  const side = (r: (typeof tb)[number], s: Side): FillCell =>
    r[s]
      ? b.cell(focus.has(r.account), r[s], undefined, why(r.account))
      : b.empty(`${r.account}の残高は${sideName(opposite(s))}にあるので、${sideName(s)}には何も書かない。決算整理の金額を反対側に書き足さず、足し引きした結果を1つだけ書く。`);
  return {
    title,
    head,
    rows: [...tb.map((r) => [side(r, "debit"), nameCell(b, r.account), side(r, "credit")]), [b.total(total), "合計", b.total(total)]],
  };
}

/** 第3問（別形式）：決算整理後残高試算表を作る */
export function trialAfterProblem(rand: Rand): FillProblem {
  const { trial, items, adjustments, steps, focus } = closingCase(rand);
  const b = blanks();
  const sheet = trialTable("決算整理後残高試算表", [trial, ...adjustments], { b, focus, why: adjustedWhy(trial, steps) });
  const st = statements([trial, ...adjustments]);
  const net = st.netIncome;
  return {
    title: "第3問 決算整理後残高試算表",
    short: "第3問",
    lesson: "closing",
    lead: [
      `次の決算整理前残高試算表と決算整理事項にもとづいて、${FISCAL}の決算整理後残高試算表を完成させ、当期純利益または当期純損失の金額を答えなさい。`,
      "当期純損失の場合は、金額の前に△（またはマイナス）をつけること。",
    ],
    given: [trialTable("決算整理前残高試算表", [trial])],
    items,
    sheet: [
      sheet,
      {
        title: "当期純利益または当期純損失",
        head: ["", "金額"],
        rows: [
          [
            "当期純利益（損失なら△）",
            b.signed(
              net,
              net >= 0
                ? `収益の合計${fmt(sumAmounts(st.revenues))}円 − 費用の合計${fmt(sumAmounts(st.expenses))}円 = ${fmt(net)}円。`
                : withTrap(
                    `収益の合計${fmt(sumAmounts(st.revenues))}円 − 費用の合計${fmt(sumAmounts(st.expenses))}円 = △${fmt(-net)}円（当期純損失）。`,
                    "費用のほうが多ければ損失。金額の前に△（マイナス）をつけて答える。",
                  ),
            ),
          ],
        ],
      },
    ],
    blanks: b.score(35, true),
    steps,
  };
}

// ───────── 第2問(1) 商品有高帳 ─────────

interface Lot {
  qty: number;
  price: number;
}

const lotCells = (l: Lot | undefined): string[] => (l ? [`${l.qty}`, fmt(l.price), fmt(l.qty * l.price)] : ["", "", ""]);

/** 先入先出法か移動平均法で、1か月分の商品有高帳を作る。移動平均の単価が割り切れる数字だけを選ぶ */
export function inventoryProblem(rand: Rand): FillProblem {
  const fifo = rand() < 0.5;
  for (;;) {
    const q0 = 10 * ri(rand, 1, 3);
    const c0 = 10 * ri(rand, 10, 15);
    const q1 = 10 * ri(rand, 2, 4);
    const c1 = c0 + 10 * ri(rand, 1, 4);
    const s1 = q0 + 10 * ri(rand, 1, q1 / 10 - 1);
    const q2 = 10 * ri(rand, 2, 4);
    const c2 = c1 + 10 * ri(rand, -2, 3);
    const s2 = 10 * ri(rand, 1, (q0 + q1 - s1 + q2) / 10 - 1);
    const price = Math.max(c0, c1, c2) + 10 * ri(rand, 5, 10);
    const d = { q0, c0, q1, c1, s1, q2, c2, s2, price };
    if (fifo) return inventorySheet(true, d);
    // 移動平均法は、仕入のたびの平均単価が割り切れる数字だけを使う
    const avg1 = (q0 * c0 + q1 * c1) / (q0 + q1);
    const r1 = q0 + q1 - s1;
    if (Number.isInteger(avg1) && Number.isInteger((r1 * avg1 + q2 * c2) / (r1 + q2))) return inventorySheet(false, d);
  }
}

/** 移動平均法：単価のちがう商品をまとめて、平均単価の1つの塊にする */
const merge = (lots: Lot[]): Lot[] => {
  const qty = lots.reduce((a, l) => a + l.qty, 0);
  return [{ qty, price: lots.reduce((a, l) => a + l.qty * l.price, 0) / qty }];
};

function inventorySheet(
  fifo: boolean,
  d: { q0: number; c0: number; q1: number; c1: number; s1: number; q2: number; c2: number; s2: number; price: number },
): FillProblem {
  const b = blanks();
  const rows: FillCell[][] = [];
  // 残高。先入先出法なら単価ごとの塊、移動平均法なら1つの塊
  let lots: Lot[] = [{ qty: d.q0, price: d.c0 }];
  let cogs = 0;
  const cell = (x: number, blank: boolean, why: string): FillCell => (blank ? b.amount(x, undefined, why) : fmt(x));
  const outAmounts: number[] = [];
  /**
   * 1つの取引を、受入・払出・残高の行にする（塊が複数なら行を分ける）。
   * 売上の行は払出の金額を空欄にし、hideBalance のときは残高も空欄にする。
   * 移動平均法では単価を見せると平均単価がわかってしまうので、売上の行と仕入後の残高は単価を空欄にする
   */
  const push = (date: string, memo: string, t: { in?: Lot; out?: Lot[]; hideBalance?: boolean }) => {
    const out = t.out ?? [];
    const sale = out.length > 0;
    const hide = !!t.hideBalance || (sale && !fifo);
    for (let i = 0; i < Math.max(out.length, lots.length); i++) {
      const o = out[i];
      const l = lots[i];
      const outWhy = fifo
        ? `先入先出法なので、古い単価のものから払い出す${out.length > 1 ? "（足りない分は次に古い単価で払い出し、行を分けて書く）" : ""}。`
        : "払出単価は、払い出す直前の平均単価。";
      const outCells: FillCell[] = o
        ? [
            `${o.qty}`,
            cell(
              o.price,
              sale && !fifo,
              withTrap(`移動平均法では、払い出す直前の残高の単価${fmt(o.price)}円で払い出す。`, `資料の売価@${fmt(d.price)}円ではない。商品有高帳は、払出も原価で書く。`),
            ),
            cell(
              o.qty * o.price,
              true,
              withTrap(
                `${o.qty}個 × ${fmt(o.price)}円 = ${fmt(o.qty * o.price)}円。${outWhy}`,
                `売価@${fmt(d.price)}円で計算しない（それは売上高）。払出金額は原価。`,
                fifo && out.length > 1 && `古い単価の残りは${out[0].qty}個しかない。売れた${out.reduce((a, x) => a + x.qty, 0)}個を1行で書かず、単価ごとに行を分ける。`,
              ),
            ),
          ]
        : ["", "", ""];
      // 移動平均法の仕入のあとの単価は、受け入れる前の残高と受け入れた分を合わせて平均する
      const before = l && t.in ? { qty: l.qty - t.in.qty, amount: l.qty * l.price - t.in.qty * t.in.price } : null;
      // 単価どうしを足して2で割る、よくある誤り
      const naive = before ? (before.amount / before.qty + t.in!.price) / 2 : 0;
      const priceWhy = before
        ? withTrap(
            `移動平均の単価：（受け入れる前の残高${fmt(before.amount)}円 ＋ 受入${fmt(t.in!.qty * t.in!.price)}円）÷（${before.qty}個 ＋ ${t.in!.qty}個）= ${fmt(l!.price)}円。`,
            naive !== l!.price &&
              `単価どうしの平均（(${fmt(before.amount / before.qty)} ＋ ${fmt(t.in!.price)}) ÷ 2 = ${fmt(naive)}円）ではない。数量がちがうので、金額の合計 ÷ 数量の合計で出す。`,
          )
        : `払い出しても平均単価は変わらない。${l ? fmt(l.price) : ""}円のまま。`;
      const balCells: FillCell[] = l
        ? [
            `${l.qty}`,
            cell(l.price, hide && !fifo, priceWhy),
            cell(
              l.qty * l.price,
              hide && fifo,
              withTrap(
                `${l.qty}個 × ${fmt(l.price)}円 = ${fmt(l.qty * l.price)}円。`,
                lots.length > 1 && `先入先出法では、単価のちがう残高をまとめない。${lots.map((x) => `@${fmt(x.price)}円の${x.qty}個`).join("と")}を、行を分けて書く。`,
              ),
            ),
          ]
        : ["", "", ""];
      rows.push([i === 0 ? date : "", i === 0 ? memo : "", ...lotCells(i === 0 ? t.in : undefined), ...outCells, ...balCells]);
    }
  };
  const receive = (lot: Lot) => {
    lots = fifo ? [...lots, lot] : merge([...lots, lot]);
  };
  const sell = (qty: number): Lot[] => {
    const out: Lot[] = [];
    const next: Lot[] = [];
    let rest = qty;
    for (const l of lots) {
      const take = Math.min(rest, l.qty);
      if (take > 0) out.push({ qty: take, price: l.price });
      if (l.qty > take) next.push({ qty: l.qty - take, price: l.price });
      rest -= take;
    }
    lots = next;
    cogs += out.reduce((a, l) => a + l.qty * l.price, 0);
    outAmounts.push(...out.map((l) => l.qty * l.price));
    return out;
  };

  push("6/1", "前月繰越", { in: { qty: d.q0, price: d.c0 } });
  receive({ qty: d.q1, price: d.c1 });
  push("6/8", "仕入", { in: { qty: d.q1, price: d.c1 }, hideBalance: !fifo });
  push("6/15", "売上", { out: sell(d.s1) });
  receive({ qty: d.q2, price: d.c2 });
  push("6/22", "仕入", { in: { qty: d.q2, price: d.c2 }, hideBalance: !fifo });
  push("6/27", "売上", { out: sell(d.s2), hideBalance: true });

  const sales = (d.s1 + d.s2) * d.price;
  const method = fifo ? "先入先出法" : "移動平均法";
  return {
    title: `第2問(1) 商品有高帳（${method}）`,
    short: "第2問(1)",
    lesson: "inventorybook",
    itemsTitle: "資料",
    lead: [
      `次の資料にもとづいて、${method}によりA商品の商品有高帳の空欄を埋め、6月の売上原価と売上総利益を答えなさい。なお、帳簿の締め切りは不要である。`,
    ],
    items: [
      `6月1日 前月繰越 ${d.q0}個 @${fmt(d.c0)}円`,
      `6月8日 仕入 ${d.q1}個 @${fmt(d.c1)}円`,
      `6月15日 売上 ${d.s1}個 @${fmt(d.price)}円（売価）`,
      `6月22日 仕入 ${d.q2}個 @${fmt(d.c2)}円`,
      `6月27日 売上 ${d.s2}個 @${fmt(d.price)}円（売価）`,
    ],
    sheet: [
      {
        title: "商品有高帳（A商品）",
        head: ["日付", "摘要", "受入数量", "受入単価", "受入金額", "払出数量", "払出単価", "払出金額", "残高数量", "残高単価", "残高金額"],
        rows,
      },
      {
        title: "6月の売上原価と売上総利益",
        head: ["", "金額"],
        rows: [
          [
            "売上原価",
            b.amount(
              cogs,
              undefined,
              withTrap(`払出金額の合計：${outAmounts.map(fmt).join(" ＋ ")} = ${fmt(cogs)}円。`, `売上原価は払出欄（原価）の合計。売価の合計${fmt(sales)}円（売上高）ではない。`),
            ),
          ],
          [
            "売上総利益",
            b.amount(
              sales - cogs,
              undefined,
              withTrap(
                `売上高（${d.s1 + d.s2}個 × 売価${fmt(d.price)}円）${fmt(sales)}円 − 売上原価${fmt(cogs)}円 = ${fmt(sales - cogs)}円。`,
                `売上高は、資料の売価@${fmt(d.price)}円 × 売れた数量。商品有高帳には売価が出てこないので、資料から計算する。`,
              ),
            ),
          ],
        ],
      },
    ],
    blanks: b.score(10),
  };
}

// ───────── 第2問(1) 伝票と仕訳日計表 ─────────

type Slip = { kind: "入金伝票" | "出金伝票" | "振替伝票"; debit: AccountName; credit: AccountName; amount: number };

const SLIP_FOCUS = new Set<AccountName>(["現金", "売掛金", "買掛金", "仕入", "売上"]);

export function slipsProblem(rand: Rand): FillProblem {
  const k = amt(rand, 1000);
  const slips: Slip[] = shuffle(
    [
      { kind: "入金伝票", debit: "現金", credit: "売掛金", amount: k(20, 60) },
      { kind: "入金伝票", debit: "現金", credit: "売上", amount: k(10, 40) },
      { kind: "出金伝票", debit: "仕入", credit: "現金", amount: k(10, 40) },
      { kind: "出金伝票", debit: "買掛金", credit: "現金", amount: k(20, 50) },
      { kind: "出金伝票", debit: "消耗品費", credit: "現金", amount: k(1, 5) },
      { kind: "振替伝票", debit: "仕入", credit: "買掛金", amount: k(30, 80) },
      { kind: "振替伝票", debit: "売掛金", credit: "売上", amount: k(40, 90) },
      { kind: "振替伝票", debit: "買掛金", credit: "普通預金", amount: k(10, 30) },
    ] satisfies Slip[],
    rand,
  );
  const given: FillCell[][] = slips.map((s, i) => [
    `No.${101 + i}`,
    s.kind,
    s.kind === "入金伝票" ? s.credit : s.kind === "出金伝票" ? s.debit : `（借）${s.debit} ／（貸）${s.credit}`,
    fmt(s.amount),
  ]);
  // 仕訳日計表：科目ごとに、借方と貸方それぞれの合計（残高ではない）
  const sums = totalsOf(slips.map((s) => flow(s.debit, s.credit, s.amount)));
  const b = blanks();
  return {
    title: "第2問(1) 伝票と仕訳日計表",
    short: "第2問(1)",
    lesson: "slips",
    lead: [
      "当社は、入金伝票・出金伝票・振替伝票の3伝票制を採用している。次の本日分の伝票にもとづいて、仕訳日計表の空欄を埋めなさい。",
      "入金伝票・出金伝票には、現金の相手の科目を示している。",
    ],
    given: [{ title: "本日分の伝票", head: ["番号", "伝票", "科目", "金額"], rows: given }],
    sheet: [
      totalsTable(
        "仕訳日計表",
        ["借方", "勘定科目", "貸方"],
        sums,
        (account, amount, side) =>
          SLIP_FOCUS.has(account)
            ? b.amount(
                amount,
                undefined,
                withTrap(
                  `伝票を仕訳に直すと、${account}が${sideName(side)}に出てくるのは ${slips
                    .map((sl, i) => ((side === "debit" ? sl.debit : sl.credit) === account ? `No.${101 + i}（${sl.kind}）${fmt(sl.amount)}円` : ""))
                    .filter(Boolean)
                    .join("、")}。合計${fmt(amount)}円。`,
                  account === "現金"
                    ? `伝票の科目欄に「現金」は出てこない。現金の${sideName(side)}は、${side === "debit" ? "入金伝票" : "出金伝票"}の金額をすべて足したもの。`
                    : `${account}は、入金伝票・出金伝票だけでなく振替伝票にも出てくる。振替伝票の分を足し忘れない。仕訳日計表は合計の表なので、借方と貸方を差し引かない。`,
                ),
              )
            : fmt(amount),
        b,
      ),
    ],
    blanks: b.score(10),
    steps: slips.map((sl, i) => ({
      label: `No.${101 + i}`,
      text: `No.${101 + i} ${sl.kind}：${given[i][2]} ${fmt(sl.amount)}円。この伝票を仕訳に直しなさい。`,
      answer: flow(sl.debit, sl.credit, sl.amount),
      trap:
        sl.kind === "入金伝票"
          ? `入金伝票の科目欄の「${sl.credit}」は貸方の科目。借方は必ず現金（入金＝現金が増える）。`
          : sl.kind === "出金伝票"
            ? `出金伝票の科目欄の「${sl.debit}」は借方の科目。貸方は必ず現金（出金＝現金が減る）。`
            : "振替伝票は現金が動かない取引。書いてあるとおりの仕訳で、現金は出てこない。",
    })),
  };
}

// ───────── 第2問(2) 語群選択（理論） ─────────

/** 空欄（　）に入る語と、その文と、迷いやすい語とのちがい。どれも3級の範囲の基本的な用語 */
export const THEORY: [string, string, string][] = [
  ["主要簿", "仕訳帳と総勘定元帳は（　）とよばれ、それ以外の帳簿は補助簿とよばれる。", "補助簿とのちがい：主要簿は、すべての取引を記録する仕訳帳と総勘定元帳の2つだけ。"],
  ["損益", "決算において、収益と費用の各勘定の残高は（　）勘定に振り替える。", "繰越利益剰余金ではない。収益・費用はまず損益勘定に集め、そこで出た当期純利益を繰越利益剰余金に振り替える。"],
  ["付随費用", "土地を購入したときの仲介手数料や登記料などの（　）は、土地の取得原価に含める。", "修繕費などの費用にはしない。手に入れて使えるようにするまでのお金は、資産の金額に含める。"],
  ["減価償却", "建物や備品の価値の減少を、使用する各期間に費用として配分する手続きを（　）という。", "直接法・間接法は記帳の方法の名前。価値の減少を費用に配分する手続きそのものは「減価償却」。"],
  ["前受収益", "当期に受け取った収益のうち、次期以降に属する分は（　）として負債に計上する。", "未収収益とのちがい：先にお金をもらった（前受）は、サービスを提供する義務なので負債。まだもらっていない（未収）は資産。"],
  ["未払費用", "当期の費用のうち、まだ支払っていない分は（　）として負債に計上する。", "前払費用とのちがい：まだ払っていない（未払）は負債。先に払った（前払）は資産。"],
  ["先入先出法", "商品有高帳において、先に受け入れた商品から先に払い出したとみなして払出単価を決める方法を（　）という。", "移動平均法とのちがい：移動平均法は、仕入のたびに平均単価を出し直して払い出す方法。"],
  ["利益準備金", "株式会社が繰越利益剰余金から配当をするときは、会社法の規定により一定額を（　）として積み立てる。", "繰越利益剰余金は配当のもとになる側（減る側）。会社法で積み立てる先は利益準備金。"],
  ["振替伝票", "3伝票制では、入金伝票・出金伝票と（　）を用いる。", "入金伝票は文の中にもう出ている。現金が動かない取引を書く伝票が振替伝票。"],
  ["売掛金元帳", "得意先ごとに売掛金の増減を記録する補助簿を（　）という。得意先元帳ともいう。", "買掛金元帳とのちがい：得意先（売った相手）ごと＝売掛金元帳、仕入先ごと＝買掛金元帳。"],
  ["資本的支出", "建物の価値を高めたり耐用年数を延ばしたりする支出を（　）といい、建物の取得原価に加える。", "修繕費とのちがい：元の状態に戻すだけなら修繕費（費用）、価値を高めたり長持ちさせたりするなら資本的支出（建物に加える）。"],
  ["償却債権取立益", "前期以前に貸倒れとして処理した債権を回収したときは、（　）勘定で処理する。", "貸倒引当金戻入とのちがい：戻入は、決算で引当金が多すぎたときの処理。前期以前に貸倒れにした債権を回収したら償却債権取立益。"],
  ["評価勘定", "貸倒引当金は、受取手形や売掛金から差し引いてその金額を正しく表すための（　）である。", "収益や負債ではない。資産の金額を間接的に減らす勘定で、減価償却累計額も同じなかま。"],
  ["当期純利益", "企業の経営活動の結果、期末の資本（純資産）が期首の資本より大きくなったときの差額を（　）という。", "収益とのちがい：収益は資本を増やす原因の一つ一つ（売上など）。期首と期末の資本の差額そのものが当期純利益。"],
  ["費用", "仕入・給料・広告宣伝費など、経営活動の結果として資本（純資産）が減少する原因を（　）という。", "負債とのちがい：負債は返す義務。資本を減らす原因の一つ一つが費用。"],
  ["収益", "売上や受取手数料など、経営活動の結果として資本（純資産）が増加する原因を（　）という。", "資本金とのちがい：資本金は株主からの出資。経営活動で資本を増やす原因の一つ一つが収益。"],
  ["繰越利益剰余金", "株式会社の資本（純資産）は、株主からの出資額を表す資本金と、経営活動で得た利益のうち会社に残っている額を表す（　）などに区別して表す。", "資本金とのちがい：資本金は株主から払い込まれた元手。もうけを積み上げた分は繰越利益剰余金。"],
  ["貸借対照表", "一定時点（期末）における企業の財政状態を表す報告書を（　）という。", "損益計算書とのちがい：損益計算書は一定期間の経営成績（もうけ）を表す。"],
  ["損益計算書", "一定期間における企業の経営成績を表す報告書を（　）という。", "貸借対照表とのちがい：貸借対照表は期末の財政状態（資産・負債・純資産）を表す。"],
  ["再振替仕訳", "前期末に計上した前払費用や未払費用などを、期首に元の費用・収益の勘定に戻す仕訳を（　）という。", "決算整理仕訳とのちがい：決算整理は期末に行い、再振替は翌期首に行う（決算整理の逆の仕訳）。"],
  ["差額補充法", "貸倒引当金の見積額と、決算前の引当金の残高との差額だけを繰り入れる方法を（　）という。", "見積額の全額を繰り入れるのではない。足りない分だけを補う。"],
  ["間接法", "減価償却費を固定資産の勘定から直接減らさず、減価償却累計額の勘定に積み上げて記帳する方法を（　）という。", "直接法とのちがい：直接法は固定資産の勘定を直接減らす。間接法では固定資産は取得原価のまま。"],
  ["試算表", "総勘定元帳への転記が正しく行われたかを、借方と貸方の合計の一致によって確かめる表を（　）という。", "精算表とのちがい：精算表は、試算表から財務諸表までの決算の手続きを1枚にまとめた表。"],
];

const THEORY_DISTRACTORS = [
  "補助簿",
  "資本金",
  "負債",
  "直接法",
  "精算表",
  "決算整理仕訳",
  "移動平均法",
  "前払費用",
  "未収収益",
  "修繕費",
  "合計試算表",
  "買掛金元帳",
  "入金伝票",
  "貸倒引当金戻入",
];

export function theoryProblem(rand: Rand): FillProblem {
  const words = [...new Set([...THEORY.map(([w]) => w), ...THEORY_DISTRACTORS])].sort();
  const b = blanks();
  const rows: FillCell[][] = shuffle(THEORY, rand)
    .slice(0, 5)
    .map(([word, text, trap], i) => [`(${i + 1})`, text, b.select(word, words, withTrap(`正しい文：${text.replace("（　）", `（${word}）`)}`, trap))]);
  return {
    title: "第2問(2) 語群選択",
    short: "第2問(2)",
    lesson: "ledgerclose",
    lead: ["次の各文の（　）にあてはまる最も適当な語を、語群から選びなさい。"],
    sheet: [{ head: ["", "文", "語"], rows }],
    blanks: b.score(10),
  };
}

/**
 * 科目ごとの借方合計・貸方合計の表（仕訳日計表・合計試算表）。0 の欄は空ける。
 * cell を渡すと金額を空欄にでき、b を渡すと合計の借方も空欄にする
 */
function totalsTable(
  title: string,
  head: string[],
  sums: Map<AccountName, Pair>,
  cell: (a: AccountName, x: number, side: Side) => FillCell = (_, x) => fmt(x),
  b?: ReturnType<typeof blanks>,
): FillTable {
  const show = (a: AccountName, x: number, side: Side): FillCell => (x ? cell(a, x, side) : "");
  const total = [...sums.values()].reduce((a, r) => a + r.debit, 0);
  return {
    title,
    head,
    rows: [
      ...inMasterOrder([...sums.keys()]).map((a) => [show(a, sums.get(a)!.debit, "debit"), a, show(a, sums.get(a)!.credit, "credit")]),
      [b ? b.total(total, true) : fmt(total), "合計", fmt(total)],
    ],
  };
}

// ───────── 第3問（別形式） 精算表 ─────────

const WORKSHEET_HEAD = [
  "勘定科目",
  "試算表 借方",
  "試算表 貸方",
  "修正記入 借方",
  "修正記入 貸方",
  "損益計算書 借方",
  "損益計算書 貸方",
  "貸借対照表 借方",
  "貸借対照表 貸方",
];
const WORKSHEET_POINTS = 35;

/**
 * 精算表を完成させる。本番と同じく、試算表欄より右はすべて入力欄（金額のない欄は何も書かないのが正解）。
 * 配点は、決算整理で金額が変わる科目の欄・前払などの科目名・当期純利益（名前と金額）にだけつける
 */
export function worksheetProblem(rand: Rand): FillProblem {
  const { trial, items, adjustments, steps, focus } = closingCase(rand);
  const ws = worksheet([trial], adjustments);
  // 試算表にある科目を先に、決算整理で新しく出てくる科目をあとに並べる（精算表の書き方）
  const inTrial = (r: WorksheetRow) => !!(r.trial.debit || r.trial.credit);
  const rows = [...ws.rows.filter(inTrial), ...ws.rows.filter((r) => !inTrial(r))];
  const b = blanks();
  const nonzero = (p: Pair) => (p.debit ? 1 : 0) + (p.credit ? 1 : 0);
  // 決算整理で新しく出てくる科目のうち「前払」「未払」などは、科目名の頭を選ぶ欄（配点あり）
  const nameBlanks = rows.filter((r) => !inTrial(r) && accrualHead(r.account)).length;
  // 配点のある欄は35まで。科目名・当期純利益（名前と金額2つ）・最終の欄（上の科目から）を優先し、残りを修正記入に回す
  let room = WORKSHEET_POINTS - 3 - nameBlanks;
  const scoredFinal = new Set<AccountName>();
  for (const r of rows) {
    const n = nonzero(r.income) + nonzero(r.balance);
    if (focus.has(r.account) && n <= room) {
      scoredFinal.add(r.account);
      room -= n;
    }
  }
  /** 精算表は本番と同じく全部の欄が入力欄。金額のない欄は、何も書かないのが正解 */
  const pair = (p: Pair, scored: boolean, why: (side: Side) => string, emptyWhy: string): FillCell[] =>
    (["debit", "credit"] as const).map((side) => (p[side] ? b.cell(scored, p[side], undefined, why(side)) : b.empty(emptyWhy)));
  const isPl = (a: AccountName) => ["revenue", "expense"].includes(categoryOf(a));
  const emptyWhy = (account: AccountName, column: "adjust" | "income" | "balance") =>
    column === "adjust"
      ? `決算整理仕訳で、${account}はこの側に出てこない。何も書かない。`
      : (column === "income") !== isPl(account)
        ? `${isPl(account) ? "収益・費用は損益計算書欄" : "資産・負債・純資産は貸借対照表欄"}に書くので、この欄には何も書かない。`
        : `整理後の${account}は反対側に書く（1つの欄の左右どちらか1か所だけ）。こちらには何も書かない。`;
  const given = (p: Pair): FillCell[] => [p.debit ? fmt(p.debit) : "", p.credit ? fmt(p.credit) : ""];
  const adjusted = adjustedWhy(trial, steps);
  /** 修正記入欄：決算整理仕訳でその科目がその側に出てくる金額の合計 */
  const adjustWhy = (account: AccountName) => (side: Side) => {
    const hits = steps.flatMap((s) => s.answer[side].filter((l) => l.account === account).map((l) => ({ label: s.label, amount: l.amount })));
    const list = hits.map((h) => `${h.label}の${fmt(h.amount)}円`).join("、");
    const total = hits.length > 1 ? `。合計${fmt(sumAmounts(hits))}円` : "";
    return `決算整理仕訳で${account}が${sideName(side)}に出てくるもの：${list}${total}。`;
  };
  /** 損益計算書欄・貸借対照表欄：整理後の金額を、科目の種類で決まる欄に書く */
  const finalWhy = (account: AccountName, income: boolean) => (side: Side) =>
    `${income ? "収益・費用なので損益計算書欄" : "資産・負債・純資産なので貸借対照表欄"}の${sideName(side)}に書く。${adjusted(account)}`;
  const body: FillCell[][] = rows.map((r) => {
    const f = scoredFinal.has(r.account);
    const blankAdj = f && nonzero(r.adjust) <= room;
    if (blankAdj) room -= nonzero(r.adjust);
    return [
      inTrial(r) ? r.account : nameCell(b, r.account),
      ...given(r.trial),
      ...pair(r.adjust, blankAdj, adjustWhy(r.account), emptyWhy(r.account, "adjust")),
      ...pair(r.income, f, finalWhy(r.account, true), emptyWhy(r.account, "income")),
      ...pair(r.balance, f, finalWhy(r.account, false), emptyWhy(r.account, "balance")),
    ];
  });
  const net = ws.netIncome;
  const plCredit = ws.totals.income.credit - ws.netIncomeRow.income.credit;
  const plDebit = ws.totals.income.debit - ws.netIncomeRow.income.debit;
  const netIncomeWhy =
    net >= 0
      ? `損益計算書欄の貸方（収益）合計${fmt(plCredit)}円 − 借方（費用）合計${fmt(plDebit)}円 = ${fmt(net)}円。利益なので、損益計算書欄の借方に書いて左右をそろえる。`
      : `損益計算書欄の借方（費用）合計${fmt(plDebit)}円 − 貸方（収益）合計${fmt(plCredit)}円 = ${fmt(-net)}円の損失。損失なので、損益計算書欄の貸方に書いて左右をそろえる。`;
  const netBalanceWhy =
    net >= 0
      ? "損益計算書欄と同じ当期純利益を、貸借対照表欄の貸方に書く（純資産が増える）。"
      : "損益計算書欄と同じ当期純損失を、貸借対照表欄の借方に書く（純資産が減る）。";
  const netEmpty = `当期純${net >= 0 ? "利益" : "損失"}は、損益計算書欄と貸借対照表欄で反対の側に1つずつ書く。こちらには何も書かない。`;
  const t = ws.totals;
  return {
    title: "第3問 精算表",
    short: "第3問",
    lesson: "closing",
    lead: [`次の決算整理事項にもとづいて、${FISCAL}の精算表の空欄を埋めなさい。`],
    items,
    sheet: [
      {
        title: "精算表",
        head: WORKSHEET_HEAD,
        rows: [
          ...body,
          [netLabel(b, net), "", "", "", "", ...pair(ws.netIncomeRow.income, true, () => netIncomeWhy, netEmpty), ...pair(ws.netIncomeRow.balance, true, () => netBalanceWhy, netEmpty)],
          ["合計", ...given(t.trial), ...[t.adjust, t.income, t.balance].flatMap((p) => [p.debit, p.credit].map((x) => (x ? b.total(x) : "")))],
        ],
      },
    ],
    blanks: b.score(WORKSHEET_POINTS),
    steps,
  };
}

// ───────── 第3問（別形式） 合計残高試算表 ─────────

type MonthTx = { text: string; e: Entry; trap?: string };

/** 当月の取引。金額は千円単位で、残高がマイナスにならない大きさにしてある */
function monthTransactions(rand: Rand): MonthTx[] {
  const k = amt(rand, 1000);
  const tx = (debit: AccountName, credit: AccountName, a: number, text: (yen: string) => string, trap?: string): MonthTx => ({
    text: text(fmt(a)),
    e: flow(debit, credit, a),
    trap,
  });
  const salary = k(150, 250);
  const tax = Math.floor((salary * 0.05) / 1000) * 1000;
  const all: MonthTx[] = [
    tx("仕入", "買掛金", k(150, 300), (y) => `商品${y}円を仕入れ、代金は掛けとした。`),
    tx("売掛金", "売上", k(250, 450), (y) => `商品${y}円を売り上げ、代金は掛けとした。`),
    tx("普通預金", "売掛金", k(200, 350), (y) => `売掛金${y}円が普通預金口座に振り込まれた。`, "振り込まれた先は普通預金。現金でも当座預金でもない。"),
    tx(
      "買掛金",
      "当座預金",
      k(150, 250),
      (y) => `買掛金${y}円を小切手を振り出して支払った。`,
      "自分で小切手を振り出して払ったら、当座預金が減る（現金ではない）。他人が振り出した小切手を受け取ったときは現金。",
    ),
    tx("現金", "売上", k(30, 80), (y) => `商品${y}円を売り上げ、代金は現金で受け取った。`),
    tx("消耗品費", "現金", k(3, 15), (y) => `事務用品${y}円を購入し、代金は現金で支払った。`),
    tx("備品", "未払金", k(50, 150), (y) => `備品${y}円を購入し、代金は月末に支払うこととした。`, "商品ではない物の後払いは未払金。買掛金は商品を仕入れたときだけ。"),
    tx("支払家賃", "普通預金", k(60, 120), (y) => `今月分の家賃${y}円を普通預金口座から支払った。`),
    {
      text: `従業員の給料${fmt(salary)}円から所得税の源泉徴収額${fmt(tax)}円を差し引き、残額を普通預金口座から支払った。`,
      trap: `給料は差し引く前の${fmt(salary)}円で費用にする。普通預金が減るのは手取りの${fmt(salary - tax)}円。差し引いた${fmt(tax)}円は、税務署に納めるまで預かるお金なので所得税預り金（負債）。3つの科目を数え漏らしやすい。`,
      e: entry(
        [["給料", salary]],
        [
          ["所得税預り金", tax],
          ["普通預金", salary - tax],
        ],
      ),
    },
  ];
  return shuffle(all, rand).slice(0, 8);
}

/** 前月末の合計試算表と当月の取引から、当月末の合計残高試算表を作る */
export function totalsTrialProblem(rand: Rand): FillProblem {
  const k = amt(rand, 10000);
  // 前月末までの帳簿：期首の残高と、前月までの取引のまとめ
  const opening = entry(
    [
      ["現金", k(30, 60)],
      ["当座預金", k(80, 150)],
      ["普通預金", k(80, 150)],
      ["売掛金", k(30, 60)],
      ["繰越商品", k(15, 30)],
      ["備品", k(40, 80)],
    ],
    [["買掛金", k(20, 40)]],
  );
  // 純資産は、繰越利益剰余金を決めた残りを資本金にする（資産は最低でも200万円以上あるので、資本金はプラスになる）
  const retained = k(10, 40);
  opening.credit.push(
    { account: "資本金", amount: sumAmounts(opening.debit) - sumAmounts(opening.credit) - retained },
    { account: "繰越利益剰余金", amount: retained },
  );
  const before = [
    opening,
    flow("仕入", "買掛金", k(40, 60)),
    flow("売掛金", "売上", k(60, 90)),
    flow("普通預金", "売掛金", k(30, 50)),
    flow("買掛金", "当座預金", k(20, 35)),
  ];
  const month = monthTransactions(rand);
  const after = [...before, ...month.map((m) => m.e)];

  // 金額はすべて空欄。配点は、当月に動いた側の合計と、動いた科目の残高だけ（配点の35を超えない）
  const moved = totalsOf(month.map((m) => m.e));
  const now = totalsOf(after);
  const balances = new Map(trialBalance(after).map((r) => [r.account, r]));
  const b = blanks();
  /** 本番と同じく全部の欄が入力欄。金額のない欄は、何も書かないのが正解 */
  const show = (x: number, scored: boolean, why: string, emptyWhy: string): FillCell => (x ? b.cell(scored, x, undefined, why) : b.empty(emptyWhy));
  const prev = totalsOf(before);
  const rows: FillCell[][] = inMasterOrder([...now.keys()]).map((a) => {
    const t = now.get(a)!;
    const m = moved.get(a);
    const p = prev.get(a) ?? { debit: 0, credit: 0 };
    const bal = balances.get(a);
    const both = t.debit > 0 && t.credit > 0;
    const totalWhy = (side: Side) =>
      withTrap(
        `前月末の${sideName(side)}合計${fmt(p[side])}円 ＋ 当月の取引で${a}が${sideName(side)}に出た${fmt(m?.[side] ?? 0)}円 = ${fmt(t[side])}円。`,
        both && `合計欄は、${sideName(side)}に書かれた金額の累計。反対側の金額は差し引かない（差し引くのは残高欄）。`,
      );
    const balWhy = withTrap(
      `借方合計${fmt(t.debit)}円と貸方合計${fmt(t.credit)}円の差額${fmt(Math.abs(t.debit - t.credit))}円を、大きいほう（${t.debit >= t.credit ? "借方" : "貸方"}）の残高欄に書く。`,
      both && "残高は合計の差額で、大きいほうの側の1か所にだけ書く。合計の数字を写さない。",
    );
    const totalEmpty = (side: Side) => `${a}は${sideName(side)}に一度も出てこないので、${sideName(side)}合計は空欄。`;
    const balEmpty =
      t.debit === t.credit
        ? "借方合計と貸方合計が同じなので、残高はない。どちらの残高欄にも何も書かない。"
        : `残高は差額を大きいほう（${t.debit > t.credit ? "借方" : "貸方"}）の1か所にだけ書く。こちらには何も書かない。`;
    return [
      show(bal?.debit ?? 0, !!m, balWhy, balEmpty),
      show(t.debit, !!m?.debit, totalWhy("debit"), totalEmpty("debit")),
      a,
      show(t.credit, !!m?.credit, totalWhy("credit"), totalEmpty("credit")),
      show(bal?.credit ?? 0, !!m, balWhy, balEmpty),
    ];
  });
  const total = [...now.values()].reduce((a, r) => a + r.debit, 0);
  const balanceTotal = trialBalanceTotals([...balances.values()]).debit;
  return {
    title: "第3問 合計残高試算表",
    short: "第3問",
    lesson: "advanced",
    itemsTitle: "当月の取引",
    lead: ["次の前月末の合計試算表と当月の取引にもとづいて、当月末の合計残高試算表の空欄を埋めなさい。"],
    given: [totalsTable("前月末の合計試算表", ["借方合計", "勘定科目", "貸方合計"], totalsOf(before))],
    items: month.map((m) => m.text),
    sheet: [
      {
        title: "合計残高試算表",
        head: ["借方残高", "借方合計", "勘定科目", "貸方合計", "貸方残高"],
        rows: [
          ...rows,
          [b.total(balanceTotal), b.total(total), "合計", b.total(total), b.total(balanceTotal)],
        ],
      },
    ],
    blanks: b.score(35),
    steps: month.map((m) => ({ text: m.text, answer: m.e, trap: m.trap })),
  };
}

// ───────── 第2問(1)（別形式） 売掛金元帳 ─────────

/** 得意先A商店の売掛金元帳（得意先元帳）に記入して締め切る */
export function receivableLedgerProblem(rand: Rand): FillProblem {
  const k = amt(rand, 1000);
  const open = { A: k(50, 120), B: k(30, 90) };
  const saleA = k(80, 160);
  const returnA = k(3, 10);
  const collectA = k(60, (open.A + saleA - returnA) / 1000 - 20);
  const saleB = k(50, 120);
  const collectB = k(20, open.B / 1000);
  const b = blanks();
  const memos = ["前月繰越", "売上", "返品", "入金", "次月繰越"];
  // 借方の合計（＝締め切りの合計）は、前月繰越と売上
  const debitTotal = open.A + saleA;
  const afterReturn = debitTotal - returnA;
  const closing = afterReturn - collectA;
  const rows: FillCell[][] = [
    ["4/1", "前月繰越", fmt(open.A), "", "借", fmt(open.A)],
    [
      "4/8",
      "売上",
      b.amount(saleA, undefined, `8日の掛け売上でA商店の売掛金が増えたので、借方に${fmt(saleA)}円。`),
      "",
      "借",
      b.amount(debitTotal, undefined, `前の残高${fmt(open.A)}円 ＋ 売上${fmt(saleA)}円 = ${fmt(debitTotal)}円。`),
    ],
    [
      "4/15",
      b.select("返品", memos, "15日は品違いの返品。A商店の売掛金が減るので貸方に書き、摘要は「返品」。"),
      "",
      b.amount(returnA, undefined, `返品された${fmt(returnA)}円。`),
      "借",
      b.amount(
        afterReturn,
        undefined,
        withTrap(`${fmt(debitTotal)}円 − 返品${fmt(returnA)}円 = ${fmt(afterReturn)}円。`, "12日の売上はB商店の取引なので、A商店の残高には足さない。"),
      ),
    ],
    [
      "4/25",
      b.select("入金", memos, "25日はA商店からの振り込み（売掛金の回収）。売掛金が減るので貸方に書き、摘要は「入金」。"),
      "",
      b.amount(collectA, undefined, `振り込まれた${fmt(collectA)}円。`),
      "借",
      b.amount(closing, undefined, `${fmt(afterReturn)}円 − 入金${fmt(collectA)}円 = ${fmt(closing)}円。`),
    ],
    [
      "4/30",
      "次月繰越",
      "",
      b.amount(
        closing,
        undefined,
        withTrap(
          `月末の残高${fmt(closing)}円を「次月繰越」として貸方に書く。これで借方と貸方の合計が${fmt(debitTotal)}円でそろう。`,
          "残高は借方にあるのに、次月繰越は貸方に書く。締め切りは、反対側に書いて左右の合計をそろえる記入だから。",
        ),
      ),
      "",
      "",
    ],
    ["", "", fmt(debitTotal), fmt(debitTotal), "", ""],
  ];
  return {
    title: "第2問(1) 売掛金元帳",
    short: "第2問(1)",
    lesson: "subbooks",
    itemsTitle: "4月の取引",
    lead: [
      `当社は、得意先ごとの売掛金を売掛金元帳（得意先元帳）で管理している。4月1日の売掛金の残高は、A商店${fmt(open.A)}円、B商店${fmt(open.B)}円であった。`,
      "次の4月の取引にもとづいて、A商店の売掛金元帳の空欄を埋めて締め切りなさい。摘要は「前月繰越・売上・返品・入金・次月繰越」から選ぶこと。",
    ],
    items: [
      `4月8日 A商店に商品${fmt(saleA)}円を掛けで売り上げた。`,
      `4月12日 B商店に商品${fmt(saleB)}円を掛けで売り上げた。`,
      `4月15日 8日にA商店に売り上げた商品のうち${fmt(returnA)}円が、品違いのため返品された。`,
      `4月22日 B商店から売掛金${fmt(collectB)}円が普通預金口座に振り込まれた。`,
      `4月25日 A商店から売掛金${fmt(collectA)}円が普通預金口座に振り込まれた。`,
    ],
    sheet: [{ title: "売掛金元帳（A商店）", head: ["日付", "摘要", "借方", "貸方", "借または貸", "残高"], rows }],
    blanks: b.score(10),
    steps: [
      { text: `4月8日 A商店に商品${fmt(saleA)}円を掛けで売り上げた。`, answer: flow("売掛金", "売上", saleA), note: "A商店の売掛金が増えたので、A商店の元帳の借方に「売上」と書く。" },
      {
        text: `4月12日 B商店に商品${fmt(saleB)}円を掛けで売り上げた。`,
        answer: flow("売掛金", "売上", saleB),
        note: "B商店の取引なので、A商店の元帳には書かない。",
        trap: "仕訳はするが、A商店の元帳には書かない。売掛金元帳は得意先ごとの帳簿で、総勘定元帳の売掛金にはA・B両方が入る。",
      },
      {
        text: `4月15日 8日にA商店に売り上げた商品のうち${fmt(returnA)}円が、品違いのため返品された。`,
        answer: flow("売上", "売掛金", returnA),
        note: "返品の分だけA商店の売掛金が減るので、貸方に「返品」と書く。",
        trap: "返品は売上の取り消し。仕訳は（借）売上／（貸）売掛金で、売掛金は減る（貸方）。借方に書かない。",
      },
      {
        text: `4月22日 B商店から売掛金${fmt(collectB)}円が普通預金口座に振り込まれた。`,
        answer: flow("普通預金", "売掛金", collectB),
        note: "B商店の取引なので、A商店の元帳には書かない。",
        trap: "A商店の元帳の問題なので、B商店の回収は残高の計算に入れない。",
      },
      {
        text: `4月25日 A商店から売掛金${fmt(collectA)}円が普通預金口座に振り込まれた。`,
        answer: flow("普通預金", "売掛金", collectA),
        note: `貸方に「入金」と書く。残高は ${fmt(debitTotal)} − ${fmt(returnA)} − ${fmt(collectA)} = ${fmt(closing)}円で、これを「次月繰越」として貸方に書いて締め切る。`,
        trap: `次月繰越は、残高（借方）と反対の貸方に書く。そうすると借方合計（前月繰越＋売上）と貸方合計（返品＋入金＋次月繰越）がどちらも${fmt(debitTotal)}円でそろう。`,
      },
    ],
  };
}

// ───────── 第2問(1) 小口現金出納帳 ─────────

const PETTY_KINDS = ["通信費", "旅費交通費", "消耗品費", "雑費"] as const;
const PETTY_ITEMS: Record<(typeof PETTY_KINDS)[number], string[]> = {
  通信費: ["郵便切手代", "はがき代"],
  旅費交通費: ["タクシー代", "電車賃", "バス回数券代"],
  消耗品費: ["コピー用紙代", "ボールペン代", "文房具代"],
  雑費: ["お茶菓子代", "新聞代"],
};

/** 定額資金前渡法（インプレスト・システム）の小口現金出納帳。週末に報告を受け、補給は週末（ただちに）か週明け */
export function pettyCashBookProblem(rand: Rand): FillProblem {
  const imprest = pick(rand, [30000, 40000, 50000]);
  // 4つの費目が少なくとも1回ずつ出るようにし、1つだけ2回目を足す
  const kinds = shuffle([...PETTY_KINDS, pick(rand, [...PETTY_KINDS])], rand);
  const pays = kinds
    .map((kind, i) => ({ kind, day: Math.min(1 + i, 5), what: pick(rand, PETTY_ITEMS[kind]), amount: 100 * ri(rand, 8, 50) }))
    .sort((a, b) => a.day - b.day);
  const total = sumAmounts(pays);
  const byKind = PETTY_KINDS.map((k) => sumAmounts(pays.filter((p) => p.kind === k)));
  const atWeekend = rand() < 0.5;
  const b = blanks();
  const empty = ["", "", "", ""];
  // 空欄の番号は作った順なので、使う場所で作る
  const carry = () => b.select("次週繰越", ["次週繰越", "前週繰越", "本日補給", "合計"], "週の終わりの残高は「次週繰越」として支払欄に書き、受入欄と支払欄の合計をそろえる。");
  const rows: FillCell[][] = [
    [fmt(imprest), "6/1", "前週繰越", "", ...empty],
    ...pays.map((p): FillCell[] => ["", `6/${p.day}`, p.what, fmt(p.amount), ...empty]),
    [
      "",
      "",
      "合計",
      b.amount(total, undefined, `今週の支払いの合計：${pays.map((p) => fmt(p.amount)).join(" + ")} = ${fmt(total)}円。`),
      ...byKind.map((amount, i) =>
        b.amount(
          amount,
          undefined,
          withTrap(
            `${PETTY_KINDS[i]}にあたる支払い（${pays
              .filter((p) => p.kind === PETTY_KINDS[i])
              .map((p) => p.what)
              .join("・")}）の合計で${fmt(amount)}円。`,
            i === 0 && "切手・はがきは通信費、タクシー・電車は旅費交通費、文房具・用紙は消耗品費、お茶菓子・新聞は雑費。内訳の合計は、支払欄の合計と一致する。",
          ),
        ),
      ),
    ],
  ];
  const kindText = PETTY_KINDS.map((k, i) => `${k} ${fmt(byKind[i])}`).join("・");
  if (atWeekend) {
    rows.push(
      [
        b.amount(total, undefined, withTrap(`使った分と同じ${fmt(total)}円を補給する（定額資金前渡法）。`, `補給額は定額の${fmt(imprest)}円ではなく、今週使った${fmt(total)}円。補給すると、手元はちょうど${fmt(imprest)}円に戻る。`)),
        "6/5",
        "本日補給",
        "",
        ...empty,
      ],
      ["", "〃", carry(), b.amount(imprest, undefined, `補給したので、残高は定額の${fmt(imprest)}円に戻っている。`), ...empty],
      [
        b.amount(imprest + total, undefined, `前週繰越${fmt(imprest)} ＋ 本日補給${fmt(total)} = ${fmt(imprest + total)}円。`),
        "",
        "",
        b.amount(total + imprest, undefined, `支払の合計${fmt(total)} ＋ 次週繰越${fmt(imprest)} = ${fmt(total + imprest)}円。受入欄の合計と一致する。`),
        ...empty,
      ],
    );
  } else {
    const left = imprest - total;
    rows.push(
      ["", "6/5", carry(), b.amount(left, undefined, withTrap(`補給は週明けなので、残高は定額${fmt(imprest)} − 支払${fmt(total)} = ${fmt(left)}円。`, `まだ補給していないので、次週繰越は定額の${fmt(imprest)}円ではない。`)), ...empty],
      [fmt(imprest), "", "", b.amount(imprest, undefined, `支払の合計${fmt(total)} ＋ 次週繰越${fmt(left)} = ${fmt(imprest)}円。受入欄の合計（前週繰越）と一致する。`), ...empty],
      [b.amount(left, undefined, "先週の次週繰越が、今週の前週繰越になる。"), "6/8", "前週繰越", "", ...empty],
      [b.amount(total, undefined, withTrap(`週明けに、先週使った分と同じ${fmt(total)}円を補給する。`, `補給額は定額の${fmt(imprest)}円ではなく、先週使った${fmt(total)}円。補給すると${fmt(left)} ＋ ${fmt(total)} = ${fmt(imprest)}円に戻る。`)), "〃", "本日補給", "", ...empty],
    );
  }
  const report = entry(
    PETTY_KINDS.map((k, i): [AccountName, number] => [k, byKind[i]]),
    [["小口現金", total]],
  );
  return {
    title: "第2問(1) 小口現金出納帳",
    short: "第2問(1)",
    lesson: "subbooks",
    lead: [
      `当社は定額資金前渡法（インプレスト・システム）を採用しており、小口現金係に毎週月曜日の時点で${fmt(imprest)}円を渡している。小口現金係は、週末に1週間の支払いを報告している。`,
      atWeekend ? "補給は、週末（金曜日）の報告を受けて、ただちに小切手を振り出して行っている。" : "補給は、報告を受けた翌週の月曜日（6月8日）に、小切手を振り出して行っている。",
      "次の小口現金出納帳の空欄を埋めなさい。内訳欄は「合計」の行だけ記入すればよい。",
    ],
    sheet: [{ title: "小口現金出納帳", head: ["受入", "日付", "摘要", "支払", ...PETTY_KINDS], rows }],
    blanks: b.score(10),
    steps: [
      {
        text: "6月5日（金）：小口現金係から、1週間の支払いの報告を受けた。",
        answer: report,
        note: `費目ごとに集めて計上し、使った合計${fmt(total)}円だけ小口現金を減らす（${kindText}）。`,
        trap: "報告を受けた時点で費用を計上する。小口現金係が払ったときではない。費目の振り分けが、出納帳の内訳欄の合計になる。",
      },
      {
        text: atWeekend ? "6月5日（金）：報告を受け、ただちに小切手を振り出して補給した。" : "6月8日（月）：先週の報告にもとづき、小切手を振り出して補給した。",
        answer: flow("小口現金", "当座預金", total),
        note: `使った分と同じ${fmt(total)}円を補給する。`,
        trap: `補給額は定額${fmt(imprest)}円ではなく使った${fmt(total)}円。小切手を振り出したので、減るのは当座預金。`,
      },
    ],
  };
}
