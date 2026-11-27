import { execSync } from "node:child_process";
import type { NextConfig } from "next";

/** いま動いている版を見分けるための番号（git のコミット番号の先頭7文字）。Vercel ではデプロイ元のコミット、手元では git から取る */
function commit(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "dev";
  }
}

// 設定はビルドの作業プロセスごとに読み直されるので、最初に決めた値を環境変数で引き継ぐ（git を何度も呼ばず、日時もそろえる）
process.env.APP_VERSION ??= commit();
/** ビルドした日時（日本時間、「11/27 16:30」） */
process.env.APP_BUILT_AT ??= new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());

const nextConfig: NextConfig = {
  env: { APP_VERSION: process.env.APP_VERSION, APP_BUILT_AT: process.env.APP_BUILT_AT },
};

export default nextConfig;
