// 2級編のセーブ。3級のセーブとは、端末のキーもクラウドの枠も分ける（3級のセーブには触れない）。
// 同期のしかた（端末が先、クラウドは版で突き合わせる）は3級と同じ。docs/cloud-sync.md

import { saveSlot } from "../save";
import { type Grade2State, newGrade2 } from "./session";

/** 読み込んだセーブを今の形式に直す。後から増えた項目は初期値で補う */
export function parseGrade2(raw: string | null): Grade2State | null {
  try {
    const s = raw ? (JSON.parse(raw) as Partial<Grade2State>) : null;
    return s?.version === 1 ? { ...newGrade2(), ...s } : null;
  } catch {
    return null;
  }
}

/**
 * 進み具合の目印：終えた回数・記録の数・今の回のどの依頼を終えたかが同じなら、同じところまで進んでいる。
 * 終えた依頼の数だけだと、2つの端末で別の依頼を1件ずつ終えたときに分かれたことに気づけない
 */
export const progressOfGrade2 = (s: Grade2State) => `${s.sessions}:${s.practice.length}:${s.session?.done.map(Number).join("") ?? "-"}`;

/** 2級のセーブ（load・save・getBase・setBase・reconcile・fetchCloud・pushCloud） */
export const grade2Save = saveSlot({
  keys: { save: "boki-quest-grade2-save", savedAt: "boki-quest-grade2-saved-at", cloudBase: "boki-quest-grade2-cloud-base" },
  slot: "grade2",
  parse: parseGrade2,
  progress: progressOfGrade2,
});
