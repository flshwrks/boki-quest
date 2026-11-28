// 試験対策：習熟度マップ・苦手ドリル・模擬試験。朝の画面から入り、終わったら朝に戻る

import { memoryOf, retention } from "./memory";
import { type Entry, sameEntry } from "@/engine/journal";
import { fmt, parseAmount } from "@/engine/format";
import { BANK_BY_LESSON, DRILL_LEVELS, EXAM_BANK, EXAM_WEIGHT, difficultyOf } from "@/content/examBank";
import { LESSONS } from "@/content/lessons";
import { pick } from "@/content/eventKit";
import { EXAM_FORMATS, EXAM_PARTS, type ExamPart, FORMAT_BY_ID } from "@/content/examFormats";
import { type Mastery, advance, examMistake, gradeQuestions, lessonOfTemplate, logPractice, logPractices, noteMistakes, masteryOf } from "./logic";

export { type Mastery, masteryOf };
import { type Rand, shuffle } from "./random";
import type {
  MockPart,
  PracticeResult,
  Difficulty,
  DrillLevel,
  DrillSession,
  ExamQuestion,
  FillAnswer,
  FillBlank,
  FillCell,
  FillMistake,
  FillProblem,
  GameState,
  LessonId,
  MockSession,
  Mistake,
  ProblemPractice,
} from "./types";

export const DRILL_SIZE = 8;
export const MOCK_MINUTES = 60;
/** 第1問：仕訳15問・各3点 */
export const MOCK_QUESTIONS = 15;
const MOCK_POINTS = 3;

/** 審査・模試の問題がある論点（ドリルで練習できる論点） */
export const LESSONS_WITH_QUESTIONS = new Set(BANK_BY_LESSON.keys());

export function openTraining(state: GameState): GameState {
  return state.phase.kind === "dayStart" ? { ...state, phase: { kind: "training" } } : state;
}

export function closeTraining(state: GameState): GameState {
  return state.phase.kind === "training" ? { ...state, phase: { kind: "dayStart" } } : state;
}

/** 試験対策の講義を受ける（受けた講義も読み直せる）。終わったら試験対策の画面に戻る */
export function startPrepLesson(state: GameState, lesson: LessonId): GameState {
  return state.phase.kind === "training" ? { ...state, phase: { kind: "lesson", lesson, page: 0, returnTo: "training" } } : state;
}

/** 講義を終えたあと。試験対策から開いた講義ならそこへ戻り、それ以外は今日の予定を進める */
export function afterLesson(state: GameState, rand: Rand): GameState {
  if (state.phase.kind === "lessonDone" && state.phase.returnTo) return { ...state, phase: { kind: state.phase.returnTo } };
  return advance(state, rand);
}

// ───────── 習熟度 ─────────

/** 苦手な順に並べた、習った論点（ドリルで練習できる論点だけ） */
export function weakLessons(state: GameState, mastery = masteryOf(state), memory = memoryOf(state.practice)): LessonId[] {
  const score = (id: LessonId) => {
    const x = mastery.get(id);
    // まだ練習していない論点は、苦手と得意の間に置く。忘れかけている（記憶の残りが少ない）論点ほど先に
    return (x ? x.correct / x.tries : 0.75) * (0.5 + 0.5 * retention(memory.get(id), state.day));
  };
  return state.lessonsDone.filter((id) => LESSONS_WITH_QUESTIONS.has(id)).sort((a, b) => score(a) - score(b));
}

// ───────── 苦手ドリル ─────────

/** 問題集の問題を、問題文から引く */
const BANK_BY_TEXT = new Map(EXAM_BANK.map((q) => [q.text, q]));

/** まだ克服していないミスを、問題の形にする（審査の問題は問題集から、店の取引は記帳した仕訳から） */
export function mistakeQuestion(state: GameState, m: Mistake): ExamQuestion | undefined {
  // 審査やギルドの帳簿相談で出た問題は、問題集にそのまま載っている
  const banked = BANK_BY_TEXT.get(m.exam);
  if (banked) return banked;
  const lesson = lessonOfTemplate(m.templateId);
  const record = state.journal.find((r) => r.templateId === m.templateId && r.exam === m.exam);
  return lesson && record ? { lesson, text: m.exam, answer: record.entry } : undefined;
}

export function drillQuestions(state: GameState, lesson: LessonId | null, rand: Rand): ExamQuestion[] {
  const texts = new Set<string>();
  const out: ExamQuestion[] = [];
  const add = (q: ExamQuestion | undefined) => {
    if (!q || texts.has(q.text) || (lesson && q.lesson !== lesson) || out.length >= DRILL_SIZE) return;
    texts.add(q.text);
    out.push(q);
  };
  // 新しいミスから。おまかせのときは半分まで、残りは苦手な論点の問題
  const ownLimit = lesson ? DRILL_SIZE : DRILL_SIZE / 2;
  for (const m of [...state.mistakes].reverse()) {
    if (out.length >= ownLimit) break;
    if (!m.resolved) add(mistakeQuestion(state, m));
  }
  // 残りの枠は、難しさの設定（基礎から・本番どおり・難しめ）の配分で、1枠ずつ難易度を決めてから問題を選ぶ。
  // 同じ難易度の中では、苦手な論点を4倍、本番でよく出る論点（EXAM_WEIGHT）を出やすくする
  const share = DRILL_LEVELS[state.drillLevel ?? "exam"].share;
  const weak = new Set(lesson ? [lesson] : weakLessons(state).slice(0, 4));
  const candidates = EXAM_BANK.filter((x) => (lesson ? x.lesson === lesson : state.lessonsDone.includes(x.lesson)) && !texts.has(x.text));
  const queues = new Map<Difficulty, ExamQuestion[]>();
  for (const q of weightedOrder(candidates, (x) => (weak.has(x.lesson) ? 4 : 1) * (EXAM_WEIGHT[x.lesson] ?? 1), rand)) {
    const d = difficultyOf(q);
    queues.set(d, [...(queues.get(d) ?? []), q]);
  }
  while (out.length < DRILL_SIZE) {
    // 問題の残っている難易度から、配分の重みで1つ選ぶ。配分にない難易度は、ほかが尽きたときだけ
    const left = [...queues.entries()].filter(([, qs]) => qs.length > 0);
    if (left.length === 0) break;
    const inShare = left.filter(([d]) => share[d] > 0);
    const [, qs] = inShare.length > 0 ? weightedOrder(inShare, ([d]) => share[d], rand)[0] : left[0];
    add(qs.shift());
  }
  return shuffle(out, rand);
}

/**
 * 重みつきで並べる（重みが大きいほど前に来やすい）。重み0のものは、ほかのあとに並べる。
 * rand()^(1/重み) の大きい順（重みつきの非復元抽出）
 */
export function weightedOrder<T>(xs: T[], weightOf: (x: T) => number, rand: Rand): T[] {
  const keyed = xs.map((x) => {
    const w = weightOf(x);
    return { x, key: w > 0 ? Math.pow(rand(), 1 / w) : -1 - rand() };
  });
  return keyed.sort((a, b) => b.key - a.key).map((k) => k.x);
}

/** ドリルの難しさを変える */
export const setDrillLevel = (state: GameState, level: DrillLevel): GameState => ({ ...state, drillLevel: level });

export function startDrill(state: GameState, lesson: LessonId | null, rand: Rand): GameState {
  if (state.phase.kind !== "training") return state;
  const questions = drillQuestions(state, lesson, rand);
  if (questions.length === 0) return state;
  const drill: DrillSession = { lesson, questions, index: 0, results: questions.map(() => null), answer: null };
  return { ...state, phase: { kind: "drill", drill } };
}

/** 今の問題を答え合わせする。正解したら、同じ問題のミスを克服済みにする */
export function checkDrill(state: GameState, answer: Entry): GameState {
  if (state.phase.kind !== "drill") return state;
  const d = state.phase.drill;
  if (d.results[d.index] !== null) return state;
  const q = d.questions[d.index];
  const ok = sameEntry(answer, q.answer);
  const logged = logPractice(state, q.lesson, ok);
  // 正解なら同じ問題のミスを克服済みに、間違えたら自分の答えとともに記録する（振り返りノートで回数を数える）
  const mistakes = noteMistakes(state.mistakes, new Set(ok ? [q.text] : []), ok ? [] : [examMistake(state.day, q, answer)]);
  const results = d.results.map((r, i) => (i === d.index ? ok : r));
  return { ...logged, mistakes, phase: { kind: "drill", drill: { ...d, results, answer } } };
}

/** 次の問題へ。最後の問題のあとは結果の画面（index が問題数と同じ） */
export function nextDrill(state: GameState): GameState {
  if (state.phase.kind !== "drill") return state;
  const d = state.phase.drill;
  if (d.index >= d.questions.length) return { ...state, phase: { kind: "training" } };
  return { ...state, phase: { kind: "drill", drill: { ...d, index: d.index + 1, answer: null } } };
}

// ───────── 模擬試験 ─────────

/** 模擬試験は、すべての講義（試験対策の講義を含む）を受けたら受けられる */
export const lessonsLeft = (state: GameState) => LESSONS.filter((l) => !state.lessonsDone.includes(l.id));

/**
 * 模擬試験の第1問：本番より易しい基本の問題は除き、本番の出題傾向の重み（EXAM_WEIGHT）で論点を選ぶ。
 * 論点はなるべく重ねず、各論点から1問ずつ
 */
export function mockQuestions(state: GameState, rand: Rand, n = MOCK_QUESTIONS): ExamQuestion[] {
  const learned = new Set(state.lessonsDone);
  const pool = EXAM_BANK.filter((q) => !q.basic && learned.has(q.lesson));
  const byLesson = new Map<LessonId, ExamQuestion[]>();
  for (const q of pool) byLesson.set(q.lesson, [...(byLesson.get(q.lesson) ?? []), q]);
  // 重みつきで順番を決める（重みが大きいほど前に来やすい）
  const order = [...byLesson.keys()]
    .map((id) => ({ id, key: Math.pow(rand(), 1 / (EXAM_WEIGHT[id] ?? 1)) }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.id);
  // 論点の中では、本番どおりの配分で難しい問題を選びやすくする
  const exam = DRILL_LEVELS.exam.share;
  const byDifficulty = (xs: ExamQuestion[]) => weightedOrder(xs, (q) => exam[difficultyOf(q)], rand);
  const firsts = order.map((id) => byDifficulty(byLesson.get(id)!)[0]);
  const rest = byDifficulty(pool.filter((q) => !firsts.includes(q)));
  return [...firsts, ...rest].slice(0, n);
}

/** 大問だけの特訓：出題する欄（第2問は(1)(2)の両方）と制限時間 */
export const PART_DRILLS: Record<MockPart, { parts: ExamPart[]; minutes: number; points: number }> = {
  第2問: { parts: ["第2問(1)", "第2問(2)"], minutes: 20, points: 20 },
  第3問: { parts: ["第3問"], minutes: 30, points: 35 },
};

/** その欄で出せる形式（講義を受けた形式だけ。模擬試験は全講義のあとなので、すべての形式） */
const formatsFor = (state: GameState, part: ExamPart) => EXAM_FORMATS.filter((x) => x.part === part && state.lessonsDone.includes(x.lesson));

/** 特訓を始められるか（その大問のどの欄にも、講義を受けた形式が1つ以上ある） */
export const canPartDrill = (state: GameState, part: MockPart) => PART_DRILLS[part].parts.every((p) => formatsFor(state, p).length > 0);

/** 模擬試験（part を渡すとその大問だけの特訓）を作る。形式は欄ごとにランダム */
export function makeMock(state: GameState, rand: Rand, part?: MockPart): MockSession {
  const questions = part ? [] : mockQuestions(state, rand);
  // 第2問(1)・(2)、第3問は、それぞれ出題形式を選ぶ。模擬試験では下書きの仕訳を使わないので、セーブに残さない
  const problems = (part ? PART_DRILLS[part].parts : EXAM_PARTS).map((p) => {
    const f = pick(rand, formatsFor(state, p));
    const { steps: _, ...problem } = f.make(rand);
    return { ...problem, format: f.id };
  });
  return {
    ...(part && { part }),
    questions,
    answers: questions.map(() => null),
    problems,
    fills: problems.map((p) => p.blanks.map(() => null)),
    startedAt: null,
    minutes: part ? PART_DRILLS[part].minutes : MOCK_MINUTES,
    graded: null,
  };
}

/** 模擬試験・特訓の名前 */
export const mockTitle = (m: MockSession) => (m.part ? `${m.part}特訓` : "模擬試験");

/**
 * 模擬試験（part を渡すとその大問の特訓）を始める。一時停止して置いてある回が同じ種類なら、その続きから。
 * 別の種類の回が置いてあるときは始めない（置いてある答案を消さないため）
 */
export function startMock(state: GameState, rand: Rand, part?: MockPart): GameState {
  if (state.phase.kind !== "training") return state;
  if (state.pausedMock) return state.pausedMock.part === part ? { ...state, pausedMock: null, phase: { kind: "mock", mock: state.pausedMock } } : state;
  if (part ? !canPartDrill(state, part) : lessonsLeft(state).length > 0) return state;
  return { ...state, phase: { kind: "mock", mock: makeMock(state, rand, part) } };
}

/** 一時停止して置いてある模擬試験を捨てる（採点も記録もしない） */
export const discardPausedMock = (state: GameState): GameState => (state.pausedMock ? { ...state, pausedMock: null } : state);

function updateMock(state: GameState, f: (m: MockSession) => MockSession): GameState {
  if (state.phase.kind !== "mock" || state.phase.mock.graded) return state;
  return { ...state, phase: { kind: "mock", mock: f(state.phase.mock) } };
}

const setAt = <T>(xs: T[], index: number, value: T) => xs.map((x, i) => (i === index ? value : x));

export const beginMock = (state: GameState, now: number) => updateMock(state, (m) => (m.startedAt ? m : { ...m, startedAt: now }));

/** 模擬試験の残り時間（ミリ秒）。一時停止中は止まっている */
export const mockLeft = (m: MockSession, now: number) =>
  m.minutes * 60000 - (m.usedMs ?? 0) - (m.startedAt !== null && !m.paused ? Math.max(0, now - m.startedAt) : 0);

/** 一時停止する。それまでに使った時間を足し込み、タイマーを止める */
export const pauseMock = (state: GameState, now: number) =>
  updateMock(state, (m) => (m.startedAt === null || m.paused ? m : { ...m, usedMs: m.minutes * 60000 - mockLeft(m, now), paused: true }));

/** 一時停止から再開する。ここから残り時間が減り始める */
export const resumeMock = (state: GameState, now: number) => updateMock(state, (m) => (m.paused ? { ...m, startedAt: now, paused: false } : m));

/** 一時停止して、試験対策の画面に戻る。答案と残り時間はそのまま置いておき、あとで続きから解ける */
export function suspendMock(state: GameState, now: number): GameState {
  const s = pauseMock(state, now);
  if (s.phase.kind !== "mock" || !s.phase.mock.paused) return state;
  return { ...s, pausedMock: s.phase.mock, phase: { kind: "training" } };
}

export const setMockAnswer = (state: GameState, index: number, answer: Entry) =>
  updateMock(state, (m) => ({ ...m, answers: setAt(m.answers, index, answer) }));

export const setMockFill = (state: GameState, problem: number, blank: number, value: FillAnswer) =>
  updateMock(state, (m) => ({ ...m, fills: setAt(m.fills, problem, setAt(m.fills[problem], blank, value)) }));

/** 何も書かないのが正解の欄（本番の答案用紙で、反対側の入力欄など） */
export const isEmptyBlank = (b: FillBlank) => b.kind === "amount" && b.answer === "";

/** 空欄の正解を文にする。何も書かない欄は、そう書く */
export const blankAnswerText = (b: FillBlank) => (isEmptyBlank(b) ? "（何も書かない）" : fillText(b.answer));

export function fillCorrect(blank: FillBlank, value: FillAnswer): boolean {
  if (isEmptyBlank(blank)) return value === null || (typeof value === "string" && value.trim() === "");
  if (value === null) return false;
  if (blank.kind === "amount") return typeof value === "string" && value.trim() !== "" && parseAmount(value) === blank.answer;
  if (blank.kind === "select") return value === blank.answer;
  const want = blank.answer as string[];
  return Array.isArray(value) && value.length === want.length && want.every((w) => value.includes(w));
}

/** 第2問・第3問は、7割とれたら「できた」と記録する */
export const problemPassed = (p: FillProblem, results: boolean[]) => problemScore(p, results) >= problemScore(p) * 0.7;

/** 穴埋め問題の得点。results を省くと満点 */
export const problemScore = (p: FillProblem, results?: boolean[]) => p.blanks.reduce((a, b, i) => a + (!results || results[i] ? b.points : 0), 0);

/** 第1問・第2問・第3問の得点。第2問は(1)(2)の合計。特訓ならその大問の得点だけ。graded を省くと各大問の満点 */
function partsOf(m: MockSession, graded?: MockSession["graded"]): number[] {
  const fill = (i: number) => problemScore(m.problems[i], graded?.fills[i]);
  if (m.part) return [sum(m.problems.map((_, i) => fill(i)))];
  const first = graded ? graded.questions.filter(Boolean).length : m.questions.length;
  return [first * MOCK_POINTS, fill(0) + fill(1), fill(2)];
}

/** mockParts・mockFullParts の各要素の名前 */
export const mockPartLabels = (m: MockSession): string[] => (m.part ? [m.part] : ["第1問", "第2問", "第3問"]);

export const mockParts = (m: MockSession) => (m.graded ? partsOf(m, m.graded) : partsOf(m).map(() => 0));
export const mockFullParts = (m: MockSession) => partsOf(m);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const mockScore = (m: MockSession) => sum(mockParts(m));

export function gradeMock(state: GameState): GameState {
  if (state.phase.kind !== "mock" || state.phase.mock.graded) return state;
  const m = state.phase.mock;
  const { graded: questions, state: next } = gradeQuestions(state, m.questions, m.answers);
  const fills = m.problems.map((p, i) => p.blanks.map((b, j) => fillCorrect(b, m.fills[i][j])));
  const graded: MockSession = { ...m, graded: { questions, fills } };
  const noted = m.problems.reduce((s, p, i) => recordFills(s, p, fills[i], m.fills[i]), next);
  const parts = mockParts(graded);
  // 第2問・第3問は、7割以上とれたら「できた」と記録する
  const logged = logPractices(
    noted,
    m.problems.map((p, i) => ({ lesson: p.lesson, ok: problemPassed(p, fills[i]) })),
  );
  // 特訓は模擬試験の成績に入れず、形式ごとの成績（ガイドなし）に記録する
  return {
    ...logged,
    ...(m.part
      ? { practiceLog: [...logged.practiceLog, ...m.problems.map((p, i) => practiceRecord(state, p.format ?? "", p, fills[i], false))] }
      : { mocks: [...state.mocks, { day: state.day, score: sum(parts), parts }] }),
    phase: { kind: "mock", mock: graded },
  };
}

export const finishMock = (state: GameState): GameState =>
  state.phase.kind === "mock" && state.phase.mock.graded ? { ...state, phase: { kind: "training" } } : state;

// ───────── 第2問・第3問の問題演習 ─────────


/** 形式を選んで始める（数字は毎回変わる）。下書きの仕訳がある形式は、そこから */
export function startPractice(state: GameState, format: string, rand: Rand): GameState {
  const f = FORMAT_BY_ID.get(format);
  if (!f || !(state.phase.kind === "training" || state.phase.kind === "practice") || !state.lessonsDone.includes(f.lesson)) return state;
  const problem = f.make(rand);
  const practice: ProblemPractice = {
    format,
    problem,
    step: 0,
    stepResults: (problem.steps ?? []).map(() => null),
    stepAnswer: null,
    fills: problem.blanks.map(() => null),
    // はじめはガイドつき（1欄ずつ、求め方を見ながら）
    checks: guideChecks(problem),
    results: null,
  };
  return { ...state, phase: { kind: "practice", practice } };
}

export const isNumberCell = (c: FillCell) => typeof c === "string" && /^[△\d,]+$/.test(c);

/** 答案用紙の空欄を、表の上から下・左から右の順に並べる（ガイドで埋める順） */
export function blankOrder(problem: FillProblem): number[] {
  return problem.sheet.flatMap((t) => t.rows.flatMap((row) => row.flatMap((c) => (typeof c === "string" ? [] : [c.blank]))));
}

/** 空欄の場所の名前（「損益計算書の『減価償却費』」「商品有高帳 6/15 売上の払出金額」など） */
export function blankLabel(problem: FillProblem, blank: number): string {
  for (const t of problem.sheet) {
    for (const [r, row] of t.rows.entries()) {
      const col = row.findIndex((c) => typeof c !== "string" && c.blank === blank);
      if (col < 0) continue;
      // 科目名も選ぶ欄（「前払」家賃など）なら、その正解を行の名前にする
      const text = (c: FillCell) => (typeof c === "string" ? c : problem.blanks[c.blank].kind === "select" ? String(problem.blanks[c.blank].answer) : "");
      const named = (c: FillCell) => text(c) !== "" && !isNumberCell(text(c));
      // 行の名前は、左にある言葉（なければ右）。長すぎる文（取引の文など）なら行の番号
      const left = row.slice(0, col).reverse().find(named) ?? row.slice(col + 1).find(named);
      let name = left === undefined ? "" : text(left);
      if (name.length > 16 && typeof row[0] === "string" && row[0]) name = row[0];
      const date = typeof row[0] === "string" && row[0].includes("/") && row[0] !== name ? `${row[0]} ` : "";
      const column = t.head?.[col] && t.head[col] !== "金額" ? `の${t.head[col]}` : "";
      // 名前のない行（締め切りの合計の行など）は、上から何行目か
      return `${t.title ?? "答案"}：${date}${name ? `「${name}」` : `${r + 1}行目`}${column}`;
    }
  }
  return "";
}

/** ガイドで次に埋める空欄（全部埋めたら undefined） */
export const guideBlank = (p: ProblemPractice) => (p.checks ? blankOrder(p.problem).find((i) => p.checks![i] === null) : undefined);

/** 空欄の正解を、入力欄に入る形にする */
export const answerValue = (b: FillBlank): FillAnswer => (typeof b.answer === "number" ? String(b.answer) : b.answer);

/** ガイドの1欄を答え合わせする。間違えたら正解を書き込んで先へ進める（表が最後まで埋まるように） */
export const checkGuide = (state: GameState, value: FillAnswer) =>
  updatePractice(state, (p) => {
    const i = guideBlank(p);
    if (i === undefined || p.results) return p;
    const blank = p.problem.blanks[i];
    const ok = fillCorrect(blank, value);
    const tried = ok ? p.tried : setAt(p.tried ?? p.problem.blanks.map(() => null), i, value);
    return { ...p, fills: setAt(p.fills, i, ok ? value : answerValue(blank)), checks: setAt(p.checks!, i, ok), tried };
  });

/** ガイドつき・なしを切り替える。切り替えたら答案は書き直し */
export const setGuide = (state: GameState, on: boolean) =>
  updatePractice(state, (p) =>
    p.results ? p : { ...p, fills: p.problem.blanks.map(() => null), checks: on ? guideChecks(p.problem) : undefined },
  );

/** ガイドの答え合わせの初め。何も書かない欄は、はじめから正解にしておく（1欄ずつ聞かない） */
const guideChecks = (problem: FillProblem) => problem.blanks.map((b) => (isEmptyBlank(b) ? true : null));

function updatePractice(state: GameState, f: (p: ProblemPractice) => ProblemPractice): GameState {
  return state.phase.kind === "practice" ? { ...state, phase: { kind: "practice", practice: f(state.phase.practice) } } : state;
}

/** 下書きの仕訳を答え合わせする */
export const checkPracticeStep = (state: GameState, answer: Entry) =>
  updatePractice(state, (p) => {
    const step = p.problem.steps?.[p.step];
    if (!step || p.stepResults[p.step] !== null) return p;
    return { ...p, stepResults: setAt(p.stepResults, p.step, sameEntry(answer, step.answer)), stepAnswer: answer };
  });

/** 次の下書きへ。all なら残りの下書きを飛ばして答案の記入へ */
export const nextPracticeStep = (state: GameState, all = false) =>
  updatePractice(state, (p) => ({ ...p, step: all ? (p.problem.steps?.length ?? 0) : p.step + 1, stepAnswer: null }));

export const setPracticeFill = (state: GameState, blank: number, value: FillAnswer) =>
  updatePractice(state, (p) => (p.results ? p : { ...p, fills: setAt(p.fills, blank, value) }));

/** 答案を採点する。7割以上なら、その論点を「できた」と記録する */
export function gradePractice(state: GameState): GameState {
  if (state.phase.kind !== "practice" || state.phase.practice.results) return state;
  const p = state.phase.practice;
  // ガイドつきなら、1欄ずつ答え合わせしたときの正誤で採点する（間違えた欄は正解が書き込まれているため）
  const results = p.checks ? p.checks.map((c) => c === true) : p.problem.blanks.map((b, i) => fillCorrect(b, p.fills[i]));
  // ガイドつきで間違えた欄は正解で上書きされているので、最初に書いた答えを残しておいたもの（tried）を使う
  const given = p.problem.blanks.map((_, i) => p.tried?.[i] ?? p.fills[i]);
  const logged = logPractice(recordFills(state, { ...p.problem, format: p.format }, results, given), p.problem.lesson, problemPassed(p.problem, results));
  const record = practiceRecord(state, p.format, p.problem, results, !!p.checks);
  return { ...logged, practiceLog: [...logged.practiceLog, record], phase: { kind: "practice", practice: { ...p, results } } };
}

/** 形式ごとの成績の1件 */
function practiceRecord(state: GameState, format: string, problem: FillProblem, results: boolean[], guided: boolean): PracticeResult {
  return { format, day: state.day, score: problemScore(problem, results), full: problemScore(problem), guided };
}

export const finishPractice = (state: GameState): GameState => (state.phase.kind === "practice" ? { ...state, phase: { kind: "training" } } : state);

/** 形式ごとの成績のまとめ（回数・最高点の割合。ガイドなしの最高は別に） */
export interface FormatProgress {
  tries: number;
  best: number;
  bestSolo: number | null;
  last: number;
}

export function formatProgress(state: GameState): Map<string, FormatProgress> {
  const out = new Map<string, FormatProgress>();
  for (const r of state.practiceLog) {
    const rate = r.full ? r.score / r.full : 0;
    const x = out.get(r.format) ?? { tries: 0, best: 0, bestSolo: null, last: 0 };
    out.set(r.format, {
      tries: x.tries + 1,
      best: Math.max(x.best, rate),
      bestSolo: r.guided ? x.bestSolo : Math.max(x.bestSolo ?? 0, rate),
      last: rate,
    });
  }
  return out;
}

/** 試験対策の途中（ドリル・模擬試験・問題演習・試験対策から開いた講義）をやめて、試験対策の画面に戻る。途中の答えは捨てる */
export function quitTraining(state: GameState): GameState {
  const p = state.phase;
  const inTraining = p.kind === "drill" || p.kind === "mock" || p.kind === "practice" || (p.kind === "lesson" && p.returnTo === "training");
  return inTraining ? { ...state, phase: { kind: "training" } } : state;
}

// ───────── 振り返りノート ─────────

/** 空欄の答え・自分の答えを文にする */
export function fillText(v: FillAnswer | FillBlank["answer"]): string {
  if (v === null) return "";
  if (Array.isArray(v)) return v.join("・");
  return typeof v === "number" ? fmt(v) : v.trim();
}

/** 空欄の行にある取引の文など、場所の名前だけではわからない手がかり（16文字をこえる言葉） */
function blankContext(problem: FillProblem, blank: number): string | undefined {
  for (const t of problem.sheet)
    for (const row of t.rows)
      if (row.some((c) => typeof c !== "string" && c.blank === blank))
        return row.find((c): c is string => typeof c === "string" && c.length > 16);
  return undefined;
}

/** 数字は毎回変わるので、数字・日付を除いた場所でまとめる */
const fillKey = (format: string, place: string) => `${format}|${place.replace(/[0-9０-９,，/／]+/g, "")}`;

/**
 * 採点した空欄を振り返りノートに記録する。同じ場所の間違いは1件にまとめ（回数を数え、内容は最新の回にする）、
 * 正解した場所の前の間違いは克服済みにする
 */
export function recordFills(state: GameState, problem: FillProblem, results: boolean[], given: FillAnswer[]): GameState {
  const format = problem.format ?? problem.title;
  const byKey = new Map(state.fillMistakes.map((m) => [m.key, m]));
  problem.blanks.forEach((b, i) => {
    const label = blankLabel(problem, i);
    const context = blankContext(problem, i);
    const key = fillKey(format, context ?? label);
    const before = byKey.get(key);
    if (results[i]) {
      if (before && !before.resolved) byKey.set(key, { ...before, resolved: true });
      return;
    }
    const answer = blankAnswerText(b);
    byKey.set(key, { day: state.day, misses: (before?.misses ?? 0) + 1, format, key, label, ...(context && { context }), answer, given: fillText(given[i] ?? null), why: b.why ?? "" });
  });
  return { ...state, fillMistakes: [...byKey.values()] };
}

/** 試験対策の画面から振り返りノートを開く／閉じる */
export const openNotes = (state: GameState): GameState => (state.phase.kind === "training" ? { ...state, phase: { kind: "notes" } } : state);
export const closeNotes = (state: GameState): GameState => (state.phase.kind === "notes" ? { ...state, phase: { kind: "training" } } : state);

/** 振り返りノートの自分のメモ。空にしたら消す */
export function setNoteMemo(state: GameState, key: string, text: string): GameState {
  const { [key]: _, ...rest } = state.noteMemos;
  return { ...state, noteMemos: text.trim() ? { ...rest, [key]: text } : rest };
}
