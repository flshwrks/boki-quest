"use client";

import { useState } from "react";
import { type FillNote, type JournalNote, type NoteGroup, fillNotes, journalNotes, notesText } from "@/game/notes";
import type { GameState, LessonId } from "@/game/types";
import { MissDetail } from "./Question";
import { VoucherView } from "./VoucherView";
import { Trap, Why } from "./Why";
import { Btn, Portrait, Win } from "./ui";

/** クリップボードにコピーする。使えない環境なら、選んでコピーできる欄を出す */
export function CopyButton({ text, label }: { text: () => string; label: string }) {
  const [done, setDone] = useState(false);
  /** クリップボードが使えなかったときに、自分で選んでコピーする文 */
  const [fallback, setFallback] = useState<string | null>(null);
  const copy = async () => {
    const t = text();
    try {
      await navigator.clipboard.writeText(t);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch {
      setFallback(t);
    }
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <Btn variant="ghost" className="text-sm" onClick={copy}>
        {done ? "コピーしました ✓" : label}
      </Btn>
      {fallback !== null && (
        <textarea readOnly value={fallback} className="h-40 w-full rounded border border-white/30 bg-black/30 p-2 text-xs" onFocus={(e) => e.currentTarget.select()} />
      )}
    </span>
  );
}

/** 自分のメモ（書いて欄から出たら保存） */
function Memo({ value, onSave }: { value: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <label className="mb-2 block text-xs text-dim">
      自分のメモ（自分の言葉で書くと覚えやすい）
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== value && onSave(text)}
        placeholder="例：送料込み＝送料も売上に入れる。払った送料は別に発送費"
        className="mt-1 h-16 w-full rounded border border-white/30 bg-black/30 p-2 text-sm text-white"
      />
    </label>
  );
}

const Badge = ({ misses, resolved }: { misses: number; resolved: boolean }) => (
  <span className="ml-1 text-[11px]">
    <span className="text-ng">✕{misses}回</span>
    {resolved && <span className="ml-1 rounded bg-ok/20 px-1 text-ok">克服</span>}
  </span>
);

function JournalItem({ n }: { n: JournalNote }) {
  return (
    <li className={`rounded-lg border p-2 text-sm ${n.resolved ? "border-white/15 opacity-70" : "border-white/30"}`}>
      <p>
        {n.text}
        <Badge misses={n.misses} resolved={n.resolved} />
      </p>
      {n.doc && <VoucherView doc={n.doc} />}
      {n.answer && (
        <div className="mt-1">
          <MissDetail answer={n.answer} mine={n.given ?? null} />
        </div>
      )}
      {n.point && <Trap text={n.point} />}
    </li>
  );
}

function FillItem({ n }: { n: FillNote }) {
  return (
    <li className={`rounded-lg border p-2 text-sm ${n.resolved ? "border-white/15 opacity-70" : "border-white/30"}`}>
      <p>
        <span className="text-gold">{n.label}</span>
        <Badge misses={n.misses} resolved={n.resolved} />
      </p>
      {n.context && <p className="text-xs text-dim">{n.context}</p>}
      <p className="my-1 tabular-nums">
        正解 <b className="text-ok">{n.answer}</b>
        <span className="ml-3 text-dim">自分の答え {n.given || "（空欄）"}</span>
      </p>
      {n.why && <Why text={n.why} className="text-xs" />}
    </li>
  );
}

function Group<T extends { resolved: boolean }>({
  group,
  showAll,
  memo,
  onMemo,
  action,
  render,
}: {
  group: NoteGroup<T>;
  showAll: boolean;
  memo: string;
  onMemo: (text: string) => void;
  action: React.ReactNode;
  render: (item: T) => React.ReactNode;
}) {
  const items = group.items.filter((x) => showAll || !x.resolved);
  return (
    <details open={group.open > 0} className="mb-2 rounded-lg border border-white/20 p-2">
      <summary className="cursor-pointer">
        {group.title}
        <span className="ml-2 text-xs text-dim">
          {group.open > 0 ? <span className="text-ng">未克服 {group.open}</span> : <span className="text-ok">すべて克服</span>}・全{group.items.length}件
        </span>
      </summary>
      <div className="mt-2">
        {group.summary.length > 0 && (
          <details className="mb-2 text-xs">
            <summary className="cursor-pointer text-gold">要点・よくある間違い</summary>
            <ul className="mt-1 list-disc pl-5 text-dim">
              {group.summary.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </details>
        )}
        <Memo value={memo} onSave={onMemo} />
        <ul className="mb-2 flex flex-col gap-2">{items.map(render)}</ul>
        {action}
      </div>
    </details>
  );
}

/** 振り返りノート：間違えた問題を論点・形式ごとにまとめ、ポイントを見返す */
export function NotesPanel({
  state,
  onDrill,
  onPractice,
  onMemo,
  onClose,
}: {
  state: GameState;
  onDrill: (lesson: LessonId) => void;
  onPractice: (format: string) => void;
  onMemo: (key: string, text: string) => void;
  onClose: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const journal = journalNotes(state);
  const fills = fillNotes(state);
  const open = [...journal, ...fills].reduce((a, g) => a + g.open, 0);
  const total = [...journal, ...fills].reduce((a, g) => a + g.items.length, 0);
  const visible = <T,>(gs: NoteGroup<T>[]) => gs.filter((g) => showAll || g.open > 0);

  return (
    <Win title="振り返りノート">
      <div className="mb-3 flex gap-3 text-sm">
        <Portrait id="hoho" size={48} className="shrink-0" />
        <p>
          {total === 0
            ? "まだ間違えた問題はないぞ。模試やドリル、問題演習で間違えると、ここにポイントといっしょにたまっていく。"
            : open > 0
              ? `まだ克服していないのが${open}件。正解の仕訳を写すだけでなく、「⚠ つまずきやすい点」を自分の言葉でメモしてから、ドリルで解き直すと身につくぞ。`
              : "すべて克服済みじゃ！ 本番前に「すべて見る」で一度ながめておくとよい。"}
        </p>
      </div>
      <div className="mb-3 flex flex-wrap items-start gap-2">
        <Btn variant="ghost" className="text-sm" onClick={() => setShowAll((x) => !x)}>
          {showAll ? "未克服だけ見る" : "克服済みもすべて見る"}
        </Btn>
        <CopyButton label="ノートをコピー（未克服）" text={() => notesText(state)} />
        <CopyButton label="すべてコピー" text={() => notesText(state, true)} />
      </div>
      <p className="mb-3 text-xs text-dim">
        コピーした文は、Claude に貼ると苦手の分析や補足の解説を頼める。メモ帳やノートアプリに貼って残してもよい。間違えた問題に模試やドリルで正解すると「克服」になる。
      </p>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">第1問（仕訳）</h3>
        {visible(journal).length === 0 && <p className="text-xs text-dim">{showAll ? "まだ記録がない。" : "未克服の問題はない。"}</p>}
        {visible(journal).map((g) => {
          const lesson = g.target as LessonId;
          return (
            <Group
              key={g.id}
              group={g}
              showAll={showAll}
              memo={state.noteMemos[g.id] ?? ""}
              onMemo={(t) => onMemo(g.id, t)}
              render={(n) => <JournalItem key={n.text} n={n} />}
              action={
                <Btn className="text-sm" onClick={() => onDrill(lesson)}>
                  この論点をドリルで解き直す
                </Btn>
              }
            />
          );
        })}
      </section>

      <section className="mb-4">
        <h3 className="mb-1 text-gold">第2問・第3問</h3>
        {visible(fills).length === 0 && <p className="text-xs text-dim">{showAll ? "まだ記録がない。" : "未克服の空欄はない。"}</p>}
        {visible(fills).map((g) => {
          const format = g.target;
          return (
            <Group
              key={g.id}
              group={g}
              showAll={showAll}
              memo={state.noteMemos[g.id] ?? ""}
              onMemo={(t) => onMemo(g.id, t)}
              render={(n) => <FillItem key={n.key} n={n} />}
              action={
                <Btn className="text-sm" onClick={() => onPractice(format)}>
                  この形式を問題演習で解き直す
                </Btn>
              }
            />
          );
        })}
      </section>

      <Btn variant="ghost" onClick={onClose}>
        試験対策にもどる
      </Btn>
    </Win>
  );
}
