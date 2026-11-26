# 模擬試験に一時停止をつける

- **対象**: src/game/types.ts、src/game/training.ts、src/game/training.test.ts、src/components/MockExamPanel.tsx、src/components/ExamPanel.tsx、src/components/TrainingPanels.tsx、src/components/GameApp.tsx
- **変更内容**:
  - MockSession に usedMs（一時停止前に使った時間）と paused を足し、pauseMock / resumeMock / mockLeft を追加。Countdown は usedMs を引いて残り時間を出す。
  - 一時停止中は問題と答案を隠した画面にし、「再開する」「試験対策にもどる（あとで続きから）」「この回をやめる」を置いた。
  - 試験対策に戻ると GameState.pausedMock に置き（suspendMock）、試験対策の画面で「模擬試験の続きから（残り mm:ss）」と、捨てるボタン（discardPausedMock）を出す。
  - ほかのアプリ・タブに移ったら自動で一時停止。ゲームを閉じていた場合は「つづきから」で最後に保存した時刻で一時停止にする（閉じている間に時間が減らない）。
- **理由**: 60分の模試を途中で中断すると、答案を捨てるしかなかった。
