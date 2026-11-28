// 振り返りノート：間違えた問題を論点・出題形式ごとにまとめ、ポイントを見返す。コピーして Claude に貼れる文も作る

import { type Entry, entryText } from "@/engine/journal";
import { FORMAT_BY_ID } from "@/content/examFormats";
import { LESSON_BY_ID } from "@/content/lessons";
import { dateLabel } from "@/content/world";
import { lessonOfTemplate, masteryOf } from "./logic";
import { blankAnswerText, blankLabel, fillText, isEmptyBlank, mistakeQuestion, mockFullParts, mockPartLabels, mockParts, mockScore, mockTitle } from "./training";
import type { FillMistake, GameState, LessonId, Mistake, MockSession, Voucher } from "./types";

/** 第1問（仕訳）の間違い。同じ問題文の間違いを1つにまとめる */
export interface JournalNote {
  text: string;
  answer?: Entry;
  /** いちばん最近の自分の答え */
  given?: Entry;
  /** つまずきやすい点（問題集の問題にだけある） */
  point?: string;
  /** 証ひょうつきの問題の書類 */
  doc?: Voucher;
  misses: number;
  lastDay: number;
  resolved: boolean;
}

/** 第2問・第3問の空欄の間違い（記録のときに同じ場所の間違いを1件にまとめてある） */
export type FillNote = FillMistake & { resolved: boolean };

export interface NoteGroup<T> {
  /** 自分のメモのキー（"lesson:論点" / "format:形式"） */
  id: string;
  /** 解き直しの行き先（論点か出題形式） */
  target: string;
  title: string;
  /** この論点・形式の要点（講義の要点、形式のよくある間違い） */
  summary: string[];
  items: T[];
  /** まだ克服していない件数 */
  open: number;
}

function groupBy<T, K>(xs: T[], keyOf: (x: T) => K | undefined): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const x of xs) {
    const k = keyOf(x);
    if (k === undefined) continue;
    const list = out.get(k);
    if (list) list.push(x);
    else out.set(k, [x]);
  }
  return out;
}

const lastOf = (n: JournalNote | FillNote) => ("lastDay" in n ? n.lastDay : n.day);

/** まだ克服していないものを先に、間違えた回数の多い順、最近の順 */
const byPriority = (a: JournalNote | FillNote, b: JournalNote | FillNote) =>
  Number(a.resolved) - Number(b.resolved) || b.misses - a.misses || lastOf(b) - lastOf(a);

function toGroup<T extends JournalNote | FillNote>(kind: "lesson" | "format", target: string, title: string, summary: string[], items: T[]): NoteGroup<T> {
  const sorted = [...items].sort(byPriority);
  return { id: `${kind}:${target}`, target, title, summary, items: sorted, open: sorted.filter((x) => !x.resolved).length };
}

const groupOrder = <T extends JournalNote | FillNote>(a: NoteGroup<T>, b: NoteGroup<T>) =>
  b.open - a.open || b.items.reduce((s, x) => s + x.misses, 0) - a.items.reduce((s, x) => s + x.misses, 0);

/** 第1問（仕訳）の間違いを、論点ごとにまとめる。同じ問題を何度か間違えたら1つにまとめて回数を数える */
export function journalNotes(state: GameState): NoteGroup<JournalNote>[] {
  const notes = [...groupBy(state.mistakes, (m) => m.exam).values()].flatMap((all) => {
    const latest = all.at(-1)!;
    const q = mistakeQuestion(state, latest);
    const lesson = q?.lesson ?? lessonOfTemplate(latest.templateId);
    if (!lesson) return [];
    const note: JournalNote = {
      text: latest.exam,
      answer: q?.answer,
      given: all.findLast((m: Mistake) => m.given)?.given,
      point: q?.trap,
      doc: q?.doc,
      misses: all.length,
      lastDay: Math.max(...all.map((m) => m.day)),
      resolved: all.every((m) => m.resolved),
    };
    return [{ lesson, note }];
  });
  return [...groupBy(notes, (x) => x.lesson).entries()]
    .map(([lesson, xs]: [LessonId, typeof notes]) => {
      const l = LESSON_BY_ID[lesson];
      return toGroup("lesson", lesson, l.title, l.summary, xs.map((x) => x.note));
    })
    .sort(groupOrder);
}

/** 第2問・第3問の空欄の間違いを、出題形式ごとにまとめる */
export function fillNotes(state: GameState): NoteGroup<FillNote>[] {
  return [...groupBy(state.fillMistakes, (m) => m.format).entries()]
    .map(([format, ms]) => {
      const f = FORMAT_BY_ID.get(format);
      const items = ms.map((m) => ({ ...m, resolved: !!m.resolved }));
      return toGroup("format", format, f ? `${f.part} ${f.title}` : format, f?.traps ?? [], items);
    })
    .sort(groupOrder);
}

/** 求め方の文の「⚠ 」（つまずきやすい点）を、文として読める形にする */
const plainWhy = (why: string) => why.replaceAll("⚠ ", "【つまずきやすい点】");

/** ノートの1つの大問ぶん（見出し・メモ・各項目・回数） */
function section<T extends JournalNote | FillNote>(state: GameState, title: string, groups: NoteGroup<T>[], all: boolean, lines: (n: T) => string[]): string[] {
  const shown = groups.filter((g) => all || g.open > 0);
  const out = [`## ${title}${all ? "" : "（まだ克服していないもの）"}`];
  if (shown.length === 0) out.push("- なし");
  for (const g of shown) {
    out.push(`### ${g.title}`);
    if (state.noteMemos[g.id]) out.push(`- 自分のメモ：${state.noteMemos[g.id]}`);
    for (const n of g.items.filter((x) => all || !x.resolved))
      out.push(...lines(n), `  - 間違えた回数：${n.misses}回（最後：${dateLabel(lastOf(n))}）${n.resolved ? "・克服済み" : ""}`);
  }
  return [...out, ""];
}

/** ノートをテキストにする（Claude に貼ったり、メモ帳に残したりする用）。all なら克服済みも含める */
export function notesText(state: GameState, all = false): string {
  const out: string[] = [`# ボキクエ 振り返りノート（${dateLabel(state.day)}時点）`, ""];
  if (state.mocks.length > 0) {
    out.push("## 模擬試験の成績（新しい順・最大5回）");
    for (const m of state.mocks.slice(-5).reverse())
      out.push(`- ${dateLabel(m.day)}：${m.score}点（第1問 ${m.parts[0]}/45・第2問 ${m.parts[1]}/20・第3問 ${m.parts[2]}/35）`);
    out.push("");
  }
  const weak = [...masteryOf(state).entries()].filter(([, m]) => m.stars === 1).sort((a, b) => a[1].correct / a[1].tries - b[1].correct / b[1].tries);
  if (weak.length > 0) {
    out.push("## 正答率の低い論点（直近10回で7割未満）");
    for (const [id, m] of weak) out.push(`- ${LESSON_BY_ID[id].title}：${m.correct}/${m.tries}問正解`);
    out.push("");
  }
  out.push(
    ...section(state, "第1問（仕訳）の間違い", journalNotes(state), all, (n) => [
      `- 問題：${n.text}`,
      ...(n.answer ? [`  - 正解：${entryText(n.answer)}`] : []),
      ...(n.given ? [`  - 自分の答え：${entryText(n.given)}`] : []),
      ...(n.point ? [`  - ポイント：${n.point}`] : []),
    ]),
    ...section(state, "第2問・第3問の間違い", fillNotes(state), all, (n) => [
      `- 場所：${n.label}${n.context ? `（${n.context}）` : ""}`,
      `  - 正解：${n.answer}／自分の答え：${n.given || "（空欄）"}`,
      ...(n.why ? [`  - 求め方：${plainWhy(n.why)}`] : []),
    ]),
  );
  return out.join("\n").trimEnd();
}

/** 模擬試験1回分の結果をテキストにする（間違えた問題・空欄と、その正解・自分の答え・ポイント） */
export function mockReportText(mock: MockSession): string {
  const g = mock.graded;
  if (!g) return "";
  const parts = mockParts(mock);
  const full = mockFullParts(mock);
  const labels = mockPartLabels(mock);
  const out = [`# ボキクエ ${mockTitle(mock)}の結果`, `- 合計：${mockScore(mock)}点`, ...parts.map((p, i) => `- ${labels[i]}：${p}/${full[i]}点`), ""];
  // 第1問（特訓にはない）
  if (mock.questions.length > 0) {
    out.push("## 第1問で間違えた問題");
    const wrong = mock.questions.flatMap((q, i) => (g.questions[i] ? [] : [{ q, a: mock.answers[i] }]));
    if (wrong.length === 0) out.push("- なし（全問正解）");
    for (const { q, a } of wrong) {
      out.push(`- [${LESSON_BY_ID[q.lesson].title}] ${q.text}`, `  - 正解：${entryText(q.answer)}`, `  - 自分の答え：${a ? entryText(a) : "（未回答）"}`);
      if (q.trap) out.push(`  - ポイント：${q.trap}`);
    }
  }
  mock.problems.forEach((p, i) => {
    // 何も書かない欄は数えない
    const counted = p.blanks.flatMap((b, j) => (isEmptyBlank(b) ? [] : [g.fills[i][j]]));
    out.push("", `## ${p.title}（${counted.filter(Boolean).length}/${counted.length}欄正解）`);
    const misses = p.blanks.flatMap((b, j) => (g.fills[i][j] ? [] : [{ b, j }]));
    if (misses.length === 0) out.push("- なし（全欄正解）");
    for (const { b, j } of misses) {
      out.push(`- ${blankLabel(p, j)}${b.points === 0 ? "（配点なし）" : ""}：正解 ${blankAnswerText(b)}／自分の答え ${fillText(mock.fills[i][j]) || "（空欄）"}`);
      if (b.why) out.push(`  - 求め方：${plainWhy(b.why)}`);
    }
  });
  return out.join("\n");
}
