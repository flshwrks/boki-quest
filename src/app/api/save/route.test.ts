import { beforeEach, describe, expect, it, vi } from "vitest";

// Upstash の代わりに、メモリ上のキーと値
const store = new Map<string, unknown>();
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) {
      return store.get(k) ?? null;
    }
    async mget(...ks: string[]) {
      return ks.map((k) => store.get(k) ?? null);
    }
    async mset(o: Record<string, unknown>) {
      for (const [k, v] of Object.entries(o)) store.set(k, v);
    }
  },
}));

const { GET, PUT } = await import("./route");

const req = (slot: string | null, init?: RequestInit) =>
  new Request(`http://x/api/save${slot === null ? "" : `?slot=${slot}`}`, { ...init, headers: { "x-passcode": "pass", "content-type": "application/json" } });
const put = (slot: string | null, data: string, base = 0) => PUT(req(slot, { method: "PUT", body: JSON.stringify({ base, data }) }));

beforeEach(() => {
  store.clear();
  vi.stubEnv("BOKI_PASSCODE", "pass");
});

describe("保存APIのセーブの枠", () => {
  it("slot を省くと3級の枠（最初の版のキー名）に入る", async () => {
    expect((await put(null, "g3")).status).toBe(200);
    expect(store.get("boki-quest:save")).toBe("g3");
  });

  it("2級の枠は3級のキーに触れない", async () => {
    await put(null, "g3");
    const at3 = store.get("boki-quest:save:at");
    expect((await put("grade2", "g2")).status).toBe(200);
    expect(store.get("boki-quest:save")).toBe("g3");
    expect(store.get("boki-quest:save:at")).toBe(at3);
    expect(await (await GET(req("grade2"))).json()).toMatchObject({ data: "g2" });
    expect(await (await GET(req(null))).json()).toMatchObject({ data: "g3" });
  });

  it("ない枠（Object の持ち物の名前も）は読み書きできない", async () => {
    for (const slot of ["grade9", "constructor", "__proto__"]) {
      expect((await GET(req(slot))).status).toBe(400);
      expect((await put(slot, "x")).status).toBe(400);
    }
    expect(store.size).toBe(0);
  });
});
