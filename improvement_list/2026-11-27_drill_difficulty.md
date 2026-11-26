# ドリルに難易度をつけ、本番レベルの難しい問題を足す

- **対象**: src/content/examBank.ts、src/game/types.ts、src/game/training.ts、src/game/training.test.ts、src/components/TrainingPanels.tsx、src/components/GameApp.tsx、src/components/PracticePanel.tsx、src/components/MockExamPanel.tsx、src/content/mockExam.ts
- **変更内容**:
  - 市販の模試（TAC）の第1問のように、事実が2〜3つ重なり計算が要る問題を22問追加（固定資産の期中売却、税込の売上・仕入、給料の控除4種、仮払金＋仮受金の同時精算など）。つまずきやすい点つき。
  - 問題ごとの難易度 difficultyOf（★1 基本〜★4 難。仕訳の行数・問題文の長さ・証ひょうから自動。手で上書きも可）。
  - ドリルの難しさの設定（基礎から／本番どおり／難しめ）。枠ごとに配分で難易度を決めてから、苦手な論点・よく出る論点を優先して選ぶ。本番どおりは TAC の配分（★2 が3分の1、★3・★4 が3分の2）。
  - 模擬試験も、論点の中では本番どおりの配分で難しい問題を選びやすくした。
  - ドリルの問題に難易度の★を表示。
  - 第2問・第3問の下書きの画面で答案用紙（損益勘定などの印刷された数字）を見られるようにした。法人税等の問題文に「税引前当期純利益は損益勘定の数字から求める」と明記。
- **理由**: ドリルが市販の模試より数段易しかった（本番レベルの138問のうち81問が2行の仕訳、TAC は15問中5問）。法人税等の下書きで、税引前当期純利益を計算する数字が画面になかった。
- **残作業**: ローカルの next build が Next.js のセキュリティ警告（SecurityFatalError）で止まる。更新するかはユーザーの判断待ち。

## 追記：Next.js のセキュリティ更新
- **対象**: package.json、package-lock.json
- **変更内容**: next を 16.4.3 → 16.4.6 に更新（同じ 16.4 系のパッチ更新。移行作業なし）。
- **理由**: 既知の脆弱性があり、next build が SecurityFatalError で止まるようになっていた。更新後はビルドが通り、npm audit も0件。上の「残作業」は解消。
