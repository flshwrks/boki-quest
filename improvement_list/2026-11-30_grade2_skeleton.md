# 2級編の骨組み（台帳と入口）

## 対象

- src/syllabus/types.ts、src/syllabus/check.ts、src/syllabus/check.test.ts
- src/syllabus/grade2.ts（台帳のデータと試験の形）
- src/components/Win.tsx（ui.tsx から枠を分け、サーバーの画面でも使えるように）
- src/app/grade2/page.tsx
- src/components/GameApp.tsx（タイトルに「2級編（準備中）」のリンク）
- .gitignore・.vercelignore（`sources/` とプロジェクト直下の PDF を外す）
- docs/plan-2kyu.md、docs/grade2-intake.md

## 変更内容

- 出題範囲の台帳（教材・論点・答案用紙の型・出典・アプリで練習できるもの）の型と、点検（登録の誤り・アプリで練習できないもの）を作った。中身は空で、教材を分析してから埋める
- `/grade2` に入口を作り、試験の形と台帳のそろい具合を見せる
- 市販教材のスキャンの置き場 `sources/` を作り、git と Vercel の対象から外した。前から直下にあった3級の模試の PDF も、Vercel に上げないようにした

## 理由

3級は範囲と形式を Claude に任せたため網羅が甘く、直前の市販模試で焦った。2級は範囲の正本を市販教材と公式の区分表に置き、分析の結果をデータで持ってテストで点検する。

## 残作業

docs/plan-2kyu.md の「6-2. 開発タスク」の T1 以降。
