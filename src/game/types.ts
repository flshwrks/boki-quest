import type { AccountName } from "@/engine/accounts";
import type { DecorId } from "@/content/treasures";
import type { UpgradeId } from "@/content/upgrades";
import type { Entry, MistakeKind } from "@/engine/journal";

export type ItemId = "potion" | "herb" | "antidote" | "scroll" | "ether" | "elixir";

export type CharacterId =
  | "hoho"
  | "cecil"
  | "gantetsu"
  | "allen"
  | "mina"
  | "gord"
  | "lily"
  | "pipi"
  | "rose"
  | "luke"
  | "noel";

export type LessonId =
  | "basics"
  | "founding"
  | "trade"
  | "expenses"
  | "credit"
  | "returns"
  | "advances"
  | "charges"
  | "cashdiff"
  | "notes"
  | "erecords"
  | "creditcard"
  | "giftcert"
  | "payables"
  | "pettycash"
  | "deposit"
  | "loans"
  | "fixedassets"
  | "payroll"
  | "suspense"
  | "kessan"
  | "allowance"
  | "depreciation"
  | "accruals"
  | "closing"
  | "salestax"
  | "interimtax"
  | "dividends"
  // 出題範囲を網羅するために追加した講義
  | "taxes"
  | "voucher"
  | "deposits"
  | "notesloan"
  | "fixedsale"
  | "rentals"
  | "advanced"
  // 試験対策（模擬試験の第2問で使う）
  | "ledgerclose"
  | "subbooks"
  | "inventorybook"
  | "slips";

/** 証ひょう（請求書・領収書など）。仕訳のもとになる書類 */
export interface Voucher {
  /** 書類の名前（「納品書兼請求書」「領収書」など） */
  title: string;
  /** 宛名・発行者・日付など、表の上に書く行 */
  lines: string[];
  head: string[];
  rows: string[][];
  /** 合計や支払期限など、表の下に書く行 */
  notes: string[];
}

/** 相手ごとに追跡する債権・債務の科目。合計は帳簿の残高と一致させる（通しプレイのテストで検証） */
export const CREDIT_KINDS = [
  "売掛金",
  "買掛金",
  "受取手形",
  "支払手形",
  "電子記録債権",
  "電子記録債務",
  "クレジット売掛金",
  "受取商品券",
  "未払金",
  "借入金",
  "手形借入金",
  "貸付金",
  "立替金",
  "所得税預り金",
  "社会保険料預り金",
  "仮払金",
  "仮受金",
] as const;
export type CreditKind = (typeof CREDIT_KINDS)[number];

/** 相手ごとの未決済残高（ゲーム進行用） */
export interface Credit {
  id: string;
  kind: CreditKind;
  who: CharacterId;
  amount: number;
  item?: ItemId;
  qty?: number;
  /** 掛けで仕入れた商品の仕入単価（特価で仕入れた分を返品するときに使う） */
  unit?: number;
  /** 借入金・貸付金の年利と期間（月）。返済のときに利息を計算する */
  rate?: number;
  months?: number;
  /** 仮受金が、どの売掛金の入金と思われるか（その売掛金はほかの取引で使わない） */
  against?: string;
  /** 消費税込みの金額で発生した債権・債務（返品のときに消費税も取り消す） */
  taxed?: boolean;
  day: number;
}

/** 前払金・前受金を体験する「特注の杖」クエスト */
export interface Quest {
  stage: "ordered" | "advanced" | "received";
  day: number;
}

/** 月の依頼書の目標：今月の売上・苦手な論点を★3に・今月の正答率 */
export interface GuildRequest {
  kind: "sales" | "mastery" | "clean";
  target: number;
  lesson?: LessonId;
}

/** 収穫祭の予約注文（月はじめに手付金を受け取り、4日目以降に納品する） */
export interface Festival {
  item: ItemId;
  qty: number;
  price: number;
  deposit: number;
}

export interface Effect {
  stock?: Partial<Record<ItemId, number>>;
  /** 在庫の増減にともなう原価（仕入なら運び賃を含む仕入値、仕入の返品なら返品額）。省くと平均単価で計算する */
  stockCost?: Partial<Record<ItemId, number>>;
  reputation?: number;
  addCredits?: Omit<Credit, "id" | "day">[];
  settleCredits?: { id: string; amount: number }[];
  quest?: Quest | null;
  /** 店の設備を買った */
  upgrade?: UpgradeId;
  /** 月の依頼書の報奨金を受け取った（null） */
  reward?: null;
  /** 収穫祭の予約を受けた／納品した（null） */
  festival?: Festival | null;
  /** 正なら現金不足、負なら現金過剰。null で解消 */
  cashDiff?: { amount: number; day: number } | null;
}

export interface Transaction {
  /** ゲーム世界で起きたこと */
  story: string;
  /** 試験での言い回し */
  exam: string;
  answer: Entry;
  /** 最初のヒント（考え方の糸口） */
  idea: string;
  /** 正解後に師匠が添える補足 */
  note?: string;
  /** 商品の売買（返品を含む）。消費税を習ったあとは、税抜方式の消費税を自動で加える */
  taxable?: boolean;
  /** 仕訳のもとになる書類（証ひょう） */
  doc?: Voucher;
  /** 店の帳簿には記入しない練習の仕訳（ギルドの帳簿相談） */
  offBooks?: boolean;
  /**
   * 代金を複数の方法で受け払いするとき、消費税を上乗せする科目（問題文で「残額」とする側）。
   * 省くと、現金・掛けなどの決まった順で最初に見つかった科目
   */
  taxTo?: AccountName;
  /**
   * 消費税をかける商品代金（試験と同じく、消費税は商品の代金にだけかける）。
   * 仕入に引取運賃を含めるときは、運賃を除いた商品代金を渡す。省くと売上・仕入の金額
   */
  taxBase?: number;
  /** 消費税をノエルに任せるとき、帳簿に載せる税込の取引（プレイヤーは税抜の answer で答える） */
  withTax?: Transaction;
  effect?: Effect;
}

export interface Choice {
  label: string;
  tx?: Transaction;
  /** 仕訳がない選択肢の結果 */
  effect?: Effect;
  reply?: string;
  /** 選べない理由（現金不足など） */
  disabled?: string;
}

export interface GameEvent {
  templateId: string;
  speaker: CharacterId;
  lines: string[];
  choices: Choice[];
  guided?: boolean;
  /** 得意な論点なので、選んだ取引はノエルが記帳する */
  noel?: true;
}

export interface JournalRecord {
  day: number;
  templateId: string;
  exam: string;
  entry: Entry;
  /** 見習いのノエルが代わりに記帳した取引 */
  auto?: true;
  /** 税抜で記帳し、消費税の行はノエルが書き足した取引 */
  noelTax?: true;
}

export interface Mistake {
  day: number;
  templateId: string;
  exam: string;
  /** 苦手ドリル・模試で正解したら克服済み */
  resolved?: boolean;
  /** 自分の答え（振り返りノートで見せる。2026-11-26 より前の記録にはない） */
  given?: Entry;
}

/**
 * 第2問・第3問の空欄の間違い（振り返りノートのもと）。数字は毎回変わるので、空欄の場所（key）でまとめ、
 * 求め方（why）はそのときの問題の数字のまま残す
 */
export interface FillMistake {
  /** 最後に間違えた日 */
  day: number;
  /** 間違えた回数（同じ場所の間違いは1件にまとめ、内容は最後の回のものにする） */
  misses: number;
  /** 出題形式（examFormats.ts の id） */
  format: string;
  /** 形式＋数字を除いた空欄の場所。同じ key の空欄に正解すると克服済み */
  key: string;
  /** 空欄の場所（「損益計算書：「減価償却費」」など） */
  label: string;
  /** その行の取引の文（補助簿の選択・語群選択など、場所だけではわからないもの） */
  context?: string;
  answer: string;
  /** 自分の答え。空欄のままなら "" */
  given: string;
  why: string;
  resolved?: boolean;
}

/** 論点ごとの正誤の記録（習熟度マップのもと）。最初の答えが合っていたかを1件ずつ残す */
export interface PracticeRecord {
  day: number;
  lesson: LessonId;
  ok: boolean;
}

export interface TxSession {
  tx: Transaction;
  speaker: CharacterId;
  templateId: string;
  guided: boolean;
  attempts: number;
  hints: number;
  feedback: string[] | null;
  /** これまでのいちばん重いミス（信用の下がり方を決める） */
  worst?: MistakeKind;
}

export interface ResultInfo {
  tx: Transaction;
  templateId: string;
  firstTry: boolean;
  trustDelta: number;
  /** 信用がどう評価されたか（「金額のミスを1回で直した」など） */
  trustNote: string;
  combo: number;
  comboMessage?: string;
  /** この記帳で見つけたレアアイテム */
  treasure?: string;
}

export type Phase =
  | { kind: "dayStart" }
  // returnTo：試験対策の画面から開いた講義は、終わったらそこへ戻る
  | { kind: "lesson"; lesson: LessonId; page: number; returnTo?: "training" }
  | { kind: "lessonDone"; lesson: LessonId; returnTo?: "training" }
  | { kind: "event"; event: GameEvent }
  | { kind: "reply"; speaker: CharacterId; text: string; /** ノエルが記帳した仕訳（見せるだけ） */ entry?: Entry }
  | { kind: "journal"; session: TxSession }
  | { kind: "result"; info: ResultInfo; speaker: CharacterId }
  | { kind: "dayEnd" }
  | { kind: "monthEnd"; answered: (boolean | null)[] }
  | { kind: "exam"; exam: ExamSession }
  | { kind: "worksheet"; answered: (boolean | null)[] }
  | { kind: "report" }
  | { kind: "levelUp"; level: number }
  // 試験対策（朝の画面から入り、終わったら朝に戻る）
  | { kind: "training" }
  | { kind: "drill"; drill: DrillSession }
  | { kind: "mock"; mock: MockSession }
  | { kind: "practice"; practice: ProblemPractice }
  | { kind: "notes" };

/** 苦手ドリル。1問ずつ答え合わせする */
export interface DrillSession {
  /** 論点を選んで始めたときの論点。おまかせなら null */
  lesson: LessonId | null;
  questions: ExamQuestion[];
  index: number;
  /** 答え合わせした問題の正誤 */
  results: (boolean | null)[];
  answer: Entry | null;
}

/** 模擬試験の穴埋め問題（第2問・第3問）。表の一部が空欄になっている */
export type FillCell = string | { blank: number; prefix?: string };

export interface FillTable {
  title?: string;
  head?: string[];
  rows: FillCell[][];
}

export interface FillBlank {
  /** amount：金額を入力／select：選択肢から1つ／multi：あてはまるものをすべて */
  kind: "amount" | "select" | "multi";
  options?: string[];
  /** 金額の欄で "" なら「何も書かない」のが正解の欄（本番の答案用紙と同じく、どちらの側に書くかを自分で決めさせるため） */
  answer: number | string | string[];
  /** 損失ならマイナス（△）で答える欄。入力欄で記号を打てるようにする */
  signed?: boolean;
  points: number;
  /** この欄の求め方（問題の数字を使った説明）。ガイドつきの問題演習で見せる */
  why?: string;
}

export type FillAnswer = string | string[] | null;

export interface FillProblem {
  title: string;
  /** 問題番号のボタンに出す短い名前 */
  short: string;
  /** どの論点の練習として記録するか */
  lesson: LessonId;
  lead: string[];
  /** 決算整理事項などの番号つきの一覧 */
  items?: string[];
  /** items の見出し（省くと「決算整理事項」） */
  itemsTitle?: string;
  /** 問題として与える表（決算整理前残高試算表など） */
  given?: FillTable[];
  /** 答案用紙 */
  sheet: FillTable[];
  blanks: FillBlank[];
  /** 出題形式（examFormats.ts の id）。見直しで解説を出すのに使う */
  format?: string;
  /** 問題演習で、表を埋める前に書く下書きの仕訳（決算整理仕訳・期中の取引など）。順に答えると表が埋められる */
  steps?: PracticeStep[];
}

/** 下書きの仕訳ひとつ。note は答え合わせのあとに出す解説（金額の計算など） */
export interface PracticeStep {
  /** 表の求め方で、どの仕訳かを指す短い名前（「決算整理事項3①」など） */
  label?: string;
  text: string;
  answer: Entry;
  note?: string;
  /** つまずきやすい点：表の数字と問題文の数字がずれる理由など、間違えやすいところを先回りして説明する */
  trap?: string;
}

/** 第2問・第3問の問題演習。下書きの仕訳（steps）→ 答案の記入 → 採点。時間制限はない */
export interface ProblemPractice {
  format: string;
  problem: FillProblem;
  /** 今の下書きの段。steps の数以上なら答案の記入 */
  step: number;
  stepResults: (boolean | null)[];
  stepAnswer: Entry | null;
  fills: FillAnswer[];
  /** ガイドつきで埋めるときの、空欄ごとの答え合わせ（null はまだ）。ガイドなしなら undefined */
  checks?: (boolean | null)[];
  /** 採点したら空欄ごとの正誤 */
  results: boolean[] | null;
  /** ガイドつきで間違えた欄に、最初に書いた答え（正解で上書きされる前の答え。振り返りノートで見せる） */
  tried?: FillAnswer[];
}

/** 大問だけの特訓（第2問だけ・第3問だけ） */
export type MockPart = "第2問" | "第3問";

/** 模擬試験。第1問は仕訳15問（各3点）、第2問・第3問は穴埋め */
export interface MockSession {
  /** 大問だけの特訓なら、その大問。なければ本番と同じ模擬試験（第1問〜第3問） */
  part?: MockPart;
  questions: ExamQuestion[];
  answers: (Entry | null)[];
  problems: FillProblem[];
  fills: FillAnswer[][];
  /** 始めた（一時停止から再開した）時刻。まだ始めていなければ null */
  startedAt: number | null;
  minutes: number;
  /** 一時停止する前までに使った時間（ミリ秒） */
  usedMs?: number;
  /** 一時停止中（タイマーが止まり、問題は見えない） */
  paused?: boolean;
  /** 採点後に入る。第1問の各問、穴埋めの各空欄の正誤 */
  graded: { questions: boolean[]; fills: boolean[][] } | null;
}

/** 問題演習の成績（1問ごと） */
export interface PracticeResult {
  format: string;
  day: number;
  score: number;
  full: number;
  /** ガイドつきで解いたか（ガイドなし＝本番と同じ形で解いた成績を分けて見せる） */
  guided: boolean;
}

export interface MockResult {
  day: number;
  score: number;
  /** 第1問・第2問・第3問の得点 */
  parts: number[];
}

export interface ExamQuestion {
  text: string;
  answer: Entry;
  lesson: LessonId;
  /** 証ひょうを見て仕訳する問題 */
  doc?: Voucher;
  /** つまずきやすい点（答え合わせのあとに出す） */
  trap?: string;
  /** 本番の第1問より易しい基本の問題。模擬試験には出さない */
  basic?: boolean;
  /** 難易度を手で決めるとき（ふつうは仕訳の行数や問題文の長さから決まる。difficultyOf） */
  difficulty?: Difficulty;
}

/** 難易度。1 基本（本番より易しい）・2 標準・3 本番・4 難（市販の模試の第1問の難しいほう） */
export type Difficulty = 1 | 2 | 3 | 4;

/** ドリルの難しさの設定 */
export type DrillLevel = "basic" | "exam" | "hard";

/** 昇格審査。本番CBTと同じく、問題を行き来して最後にまとめて採点する */
export interface ExamSession {
  toLevel: number;
  questions: ExamQuestion[];
  answers: (Entry | null)[];
  /** 試験開始の時刻（ミリ秒）。案内を読んでいる間は null。再読み込みしても残り時間が続くように保存する */
  startedAt: number | null;
  minutes: number;
  /** 採点後に入る。各問の正誤 */
  graded: boolean[] | null;
}

export interface DayStats {
  sales: number;
  purchases: number;
  correct: number;
  firstTry: number;
  bestCombo: number;
}

/** 一日の予定。講義か取引イベントのどちらか */
export type QueueItem =
  | { kind: "lesson"; id: LessonId }
  // topic：復習のために入れた論点。その取引が起こせなければ、同じ論点のギルドの帳簿相談にする
  // fallback：その取引が今日は起こせないときに代わりに出す取引（お客さんの来店なら、いつものお客さん）
  | { kind: "event"; id: string; guided?: boolean; topic?: LessonId; fallback?: string }
  // 決算日の最後に見る精算表と財務諸表
  | { kind: "worksheet" }
  | { kind: "report" };

export interface GameState {
  version: 2;
  shopName: string;
  level: number;
  day: number;
  /** 開業した日（営業日数はここから数える） */
  openDay: number;
  trust: number;
  reputation: number;
  combo: number;
  stock: Record<ItemId, number>;
  /** 在庫の原価の合計（移動平均で管理する。決算の棚卸高に使う） */
  stockValue: Record<ItemId, number>;
  journal: JournalRecord[];
  lessonsDone: LessonId[];
  queue: QueueItem[];
  credits: Credit[];
  creditSeq: number;
  quest: Quest | null;
  /** 買った店の設備 */
  upgrades: UpgradeId[];
  /** 今月の依頼書（start は月の初日） */
  requests: { start: number; goals: GuildRequest[] } | null;
  /** 先月の依頼書の報奨金（翌月はじめに振り込まれる） */
  reward: { amount: number; count: number } | null;
  /** 収穫祭の予約 */
  festival: Festival | null;
  /** 集めたレアアイテム（id → 見つけた数） */
  treasures: Record<string, number>;
  /** 店の内装 */
  decor: DecorId;
  cashDiff: { amount: number; day: number } | null;
  mistakes: Mistake[];
  /** 昇格審査に落ちたとき、次に受けられる日 */
  examRetryDay: number;
  /** 獲得した実績のID */
  achievements: string[];
  /** ノーヒント連続正解の最高記録 */
  bestCombo: number;
  /** 論点ごとの正誤の記録 */
  practice: PracticeRecord[];
  /** 模擬試験の成績 */
  mocks: MockResult[];
  /** 一時停止して試験対策に戻った模擬試験（あとで続きから解ける） */
  pausedMock?: MockSession | null;
  /** 第2問・第3問の問題演習の成績 */
  practiceLog: PracticeResult[];
  /** 第2問・第3問で間違えた空欄（振り返りノート） */
  fillMistakes: FillMistake[];
  /** 振り返りノートの自分のメモ（"lesson:論点" / "format:形式" → 文） */
  noteMemos: Record<string, string>;
  /** ドリルの難しさ（なければ「本番どおり」） */
  drillLevel?: DrillLevel;
  /** 慣れた決済（習熟度★3の論点の後始末）を、見習いのノエルに記帳してもらう */
  autoPost: boolean;
  /** 決算日の間だけ、決算整理を始めた時点の仕訳の件数（精算表の「修正記入」をここから数える） */
  closingFrom: number | null;
  today: DayStats;
  phase: Phase;
}
