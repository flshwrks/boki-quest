import { describe, expect, it } from "vitest";
import { entry } from "@/engine/journal";
import { EXAM_BANK } from "@/content/examBank";
import { LESSONS } from "@/content/lessons";
import { closingProblem } from "@/content/mockExam";
import { newGame } from "./logic";
import { fillNotes, journalNotes, mockReportText, notesText } from "./notes";
import { seededRand } from "./random";
import {
  answerValue,
  blankLabel,
  blankOrder,
  checkDrill,
  checkGuide,
  closeNotes,
  gradeMock,
  gradePractice,
  nextPracticeStep,
  isEmptyBlank,
  openNotes,
  recordFills,
  setMockAnswer,
  setMockFill,
  setNoteMemo,
  startDrill,
  startMock,
  startPractice,
} from "./training";
import type { GameState } from "./types";

const ready = (): GameState => ({ ...newGame("テスト商店", seededRand(1)), level: 5, lessonsDone: LESSONS.map((l) => l.id), phase: { kind: "training" } });
const wrongEntry = entry([["現金", 1]], [["売上", 1]]);

/** 模試を、第1問の1問目と、各大問の最初の空欄だけ間違えて採点する */
function gradedMock(seed: number) {
  let s = startMock(ready(), seededRand(seed));
  if (s.phase.kind !== "mock") throw new Error("模試が始まらない");
  const m = s.phase.mock;
  m.questions.forEach((q, i) => (s = setMockAnswer(s, i, i === 0 ? wrongEntry : q.answer)));
  // 各大問で、書くべき欄（何も書かない欄ではない）の最初の1つだけを空けて間違える
  m.problems.forEach((p, i) => {
    const miss = p.blanks.findIndex((b) => !isEmptyBlank(b));
    p.blanks.forEach((b, j) => (s = setMockFill(s, i, j, j === miss ? null : answerValue(b))));
  });
  return { s: gradeMock(s), m };
}

describe("振り返りノート", () => {
  it("模試で間違えた仕訳は、自分の答えとポイントつきで論点ごとにまとまる", () => {
    const { s, m } = gradedMock(4);
    const groups = journalNotes(s);
    const note = groups.flatMap((g) => g.items).find((n) => n.text === m.questions[0].text)!;
    expect(note.given).toEqual(wrongEntry);
    expect(note.answer).toEqual(m.questions[0].answer);
    expect(note.point).toBe(m.questions[0].trap);
    expect(note.resolved).toBe(false);
    expect(groups[0].open).toBeGreaterThan(0);
  });

  it("第2問・第3問で間違えた空欄は、場所・正解・求め方つきで形式ごとに記録される", () => {
    const { s, m } = gradedMock(4);
    expect(s.fillMistakes).toHaveLength(m.problems.length);
    const groups = fillNotes(s);
    expect(groups.map((g) => g.id).sort()).toEqual([...new Set(m.problems.map((p) => `format:${p.format}`))].sort());
    for (const n of groups.flatMap((g) => g.items)) {
      expect(n.label).not.toBe("");
      expect(n.answer).not.toBe("");
      expect(n.given).toBe("");
      expect(n.why).not.toBe("");
    }
  });

  it("あとでドリルで正解すると克服、間違えると回数が増える", () => {
    const q = EXAM_BANK.find((x) => x.lesson === "notes" && !x.basic)!;
    let s: GameState = { ...ready(), mistakes: [{ day: 1, templateId: "exam:notes", exam: q.text }] };
    s = startDrill(s, "notes", seededRand(2));
    if (s.phase.kind !== "drill") throw new Error("ドリルが始まらない");
    const i = s.phase.drill.questions.findIndex((x) => x.text === q.text);
    s = { ...s, phase: { kind: "drill", drill: { ...s.phase.drill, index: i } } };
    const missed = checkDrill(s, wrongEntry);
    expect(journalNotes(missed)[0].items.find((n) => n.text === q.text)!.misses).toBe(2);
    const solved = checkDrill(s, q.answer);
    expect(journalNotes(solved)[0].items.find((n) => n.text === q.text)!.resolved).toBe(true);
  });

  it("問題演習（ガイドつき）で間違えた欄は、正解で上書きされる前の自分の答えが残る", () => {
    const rand = seededRand(9);
    let s = startPractice(ready(), "statements", rand);
    s = nextPracticeStep(s, true);
    if (s.phase.kind !== "practice") throw new Error("始まらない");
    const p = s.phase.practice;
    const order = blankOrder(p.problem);
    s = checkGuide(s, "1");
    for (const i of order.slice(1)) s = checkGuide(s, answerValue(p.problem.blanks[i]));
    s = gradePractice(s);
    expect(s.fillMistakes).toHaveLength(1);
    expect(s.fillMistakes[0]).toMatchObject({ format: "statements", given: "1" });
  });

  it("同じ場所の空欄に次の回で正解すると克服になる（数字が変わっても同じ場所とみなす）", () => {
    // 数字のちがう2つの財務諸表の問題。「当期純利益」の欄は、どちらも同じ場所
    const a = { ...closingProblem(seededRand(1)), format: "statements" };
    const b = { ...closingProblem(seededRand(2)), format: "statements" };
    const net = (p: typeof a) => p.blanks.findIndex((_, i) => blankLabel(p, i).includes("当期純利益"));
    const missed = recordFills(ready(), a, a.blanks.map((_, i) => i !== net(a)), a.blanks.map(() => null));
    expect(missed.fillMistakes).toHaveLength(1);
    // もう一度、別の数字の問題で同じ場所を間違えると、1件のまま回数が増える
    const twice = recordFills(missed, b, b.blanks.map((_, i) => i !== net(b)), b.blanks.map(() => null));
    expect(twice.fillMistakes).toMatchObject([{ misses: 2 }]);
    const solved = recordFills(missed, b, b.blanks.map(() => true), b.blanks.map(() => null));
    expect(solved.fillMistakes[0].resolved).toBe(true);
    expect(fillNotes(solved)[0].open).toBe(0);
  });

  it("メモとコピー用の文：未克服だけ・すべて、模試1回分の結果", () => {
    const { s: graded, m } = gradedMock(4);
    let s = openNotes({ ...graded, phase: { kind: "training" } });
    expect(s.phase.kind).toBe("notes");
    s = setNoteMemo(s, `lesson:${m.questions[0].lesson}`, "自分の言葉のメモ");
    const text = notesText(s);
    expect(text).toContain(m.questions[0].text);
    expect(text).toContain("自分の言葉のメモ");
    expect(text).toContain("自分の答え：（借）現金 1 ／（貸）売上 1");
    expect(setNoteMemo(s, `lesson:${m.questions[0].lesson}`, " ").noteMemos).toEqual({});
    expect(closeNotes(s).phase.kind).toBe("training");
    if (graded.phase.kind !== "mock") throw new Error("採点できていない");
    const report = mockReportText(graded.phase.mock);
    expect(report).toContain(`- 合計：${graded.mocks.at(-1)!.score}点`);
    expect(report).toContain(m.questions[0].text);
    expect(report).toContain("（空欄）");
  });
});
