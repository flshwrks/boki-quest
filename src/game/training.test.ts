import { describe, expect, it } from "vitest";
import { parseAmount } from "@/engine/format";
import { EXAM_BANK, difficultyOf, unusedTraps } from "@/content/examBank";
import { CONFUSABLE, accountChoices } from "@/content/examChoices";
import { isAccountName } from "@/engine/accounts";
import { LESSONS } from "@/content/lessons";
import { SUB_BOOKS, allowanceLedgerProblem, assetLedgerProblem, closingProblem, ledgerProblem, subBookProblem, taxLedgerProblem } from "@/content/mockExam";
import { newGame, practiceFromHistory, turnLessonPage } from "./logic";
import { seededRand } from "./random";
import {
  DRILL_SIZE,
  MOCK_QUESTIONS,
  mockQuestions,
  afterLesson,
  startPrepLesson,
  checkDrill,
  fillCorrect,
  finishMock,
  gradeMock,
  masteryOf,
  mockScore,
  nextDrill,
  setMockAnswer,
  setMockFill,
  startDrill,
  startMock,
  beginMock,
  pauseMock,
  resumeMock,
  suspendMock,
  discardPausedMock,
  mockLeft,
  setDrillLevel,
  canPartDrill,
  mockFullParts,
  problemScore,
  PART_DRILLS,
} from "./training";
import type { FillCell, FillProblem, FillTable, GameState } from "./types";

/** 空欄に正解を入れた表の、金額の列を数値で読む */
function amountsOf(p: FillProblem, table: FillTable, col: number): number[] {
  return table.rows.map((r) => {
    const c: FillCell = r[col];
    if (typeof c === "string") return parseAmount(c);
    const a = p.blanks[c.blank].answer;
    return typeof a === "number" ? a : 0;
  });
}

const points = (p: FillProblem) => p.blanks.reduce((a, b) => a + b.points, 0);

/** 列の合計（最後の行）が、上の行の合計と一致するか */
function checkColumn(p: FillProblem, table: FillTable, col: number, signed?: (row: FillCell[]) => number) {
  const xs = amountsOf(p, table, col);
  const total = xs.at(-1)!;
  const body = table.rows.slice(0, -1).reduce((a, r, i) => a + xs[i] * (signed ? signed(r) : 1), 0);
  expect(body, `${p.title} ${table.title} の${col}列目`).toBe(total);
}

describe("模擬試験の問題", () => {
  it("勘定記入：左右の合計が一致し、配点は10点", () => {
    for (const make of [ledgerProblem, taxLedgerProblem, assetLedgerProblem, allowanceLedgerProblem])
      for (let seed = 1; seed <= 40; seed++) {
        const p = make(seededRand(seed));
        expect(points(p)).toBe(10);
        for (const t of p.sheet) {
          checkColumn(p, t, 2);
          checkColumn(p, t, 5);
        }
        for (const b of p.blanks) if (b.kind === "amount") expect(Number.isInteger(b.answer) && (b.answer as number) > 0).toBe(true);
      }
  });

  it("補助簿：答えは選択肢の中から選べ、配点は10点", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const p = subBookProblem(seededRand(seed));
      expect(points(p)).toBe(10);
      for (const b of p.blanks) for (const a of b.answer as string[]) expect(SUB_BOOKS).toContain(a);
    }
  });

  it("財務諸表：試算表と貸借対照表の左右が一致し、税金は税引前利益の30％（損失の年は税金なし）、配点は35点", () => {
    let losses = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const p = closingProblem(seededRand(seed));
      expect(points(p)).toBe(35);
      const [tb] = p.given!;
      checkColumn(p, tb, 0);
      checkColumn(p, tb, 2);
      const [pl, bs] = p.sheet;
      checkColumn(p, pl, 1);
      checkColumn(p, pl, 3);
      // 資産の側は2列：外側の列（2列目）の合計が資産合計。内側の列は「元の金額 − 控除額 ＝ 外側の金額」
      checkColumn(p, bs, 2);
      checkColumn(p, bs, 4);
      const inner = amountsOf(p, bs, 1);
      const outer = amountsOf(p, bs, 2);
      let gross = 0;
      bs.rows.slice(0, -1).forEach((r, i) => {
        if (!inner[i]) return;
        if (outer[i]) {
          expect(gross - inner[i], `${String(r[0])}`).toBe(outer[i]);
          gross = 0;
        } else gross = inner[i];
      });
      // 税金と当期純利益（当期純利益は費用の側、当期純損失は収益の側。科目名は選ぶ欄）
      const plCells = pl.rows.slice(0, -1);
      const name = (c: FillCell) => (typeof c === "string" ? c : String(p.blanks[c.blank].answer));
      const find = (label: string, col: number) => {
        const i = plCells.findIndex((r) => name(r[col]) === label);
        return i < 0 ? 0 : amountsOf(p, pl, col + 1)[i];
      };
      const tax = find("法人税、住民税及び事業税", 0);
      const net = find("当期純利益", 0);
      const loss = find("当期純損失", 2);
      if (loss > 0) {
        losses++;
        expect(tax + net).toBe(0);
      } else {
        expect(tax).toBe(((tax + net) * 30) / 100);
        expect(net).toBeGreaterThan(0);
      }
      for (const b of p.blanks.filter((x) => x.kind === "amount")) expect(Number.isInteger(b.answer) && (b.answer as number) > 0, JSON.stringify(b)).toBe(true);
      expect(p.blanks.length).toBeGreaterThanOrEqual(10);
    }
    // 4回に1回ほどは損失の年
    expect(losses).toBeGreaterThan(20);
    expect(losses).toBeLessThan(90);
  });

  it("空欄の採点：金額はカンマがあってもよく、補助簿は過不足なく選んだときだけ正解", () => {
    expect(fillCorrect({ kind: "amount", answer: 12000, points: 2 }, "12,000")).toBe(true);
    expect(fillCorrect({ kind: "amount", answer: 12000, points: 2 }, "")).toBe(false);
    expect(fillCorrect({ kind: "select", answer: "損益", points: 2, options: [] }, "損益")).toBe(true);
    const multi = {
      kind: "multi" as const,
      answer: ["仕入帳", "商品有高帳"],
      points: 2,
    };
    expect(fillCorrect(multi, ["商品有高帳", "仕入帳"])).toBe(true);
    expect(fillCorrect(multi, ["仕入帳"])).toBe(false);
    expect(fillCorrect(multi, ["仕入帳", "商品有高帳", "売上帳"])).toBe(false);
  });
});

/** すべての講義を受けた状態で、試験対策の画面を開いておく */
function trainingState(): GameState {
  const s = newGame("テスト商店", seededRand(1));
  return {
    ...s,
    level: 5,
    lessonsDone: LESSONS.map((l) => l.id),
    phase: { kind: "training" },
  };
}

describe("苦手ドリル", () => {
  it("間違えた問題が出て、正解すると克服済みになり、終わったら試験対策に戻る", () => {
    const missed = EXAM_BANK.find((q) => q.lesson === "notes")!;
    let s: GameState = {
      ...trainingState(),
      mistakes: [{ day: 1, templateId: "exam:notes", exam: missed.text }],
    };
    s = startDrill(s, null, seededRand(2));
    if (s.phase.kind !== "drill") throw new Error("ドリルが始まらない");
    expect(s.phase.drill.questions.length).toBe(DRILL_SIZE);
    expect(s.phase.drill.questions.map((q) => q.text)).toContain(missed.text);
    for (let i = 0; i < DRILL_SIZE; i++) {
      if (s.phase.kind !== "drill") throw new Error("ドリルが途中で終わった");
      s = checkDrill(s, s.phase.drill.questions[i].answer);
      s = nextDrill(s);
    }
    expect(s.mistakes[0].resolved).toBe(true);
    expect(s.practice.length).toBe(DRILL_SIZE);
    s = nextDrill(s);
    expect(s.phase.kind).toBe("training");
  });

  it("おまかせは、模試と同じ本番レベルの問題だけが出る（ミスがなくても）", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = startDrill(trainingState(), null, seededRand(seed));
      if (s.phase.kind !== "drill") throw new Error("ドリルが始まらない");
      expect(s.phase.drill.questions).toHaveLength(DRILL_SIZE);
      expect(s.phase.drill.questions.some((q) => q.basic)).toBe(false);
    }
  });

  it("難しさの設定：難しめは★3・★4だけ、本番どおりは★4を多めに、基礎からは基本の問題も出る", () => {
    const drill = (level: "basic" | "exam" | "hard", seed: number) => {
      const s = startDrill(setDrillLevel(trainingState(), level), null, seededRand(seed));
      if (s.phase.kind !== "drill") throw new Error("ドリルが始まらない");
      return s.phase.drill.questions.map(difficultyOf);
    };
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const hard = seeds.flatMap((x) => drill("hard", x));
    const exam = seeds.flatMap((x) => drill("exam", x));
    const basic = seeds.flatMap((x) => drill("basic", x));
    expect(Math.min(...hard)).toBeGreaterThanOrEqual(3);
    expect(Math.min(...exam)).toBeGreaterThanOrEqual(2);
    // 本番どおり：市販の模試と同じく、3行以上の仕訳（★3・★4）が半分を超える
    expect(exam.filter((d) => d >= 3).length / exam.length).toBeGreaterThan(0.5);
    expect(basic).toContain(1);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(hard)).toBeGreaterThan(avg(exam));
    expect(avg(exam)).toBeGreaterThan(avg(basic));
  });

  it("問題集の難易度：本番レベル（★3・★4）の問題が十分にあり、模試でも半分以上を占める", () => {
    const count = (d: number) => EXAM_BANK.filter((q) => difficultyOf(q) === d).length;
    expect(count(3) + count(4)).toBeGreaterThanOrEqual(60);
    const mocks = [1, 2, 3, 4, 5].flatMap((seed) => mockQuestions(trainingState(), seededRand(seed)).map(difficultyOf));
    expect(mocks.filter((d) => d >= 3).length / mocks.length).toBeGreaterThan(0.5);
  });

  it("論点を選ぶと、その論点の問題だけが出る", () => {
    const s = startDrill(trainingState(), "credit", seededRand(3));
    if (s.phase.kind !== "drill") throw new Error("ドリルが始まらない");
    expect(s.phase.drill.questions.every((q) => q.lesson === "credit")).toBe(true);
  });
});

describe("第2問・第3問の特訓", () => {
  it("その大問だけを時間制限つきで出し、満点は第2問20点・第3問35点。結果は模試の成績ではなく形式ごとの成績に入る", () => {
    for (const [part, n] of [["第2問", 2], ["第3問", 1]] as const) {
      const { points: full, minutes } = PART_DRILLS[part];
      expect(full).toBe(part === "第2問" ? 20 : 35);
      for (let seed = 1; seed <= 20; seed++) {
        let s = startMock(trainingState(), seededRand(seed), part);
        if (s.phase.kind !== "mock") throw new Error("特訓が始まらない");
        const m = s.phase.mock;
        expect(m.part).toBe(part);
        expect(m.questions).toEqual([]);
        expect(m.problems.length).toBe(n);
        expect(m.minutes).toBe(minutes);
        expect(mockFullParts(m)).toEqual([full]);
        m.problems.forEach((p, i) => p.blanks.forEach((b, j) => (s = setMockFill(s, i, j, typeof b.answer === "number" ? String(b.answer) : b.answer))));
        s = gradeMock(beginMock(s, 0));
        if (s.phase.kind !== "mock") throw new Error("採点できない");
        expect(mockScore(s.phase.mock)).toBe(full);
        expect(s.mocks).toEqual([]);
        expect(s.practiceLog.map((r) => [r.format, r.score, r.guided])).toEqual(m.problems.map((p) => [p.format, problemScore(p), false]));
      }
    }
  });

  it("講義を受けた形式だけから出し、まだ出せる形式がない大問は始められない", () => {
    const fresh = { ...trainingState(), lessonsDone: [] };
    expect(canPartDrill(fresh, "第3問")).toBe(false);
    expect(startMock(fresh, seededRand(1), "第3問").phase.kind).toBe("training");
  });

  it("一時停止して置いてある回があると、別の種類は始めず、同じ種類なら続きから", () => {
    const s = suspendMock(beginMock(startMock(trainingState(), seededRand(2), "第3問"), 0), 60000);
    expect(s.pausedMock?.part).toBe("第3問");
    expect(startMock(s, seededRand(3))).toBe(s);
    expect(startMock(s, seededRand(3), "第2問")).toBe(s);
    expect(startMock(s, seededRand(3), "第3問").phase).toMatchObject({ kind: "mock", mock: { part: "第3問" } });
  });
});

describe("模擬試験", () => {
  it("一時停止するとタイマーが止まり、試験対策に戻っても答えと残り時間を残したまま続きから解ける", () => {
    const MIN = 60000;
    let s = beginMock(startMock(trainingState(), seededRand(4)), 0);
    if (s.phase.kind !== "mock") throw new Error("模試が始まらない");
    const q = s.phase.mock.questions[0];
    s = setMockAnswer(s, 0, q.answer);
    // 10分たって一時停止 → 止めている間は減らない
    s = pauseMock(s, 10 * MIN);
    if (s.phase.kind !== "mock") throw new Error("模試が終わった");
    expect(s.phase.mock.paused).toBe(true);
    expect(mockLeft(s.phase.mock, 999 * MIN)).toBe(50 * MIN);
    // 試験対策に戻って、あとで続きから（答えは残っている）
    s = suspendMock(s, 30 * MIN);
    expect(s.phase.kind).toBe("training");
    expect(mockLeft(s.pausedMock!, 0)).toBe(50 * MIN);
    s = startMock(s, seededRand(5));
    if (s.phase.kind !== "mock") throw new Error("続きから始まらない");
    expect(s.pausedMock).toBeNull();
    expect(s.phase.mock.answers[0]).toEqual(q.answer);
    // 再開してから5分で、残り45分
    s = resumeMock(s, 100 * MIN);
    if (s.phase.kind !== "mock") throw new Error("再開できない");
    expect(mockLeft(s.phase.mock, 105 * MIN)).toBe(45 * MIN);
    // 置いてある回は捨てることもできる
    const dropped = discardPausedMock(suspendMock(s, 106 * MIN));
    expect(dropped.pausedMock).toBeNull();
    expect(startMock(dropped, seededRand(6)).phase).toMatchObject({ kind: "mock", mock: { startedAt: null } });
  });

  it("すべて正解すれば100点（第1問45点・第2問20点・第3問35点）で、成績が残る", () => {
    let s = startMock(trainingState(), seededRand(4));
    if (s.phase.kind !== "mock") throw new Error("模試が始まらない");
    const m = s.phase.mock;
    expect(m.questions.length).toBe(15);
    m.questions.forEach((q, i) => (s = setMockAnswer(s, i, q.answer)));
    m.problems.forEach((p, i) =>
      p.blanks.forEach((b, j) => {
        const a = b.answer;
        s = setMockFill(s, i, j, typeof a === "number" ? a.toLocaleString("ja-JP") : a);
      }),
    );
    s = gradeMock(s);
    if (s.phase.kind !== "mock") throw new Error("採点で模試が終わった");
    expect(mockScore(s.phase.mock)).toBe(100);
    expect(s.mocks).toEqual([{ day: s.day, score: 100, parts: [45, 20, 35] }]);
    expect(finishMock(s).phase.kind).toBe("training");
  });

  it("講義が残っていると受けられない", () => {
    const s = { ...trainingState(), lessonsDone: [] };
    expect(startMock(s, seededRand(5)).phase.kind).toBe("training");
  });
});

describe("試験対策の講義", () => {
  it("試験対策の画面から受けた講義は、終わると試験対策の画面に戻る", () => {
    let s = startPrepLesson({ ...trainingState(), lessonsDone: [] }, "subbooks");
    while (s.phase.kind === "lesson") s = turnLessonPage(s, 1);
    expect(s.lessonsDone).toContain("subbooks");
    expect(afterLesson(s, seededRand(6)).phase.kind).toBe("training");
  });
});

describe("習熟度", () => {
  it("直近10回の正答率で星がつく", () => {
    const s = trainingState();
    const rec = (ok: boolean) => ({ day: 1, lesson: "credit" as const, ok });
    const m = masteryOf({
      ...s,
      practice: [...Array(10).fill(rec(false)), ...Array(10).fill(rec(true))],
    });
    expect(m.get("credit")).toEqual({ tries: 10, correct: 10, stars: 3 });
    expect(masteryOf({ ...s, practice: [rec(true), rec(false)] }).get("credit")?.stars).toBe(1);
  });

  it("古いセーブでは、記帳と苦手の記録から正誤を作り直す", () => {
    const s = trainingState();
    const old: GameState = {
      ...s,
      journal: [
        {
          day: 2,
          templateId: "customer",
          exam: "",
          entry: { debit: [], credit: [] },
        },
        {
          day: 3,
          templateId: "customer",
          exam: "",
          entry: { debit: [], credit: [] },
        },
      ],
      mistakes: [
        { day: 3, templateId: "customer", exam: "" },
        { day: 4, templateId: "exam:notes", exam: "" },
      ],
    };
    expect(practiceFromHistory(old)).toEqual([
      { day: 2, lesson: "trade", ok: true },
      { day: 3, lesson: "trade", ok: false },
      { day: 4, lesson: "notes", ok: false },
    ]);
  });
});

describe("第1問の問題集（本番レベル）", () => {
  it("つまずきやすい点の書き出しは、すべてどれかの問題に当たる", () => {
    expect(unusedTraps()).toEqual([]);
  });

  it("本番レベルの問題（基本の問題以外）には、すべてつまずきやすい点がある", () => {
    for (const q of EXAM_BANK.filter((x) => !x.basic)) expect(q.trap, q.text).toBeTruthy();
  });

  it("模擬試験の第1問は、基本の問題を出さず、論点がなるべく重ならない", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const qs = mockQuestions(trainingState(), seededRand(seed));
      expect(qs).toHaveLength(MOCK_QUESTIONS);
      expect(qs.some((q) => q.basic)).toBe(false);
      expect(new Set(qs.map((q) => q.lesson)).size).toBe(MOCK_QUESTIONS);
    }
  });

  it("勘定科目の選択肢は、正解の科目をすべて含み、まちがえやすい科目を混ぜて6つ以上", () => {
    for (const g of CONFUSABLE) for (const a of g) expect(isAccountName(a), a).toBe(true);
    for (const q of EXAM_BANK) {
      const choices = accountChoices(q);
      for (const l of [...q.answer.debit, ...q.answer.credit]) expect(choices, q.text).toContain(l.account);
      expect(new Set(choices).size, q.text).toBe(choices.length);
      expect(choices.length, q.text).toBeGreaterThanOrEqual(6);
      expect(accountChoices(q), "開き直しても同じ").toEqual(choices);
    }
  });
});

