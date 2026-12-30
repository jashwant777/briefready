import { expect, it } from "vitest";
import { buildPoints, changedBy } from "@/lib/label";
import type { Proposal } from "@/lib/types";

const now = new Date("2026-12-30T12:00:00+05:30");
const M = "I need a website for my bakery. Budget is 30k. Need it by 20 February.";
const p = (kind: Proposal["kind"], quote: string): Proposal => ({ kind, quote, reading: "x", proposedLabel: "confirmed" });
const { points } = buildPoints(M, [p("deliverable", "a website for my bakery"), p("budget", "Budget is 30k"), p("deadline", "Need it by 20 February")], "website", now);
const owner = points.find((x) => x.kind === "contentOwner")!;
const found = (reply: string, from = points) => changedBy(owner, reply, from, now).map((c) => `${c.point.kind}: ${c.words}`);

it("starts with a budget and a deadline that are agreed", () => {
  expect(points.filter((x) => x.status === "confirmed").map((x) => x.kind)).toEqual(expect.arrayContaining(["budget", "deadline"]));
});
it.each([
  ["I will send the photos. Also my budget is now only 15k and I need it by 10 January.", ["budget: Also my budget is now only 15k", "deadline: I need it by 10 January"]],
  ["We'll send photos, but I can only spend 15,000", ["budget: I can only spend 15,000"]],
  ["Photos from my side. Max 20k please", ["budget: Max 20k please"]],
  ["I will send photos. The site must be live by 1 February", ["deadline: The site must be live by 1 February"]],
  ["I'll send photos. Actually I can only do 25k now", ["budget: Actually I can only do 25k now"]],
  ["Photos from us. Deadline moved to 5 March", ["deadline: Deadline moved to 5 March"]],
])("points out an agreed point that a reply changes: %s", (reply, expected) => expect(found(reply)).toEqual(expected));
it.each([
  "I will send the photos",
  "I'll send the photos by 5 January",
  "I will send photos, budget is still 30,000 and I need it by 20 February",
  "You provide the photos. Our cakes cost 500 rupees each",
  "I'll send photos. I will pay 10k advance",
  "We are away until 5 January, then I will send everything",
  "I will send 300 photos",
  "I will send photos. Our opening is on 25 February",
  "First draft of the text needed by 10 January, I will write it",
  "I will need the login by 25 February",
  "Need photos back by 1 March",
  "I will send photos, we want to spend 2 weeks on them",
])("stays quiet when nothing agreed has changed: %s", (reply) => expect(found(reply)).toEqual([]));
it("compares with a point that was left open on purpose", () => {
  const open = points.map((x) => (x.kind === "budget" ? { ...x, status: "flexible" as const, reading: "Open to quotes", evidence: null } : x));
  expect(found("I will send photos. My budget is 15k", open)).toEqual(["budget: My budget is 15k"]);
});
it("leaves open points to the other notice, and never compares a point with its own answer", () => {
  expect(found("My budget is 15k", points.map((x) => (x.kind === "budget" ? { ...x, status: "unclear" as const } : x)))).toEqual([]);
  expect(changedBy(points.find((x) => x.kind === "budget")!, "15k budget", points, now)).toEqual([]);
});
