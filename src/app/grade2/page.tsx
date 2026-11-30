import type { Metadata } from "next";
import Link from "next/link";
import { Win } from "@/components/Win";
import { ledgerGaps } from "@/syllabus/check";
import { EXAM, GRADE2 as l } from "@/syllabus/grade2";

export const metadata: Metadata = { title: "ボキクエ 2級編（準備中）" };

/** 2級編の入口。いまは試験の形と、出題範囲の台帳がどこまでそろったかを見せる */
export default function Grade2Page() {
  const gaps = ledgerGaps(l);
  const texts = l.books.filter((b) => b.kind !== "区分表");
  const parts = [...new Set(l.topics.map((t) => t.part))].map((part) => {
    const topics = l.topics.filter((t) => t.part === part);
    return { part, areas: [...new Set(topics.map((t) => t.area))].map((area) => ({ area, topics: topics.filter((t) => t.area === area) })) };
  });
  const counts = [
    ["区分表の論点", l.topics.length, "個"],
    ["分析した教材", texts.length, "冊"],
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
          {EXAM.minutes}分・{EXAM.pass}点で合格。{EXAM.syllabus}による
        </p>
      </Win>

      <Win title="出題範囲の台帳">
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
        {texts.length === 0 && (
          <p className="mt-3 text-xs text-dim">論点は日商の出題区分表から起こした。教材が届いたら、テキストの章・答案用紙の型・問題の分析を足す。</p>
        )}
      </Win>

      <Win title="出題範囲（区分表の2級の欄）">
        <p className="mb-2 text-xs text-dim">※は上の級の項目を簡易な内容で出すもの。3級の範囲も2級で出る</p>
        {parts.map(({ part, areas }) => (
          <details key={part} className="border-b border-white/10 py-1">
            <summary className="cursor-pointer text-gold">{part}</summary>
            {areas.map(({ area, topics }) => (
              <div key={area} className="mt-2">
                <h3 className="text-sm">{area}</h3>
                <ul className="ml-3 text-xs leading-relaxed text-dim">
                  {topics.map((t) => (
                    <li key={t.id}>
                      {t.item && <span className="mr-1 tabular-nums">{t.item}</span>}
                      {t.name}
                      {t.simple && "※"}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </details>
        ))}
      </Win>

      <Link href="/" className="text-center text-sm text-dim underline hover:text-white">
        3級編（道具屋の帳簿）へもどる
      </Link>
    </main>
  );
}
