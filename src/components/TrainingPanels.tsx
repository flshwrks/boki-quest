"use client";

import type { AccountName } from "@/engine/accounts";
import type { Entry } from "@/engine/journal";
import { EXAM_FORMATS, EXAM_PARTS } from "@/content/examFormats";
import { LESSONS, LESSON_BY_ID, PREP_LEVEL, type Lesson } from "@/content/lessons";
import { LEVELS } from "@/content/world";
import { EXAM_PASS } from "@/game/logic";
import { type Memory, memoryOf, retention } from "@/game/memory";
import {
  DRILL_SIZE,
  LESSONS_WITH_QUESTIONS,
  type Mastery,
  PART_DRILLS,
  canPartDrill,
  formatProgress,
  lessonsLeft,
  masteryOf,
  mockLeft,
  mockTitle,
  weakLessons,
} from "@/game/training";
import { mmss } from "./ExamPanel";
import type { DrillLevel, DrillSession, GameState, LessonId, MockPart } from "@/game/types";
import { DIFFICULTY_LABEL, DRILL_LEVELS, difficultyOf } from "@/content/examBank";
import { fillNotes, journalNotes } from "@/game/notes";
import { QuizCard } from "./Question";
import { Btn, Portrait, ProgressDots, QuitButton, Win } from "./ui";

/** 習熟度マップの段（店の成長の順、決算、試験対策） */
const GROUPS: [string, (l: Lesson) => boolean][] = [
  ...[1, 2, 3, 4, 5].map((lv): [string, (l: Lesson) => boolean] => [`Lv${lv} ${LEVELS[lv].name}`, (l) => l.level === lv]),
  ["決算", (l) => l.level === 0],
];

const STAR_STYLE: Record<Mastery["stars"], string> = {
  1: "border-ng/70 bg-ng/10",
  2: "border-gold/60 bg-gold/10",
  3: "border-ok/70 bg-ok/15",
};

/** まだ練習していない論点は ☆☆☆ */
const stars = (m?: Mastery) => "★".repeat(m?.stars ?? 0).padEnd(3, "☆");

/** 記憶の残りぐあいと、次の復習まで（復習の時期が来ていれば「復習どき」） */
function memoryLabel(mem: Memory | undefined, day: number): string {
  if (!mem) return "";
  const left = mem.due - day;
  return `記憶${Math.round(retention(mem, day) * 100)}%・${left <= 0 ? "復習どき" : `あと${left}日`}`;
}

function Tile({ lesson, learned, m, mem, day, onClick }: { lesson: Lesson; learned: boolean; m?: Mastery; mem?: Memory; day: number; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`flex min-h-14 flex-col justify-between rounded-lg border p-1.5 text-left text-xs transition-colors hover:brightness-125 disabled:cursor-default disabled:opacity-40 ${m ? STAR_STYLE[m.stars] : "border-white/30"}`}
    >
      <span className="leading-tight">{lesson.title}</span>
      <span className="flex justify-between gap-1 text-[10px]">
        <span className="text-gold">{learned ? stars(m) : "未習得"}</span>
        {m && <span className="text-dim">{m.tries}回</span>}
      </span>
      {learned && mem && <span className={`text-[10px] ${mem.due <= day ? "text-gold" : "text-dim"}`}>{memoryLabel(mem, day)}</span>}
    </button>
  );
}

export function TrainingHub({
  state,
  onClose,
  onDrill,
  onMock,
  onDiscardMock,
  onDrillLevel,
  onLesson,
  onPractice,
  onNotes,
}: {
  state: GameState;
  onClose: () => void;
  onNotes: () => void;
  onDrill: (lesson: LessonId | null) => void;
  /** 模擬試験を始める（part を渡すとその大問だけの特訓） */
  onMock: (part?: MockPart) => void;
  /** 一時停止して置いてある模擬試験・特訓を捨てる */
  onDiscardMock: () => void;
  onDrillLevel: (level: DrillLevel) => void;
  onLesson: (lesson: LessonId) => void;
  onPractice: (format: string) => void;
}) {
  const mastery = masteryOf(state);
  const paused = state.pausedMock;
  const progress = formatProgress(state);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const soloPassed = EXAM_FORMATS.filter((f) => (progress.get(f.id)?.bestSolo ?? 0) >= 0.7).length;
  const memory = memoryOf(state.practice);
  const learned = (id: LessonId) => state.lessonsDone.includes(id);
  // 振り返りノートと同じ数え方（同じ問題・同じ場所の間違いは1つ）
  const open = journalNotes(state).reduce((a, g) => a + g.open, 0);
  const openFills = fillNotes(state).reduce((a, g) => a + g.open, 0);
  const weakest = weakLessons(state, mastery, memory)[0];
  const left = lessonsLeft(state);
  const best = state.mocks.reduce((a, m) => Math.max(a, m.score), 0);
  const advice =
    open > 0
      ? `まだ克服していないミスが${open}問ある。ドリルで片付けてしまおう。`
      : weakest
        ? `今いちばん不安なのは「${LESSON_BY_ID[weakest].title}」じゃな。マップから選んで練習できるぞ。`
        : "まずは店を開いて、仕訳に慣れるところからじゃ。";

  return (
    <Win title="試験対策">
      <div className="mb-3 flex gap-3 text-sm">
        <Portrait id="hoho" size={48} className="shrink-0" />
        <p>{advice}</p>
      </div>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">苦手ドリル</h3>
        <p className="mb-2 text-xs text-dim">
          間違えた問題と、正答率の低い論点から{DRILL_SIZE}
          問。本番と同じプルダウン形式で、1問ずつ答え合わせする。問題には難易度（★1 基本〜★4 難）がついている。
        </p>
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-sm" role="radiogroup" aria-label="ドリルの難しさ">
          <span className="text-xs text-dim">難しさ：</span>
          {(Object.keys(DRILL_LEVELS) as DrillLevel[]).map((id) => {
            const on = (state.drillLevel ?? "exam") === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onDrillLevel(id)}
                className={`rounded border px-2 py-0.5 ${on ? "border-gold bg-gold/20 text-gold" : "border-white/30 text-dim"}`}
              >
                {DRILL_LEVELS[id].label}
              </button>
            );
          })}
        </div>
        <p className="mb-2 text-xs text-dim">{DRILL_LEVELS[state.drillLevel ?? "exam"].note}。習熟度マップから論点を選ぶドリルにも効く。</p>
        <Btn onClick={() => onDrill(null)} disabled={!state.lessonsDone.some((id) => LESSONS_WITH_QUESTIONS.has(id))}>
          おまかせドリル（{DRILL_SIZE}問）
        </Btn>
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">振り返りノート</h3>
        <p className="mb-2 text-xs text-dim">
          間違えた問題（第1問の仕訳、第2問・第3問の空欄）が、正解・自分の答え・つまずきやすい点とともに論点ごとにたまる。自分のメモも書け、まとめてコピーもできる。
        </p>
        <Btn variant="ghost" onClick={onNotes}>
          ノートを開く（未克服 第1問 {open}問・第2問/第3問 {openFills}か所）
        </Btn>
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">習熟度マップ</h3>
        <p className="mb-2 text-xs text-dim">
          直近10回の正答率。★3 は5回以上で9割正解。「記憶」は忘却曲線で見積もった覚えている度合いで、間をおいて正解するほど次の復習までの間隔がのびる（1→2→4→8→15日）。マスを押すと、その論点だけのドリルになる。
        </p>
        {GROUPS.map(([name, test]) => {
          const ls = LESSONS.filter((l) => test(l) && LESSONS_WITH_QUESTIONS.has(l.id));
          return (
            <div key={name} className="mb-2">
              <p className="mb-1 text-xs text-dim">{name}</p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {ls.map((l) => (
                  <Tile
                    key={l.id}
                    lesson={l}
                    learned={learned(l.id)}
                    m={mastery.get(l.id)}
                    mem={memory.get(l.id)}
                    day={state.day}
                    onClick={learned(l.id) ? () => onDrill(l.id) : undefined}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">試験対策の講義</h3>
        <p className="mb-2 text-xs text-dim">模擬試験の第2問で出る内容。店の営業では出てこないので、ここで学ぶ。</p>
        <div className="grid grid-cols-2 gap-1.5">
          {LESSONS.filter((l) => l.level === PREP_LEVEL).map((l) => (
            <Tile key={l.id} lesson={l} learned={learned(l.id)} m={mastery.get(l.id)} day={state.day} onClick={() => onLesson(l.id)} />
          ))}
        </div>
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">第2問・第3問の問題演習</h3>
        <p className="mb-1 text-sm">
          ガイドなしで7割をこえた形式：
          <span className="text-gold tabular-nums">
            {soloPassed} / {EXAM_FORMATS.length}
          </span>
          {state.practiceLog.length > 0 && <span className="ml-2 text-xs text-dim">（演習 {state.practiceLog.length}回）</span>}
        </p>
        <p className="mb-2 text-xs text-dim">
          本番と同じ形式の問題を、形式を選んで時間無制限で解く。解き方の手順を見ながら、表を埋める前の仕訳（決算整理仕訳など）を1つずつ下書きしてから答案を埋める。数字は毎回変わる。
        </p>
        {EXAM_PARTS.map((part) => (
          <div key={part} className="mb-2">
            <p className="mb-1 text-xs text-dim">{part}</p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {EXAM_FORMATS.filter((f) => f.part === part).map((f) => {
                const ok = learned(f.lesson);
                const g = progress.get(f.id);
                // ガイドなしで7割をこえたら緑、ガイドつきだけなら金、まだなら白の枠
                const tone = (g?.bestSolo ?? 0) >= 0.7 ? STAR_STYLE[3] : g ? STAR_STYLE[2] : "border-white/30";
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!ok}
                    onClick={() => onPractice(f.id)}
                    className={`flex min-h-14 flex-col justify-between rounded-lg border p-1.5 text-left text-xs transition-colors hover:brightness-125 disabled:cursor-default disabled:opacity-40 ${tone}`}
                  >
                    <span className="leading-tight">{f.title}</span>
                    {!ok ? (
                      <span className="text-[10px] text-dim">講義「{LESSON_BY_ID[f.lesson].title}」のあと</span>
                    ) : g ? (
                      <span className="text-[10px] text-dim tabular-nums">
                        {g.tries}回・最高{pct(g.best)}
                        {g.bestSolo !== null ? `・ガイドなし${pct(g.bestSolo)}` : ""}
                      </span>
                    ) : (
                      <span className="text-[10px] text-dim">まだ解いていない</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {paused && (
        <section className="mb-4 rounded border border-gold/60 p-2">
          <p className="mb-2 text-sm">一時停止中の{mockTitle(paused)}がある。続きから解くか、やめると、ほかの試験を始められる。</p>
          <div className="flex flex-wrap items-center gap-3">
            <Btn onClick={() => onMock(paused.part)}>
              {mockTitle(paused)}の続きから（残り {mmss(mockLeft(paused, 0))}）
            </Btn>
            <QuitButton onQuit={onDiscardMock} label="この回をやめる（採点しない）" />
          </div>
        </section>
      )}

      <section className="mb-4">
        <h3 className="mb-1 text-gold">第2問・第3問の特訓</h3>
        <p className="mb-2 text-xs text-dim">
          模擬試験の第2問・第3問だけを、本番と同じ形（時間制限つき・ヒントなし）で解く。出題形式は、講義を受けた形式から毎回ランダムに選ぶ。結果は問題演習の「ガイドなし」の成績に入る。
        </p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PART_DRILLS) as MockPart[]).map((part) => (
            <Btn key={part} disabled={!!paused || !canPartDrill(state, part)} onClick={() => onMock(part)}>
              {part}特訓（{PART_DRILLS[part].minutes}分・{PART_DRILLS[part].points}点）
            </Btn>
          ))}
        </div>
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">模擬試験（60分・100点）</h3>
        {left.length > 0 ? (
          <p className="text-xs text-dim">
            すべての講義を受けると挑戦できる（あと{left.length}つ：
            {left
              .slice(0, 3)
              .map((l) => l.title)
              .join("、")}
            {left.length > 3 ? " ほか" : ""}）
          </p>
        ) : (
          <Btn disabled={!!paused} onClick={() => onMock()}>
            模擬試験に挑戦する
          </Btn>
        )}
        {state.mocks.length > 0 && (
          <div className="mt-2 text-xs">
            <p>
              自己ベスト <span className={`text-base ${best >= EXAM_PASS ? "text-gold" : ""}`}>{best}点</span>（{state.mocks.length}回受験）
            </p>
            <ul className="text-dim">
              {state.mocks
                .slice(-5)
                .reverse()
                .map((m, i) => (
                  <li key={i} className="tabular-nums">
                    {m.score}点（第1問 {m.parts[0]}・第2問 {m.parts[1]}・第3問 {m.parts[2]}）
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      <Btn variant="ghost" onClick={onClose}>
        店にもどる
      </Btn>
    </Win>
  );
}

export function DrillPanel({
  drill,
  accounts,
  onCheck,
  onNext,
  onQuit,
}: {
  drill: DrillSession;
  accounts: AccountName[];
  onCheck: (entry: Entry) => void;
  onNext: () => void;
  onQuit: () => void;
}) {
  const total = drill.questions.length;
  const title = drill.lesson ? `ドリル：${LESSON_BY_ID[drill.lesson].title}` : "苦手ドリル";

  if (drill.index >= total) {
    const correct = drill.results.filter(Boolean).length;
    return (
      <Win title={`${title} 結果`}>
        <p className="pop mb-2 text-4xl text-gold tabular-nums">
          {correct} / {total}
        </p>
        <div className="mb-3 flex gap-3 text-sm">
          <Portrait id="hoho" size={48} className="shrink-0" />
          <p>
            {correct === total ? "全問正解！ 苦手が得意に変わる瞬間じゃ。" : "間違えた問題は、次のドリルでまた出す。何度でも挑めば、必ず手が覚える。"}
          </p>
        </div>
        <Btn onClick={onNext}>試験対策にもどる</Btn>
      </Win>
    );
  }

  const q = drill.questions[drill.index];
  const result = drill.results[drill.index];
  return (
    <Win title={`${title}（${drill.index + 1} / ${total}）`}>
      <ProgressDots results={drill.results} current={drill.index} />
      <p className="mb-1 text-xs text-dim">
        {LESSON_BY_ID[q.lesson].title}
        <span className="ml-2 text-gold" aria-label={`難易度${difficultyOf(q)}`}>
          {"★".repeat(difficultyOf(q))}
          <span className="text-white/20">{"★".repeat(4 - difficultyOf(q))}</span>
        </span>
        <span className="ml-1">{DIFFICULTY_LABEL[difficultyOf(q)]}</span>
      </p>
      <QuizCard key={drill.index} q={q} accounts={accounts} result={result} mine={drill.answer} onCheck={onCheck}>
        <Btn onClick={onNext}>{drill.index + 1 < total ? "次の問題" : "結果を見る"}</Btn>
      </QuizCard>
      <QuitButton onQuit={onQuit} className="mt-4 block" />
    </Win>
  );
}
