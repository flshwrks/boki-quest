// 2級編の1回の遊び。1回＝依頼3件（仕訳・小問・講義）で、電車の1区間（15分ほど）で終わる長さにする（docs/grade2-design.md）。
// ここは「何を出すか」の選び方と進め方だけを持つ。講義・仕訳の問題・小問の中身は教材から作って Catalog に入れる。
// 復習の間隔は3級と同じ忘却曲線（memory.ts）。2級では「日」の代わりに「何回目の遊びか」で数える。

import type { Topic } from "@/syllabus/types";
import { memoryOf, overdue } from "../memory";
import { type Rand, shuffle } from "../random";

/** 依頼を出す部署。3級の道具屋が育った「商会」の部署で、区分表の大項目に対応する */
export type Department = "経理部" | "工房" | "支店・子会社";

export function departmentOf(t: Pick<Topic, "part" | "area">): Department {
  if (t.part === "工業簿記") return "工房";
  return /本支店|連結/.test(t.area) ? "支店・子会社" : "経理部";
}

/** 2級編の中身の目録。教材を分析して作る（今は空） */
export interface Catalog {
  /** 講義の論点 id。テキストの章の順に並べる（この順に開く） */
  lessons: string[];
  /** 仕訳の問題。grade3 は3級の範囲の仕訳で、講義を受けなくても出す（2級は3級の範囲も出題範囲） */
  journals: { id: string; topic: string; grade3?: boolean }[];
  /** 小問：第2〜5問を本番の手順で分けた一部分。topics をすべて習ったら出す */
  steps: { id: string; topics: string[] }[];
}

/** 論点ごとの正誤の記録。day は何回目の遊びか */
export interface Grade2Record {
  day: number;
  lesson: string;
  ok: boolean;
}

export type Request = { kind: "仕訳"; questions: string[] } | { kind: "小問"; step: string } | { kind: "講義"; topic: string };

export interface Session {
  /** 何回目の遊びか */
  no: number;
  requests: Request[];
  done: boolean[];
}

export interface Grade2State {
  version: 1;
  /** 終えた回数 */
  sessions: number;
  lessonsDone: string[];
  practice: Grade2Record[];
  /** 遊んでいる途中の回（なければ null） */
  session: Session | null;
}

export const JOURNALS_PER_SESSION = 5;

export const newGrade2 = (): Grade2State => ({ version: 1, sessions: 0, lessonsDone: [], practice: [], session: null });

/**
 * 次の回の依頼を組む。中身がまだないものは出さない（目録が空なら依頼は0件）。
 * - 仕訳：復習の時期が来ている論点から、1論点1問ずつ順に5問（同じ論点ばかりにならないように）
 * - 小問：習い終えた論点だけでできるもののうち、復習の時期がいちばん来ているもの
 * - 講義：まだ受けていない論点のうち、章の順でいちばん前のもの
 */
export function planSession(state: Grade2State, catalog: Catalog, rand: Rand): Session {
  const no = state.sessions + 1;
  const learned = new Set(state.lessonsDone);
  const memory = memoryOf(state.practice);
  const urgency = (topic: string) => overdue(memory.get(topic), no);
  // 同じ急ぎぐあいの中では、毎回同じものにならないよう先に混ぜておく（sort は安定）
  const byUrgency = <T>(xs: T[], of: (x: T) => number) => shuffle(xs, rand).sort((a, b) => of(b) - of(a));

  const requests: Request[] = [];

  const byTopic = new Map<string, string[]>();
  for (const j of shuffle(catalog.journals, rand)) {
    if (!j.grade3 && !learned.has(j.topic)) continue;
    const ids = byTopic.get(j.topic);
    if (ids) ids.push(j.id);
    else byTopic.set(j.topic, [j.id]);
  }
  // 急ぐ論点から1問ずつ、一巡したら2問目へ
  const queues = byUrgency([...byTopic.keys()], urgency).map((t) => byTopic.get(t)!);
  const rounds = Math.max(0, ...queues.map((q) => q.length));
  const questions = Array.from({ length: rounds }, (_, i) => queues.flatMap((q) => (i < q.length ? [q[i]] : []))).flat().slice(0, JOURNALS_PER_SESSION);
  if (questions.length > 0) requests.push({ kind: "仕訳", questions });

  const steps = catalog.steps.filter((s) => s.topics.every((t) => learned.has(t)));
  const step = byUrgency(steps, (s) => Math.max(...s.topics.map(urgency)))[0];
  if (step) requests.push({ kind: "小問", step: step.id });

  const lesson = catalog.lessons.find((t) => !learned.has(t));
  if (lesson) requests.push({ kind: "講義", topic: lesson });

  return { no, requests, done: requests.map(() => false) };
}

/** 回を始める。途中の回があればそれを続ける。出せる依頼が1件もなければ始めない */
export function startSession(state: Grade2State, catalog: Catalog, rand: Rand): Grade2State {
  if (state.session) return state;
  const session = planSession(state, catalog, rand);
  return session.requests.length > 0 ? { ...state, session } : state;
}

/**
 * 依頼を1件終える。results は論点ごとの最初の答えが合っていたか（講義なら講義の練習の結果）。
 * 講義を終えたらその論点を習ったことにする。3件とも終えたら回を閉じる
 */
export function finishRequest(state: Grade2State, index: number, results: { topic: string; ok: boolean }[]): Grade2State {
  const s = state.session;
  if (!s || s.done[index] !== false) return state;
  const req = s.requests[index];
  const done = s.done.map((d, i) => d || i === index);
  const lessonsDone = req.kind === "講義" && !state.lessonsDone.includes(req.topic) ? [...state.lessonsDone, req.topic] : state.lessonsDone;
  const practice = [...state.practice, ...results.map((r) => ({ day: s.no, lesson: r.topic, ok: r.ok }))];
  const finished = done.every(Boolean);
  return { ...state, lessonsDone, practice, sessions: finished ? s.no : state.sessions, session: finished ? null : { ...s, done } };
}
