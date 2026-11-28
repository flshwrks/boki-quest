# 本番どおりの答案用紙と、ネット試験の模試で落とした論点の網羅

**対象**
- src/content/mockExam.ts（`blanks()` の `empty`／`signed`／`select` の配点、`score()` の間引き、`nameCell`・`netLabel`、`trialTable`・`worksheetProblem`・`totalsTrialProblem`・`closingProblem`・`trialAfterProblem`、`closingCase` の決算整理事項と損失の年、`equityLedgerProblem`・`tAccount`、語群 `THEORY`）
- src/content/examFormats.ts（形式「勘定記入（損益と剰余金の配当）」、決算整理後残高試算表・精算表・財務諸表の解き方とよくある間違い）
- src/content/examBank.ts（第1問：伝票の一部現金取引3問、従業員の立替経費→未払金、土地付き建物の手数料、送料込みの売上。`EXAM_WEIGHT.slips`）
- src/engine/accounts.ts・src/content/accountInfo.ts（前払家賃・前受手数料・未収手数料）
- src/engine/format.ts（`parseAmount` が △・− を読む）
- src/game/types.ts（`FillBlank.answer` の "" ＝何も書かない欄、`signed`）
- src/game/training.ts（`isEmptyBlank`・`blankAnswerText`、ガイドで何も書かない欄を聞かない、`blankLabel` が選ぶ欄の科目名を使う）
- src/game/notes.ts・src/components/MockExamPanel.tsx（何も書かない欄の表示・数え方、△を打てる入力欄、解答済みの判定）
- src/game/answerSheet.test.ts（新規）、src/game/coverage.test.ts、src/game/training.test.ts

**変更内容**
- 第3問の答案用紙を本番の形にした。
  - 決算整理後残高試算表：どの行も借方・貸方の両方に入力欄がある。残高のある側に1つだけ書き、反対側は空欄のままが正解。
  - 精算表・合計残高試算表：金額のない欄も入力欄にした（何も書かないのが正解）。
  - 「前払」「未払」「未収」「前受」で始まる科目は、頭の2文字を選ぶ欄にした。精算表の当期純利益の行は「当期純利益／当期純損失」を選ぶ。
- 4回に1回ほど当期純損失の年を出すようにした（法人税等なし）。損益計算書・精算表は損失を逆の側に書き、決算整理後残高試算表では△をつけて答える。
- 決算整理事項を増やした：買掛金の支払いの未記帳、収入印紙の未使用（租税公課→貯蔵品）、支払家賃13か月分の前払、手数料の前受（期中に1年分を受け取り）・未収。
- 第2問(1)に「損益・利益準備金・繰越利益剰余金」の勘定記入を加えた（株主総会の配当と利益準備金、売上原価の計算、法人税等、損益振替。損失の年もある）。
- 第2問(2)の語群に、評価勘定・当期純利益・費用・収益・繰越利益剰余金・貸借対照表・損益計算書・再振替仕訳・差額補充法・間接法・試算表を加えた。
- 配点のある欄が配点より多い回は、表の上から下まで均等に間引いて1点ずつ配る（決算整理事項が多い回でも作れるように）。

**理由**
- ネット試験の模試（第1回）で、ゲームの模試（9割前後）より大きく点を落とした。原因は次のとおり。
  - 仕訳の知識より、答案用紙への落とし込み方でつまずいていた。
  - ゲームの答案用紙が本番より易しかった。正しい側にだけ空欄があり、前払・未収などの頭も印刷されていて、問題は必ず黒字だった。
- 落とした論点のうち、ゲームになかった形を足した。
  - 決算整理後残高試算表の書き方
  - 損益勘定と剰余金の配当
  - 評価勘定
  - 第1問の伝票・立替経費・土地付き建物・送料込みの売上
