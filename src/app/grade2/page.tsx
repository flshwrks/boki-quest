import type { Metadata } from "next";
import Link from "next/link";
import { Win } from "@/components/Win";
import { ledgerGaps } from "@/syllabus/check";
import { EXAM, GRADE2 as l } from "@/syllabus/grade2";

export const metadata: Metadata = { title: "ボキクエ 2級編（準備中）" };

/** 2級編の入口。いまは試験の形と、出題範囲の台帳がどこまでそろったかを見せる */
export default function Grade2Page() {
  const gaps = ledgerGaps(l);
  const counts = [
    ["分析した教材", l.books.length, "冊"],
    ["論点", l.topics.length, "個"],
    ["答案用紙の型", l.formats.length, "種"],
    ["分析した問題", l.sources.length, "問"],
  ] as const;
  const missing = [
    ["講義がない論点", gaps.noLesson.length],
    ["練習がない論点", gaps.noPractice.length],
    ["演習がない答案用紙の型", gaps.noFormat.length],
    ["教材に出たのにアプリで練習できない組み合わせ", gaps.noCombo.length],
  ] as const;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 px-4 py-10">
      <div className="text-center">
        <h1 className="text-3xl text-gold">ボキクエ 2級編</h1>
        <p className="mt-1 text-dim">〜 準備中 〜</p>
      </div>

      <Win title="試験の形">
        <table className="w-full text-sm tabular-nums">
          <tbody>
            {EXAM.questions.map((q) => (
              <tr key={q.no} className="border-b border-white/10">
                <td className="py-1">第{q.no}問</td>
                <td>{q.part}</td>
                <td className="text-right">{q.points}点</td>
                <td className="pl-3 text-dim">{q.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-dim">
          {EXAM.minutes}分・{EXAM.pass}点で合格。{EXAM.syllabus}による。2027年4月から区分表が変わるので、受ける年度の教材で確かめる
        </p>
      </Win>

      <Win title="出題範囲の台帳">
        {l.books.length === 0 ? (
          <p className="text-sm">教材の分析はまだです。教材が届いたら、目次と答案用紙から論点と答案用紙の型を起こします。</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
              {counts.map(([label, n, unit]) => (
                <div key={label} className="rounded bg-white/5 px-3 py-2">
                  <dt className="text-xs text-dim">{label}</dt>
                  <dd className="text-lg">
                    {n}
                    <span className="text-xs">{unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <ul className="mt-3 text-sm">
              {missing.map(([label, n]) => (
                <li key={label} className="flex justify-between border-b border-white/10 py-1">
                  <span>{label}</span>
                  <span className={n > 0 ? "text-gold" : "text-dim"}>{n}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Win>

      <Link href="/" className="text-center text-sm text-dim underline hover:text-white">
        3級編（道具屋の帳簿）へもどる
      </Link>
    </main>
  );
}
