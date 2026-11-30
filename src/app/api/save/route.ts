// クラウド保存。合言葉を知っている本人だけが、級ごとに1つのセーブを読み書きできる。
// セーブ本体は端末側で圧縮した文字列のまま預かり、版（保存時刻）は別のキーで持つ。

import { timingSafeEqual } from "node:crypto";
import { Redis } from "@upstash/redis";

/**
 * セーブの枠ごとの Redis のキー。?slot= を省くと3級の枠（キー名は最初の版のまま。変えると既存のセーブが読めなくなる）。
 * 2級は ?slot=grade2 で、3級のセーブには触れない
 */
const SLOTS: Record<string, string> = {
  "": "boki-quest:save",
  grade2: "boki-quest:grade2:save",
};
function slotOf(req: Request) {
  const name = new URL(req.url).searchParams.get("slot") ?? "";
  if (!Object.hasOwn(SLOTS, name)) return undefined;
  // 版（保存時刻）はセーブ本体のキーに :at を付けたキーに置く
  return { key: SLOTS[name], at: `${SLOTS[name]}:at` };
}
const noSlot = () => Response.json({ error: "セーブの枠がありません" }, { status: 400 });
/** Upstash の1リクエストの上限（1MB）に余裕を持たせた、セーブ本体の上限 */
const MAX_BYTES = 900_000;

let redis: Redis | null = null;
function getRedis(): Redis {
  redis ??= new Redis({ url: process.env.KV_REST_API_URL!, token: process.env.KV_REST_API_TOKEN! });
  return redis;
}

/** 合言葉の照合。一致する位置から推測されないよう、一定時間で比べる */
function authorized(req: Request): boolean {
  const expected = process.env.BOKI_PASSCODE;
  const given = req.headers.get("x-passcode");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const unauthorized = () => Response.json({ error: "合言葉が違います" }, { status: 401 });

export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const slot = slotOf(req);
  if (!slot) return noSlot();
  const [data, savedAt] = await getRedis().mget<[string | null, number | null]>(slot.key, slot.at);
  return Response.json({ savedAt: savedAt ?? 0, data });
}

/**
 * 保存する。base は、その端末が最後に読み書きしたときの版。
 * そのあとで別の端末が保存していたら（クラウドの版のほうが新しければ）上書きせず 409 を返す。
 */
export async function PUT(req: Request) {
  if (!authorized(req)) return unauthorized();
  const slot = slotOf(req);
  if (!slot) return noSlot();
  const body = (await req.json()) as { base?: unknown; data?: unknown };
  if (typeof body.base !== "number" || typeof body.data !== "string" || body.data.length > MAX_BYTES) {
    return Response.json({ error: "セーブの形式が正しくありません" }, { status: 400 });
  }
  const current = (await getRedis().get<number>(slot.at)) ?? 0;
  if (current > body.base) return Response.json({ savedAt: current }, { status: 409 });
  // 版はサーバーの時刻で付ける（端末ごとの時計のずれに左右されない）
  const savedAt = Math.max(Date.now(), current + 1);
  await getRedis().mset({ [slot.key]: body.data, [slot.at]: savedAt });
  return Response.json({ savedAt });
}
