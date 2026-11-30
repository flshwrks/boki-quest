import { afterEach, describe, expect, it, vi } from "vitest";
import { initialState } from "../logic";
import { fetchCloud, pushCloud } from "../save";
import { seededRand } from "../random";
import { grade2Save, parseGrade2, progressOfGrade2 } from "./save";

const { fetchCloud: fetchGrade2Cloud, pushCloud: pushGrade2Cloud, reconcile: reconcileGrade2 } = grade2Save;
import { finishRequest, newGrade2, startSession } from "./session";

/** 保存APIと同じふるまいをする、メモリ上のサーバー（?slot= ごとに別の枠） */
function fakeServer() {
  const slots = new Map<string, { savedAt: number; data: string | null }>();
  let clock = 1000;
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (new Headers(init?.headers).get("x-passcode") !== "pass") return new Response("{}", { status: 401 });
    const slot = new URL(url, "http://x").searchParams.get("slot") ?? "";
    const saved = slots.get(slot) ?? { savedAt: 0, data: null };
    if (init?.method === "PUT") {
      const body = JSON.parse(init.body as string) as { base: number; data: string };
      if (saved.savedAt > body.base) return Response.json({ savedAt: saved.savedAt }, { status: 409 });
      slots.set(slot, { savedAt: ++clock, data: body.data });
      return Response.json({ savedAt: clock });
    }
    return Response.json(saved);
  });
}

afterEach(() => vi.unstubAllGlobals());

const CATALOG = { lessons: ["k-a"], journals: [{ id: "g1", topic: "g3-cash", grade3: true }], steps: [] };
const played = () => finishRequest(startSession(newGrade2(), CATALOG, seededRand(1)), 1, [{ topic: "k-a", ok: true }]);

describe("2級編のクラウド保存", () => {
  it("圧縮して保存し、同じ状態を読み戻せる", async () => {
    vi.stubGlobal("fetch", fakeServer());
    const state = played();
    const pushed = await pushGrade2Cloud("pass", state, 0);
    expect(pushed.status).toBe("ok");
    const res = await fetchGrade2Cloud("pass");
    expect(res.status === "ok" && res.save?.state).toEqual(state);
  });

  it("3級のセーブとは別の枠に入り、3級のセーブを上書きしない", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server);
    await pushCloud("pass", initialState("テスト商店"), 0);
    const state = played();
    // 3級の版（1001）を base にしても、2級の枠は空なので衝突しない
    expect((await pushGrade2Cloud("pass", state, 0)).status).toBe("ok");
    const res3 = await fetchCloud("pass");
    expect(res3.status === "ok" && res3.save?.state.shopName).toBe("テスト商店");
    const res2 = await fetchGrade2Cloud("pass");
    expect(res2.status === "ok" && res2.save?.state).toEqual(state);
    expect(server.mock.calls.map((c) => c[0])).toEqual(["/api/save", "/api/save?slot=grade2", "/api/save", "/api/save?slot=grade2"]);
  });

  it("別の端末が先に保存していたら上書きしない", async () => {
    vi.stubGlobal("fetch", fakeServer());
    const first = await pushGrade2Cloud("pass", newGrade2(), 0);
    expect((await pushGrade2Cloud("pass", played(), 0)).status).toBe("conflict");
    expect((await pushGrade2Cloud("pass", played(), first.savedAt!)).status).toBe("ok");
  });
});

describe("2級編のセーブの読み込み", () => {
  it("形式の違うセーブ（3級のセーブなど）は読まない", () => {
    expect(parseGrade2(JSON.stringify(initialState("店")))).toBeNull();
    expect(parseGrade2("{壊れた")).toBeNull();
    expect(parseGrade2(null)).toBeNull();
  });

  it("後から増えた項目は初期値で補う", () => {
    expect(parseGrade2(JSON.stringify({ version: 1, sessions: 3 }))).toEqual({ ...newGrade2(), sessions: 3 });
  });
});

describe("2級編のほかの端末とのそろえ方", () => {
  it("両方で進めて分かれたら選んでもらい、こちらで進めていなければクラウドに合わせる", () => {
    const start = startSession(newGrade2(), CATALOG, seededRand(1));
    const base = { rev: 5, progress: progressOfGrade2(start) };
    const ahead = played();
    expect(reconcileGrade2(start, ahead, 6, base)).toBe("remote");
    const other = finishRequest(start, 0, [{ topic: "g3-cash", ok: true }]);
    expect(reconcileGrade2(ahead, other, 6, base)).toBe("ask");
    expect(reconcileGrade2(ahead, other, 5, base)).toBe("local");
  });
});
