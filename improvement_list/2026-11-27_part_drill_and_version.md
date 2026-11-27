# 第2問特訓・第3問特訓と、タイトル画面のバージョン表示

**対象**
- src/game/types.ts（`MockPart`、`MockSession.part`）
- src/game/training.ts（`PART_DRILLS`、`canPartDrill`、`makeMock`/`startMock` の part、`mockTitle`、`mockPartLabels`、`gradeMock` の特訓の記録）
- src/components/MockExamPanel.tsx（特訓の説明画面、結果・一時停止の表示）
- src/components/TrainingPanels.tsx（特訓のボタン、一時停止中の回の表示）
- src/components/GameApp.tsx（`onMock(part)`、タイトル画面の Ver. 表示）
- src/game/notes.ts（結果のコピー文）
- next.config.ts（`APP_VERSION`／`APP_BUILT_AT`）
- src/game/training.test.ts

**変更内容**
- 試験対策の画面に「第2問・第3問の特訓」を追加した。
  - 第2問特訓は第2問(1)と(2)を出題し、20分・20点。第3問特訓は第3問を出題し、30分・35点。
  - 出題形式は、講義を受けた形式から欄ごとにランダムに選ぶ。
  - 模擬試験と同じ画面で解く（時間制限・一時停止・ヒントなし）。
  - 結果は模擬試験の成績には入れず、問題演習の形式別成績に「ガイドなし」として記録する。
  - 一時停止中の回が1つある間は、ほかの試験は始められない（置いてある答案を消さないため）。その回の続きか、やめるかを選ぶ。
- タイトル画面の下に「Ver. コミット番号（ビルド日時）」を表示する。コミット番号は Vercel では `VERCEL_GIT_COMMIT_SHA`、手元では git から取る。

**理由**
- ユーザーから「模試の第2問・第3問だけをランダムに出す特訓がほしい」という要望があった。
- 本番に公開した更新が届いているかを、手元の記録（コミット番号）と照らして確かめられるようにするため。古い答案用紙のままの模試を解いていた件がきっかけ。

**残作業**
- Vercel の CLI デプロイで `VERCEL_GIT_COMMIT_SHA` が入るかを、デプロイ後に確認する。入らない場合は "dev" と表示されるので、別の方法で番号を渡す。
