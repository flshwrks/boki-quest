# 振り返りノートと、出題区分表との突き合わせで足りなかった論点

## 対象
- src/game/notes.ts（新規）、src/components/NotesPanel.tsx（新規）、src/game/notes.test.ts（新規）
- src/game/types.ts、src/game/logic.ts、src/game/training.ts
- src/components/GameApp.tsx、src/components/TrainingPanels.tsx、src/components/MockExamPanel.tsx
- src/engine/accounts.ts、src/engine/journal.ts
- src/content/examBank.ts、src/content/examChoices.ts、src/content/examFormats.ts、src/content/mockExam.ts、src/content/lessons.ts
- src/game/coverage.test.ts、COVERAGE.md

## 変更内容
- 振り返りノート（試験対策の画面から開く。phase "notes"）
  - 第1問：間違えた問題を論点ごとに、正解・自分の答え（Mistake.given、今回から記録）・つまずきやすい点・回数・克服したかで並べる。ドリルで間違えたときも記録し、模試・ドリルで正解したら克服
  - 第2問・第3問：間違えた空欄を FillMistake として記録（同じ場所は1件にまとめて回数を数え、セーブが増え続けないようにする）（模試・問題演習。ガイドつきは上書き前の答えを ProblemPractice.tried に残す）。数字を除いた場所（key）でまとめ、同じ場所に正解したら克服
  - 論点・形式ごとの自分のメモ（GameState.noteMemos）、解き直しのボタン
  - コピー：ノート全体（未克服だけ・すべて）と、模試1回分の結果をテキストで書き出す（Claude に貼って分析を頼める）
- 出題区分表（2026年度は2022年度版）との突き合わせ
  - 第1問：証ひょう（当座勘定照合表・入出金明細・振込依頼書・売上集計表・請求書と消費税・消費税の納付書・給与支給一覧表）、口座別の勘定（普通預金A銀行など。講義の examAccounts に置き、店の科目カードには出さない。ギルドの帳簿相談は持っている科目カードで答えられる問題だけ、ドリルは模試と同じ選択肢）
  - 第3問：売上原価を「売上原価」の行（勘定）で計算する形式（3割で出る。売上原価の勘定を追加）
  - 第2問(1)：小口現金出納帳（定額資金前渡法、週末補給・週明け補給）

## 理由
- 間違えたポイントを後から見返せる場所がなかった（苦手ドリルは問題を出し直すだけで、どこでつまずいたかが残らなかった）
- 模試にない論点が本番で出ないよう、出題区分表と照らして足りない形式を足した

## 残作業
- 耐用年数を過ぎた備品（備忘価額1円）の第3問（出題はまれ）
- Next.js のセキュリティ更新（next build で案内が出た。ユーザーの確認待ち）
