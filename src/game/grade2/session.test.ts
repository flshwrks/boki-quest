import { describe, expect, it } from "vitest";
import { TOPICS } from "@/syllabus/grade2/topics";
import { seededRand } from "../random";
import { type Catalog, type Grade2State, departmentOf, finishRequest, newGrade2, planSession, startSession } from "./session";

const EMPTY: Catalog = { lessons: [], journals: [], steps: [] };

const CATALOG: Catalog = {
  lessons: ["k-a", "k-b", "k-c"],
  journals: [
    { id: "a1", topic: "k-a" },
    { id: "a2", topic: "k-a" },
    { id: "a3", topic: "k-a" },
    { id: "b1", topic: "k-b" },
    { id: "c1", topic: "k-c" },
    { id: "g1", topic: "g3-cash", grade3: true },
  ],
  steps: [
    { id: "s-ab", topics: ["k-a", "k-b"] },
    { id: "s-c", topics: ["k-c"] },
  ],
};

const learned = (lessonsDone: string[], practice: Grade2State["practice"] = [], sessions = 0): Grade2State => ({ ...newGrade2(), lessonsDone, practice, sessions });

describe("2級編の1回の依頼の組み方", () => {
  it("中身がまだなければ依頼は0件で、回は始まらない", () => {
    const s = newGrade2();
    expect(planSession(s, EMPTY, seededRand(1)).requests).toEqual([]);
    expect(startSession(s, EMPTY, seededRand(1))).toBe(s);
  });

  it("講義は、まだ受けていない論点のうち章の順でいちばん前のもの", () => {
    const { requests } = planSession(learned(["k-a"]), CATALOG, seededRand(1));
    expect(requests.find((r) => r.kind === "講義")).toEqual({ kind: "講義", topic: "k-b" });
  });

  it("仕訳は、習った論点と3級の範囲からだけ出し、同じ論点ばかりにしない", () => {
    const { requests } = planSession(learned(["k-a", "k-b"]), CATALOG, seededRand(1));
    const q = requests.find((r) => r.kind === "仕訳");
    expect(q?.kind === "仕訳" && [...q.questions].sort()).toEqual(["a1", "a2", "a3", "b1", "g1"]);
    // 論点が3つあるので、最初の3問は論点がすべて違う
    const topicOf = (id: string) => CATALOG.journals.find((j) => j.id === id)!.topic;
    expect(q?.kind === "仕訳" && new Set(q.questions.slice(0, 3).map(topicOf)).size).toBe(3);
  });

  it("仕訳は5問まで。復習の時期が来ている論点が先に出る", () => {
    const many: Catalog = { ...EMPTY, journals: ["x", "y"].flatMap((t) => [1, 2, 3, 4, 5].map((n) => ({ id: `${t}${n}`, topic: t }))) };
    // x は5回目にやったばかり、y は1回目にやったきり
    const s = learned(["x", "y"], [{ day: 1, lesson: "y", ok: true }, { day: 5, lesson: "x", ok: true }], 5);
    const q = planSession(s, many, seededRand(3)).requests[0];
    expect(q.kind === "仕訳" && q.questions.length).toBe(5);
    expect(q.kind === "仕訳" && q.questions[0][0]).toBe("y");
  });

  it("小問は、使う論点をすべて習い終えたものだけ", () => {
    expect(planSession(learned(["k-a"]), CATALOG, seededRand(1)).requests.some((r) => r.kind === "小問")).toBe(false);
    expect(planSession(learned(["k-a", "k-b"]), CATALOG, seededRand(1)).requests.find((r) => r.kind === "小問")).toEqual({ kind: "小問", step: "s-ab" });
  });
});

describe("2級編の回の進め方", () => {
  it("講義を終えると論点を習ったことになり、結果が復習の記録に残る", () => {
    const s = startSession(newGrade2(), CATALOG, seededRand(1));
    // 習った論点がないので、依頼は3級の範囲の仕訳と講義の2件
    expect(s.session?.requests.map((r) => r.kind)).toEqual(["仕訳", "講義"]);
    const after = finishRequest(s, 1, [{ topic: "k-a", ok: true }]);
    expect(after.lessonsDone).toEqual(["k-a"]);
    expect(after.practice).toEqual([{ day: 1, lesson: "k-a", ok: true }]);
    expect(after.session?.done).toEqual([false, true]);
  });

  it("全部の依頼を終えると回が閉じ、次は2回目になる", () => {
    let s = startSession(newGrade2(), CATALOG, seededRand(1));
    s = finishRequest(s, 0, [{ topic: "g3-cash", ok: false }]);
    s = finishRequest(s, 1, [{ topic: "k-a", ok: true }]);
    expect(s.session).toBeNull();
    expect(s.sessions).toBe(1);
    expect(startSession(s, CATALOG, seededRand(1)).session?.no).toBe(2);
  });

  it("終えた依頼をもう一度終えても、記録は増えない", () => {
    const s = finishRequest(startSession(newGrade2(), CATALOG, seededRand(1)), 1, [{ topic: "k-a", ok: true }]);
    expect(finishRequest(s, 1, [{ topic: "k-a", ok: true }])).toBe(s);
  });

  it("途中の回があれば、組み直さずに続ける", () => {
    const s = startSession(newGrade2(), CATALOG, seededRand(1));
    expect(startSession(s, CATALOG, seededRand(99))).toBe(s);
  });
});

describe("依頼を出す部署", () => {
  it("工業簿記は工房、本支店会計・連結会計は支店・子会社、ほかは経理部", () => {
    const of = (id: string) => departmentOf(TOPICS.find((t) => t.id === id)!);
    expect(of("k-process-fifo")).toBe("工房");
    expect(of("c-consol-statements")).toBe("支店・子会社");
    expect(of("c-bank-reconciliation")).toBe("経理部");
    expect(TOPICS.filter((t) => departmentOf(t) === "支店・子会社")).toHaveLength(10);
  });
});
