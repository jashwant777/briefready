import { describe, expect, it } from "vitest";
import { gate, readiness, type Statuses } from "@/lib/score";
import { FIELDS, type Status } from "@/lib/types";

const s = (deliverable: Status, deadline: Status, budget: Status, definitionOfDone: Status, contentOwner: Status): Statuses =>
  ({ deliverable, deadline, budget, definitionOfDone, contentOwner });

describe("bakery cases from the plan", () => {
  it.each([
    ["first reading", s("confirmed", "unclear", "unclear", "missing", "missing"), 35, "blocked"],
    ["answered", s("confirmed", "confirmed", "confirmed", "dontknow", "confirmed"), 90, "ready"],
    ["definition of done approved", s("confirmed", "confirmed", "confirmed", "confirmed", "confirmed"), 100, "ready"],
    ["budget I don't know", s("confirmed", "confirmed", "dontknow", "dontknow", "confirmed"), 80, "advice"],
    ["budget open to quotes", s("confirmed", "confirmed", "flexible", "dontknow", "confirmed"), 90, "ready"],
    ["only the deliverable known", s("confirmed", "dontknow", "dontknow", "dontknow", "dontknow"), 62.5, "advice"],
  ] as const)("%s", (_name, statuses, score, label) => {
    expect(readiness(statuses)).toBe(score);
    expect(gate(statuses)).toBe(label);
  });
});

it("holds for every possible combination", () => {
  const all: Status[] = ["confirmed", "flexible", "dontknow", "unclear", "missing"];
  let ready = 0;
  for (let n = 0; n < 5 ** 5; n++) {
    const st = Object.fromEntries(FIELDS.map((f, i) => [f, all[Math.floor(n / 5 ** i) % 5]])) as Statuses;
    const g = gate(st);
    if (Object.values(st).some((v) => v === "missing" || v === "unclear")) expect(g).toBe("blocked");
    if (st.deliverable !== "confirmed") expect(g).toBe("blocked");
    if (g === "ready") { ready++; expect(readiness(st)).toBeGreaterThanOrEqual(82.5); }
  }
  expect(ready).toBe(16);
});
