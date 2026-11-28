/** 金額の表示（3桁区切り） */
export const fmt = (n: number) => n.toLocaleString("ja-JP");

/** 入力欄の金額（3桁区切りのカンマ可）を数値にする。先頭の「△」「−」「-」はマイナス（当期純損失など）。読めなければ 0 */
export function parseAmount(s: string): number {
  const t = s.trim().replaceAll(",", "");
  const minus = /^[△▲−－-]/.test(t);
  const n = Number(minus ? t.slice(1) : t) || 0;
  return minus ? -n : n;
}
