"use client";

import { useState } from "react";
import { type Entry, isEmptyEntry } from "@/engine/journal";
import { EXAM_PASS } from "@/game/logic";
import { accountChoices } from "@/content/examChoices";
import { FORMAT_BY_ID } from "@/content/examFormats";
import {
  MOCK_QUESTIONS,
  blankAnswerText,
  blankLabel,
  blankOrder,
  isEmptyBlank,
  mockFullParts,
  mockLeft,
  mockPartLabels,
  mockParts,
  mockScore,
  mockTitle,
  problemScore,
  sum,
} from "@/game/training";
import type { FillAnswer, FillBlank, FillCell, FillProblem, FillTable, MockSession } from "@/game/types";
import { Calculator, useCalcResults } from "./Calculator";
import { CbtEntryForm } from "./CbtEntryForm";
import { CbtFooter, CbtFrame, Countdown, ExamReview, QuestionNav, mmss } from "./ExamPanel";
import { MethodCard } from "./MethodCard";
import { CopyButton } from "./NotesPanel";
import { mockReportText } from "@/game/notes";
import { QuestionText } from "./Question";
import { Why } from "./Why";
import { Btn, Paper, Portrait, QuitButton, Win, fmt } from "./ui";

export const filled = (v: FillAnswer) => (Array.isArray(v) ? v.length > 0 : !!v && v.trim() !== "");

/** 空欄ひとつ。採点後は自分の答えと正誤、間違いなら正解を出す */
export function Blank({
  blank,
  value,
  onChange,
  result,
  prefix,
}: {
  blank: FillBlank;
  value: FillAnswer;
  /** 省くと入力できない（見直し用） */
  onChange?: (v: FillAnswer) => void;
  result?: boolean | null;
  prefix?: string;
}) {
  const graded = result !== undefined && result !== null;
  const locked = graded || !onChange;
  // 何も書かない欄が合っていたら、印をつけない（答案じゅうが◯だらけにならないように）
  const mark = graded && !(result && isEmptyBlank(blank)) && <span className={result ? "text-[#1e7a46]" : "text-[#c0392b]"}>{result ? "◯" : "✕"}</span>;
  const fix = graded && !result && <span className="block text-[11px] text-[#c0392b]">正解：{blankAnswerText(blank)}</span>;
  if (blank.kind === "multi") {
    const chosen = Array.isArray(value) ? value : [];
    return (
      <div>
        <div className="flex flex-wrap gap-1">
          {blank.options!.map((o) => {
            const on = chosen.includes(o);
            return (
              <button
                key={o}
                type="button"
                disabled={locked}
                aria-pressed={on}
                onClick={() => onChange?.(on ? chosen.filter((x) => x !== o) : [...chosen, o])}
                className={`rounded border px-1.5 py-0.5 text-[11px] ${on ? "border-[#2f3f6f] bg-[#2f3f6f] text-white" : "border-[#b8bfd3] bg-white"}`}
              >
                {o}
              </button>
            );
          })}
          {mark}
        </div>
        {fix}
      </div>
    );
  }
  const input =
    blank.kind === "select" ? (
      <select
        value={typeof value === "string" ? value : ""}
        disabled={locked}
        onChange={(e) => onChange?.(e.target.value || null)}
        className="rounded border border-[#8a93ad] bg-[#fffbe6] px-1 py-0.5"
        aria-label="摘要を選ぶ"
      >
        <option value="">（選ぶ）</option>
        {blank.options!.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    ) : (
      <input
        inputMode={blank.signed ? "text" : "numeric"}
        value={typeof value === "string" ? value : ""}
        disabled={locked}
        onChange={(e) => onChange?.(e.target.value)}
        className="w-24 rounded border border-[#8a93ad] bg-[#fffbe6] px-1 py-0.5 text-right tabular-nums"
        aria-label="金額"
      />
    );
  return (
    <span className="inline-block">
      <span className="inline-flex items-center gap-1">
        {prefix}
        {input}
        {mark}
      </span>
      {fix}
    </span>
  );
}

/** 表ひとつ。数字の列は右寄せにする */
function Table({
  table,
  problem,
  values,
  onChange,
  results,
  active,
}: {
  table: FillTable;
  problem: FillProblem;
  /** 省くと読むだけの表（問題として与える表） */
  values?: FillAnswer[];
  onChange?: (blank: number, v: FillAnswer) => void;
  results?: (boolean | null)[];
  /** ガイドで今埋めている空欄。枠で目立たせる */
  active?: number;
}) {
  const isNumber = (c: FillCell) => (typeof c === "string" ? /^[△\d,]+$/.test(c) : problem.blanks[c.blank].kind === "amount");
  return (
    <div className="mb-3 overflow-x-auto">
      {table.title && <p className="mb-1 text-sm font-bold">{table.title}</p>}
      <table className="w-full border-collapse bg-white text-xs sm:text-sm">
        {table.head && (
          <thead>
            <tr>
              {table.head.map((h, i) => (
                <th key={i} className="border border-[#b8bfd3] bg-[#dfe4f2] px-1.5 py-1 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {table.rows.map((row, r) => (
            <tr
              key={r}
              className={
                r === table.rows.length - 1 && row.every((c) => typeof c === "string") && row.includes("") ? "border-t-2 border-[#2f3f6f]" : ""
              }
            >
              {row.map((c, i) => (
                <td
                  key={i}
                  data-blank={typeof c === "string" ? undefined : c.blank}
                  className={`border border-[#b8bfd3] px-1.5 py-1 ${isNumber(c) ? "text-right tabular-nums" : ""} ${
                    typeof c !== "string" && c.blank === active ? "bg-[#fff1b8] outline-3 outline-[#e0a800]" : ""
                  }`}
                >
                  {typeof c === "string" ? (
                    c
                  ) : c.blank === active && results?.[c.blank] == null ? (
                    <span className="font-bold text-[#8a5a00]">？</span>
                  ) : (
                    <Blank
                      blank={problem.blanks[c.blank]}
                      value={values?.[c.blank] ?? null}
                      onChange={onChange && ((v) => onChange(c.blank, v))}
                      result={results?.[c.blank]}
                      prefix={c.prefix}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 答案用紙の表だけ（下書きのときに、用紙に印刷された数字を見る用。空欄は入力できない） */
export function SheetPreview({ problem }: { problem: FillProblem }) {
  return (
    <>
      {problem.sheet.map((t, i) => (
        <Table key={i} table={t} problem={problem} />
      ))}
    </>
  );
}

/** 問題文と、問題として与える表・決算整理事項（答案用紙より上の部分） */
export function ProblemContext({ problem }: { problem: FillProblem }) {
  return (
    <>
      {problem.lead.map((l) => (
        <p key={l} className="mb-1 text-sm">
          {l}
        </p>
      ))}
      {problem.given?.map((t, i) => (
        <Table key={i} table={t} problem={problem} />
      ))}
      {problem.items && (
        <div className="mb-3 rounded border border-[#b8bfd3] bg-white p-2 text-sm">
          <p className="mb-1 font-bold">{problem.itemsTitle ?? "決算整理事項"}</p>
          <ol className="list-decimal pl-5">
            {problem.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

/** 穴埋め問題（第2問・第3問）の画面 */
export function FillSheet({
  problem,
  values,
  onChange,
  results,
  active,
}: {
  problem: FillProblem;
  values: FillAnswer[];
  /** 省くと見直し用（入力できない） */
  onChange?: (blank: number, v: FillAnswer) => void;
  results?: (boolean | null)[];
  active?: number;
}) {
  return (
    <div>
      <p className="mb-1 font-bold">
        {problem.title}（{problemScore(problem)}点）
      </p>
      <ProblemContext problem={problem} />
      {problem.sheet.map((t, i) => (
        <Table key={`s${i}`} table={t} problem={problem} values={values} onChange={onChange} results={results} active={active} />
      ))}
    </div>
  );
}

/** 始める前の説明（模擬試験と、大問だけの特訓） */
function Intro({ mock, onBegin, onQuit }: { mock: MockSession; onBegin: () => void; onQuit: () => void }) {
  return (
    <Win title={mock.part ? mockTitle(mock) : "模擬試験（日商簿記3級）"}>
      <div className="flex gap-3">
        <Portrait id="hoho" size={64} className="shrink-0" />
        <div className="text-sm">
          {mock.part ? (
            <>
              <p>{mock.part}だけを、本番と同じ形で解く特訓じゃ。出題形式は毎回ランダムに選ぶぞ。</p>
              <ul className="mt-2 list-disc pl-5">
                <li>
                  出題：{mock.problems.map((p) => p.title).join("・")}（{mockFullParts(mock)[0]}点）
                </li>
                <li>制限時間{mock.minutes}分。ヒントはなし。最後に「提出する」で採点する</li>
                <li>結果は模擬試験の成績には入らず、問題演習の「ガイドなし」の成績に記録する</li>
              </ul>
            </>
          ) : (
            <>
              <p>本試験と同じ配分の模擬試験じゃ。店のことは忘れて、試験会場にいるつもりで解いてみよう。</p>
              <ul className="mt-2 list-disc pl-5">
                <li>第1問：仕訳 {MOCK_QUESTIONS}問（各3点・45点）。勘定科目は、本番と同じく問題ごとの選択肢から選ぶ</li>
                <li>第2問：勘定記入と補助簿（20点）</li>
                <li>第3問：決算整理後の財務諸表（35点）</li>
                <li>制限時間60分・{EXAM_PASS}点以上で合格ライン。ヒントはなし</li>
                <li>問題は行き来できる。最後に「提出する」で採点する</li>
              </ul>
              <p className="mt-2 text-dim">数字は毎回変わるから、何度でも挑戦できるぞ。</p>
            </>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Btn onClick={onBegin}>{mock.part ? "特訓を始める" : "試験を始める"}</Btn>
        <Btn variant="ghost" onClick={onQuit}>
          試験対策にもどる
        </Btn>
      </div>
    </Win>
  );
}

/** 一時停止中。タイマーは止まり、問題と答案は見えない */
function Paused({ mock, onResume, onSuspend, onQuit }: { mock: MockSession; onResume: () => void; onSuspend: () => void; onQuit: () => void }) {
  return (
    <Win title={`${mockTitle(mock)}（一時停止中）`}>
      <div className="flex gap-3">
        <Portrait id="hoho" size={64} className="shrink-0" />
        <div className="text-sm">
          <p>
            タイマーは止まっておる。残り時間は <b className="tabular-nums">{mmss(mockLeft(mock, Date.now()))}</b> じゃ。
          </p>
          <p className="mt-1 text-dim">止めている間は問題が見えないようにしてある。ここまでの答えは残っているから、再開すれば続きから解ける。</p>
          <p className="mt-1 text-dim">試験対策の画面に戻ったり、ゲームを閉じたりしても、あとで「{mockTitle(mock)}の続きから」で再開できるぞ。</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Btn onClick={onResume}>再開する</Btn>
        <Btn variant="ghost" onClick={onSuspend}>
          試験対策にもどる（あとで続きから）
        </Btn>
        <QuitButton onQuit={onQuit} label="この回をやめる（採点しない）" />
      </div>
    </Win>
  );
}

function Result({ mock, onFinish }: { mock: MockSession; onFinish: () => void }) {
  const score = mockScore(mock);
  const parts = mockParts(mock);
  const full = mockFullParts(mock);
  const g = mock.graded!;
  const labels = mockPartLabels(mock);
  // 合格ラインは本番と同じ7割（特訓はその大問の満点の7割）
  const passed = score >= (sum(full) * EXAM_PASS) / 100;
  const ratios = parts.map((p, i) => p / full[i]);
  const weakest = labels[ratios.indexOf(Math.min(...ratios))];
  const advice = {
    第1問: "第1問の仕訳で点を落としておる。「苦手ドリル」で間違えた論点を固めるのが近道じゃ。",
    第2問: "第2問が弱いのう。試験対策の講義「勘定記入と締め切り」「補助簿の選び方」を読み直そう。",
    第3問: "第3問が伸びしろじゃ。決算整理仕訳を1つずつ書いてから、表の数字を埋めるとミスが減るぞ。",
  }[weakest];
  return (
    <Win title={`${mockTitle(mock)}の結果`}>
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <div className={`pop text-5xl tabular-nums ${passed ? "text-gold" : "text-ng"}`}>{score}点</div>
        <div className="text-sm">
          <p className={`text-xl ${passed ? "text-ok" : "text-ng"}`}>
            {passed ? "合格ライン突破！" : score >= sum(full) / 2 ? "あと少し！" : "ここから伸ばそう"}
          </p>
          {parts.map((p, i) => (
            <p key={i} className="tabular-nums">
              {labels[i]} {p} / {full[i]}点
            </p>
          ))}
        </div>
      </div>
      <div className="mb-3 flex gap-3 text-sm">
        <Portrait id="hoho" size={48} className="shrink-0" />
        <p>
          {passed && score === sum(full)
            ? "満点じゃと！？ もう教えることはないのう…いや、本番まで油断は禁物じゃ。"
            : passed
              ? `見事じゃ！ ${advice}`
              : advice}
        </p>
      </div>
      {mock.questions.length > 0 && (
        <details className="mb-2">
          <summary className="cursor-pointer text-sm">第1問を見直す</summary>
          <div className="mt-2">
            <ExamReview questions={mock.questions} answers={mock.answers} graded={g.questions} />
          </div>
        </details>
      )}
      {mock.problems.map((p, i) => {
        const format = p.format ? FORMAT_BY_ID.get(p.format) : undefined;
        return (
          <details key={i} className="mb-2">
            <summary className="cursor-pointer text-sm">{p.title}を見直す</summary>
            {format && (
              <div className="mt-2">
                <MethodCard format={format} />
              </div>
            )}
            <Paper className="mt-2">
              <FillSheet problem={p} values={mock.fills[i]} results={g.fills[i]} />
            </Paper>
            <WrongBlanks problem={p} results={g.fills[i]} />
          </details>
        );
      })}
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <Btn onClick={onFinish}>試験対策にもどる</Btn>
        <CopyButton label="この回の結果をコピー" text={() => mockReportText(mock)} />
      </div>
      <p className="mt-2 text-xs text-dim">間違えた問題と空欄は、試験対策の「振り返りノート」にポイントといっしょにたまっている。</p>
    </Win>
  );
}

/** 第1問（仕訳）は問題ごと、第2問・第3問は大問ごとにページを分ける */
export function MockExamPanel({
  mock,
  onBegin,
  onAnswer,
  onFill,
  onGrade,
  onFinish,
  onPause,
  onResume,
  onSuspend,
  onQuit,
}: {
  mock: MockSession;
  onBegin: (now: number) => void;
  onAnswer: (index: number, entry: Entry) => void;
  onFill: (problem: number, blank: number, value: FillAnswer) => void;
  onGrade: () => void;
  onFinish: () => void;
  /** 一時停止する・再開する（時刻を渡す） */
  onPause: (now: number) => void;
  onResume: (now: number) => void;
  /** 一時停止したまま試験対策に戻る（あとで続きから） */
  onSuspend: (now: number) => void;
  /** 途中でやめる（採点も記録もしない） */
  onQuit: () => void;
}) {
  const [page, setPage] = useState(0);
  const [calc, addCalc] = useCalcResults();
  if (mock.graded) return <Result mock={mock} onFinish={onFinish} />;
  if (mock.startedAt === null) return <Intro mock={mock} onBegin={() => onBegin(Date.now())} onQuit={onQuit} />;
  if (mock.paused) return <Paused mock={mock} onResume={() => onResume(Date.now())} onSuspend={() => onSuspend(Date.now())} onQuit={onQuit} />;

  const n = mock.questions.length;
  const pages = n + mock.problems.length;
  const answered = (i: number) => {
    if (i < n) {
      const a = mock.answers[i];
      return !!a && !isEmptyEntry(a);
    }
    // 本番どおり何も書かない欄もあるので、全部埋まったかでは決めない（どの欄が空のままでよいかが分かってしまう）。1つでも書いたら解答済み
    return mock.fills[i - n].some(filled);
  };
  const unanswered = Array.from({ length: pages }, (_, i) => i).filter((i) => !answered(i)).length;
  const label = (i: number) => (i < n ? String(i + 1) : mock.problems[i - n].short);

  return (
    <CbtFrame
      title={mockTitle(mock)}
      right={
        <span className="inline-flex items-center gap-2">
          <Countdown startedAt={mock.startedAt} minutes={mock.minutes} usedMs={mock.usedMs} onTimeUp={onGrade} />
          <button type="button" className="rounded border border-[#8a93ad] px-2 text-xs" onClick={() => onPause(Date.now())}>
            一時停止
          </button>
        </span>
      }
    >
      <QuestionNav count={pages} index={page} answered={answered} onSelect={setPage} label={label} />
      <div className="mb-1">
        <Calculator onResult={addCalc} />
      </div>
      {page < n ? (
        <>
          <p className="mb-1 text-xs text-[#55607a]">第1問（{page + 1}）　次の取引について仕訳しなさい。（3点）</p>
          <QuestionText q={mock.questions[page]} className="mb-3 rounded border border-[#b8bfd3] bg-white p-2" />
          <CbtEntryForm key={page} accounts={accountChoices(mock.questions[page])} initial={mock.answers[page]} onChange={(entry) => onAnswer(page, entry)} chips={calc} />
        </>
      ) : (
        <FillSheet problem={mock.problems[page - n]} values={mock.fills[page - n]} onChange={(b, v) => onFill(page - n, b, v)} />
      )}
      <CbtFooter index={page} count={pages} onSelect={setPage} unanswered={unanswered} onGrade={onGrade} />
      <div className="mt-3 text-right [&_button]:text-[#55607a]">
        <QuitButton onQuit={onQuit} label="試験をやめる（採点しない）" />
      </div>
    </CbtFrame>
  );
}

/** 採点のあと、まちがえた欄だけを、正解・求め方・つまずきやすい点つきで並べる */
export function WrongBlanks({ problem, results }: { problem: FillProblem; results: boolean[] }) {
  const wrong = blankOrder(problem).filter((b) => !results[b]);
  if (wrong.length === 0) return null;
  return (
    <div className="mt-2 mb-3 text-sm">
      <p className="mb-1 text-gold">まちがえた欄の求め方（{wrong.length}欄）</p>
      <ul className="space-y-1">
        {wrong.map((b) => (
          <li key={b} className="rounded border border-white/20 p-2">
            <span className="text-gold">{blankLabel(problem, b)}</span>（正解：{blankAnswerText(problem.blanks[b])}）{problem.blanks[b].points === 0 && <span className="text-xs opacity-70">配点なし</span>}
            {problem.blanks[b].why && <Why text={problem.blanks[b].why} className="mt-1 text-xs" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
