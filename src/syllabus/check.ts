// 台帳の点検。登録の誤り（errors）と、アプリで練習できないもの（gaps）を出す。

import type { AppItem, Ledger } from "./types";

const duplicates = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);

/** 登録の誤り：id の重複と、ない教材・論点・形式を指している記録 */
export function ledgerErrors(l: Ledger): string[] {
  const ids = {
    教材: l.books.map((b) => b.id),
    論点: l.topics.map((t) => t.id),
    形式: l.formats.map((f) => f.id),
    出典: l.sources.map((s) => s.id),
    アプリ: l.app.map((a) => `${a.kind}:${a.id}`),
  };
  const books = new Set(ids.教材);
  const topics = new Set(ids.論点);
  const formats = new Set(ids.形式);
  const errors = Object.entries(ids).flatMap(([what, list]) => duplicates(list).map((id) => `${what}の id が重複：${id}`));
  const refs = (owner: string, ts: string[], fs: string[]) => {
    for (const t of ts) if (!topics.has(t)) errors.push(`${owner}：論点 ${t} が台帳にない`);
    for (const f of fs) if (!formats.has(f)) errors.push(`${owner}：形式 ${f} が台帳にない`);
  };
  for (const t of l.topics) if (!books.has(t.source)) errors.push(`論点 ${t.id}：区分表 ${t.source} が台帳にない`);
  for (const s of l.sources) {
    if (!books.has(s.book)) errors.push(`出典 ${s.id}：教材 ${s.book} が台帳にない`);
    if (s.topics.length === 0) errors.push(`出典 ${s.id}：論点がない`);
    refs(`出典 ${s.id}`, s.topics, s.format ? [s.format] : []);
  }
  for (const a of l.app) refs(`アプリ ${a.kind}:${a.id}`, a.topics, a.formats);
  return errors;
}

export interface Gaps {
  /** 講義がない論点 */
  noLesson: string[];
  /** 講義のほかに練習（仕訳・形式演習）がない論点 */
  noPractice: string[];
  /** 形式演習がない形式 */
  noFormat: string[];
  /** 教材に出たのに、アプリでは同じ形式で練習できない「論点×形式」 */
  noCombo: { topic: string; format: string; sources: string[] }[];
}

export function ledgerGaps(l: Ledger): Gaps {
  const of = (...kinds: AppItem["kind"][]) => l.app.filter((a) => kinds.includes(a.kind));
  const lessonTopics = new Set(of("講義").flatMap((a) => a.topics));
  const practiceTopics = new Set(of("仕訳", "形式演習").flatMap((a) => a.topics));
  const exercises = of("形式演習");
  const exerciseFormats = new Set(exercises.flatMap((a) => a.formats));
  const pairs = new Set(exercises.flatMap((a) => a.topics.flatMap((t) => a.formats.map((f) => `${t}\t${f}`))));

  const combos = new Map<string, Gaps["noCombo"][number]>();
  for (const s of l.sources) {
    if (!s.format) continue;
    for (const topic of s.topics) {
      const key = `${topic}\t${s.format}`;
      if (pairs.has(key)) continue;
      const combo = combos.get(key) ?? { topic, format: s.format, sources: [] };
      combo.sources.push(s.id);
      combos.set(key, combo);
    }
  }
  return {
    noLesson: l.topics.filter((t) => !lessonTopics.has(t.id)).map((t) => t.id),
    noPractice: l.topics.filter((t) => !practiceTopics.has(t.id)).map((t) => t.id),
    noFormat: l.formats.filter((f) => !exerciseFormats.has(f.id)).map((f) => f.id),
    noCombo: [...combos.values()],
  };
}
