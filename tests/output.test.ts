import { expect, it } from "vitest";
import { briefText, checklist, checklistText } from "@/lib/brief";
import { pieces } from "@/lib/highlight";
import { alsoAnswers, buildPoints, proposeAnswer } from "@/lib/label";
import type { Proposal } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const M = "Need a nice website for my cafe with a menu, no blog. Budget 20k.";
const p = (kind: Proposal["kind"], quote: string, reading: string): Proposal => ({ kind, quote, reading, proposedLabel: "confirmed" });
const points = buildPoints(M, [p("deliverable", "website for my cafe", "A website for a cafe"), p("feature", "a menu", "Shows food and prices"), p("feature", "no blog", "A blog"), p("budget", "20k", "x")], "website", now).points;

it("keeps agreed, refused and open points apart in the brief", () => {
  const [, agreed, refused, open] = briefText("Cafe", points).split(/AGREED|NOT INCLUDED|TO BE CONFIRMED/);
  expect(agreed).toContain("Budget: “20k” (our reading: 20,000)");
  expect(agreed).not.toContain("To be confirmed");
  expect(refused).toContain("“no blog”");
  expect(refused).not.toContain("our reading");
  expect(open).toContain("Deadline: To be confirmed");
});
it("leaves out a reading that only repeats the client", () => {
  expect(briefText("", points)).toContain("Deliverable: “website for my cafe”\n");
  expect(briefText("", points)).toContain("(our reading: Shows food and prices)");
});
it("points out a second answer in one reply, and only for open questions", () => {
  const of = (kind: string) => points.find((x) => x.kind === kind)!;
  expect(alsoAnswers(of("contentOwner"), "I'll send photos by 20 January. Budget 20k", points, now)).toEqual(["deadline"]);
  expect(alsoAnswers(of("deadline"), "20 January", points, now)).toEqual([]);
});
it("writes open points as open", () => {
  const x = buildPoints("Can you do it this week?", [{ kind: "deadline", quote: "this week", reading: "", proposedLabel: "unclear" }], "general", now).points;
  expect(briefText("", x)).toContain("Deadline: To be confirmed (client wrote “this week”)");
});
it("says so when nothing is agreed", () => expect(briefText("", buildPoints("hello", [], "general", now).points)).toContain("AGREED\n- Nothing yet"));
it("ticks off work, not terms", () => {
  const c = checklist(points);
  expect(c.deliver.map((x) => x.kind)).toEqual(["deliverable", "feature"]);
  expect(c.terms.map((x) => x.kind)).toEqual(["budget"]);
  expect(checklistText("", points, ["deliverable"])).toContain("[x] Deliverable");
});
it("marks every quoted word without changing the message", () => {
  const all = pieces(M, points);
  expect(all.map((x) => x.text).join("")).toBe(M);
  expect(all.filter((x) => x.point).map((x) => x.text)).toEqual(["nice", "website for my cafe", "a menu", "no blog", "20k"]);
});
it("lets the selected point win an overlap, and ignores replies", () => {
  const m = "Website with a booking form";
  const pts = buildPoints(m, [p("deliverable", m, ""), p("feature", "booking form", "")], "general", now).points;
  expect(pieces(m, pts).map((x) => x.text)).toEqual(["Website with a ", "booking form"]);
  expect(pieces(m, pts, "deliverable").map((x) => x.text)).toEqual([m]);
  const answered = pts.map((x) => (x.kind === "budget" ? proposeAnswer(x, "20k", now)! : x));
  expect(pieces(m, answered).map((x) => x.text)).toEqual(["Website with a ", "booking form"]);
});
