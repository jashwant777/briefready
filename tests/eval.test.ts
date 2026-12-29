import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildPoints } from "@/lib/label";
import { problems, scoreOne, shownFrom, type Labelled } from "../eval/score";

const practice: Labelled[] = JSON.parse(readFileSync("eval/practice.json", "utf8"));
const now = new Date("2026-12-29T14:00:00+05:30");

it("practice labels are well formed", () => expect(practice.flatMap(problems)).toEqual([]));
it("gives a clean score when the proposals match the labels", () => {
  for (const r of practice) {
    const proposals = r.points.map((p) => ({ kind: p.kind === "exclusion" ? "feature" : p.kind, proposedLabel: "confirmed", quote: p.quote, reading: "x" }) as const);
    const { counts, mistakes } = scoreOne(r, shownFrom(buildPoints(r.message, proposals, "general", now).points));
    expect(mistakes).toEqual([]);
    expect(counts.statedFound).toBe(r.points.length);
  }
});
it("catches invented quotes, wrong confirmations, needless flags and misses", () => {
  const r = practice[0]!;
  const at = (q: string) => ({ quote: q, start: r.message.indexOf(q), end: r.message.indexOf(q) + q.length });
  const { counts } = scoreOne(r, [
    { kind: "feature", status: "confirmed", quote: "loyalty cards", start: -1, end: -1 },
    { kind: "deadline", status: "confirmed", ...at("quickly") },
    { kind: "feature", status: "unclear", ...at("online ordering") },
  ]);
  expect(counts).toMatchObject({ inventedQuotes: 1, confirmed: 2, wronglyConfirmed: 2, statedFound: 2, vagueFound: 0, flags: 1, flagsCorrect: 0 });
});
