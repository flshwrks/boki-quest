"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { balanceIn, netBalances } from "@/engine/ledger";
import type { AccountName } from "@/engine/accounts";
import { sumAmounts } from "@/engine/journal";
import { EXAM_BANK } from "@/content/examBank";
import { LESSON_BY_ID } from "@/content/lessons";
import { LEVELS, dateLabel } from "@/content/world";
import {
  advance,
  afterResult,
  startOrder,
  finishReport,
  beginExam,
  examScore,
  finishExam,
  gradeExam,
  setExamAnswer,
  EXAM_PASS,
  answerQuiz,
  choose,
  closeDay,
  newGame,
  nextDay,
  submitEntry,
  turnLessonPage,
  skipLesson,
  setDecor,
  startUpgrade,
  toggleAutoPost,
  unlockedAccounts,
  takeHint,
} from "@/game/logic";
import {
  type CloudSyncStatus,
  type LocalSave,
  clearGame,
  fetchCloud,
  getCloudBase,
  getPasscode,
  loadGame,
  pushCloud,
  reconcile,
  saveGame,
  setCloudBase,
  setPasscode,
  storageGet,
  storageSet,
} from "@/game/save";
import {
  afterLesson,
  beginMock,
  checkDrill,
  closeTraining,
  finishMock,
  gradeMock,
  mockScore,
  nextDrill,
  openTraining,
  setMockAnswer,
  setMockFill,
  startDrill,
  openNotes,
  closeNotes,
  setNoteMemo,
  startMock,
  pauseMock,
  resumeMock,
  suspendMock,
  discardPausedMock,
  setDrillLevel,
  startPractice,
  checkPracticeStep,
  nextPracticeStep,
  setPracticeFill,
  gradePractice,
  quitTraining,
  checkGuide,
  guideBlank,
  setGuide,
  finishPractice,
  startPrepLesson,
} from "@/game/training";
import type { CharacterId, GameState, LessonId, Phase } from "@/game/types";
import { repTier } from "@/content/upgrades";
import { ACHIEVEMENTS, type Achievement, withAchievements } from "@/content/achievements";
import { BookModal, type Tab as BookTab } from "./BookModal";
import { ReportPanel, WorksheetPanel } from "./ClosingPanels";
import { ExamPanel } from "./ExamPanel";
import { MockExamPanel } from "./MockExamPanel";
import { PracticePanel } from "./PracticePanel";
import { DrillPanel, TrainingHub } from "./TrainingPanels";
import { NotesPanel } from "./NotesPanel";
import { accountChoices } from "@/content/examChoices";
import { type InputMode, JournalInput } from "./JournalInput";
import { LedgerViz } from "./LedgerViz";
import { LessonView } from "./LessonView";
import { DayEndPanel, DayStartPanel, EventPanel, LessonDonePanel, LevelUpPanel, MonthEndPanel, ReplyPanel, ResultPanel } from "./Panels";
import { Scene, type SceneFx, type TimeOfDay } from "./Scene";
import { play, setSoundEnabled } from "./sfx";
import { AnimatedNumber, Btn, Modal, Portrait, SpriteStylePicker, Win, fmt } from "./ui";

const SOUND_KEY = "boki-quest-sound";
const DEFAULT_SHOP = "星のしずく";
const INPUT_KEY = "boki-quest-input";
const CLOUD_CHECKPOINTS = new Set(["dayStart", "dayEnd", "monthEnd", "levelUp", "training"]);

/** クラウドへ送る区切りか。決まった場面のほか、審査・模試の採点のあと */
const isCheckpoint = (p: Phase) => CLOUD_CHECKPOINTS.has(p.kind) || (p.kind === "exam" && !!p.exam.graded) || (p.kind === "mock" && !!p.mock.graded);
const rand = Math.random;

/** 場面に合わせた時間帯・感情アイコン・お金のポップアップ・キャラクターの動き */
function sceneOf(state: GameState): { time: TimeOfDay; fx: SceneFx } {
  const p = state.phase;
  switch (p.kind) {
    case "dayStart":
      return { time: "morning", fx: { banner: state.closingFrom !== null ? "決算日" : dateLabel(state.day), mood: "happy", moodKey: state.day } };
    case "dayEnd":
    case "monthEnd":
      return { time: "evening", fx: { emote: "💤", mood: "sleepy" } };
    case "event":
      return { time: "day", fx: { emote: p.event.speaker === "hoho" ? undefined : "！", mood: "talk", moodKey: state.journal.length } };
    case "journal": {
      // 間違えたら汗をかいてあわてる。考え中は首をかしげる
      const oops = p.session.feedback !== null && p.session.attempts > 0;
      return { time: "day", fx: oops ? { emote: "💦", mood: "oops", moodKey: p.session.attempts } : { emote: "…", mood: "think" } };
    }
    case "reply":
      return { time: "day", fx: { emote: "💭", mood: "talk" } };
    case "lesson":
      return { time: "day", fx: { mood: "talk", moodKey: p.page } };
    case "levelUp":
      return { time: "day", fx: { emote: "🎉", mood: "cheer" } };
    case "training":
      return { time: "day", fx: { emote: "📚", mood: "talk" } };
    case "drill": {
      const r = p.drill.results[p.drill.index];
      if (r === undefined) return { time: "day", fx: { emote: "🎉", mood: "cheer" } };
      if (r === null) return { time: "day", fx: { emote: "…", mood: "think" } };
      return { time: "day", fx: r ? { emote: "♪", mood: "happy", moodKey: p.drill.index } : { emote: "💦", mood: "oops", moodKey: p.drill.index } };
    }
    case "exam":
    case "mock":
    case "practice":
      return { time: "day", fx: { mood: "think" } };
    case "result": {
      const { debit, credit } = p.info.tx.answer;
      const isMoney = (a: AccountName) => a === "現金" || a === "普通預金";
      const delta = sumAmounts(debit.filter((l) => isMoney(l.account))) - sumAmounts(credit.filter((l) => isMoney(l.account)));
      const popup =
        delta === 0 ? undefined : { key: state.journal.length, text: `${delta > 0 ? "+" : "−"}${fmt(Math.abs(delta))}円`, good: delta > 0 };
      return { time: "day", fx: { emote: "♪", popup, mood: "happy", moodKey: state.journal.length } };
    }
    default:
      return { time: "day", fx: {} };
  }
}

function speakerOf(state: GameState): CharacterId | undefined {
  const p = state.phase;
  switch (p.kind) {
    case "event":
      return p.event.speaker;
    case "reply":
      return p.speaker;
    case "journal":
      return p.session.speaker;
    case "result":
      return p.speaker;
    case "lesson":
      return "hoho";
    case "exam":
      return "luke";
    case "worksheet":
    case "report":
    case "training":
    case "drill":
      return "hoho";
    default:
      return undefined;
  }
}

/** 試験対策の最中か。このあいだは店の数字・場面・帳簿を隠して、問題に集中できるようにする */
function inTraining(p: GameState["phase"]): boolean {
  switch (p.kind) {
    case "training":
    case "drill":
    case "mock":
    case "practice":
    case "notes":
      return true;
    case "lesson":
    case "lessonDone":
      return p.returnTo === "training";
    default:
      return false;
  }
}

type CloudStatus = CloudSyncStatus | "off" | "checking";

const CLOUD_LABEL: Record<CloudStatus, string> = {
  off: "未接続（この端末だけに保存）",
  checking: "確認中…",
  ok: "接続中（ほかの端末と同期）",
  unauthorized: "合言葉が違います",
  offline: "つながりません（この端末には保存されています）",
  conflict: "ほかの端末のセーブと進み具合が分かれています",
};

function CloudPanel({ status, onConnect }: { status: CloudStatus; onConnect: (passcode: string) => void }) {
  const [passcode, setPasscodeInput] = useState("");
  return (
    <div className="mt-4 border-t border-white/20 pt-3 text-sm">
      <p className="mb-1">
        ☁ クラウド保存：<span className={status === "ok" ? "text-ok" : status === "off" ? "text-dim" : "text-ng"}>{CLOUD_LABEL[status]}</span>
      </p>
      {status !== "ok" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (passcode.trim()) onConnect(passcode.trim());
          }}
        >
          <input
            value={passcode}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="合言葉"
            aria-label="クラウド保存の合言葉"
            autoComplete="off"
            className="min-w-0 flex-1 rounded border-2 border-white/60 bg-black/30 px-3 py-1.5"
          />
          <Btn variant="ghost" type="submit">
            接続
          </Btn>
        </form>
      )}
    </div>
  );
}

/** ほかの端末とセーブが分かれたときの、どちらで続けるかの選択 */
interface Fork {
  local: GameState;
  remote: GameState;
  rev: number;
}

const summary = (s: GameState) => `${LEVELS[s.level].name}・${dateLabel(s.day)}・仕訳${s.journal.length}件`;
/** どちらが先まで進んでいるか（日付、同じ日なら記帳の数） */
const ahead = (a: GameState, b: GameState) => a.day > b.day || (a.day === b.day && a.journal.length > b.journal.length);

function ForkPanel({ fork, onPick }: { fork: Fork; onPick: (which: "local" | "remote") => void }) {
  const options = [
    { which: "local" as const, label: "この端末のセーブ", state: fork.local, other: fork.remote },
    { which: "remote" as const, label: "クラウドのセーブ（ほかの端末で進めた分）", state: fork.remote, other: fork.local },
  ];
  return (
    <div className="mb-4 text-sm">
      <p className="mb-2">ほかの端末と進み具合が分かれておるぞ。どちらで続けるかの？ 選ばなかったほうは消えて、両方の端末がそろう。</p>
      <div className="flex flex-col gap-2">
        {options.map(({ which, label, state, other }) => {
          const front = ahead(state, other);
          return (
            <Btn key={which} variant={front ? undefined : "ghost"} className="w-full text-left" onClick={() => onPick(which)}>
              {label}：{summary(state)}
              {front && "（こちらが先まで進んでいる）"}
            </Btn>
          );
        })}
      </div>
    </div>
  );
}

function Title({
  saved,
  cloud,
  fork,
  onPick,
  onContinue,
  onNew,
  onConnect,
}: {
  saved: LocalSave | null;
  cloud: CloudStatus;
  fork: Fork | null;
  onPick: (which: "local" | "remote") => void;
  onContinue: () => void;
  onNew: (name: string) => void;
  onConnect: (passcode: string) => void;
}) {
  const [name, setName] = useState(DEFAULT_SHOP);
  const submitName = () => onNew(name.trim() || DEFAULT_SHOP);
  const [confirming, setConfirming] = useState(false);
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 py-10">
      <div className="text-center">
        <div className="mb-3 flex items-end justify-center gap-3">
          <Portrait id="gantetsu" size={64} />
          <Portrait id="hoho" size={64} className="bob" />
          <Portrait id="allen" size={64} />
        </div>
        <h1 className="text-4xl text-gold sm:text-5xl">ボキクエ</h1>
        <p className="mt-1 text-dim">〜 道具屋の帳簿 〜</p>
        <p className="mt-3 text-sm">道具屋を経営しながら、日商簿記3級を身につけよう</p>
      </div>
      <Win className="w-full">
        {fork && <ForkPanel fork={fork} onPick={onPick} />}
        {saved && !fork && !confirming && (
          <div className="mb-4">
            {/* クラウドを確かめ終わるまでは待つ（古いセーブで始めないように） */}
            <Btn className="w-full" onClick={onContinue} disabled={cloud === "checking"}>
              つづきから（{saved.state.shopName}・{LEVELS[saved.state.level].name}・{dateLabel(saved.state.day)}）
            </Btn>
          </div>
        )}
        {confirming ? (
          <div className="text-sm">
            <p className="mb-3">いまのセーブデータは消えてしまうぞ。本当にはじめからにするかの？</p>
            <div className="flex gap-2">
              <Btn onClick={submitName}>はじめからにする</Btn>
              <Btn variant="ghost" onClick={() => setConfirming(false)}>
                やめる
              </Btn>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (saved) setConfirming(true);
              else submitName();
            }}
          >
            <label className="mb-1 block text-sm" htmlFor="shop">
              お店の名前
            </label>
            <input
              id="shop"
              value={name}
              maxLength={12}
              onChange={(e) => setName(e.target.value)}
              className="mb-3 w-full rounded border-2 border-white/60 bg-black/30 px-3 py-2"
            />
            <button type="submit" className="w-full rounded border-2 border-gold px-4 py-2 text-gold hover:bg-gold/10">
              はじめから
            </button>
          </form>
        )}
        <CloudPanel status={cloud} onConnect={onConnect} />
        <SpriteStylePicker className="mt-3 border-t border-white/20 pt-3" />
      </Win>
      <Link href="/grade2" className="text-sm text-dim underline hover:text-white">
        2級編（準備中）
      </Link>
      {/* 更新が届いているかを見分ける版の番号（コミット番号とビルド日時） */}
      <p className="text-xs text-dim tabular-nums">
        Ver. {process.env.APP_VERSION}（{process.env.APP_BUILT_AT} ビルド）
      </p>
    </main>
  );
}

/** 同じ種類の場面の中で、先頭に戻したい区切り（講義のページ・ドリルの問題） */
function pageOf(phase: Phase): number | string {
  if (phase.kind === "lesson") return phase.page;
  if (phase.kind === "drill") return phase.drill.index;
  return "";
}

export default function GameApp() {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<LocalSave | null>(null);
  const [cloud, setCloud] = useState<CloudStatus>("off");
  const passcodeRef = useRef("");
  const [fork, setFork] = useState<Fork | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [book, setBook] = useState<BookTab | null>(null);
  const [toast, setToast] = useState<Achievement[]>([]);
  const [ledger, setLedger] = useState(false);
  const [sound, setSound] = useState(true);
  // 仕訳の入力方式。null なら Lv に合わせて自動（Lv3から本番と同じCBT形式）
  const [inputPref, setInputPref] = useState<InputMode | null>(null);

  /** クラウドにつなぎ、端末よりクラウドのセーブが新しければ「つづきから」をそちらにする */
  /** クラウドのセーブと、この端末のセーブ（local）をそろえる。両方で進めて分かれていたら、タイトルで選んでもらう */
  /** そのセーブで続けることにして、クラウドとそろえた版を記録する（state を省くと、次の保存でクラウドを上書きする） */
  const adopt = (chosen: GameState, rev: number, followCloud: boolean) => {
    setCloudBase(rev, followCloud ? chosen : undefined);
    setSaved({ state: chosen, savedAt: saveGame(chosen) });
  };

  const syncCloud = async (local: GameState | null = loadGame()?.state ?? null) => {
    const res = await fetchCloud(passcodeRef.current);
    if (res.status !== "ok") {
      setCloud(res.status);
      return;
    }
    setCloud("ok");
    const remote = res.save?.state ?? null;
    const way = reconcile(local, remote, res.savedAt, getCloudBase());
    if (way === "remote" && remote) {
      adopt(remote, res.savedAt, true);
      // 遊んでいる途中なら、ほかの端末で進めたところへ移る
      setState((s) => s && remote);
    } else if (way === "ask" && local && remote) {
      setFork({ local, remote, rev: res.savedAt });
      setState(null);
    }
  };

  const connectCloud = (passcode: string) => {
    passcodeRef.current = passcode;
    setPasscode(passcode);
    setCloud("checking");
    void syncCloud();
  };

  const pick = (which: "local" | "remote") => {
    if (!fork) return;
    const chosen = which === "local" ? fork.local : fork.remote;
    adopt(chosen, fork.rev, which === "remote");
    setFork(null);
    if (which === "local") void pushToCloud(chosen);
  };

  // ほかの端末で遊んで戻ってきたときも、クラウドを確かめる（開いたままのタブが古いまま進まないように）
  const onVisible = useEffectEvent(() => {
    // 模擬試験の途中でほかのアプリやタブに移ったら、一時停止する（閉じたときも、戻ってきたときに続きから解ける）
    if (document.visibilityState === "hidden") update((s) => pauseMock(s, Date.now()));
    if (document.visibilityState === "visible" && passcodeRef.current && !fork) void syncCloud();
  });
  useEffect(() => {
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    setSaved(loadGame());
    const passcode = getPasscode();
    if (passcode) void connectCloud(passcode);
    const on = storageGet(SOUND_KEY) !== "off";
    setSound(on);
    setSoundEnabled(on);
    const pref = storageGet(INPUT_KEY);
    if (pref === "card" || pref === "cbt") setInputPref(pref);
    setLoaded(true);
  }, []);

  // 操作のたびに書き込まず、少し待ってからまとめて保存する。タブを閉じる前には必ず保存する
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => saveGame(state), 400);
    const flush = () => saveGame(state);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [state]);

  const pushToCloud = async (s: GameState) => {
    const res = await pushCloud(passcodeRef.current, s, getCloudBase().rev);
    if (res.status === "ok" && res.savedAt) setCloudBase(res.savedAt, s);
    // ほかの端末が先に保存していたら、どちらで続けるかをそろえ直す
    else if (res.status === "conflict") void syncCloud(s);
    else setCloud(res.status);
  };

  // クラウドへは、一日の始まりと終わり・月末・昇格・審査の採点のときだけ送る。細かな進み具合は端末に保存されている
  const checkpoint = state && isCheckpoint(state.phase) ? `${state.day}:${state.phase.kind}` : null;
  useEffect(() => {
    if (!state || !checkpoint || cloud !== "ok") return;
    const timer = setTimeout(() => void pushToCloud(state), 1000);
    return () => clearTimeout(timer);
    // 区切り（checkpoint）が変わったときだけ送るので、state そのものは依存に入れない
  }, [checkpoint, cloud]);

  // 帳簿の集計は仕訳が増えたときだけやり直す（審査の入力中などは使い回す）
  const journal = state?.journal;
  const entries = useMemo(() => (journal ?? []).map((r) => r.entry), [journal]);
  const net = useMemo(() => netBalances(entries), [entries]);
  const phase = state?.phase;
  const highlight = useMemo(
    () => (phase?.kind === "result" ? [...phase.info.tx.answer.debit, ...phase.info.tx.answer.credit].map((l) => l.account) : []),
    [phase],
  );

  // 実績：進行のたびに判定して state に記録する（update / commit）。ここでは増えた分をお知らせするだけ
  const earnedCount = state?.achievements.length ?? null;
  const shownCount = useRef<number | null>(null);
  useEffect(() => {
    const prev = shownCount.current;
    shownCount.current = earnedCount;
    // セーブを読み込んだときは知らせない
    if (prev === null || earnedCount === null || earnedCount <= prev || !state) return;
    const ids = state.achievements.slice(prev);
    setToast(ACHIEVEMENTS.filter((a) => ids.includes(a.id)));
    play("fanfare");
    // 実績の数が増えたときだけ知らせるので、state そのものは依存に入れない
  }, [earnedCount]);
  useEffect(() => {
    if (toast.length === 0) return;
    const timer = setTimeout(() => setToast([]), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // 場面が進んだら（次の取引・講義の次のページ・ドリルの次の問題など）、ページの先頭に戻す。
  // 下までスクロールして記帳したあと、毎回手で上に戻さなくてよいように
  // 朝の画面でノエルが仕入れを記帳したときは、注文の欄から動かさない
  const posts = state?.phase.kind === "dayStart" ? "" : state?.journal.length;
  const scene = state && [state.day, state.phase.kind, posts, state.queue.length, pageOf(state.phase)].join(":");
  useEffect(() => {
    if (!scene || window.scrollY === 0) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }, [scene]);

  const prevPhase = state?.phase.kind;
  useEffect(() => {
    if (prevPhase === "result") play("correct");
    if (prevPhase === "levelUp") play("fanfare");
  }, [prevPhase]);

  if (!loaded) return null;
  if (!state) {
    return (
      <Title
        saved={saved}
        cloud={cloud}
        fork={fork}
        onPick={pick}
        onConnect={connectCloud}
        // 模擬試験の途中で閉じていたら、最後に保存した時刻で一時停止しておく（閉じている間に時間が減らないように）
        onContinue={() => saved && setState(pauseMock(saved.state, saved.savedAt))}
        onNew={(name) => {
          clearGame();
          setState(newGame(name, rand));
        }}
      />
    );
  }

  /** 講義の早送り：確認問題がある講義だけ。答えには、その講義で習う科目も使える */
  const skipOf = (lesson: LessonId) => {
    const question = EXAM_BANK.find((q) => q.lesson === lesson);
    return question && { question, accounts: [...unlockedAccounts(state), ...LESSON_BY_ID[lesson].accounts], onSkip: () => update(skipLesson) };
  };
  const inputMode: InputMode = inputPref ?? (LEVELS[state.level].cbt ? "cbt" : "card");
  const update = (f: (s: GameState) => GameState) => setState((s) => (s ? withAchievements(f(s)) : s));
  const commit = (next: GameState) => setState(withAchievements(next));
  const grade = () => {
    const graded = gradeExam(state);
    if (graded === state || graded.phase.kind !== "exam") return;
    play(examScore(graded.phase.exam) >= EXAM_PASS ? "correct" : "wrong");
    commit(graded);
  };
  const toggleInputMode = () => {
    const next: InputMode = inputMode === "cbt" ? "card" : "cbt";
    setInputPref(next);
    storageSet(INPUT_KEY, next);
  };
  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    setSoundEnabled(on);
    storageSet(SOUND_KEY, on ? "on" : "off");
  };

  const p = state.phase;
  const cloudHealthy = cloud === "ok" || cloud === "checking";

  let panel: React.ReactNode;
  switch (p.kind) {
    case "dayStart":
      panel = (
        <DayStartPanel
          state={state}
          onOpen={() => update((s) => advance(s, rand))}
          onOrder={(item, qty, pay) => update((s) => startOrder(s, item, qty, pay))}
          onTraining={() => update(openTraining)}
          onToggleAutoPost={() => update(toggleAutoPost)}
          onUpgrade={(id, pay) => update((s) => startUpgrade(s, id, pay))}
        />
      );
      break;
    case "lesson":
      panel = (
        <LessonView
          key={p.lesson}
          lessonId={p.lesson}
          page={p.page}
          onTurn={(d) => update((s) => turnLessonPage(s, d))}
          skip={skipOf(p.lesson)}
          onQuit={p.returnTo === "training" ? () => update(quitTraining) : undefined}
        />
      );
      break;
    case "lessonDone":
      panel = <LessonDonePanel lesson={p.lesson} onNext={() => update((s) => afterLesson(s, rand))} />;
      break;
    case "event":
      panel = <EventPanel key={state.journal.length + p.event.templateId} event={p.event} onChoose={(i) => update((s) => choose(s, i, rand))} />;
      break;
    case "reply":
      panel = <ReplyPanel text={p.text} entry={p.entry} onNext={() => update((s) => advance(s, rand))} />;
      break;
    case "journal":
      panel = (
        <JournalInput
          key={state.journal.length}
          session={p.session}
          accounts={unlockedAccounts(state)}
          mode={inputMode}
          onToggleMode={toggleInputMode}
          onHint={() => update(takeHint)}
          onSubmit={(entry) => {
            const next = submitEntry(state, entry, rand);
            if (next.phase.kind === "journal") play("wrong");
            commit(next);
          }}
        />
      );
      break;
    case "result":
      panel = <ResultPanel info={p.info} state={state} highlight={highlight} onNext={() => update((s) => afterResult(s, rand))} />;
      break;
    case "dayEnd":
      panel = <DayEndPanel state={state} onClose={() => update((s) => closeDay(s, rand))} />;
      break;
    case "monthEnd":
      panel = (
        <MonthEndPanel
          state={state}
          answered={p.answered}
          onAnswer={(i, ok) => {
            play(ok ? "correct" : "wrong");
            update((s) => answerQuiz(s, i, ok));
          }}
          onNext={() => update((s) => nextDay(s, rand))}
        />
      );
      break;
    case "exam":
      panel = (
        <ExamPanel
          exam={p.exam}
          accounts={unlockedAccounts(state)}
          onBegin={(now) => update((s) => beginExam(s, now))}
          onAnswer={(i, entry) => update((s) => setExamAnswer(s, i, entry))}
          onGrade={grade}
          onFinish={() => update((s) => finishExam(s, rand))}
        />
      );
      break;
    case "training":
      panel = (
        <TrainingHub
          state={state}
          onClose={() => update(closeTraining)}
          onDrill={(lesson) => update((s) => startDrill(s, lesson, rand))}
          onMock={(part) => update((s) => startMock(s, rand, part))}
          onDiscardMock={() => update(discardPausedMock)}
          onDrillLevel={(level) => update((s) => setDrillLevel(s, level))}
          onLesson={(lesson) => update((s) => startPrepLesson(s, lesson))}
          onPractice={(format) => update((s) => startPractice(s, format, rand))}
          onNotes={() => update(openNotes)}
        />
      );
      break;
    case "notes":
      panel = (
        <NotesPanel
          state={state}
          onDrill={(lesson) => update((s) => startDrill(closeNotes(s), lesson, rand))}
          onPractice={(format) => update((s) => startPractice(closeNotes(s), format, rand))}
          onMemo={(key, text) => update((s) => setNoteMemo(s, key, text))}
          onClose={() => update(closeNotes)}
        />
      );
      break;
    case "drill":
      panel = (
        <DrillPanel
          drill={p.drill}
          // 模試と同じく、その問題の科目と、まちがえやすい科目・ダミーをあわせて8つ前後に絞る
          accounts={p.drill.questions[p.drill.index] ? accountChoices(p.drill.questions[p.drill.index]) : []}
          onCheck={(entry) => {
            const next = checkDrill(state, entry);
            if (next.phase.kind === "drill") play(next.phase.drill.results[next.phase.drill.index] ? "correct" : "wrong");
            commit(next);
          }}
          onNext={() => update(nextDrill)}
          onQuit={() => update(quitTraining)}
        />
      );
      break;
    case "mock":
      panel = (
        <MockExamPanel
          mock={p.mock}
          onBegin={(now) => update((s) => beginMock(s, now))}
          onAnswer={(i, entry) => update((s) => setMockAnswer(s, i, entry))}
          onFill={(i, b, v) => update((s) => setMockFill(s, i, b, v))}
          onGrade={() => {
            const graded = gradeMock(state);
            if (graded === state || graded.phase.kind !== "mock") return;
            play(mockScore(graded.phase.mock) >= EXAM_PASS ? "fanfare" : "wrong");
            commit(graded);
          }}
          onFinish={() => update(finishMock)}
          onPause={(now) => update((s) => pauseMock(s, now))}
          onResume={(now) => update((s) => resumeMock(s, now))}
          onSuspend={(now) => update((s) => suspendMock(s, now))}
          onQuit={() => update(quitTraining)}
        />
      );
      break;
    case "practice":
      panel = (
        <PracticePanel
          practice={p.practice}
          // 下書きで使う科目は、店でまだ使っていなくても選べるようにする（講義の練習と同じ）
          accounts={[
            ...unlockedAccounts(state),
            ...(p.practice.problem.steps ?? []).flatMap((s) => [...s.answer.debit, ...s.answer.credit].map((l) => l.account)),
          ]}
          onCheck={(entry) => {
            const next = checkPracticeStep(state, entry);
            if (next.phase.kind === "practice") play(next.phase.practice.stepResults[next.phase.practice.step] ? "correct" : "wrong");
            commit(next);
          }}
          onNext={() => update((s) => nextPracticeStep(s))}
          onSkip={() => update((s) => nextPracticeStep(s, true))}
          onFill={(b, v) => update((s) => setPracticeFill(s, b, v))}
          onGuideCheck={(v) => {
            const i = guideBlank(p.practice);
            const next = checkGuide(state, v);
            if (i !== undefined && next.phase.kind === "practice") play(next.phase.practice.checks?.[i] ? "correct" : "wrong");
            commit(next);
          }}
          onGuide={(on) => update((s) => setGuide(s, on))}
          onGrade={() => update(gradePractice)}
          onRetry={() => update((s) => startPractice(s, p.practice.format, rand))}
          onFinish={() => update(finishPractice)}
        />
      );
      break;
    case "worksheet":
      panel = (
        <WorksheetPanel
          state={state}
          answered={p.answered}
          onAnswer={(i, ok) => {
            play(ok ? "correct" : "wrong");
            update((s) => answerQuiz(s, i, ok));
          }}
          onNext={() => update((s) => advance(s, rand))}
        />
      );
      break;
    case "report":
      panel = (
        <ReportPanel
          state={state}
          onFinish={() => {
            play("fanfare");
            update((s) => finishReport(s, rand));
          }}
        />
      );
      break;
    case "levelUp":
      panel = <LevelUpPanel level={p.level} onNext={() => update((s) => ({ ...s, phase: { kind: "dayStart" } }))} />;
      break;
  }

  const focus = inTraining(p);
  const stars = "★".repeat(Math.round(state.reputation / 20)).padEnd(5, "☆");

  return (
    <div className="mx-auto max-w-6xl px-3 pb-10 sm:px-4">
      <header className="sticky top-0 z-40 -mx-3 mb-3 border-b-2 border-white/20 bg-night/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            className="text-gold"
            onClick={() => {
              setSaved({ state, savedAt: saveGame(state) });
              if (cloud === "ok") void pushToCloud(state);
              setState(null);
            }}
            title="タイトルへ（自動保存済み）"
          >
            {LEVELS[state.level].name}「{state.shopName}」
          </button>
          <span className="text-sm">{focus ? "📚 試験対策" : dateLabel(state.day)}</span>
          <div className="ml-auto flex items-center gap-1.5">
            {cloud !== "off" && (
              <span className={`text-sm ${cloudHealthy ? "text-dim" : "text-ng"}`} title={CLOUD_LABEL[cloud]}>
                {cloudHealthy ? "☁" : "☁!"}
                <span className="sr-only">{CLOUD_LABEL[cloud]}</span>
              </span>
            )}
            <Btn variant="ghost" className="text-sm" onClick={() => setBook("achievements")}>
              🏅 {state.achievements.length}/{ACHIEVEMENTS.length}
              <span className="sr-only">実績</span>
            </Btn>
            <Btn variant="ghost" className="text-sm" onClick={() => setBook("cards")}>
              📖 簿記の書
            </Btn>
            {!focus && (
              <Btn variant="ghost" className="text-sm lg:hidden" onClick={() => setLedger(true)}>
                📊 帳簿
              </Btn>
            )}
            <Btn variant="ghost" className="text-sm" onClick={toggleSound} sound={null}>
              {sound ? "♪" : "×♪"}
              <span className="sr-only">{sound ? "音を消す" : "音を出す"}</span>
            </Btn>
          </div>
        </div>
        {!focus && (
          <dl className="mt-1 flex flex-wrap gap-x-4 text-xs tabular-nums sm:text-sm">
            <div className="flex gap-1">
              <dt className="text-dim">現金</dt>
              <dd>
                <AnimatedNumber value={balanceIn(net, "現金")} />円
              </dd>
            </div>
            <div className="flex gap-1">
              <dt className="text-dim">普通預金</dt>
              <dd>
                <AnimatedNumber value={balanceIn(net, "普通預金")} />円
              </dd>
            </div>
            <div className="flex gap-1">
              <dt className="text-dim" title="帳簿の信用：最近の記帳の正確さ（ノーヒント正解で上がり、ヒント・間違いで下がる）">
                信用
              </dt>
              <dd>{state.trust}</dd>
            </div>
            <div className="flex gap-1">
              <dt className="text-dim">評判</dt>
              <dd
                className="text-gold"
                aria-label={`評判${state.reputation}`}
                title={`評判${state.reputation}：${repTier(state.reputation).effect}（何もしないと毎日40に向かって戻る）`}
              >
                {stars} <span className="text-xs">{repTier(state.reputation).name}</span>
              </dd>
            </div>
            {state.combo >= 2 && (
              <div key={state.combo} className="pop text-gold">
                🔥{state.combo}コンボ中
              </div>
            )}
          </dl>
        )}
      </header>

      <div className={focus ? "mx-auto max-w-4xl" : "grid gap-4 lg:grid-cols-[1fr_320px]"}>
        <main className="flex min-w-0 flex-col gap-3">
          {!focus && <Scene state={state} speaker={speakerOf(state)} {...sceneOf(state)} />}
          <div key={p.kind} className="rise">
            {panel}
          </div>
        </main>
        {!focus && (
          <aside className="hidden lg:block">
            <Win title="帳簿のすがた" className="sticky top-28">
              <LedgerViz entries={entries} highlight={highlight} />
            </Win>
          </aside>
        )}
      </div>

      {book && <BookModal state={state} initialTab={book} onClose={() => setBook(null)} onDecor={(id) => update((s) => setDecor(s, id))} />}
      {toast.length > 0 && (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-20 z-50 flex flex-col items-center gap-2 px-4">
          {toast.slice(0, 4).map((a) => (
            <div key={a.id} className="pop win flex items-center gap-2 px-4 py-2 text-sm">
              <span className="text-2xl">{a.icon}</span>
              <span>
                実績「<span className="text-gold">{a.title}</span>」を獲得！
              </span>
            </div>
          ))}
          {toast.length > 4 && <div className="pop win px-4 py-1 text-xs">ほか {toast.length - 4} 件の実績を獲得！（簿記の書で確認できる）</div>}
        </div>
      )}
      {ledger && (
        <Modal title="帳簿のすがた" onClose={() => setLedger(false)}>
          <LedgerViz entries={entries} highlight={highlight} />
        </Modal>
      )}
    </div>
  );
}
