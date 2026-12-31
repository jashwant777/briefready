import { expect, it } from "vitest";
import { buildPoints, proposeAnswer } from "@/lib/label";
import { readiness, statusesOf } from "@/lib/score";
import type { Proposal } from "@/lib/types";

const now = new Date("2026-12-31T14:30:00+05:30");
const p = (kind: Proposal["kind"], quote: string): Proposal => ({ kind, quote, reading: "", proposedLabel: "confirmed", about: "whole_job" });
const made = p("deliverable", "website for my bakery");
const { points } = buildPoints("Need a website for my bakery.", [made], "website", now);
const reply = (kind: "budget" | "deadline", text: string) => proposeAnswer(points.find((x) => x.kind === kind)!, text, now)!;

it.each(["I can't pay 20k", "can’t afford ₹20,000", "I dont have 20k", "I can't do it for 20k", "not 20k", "20k is too much", "20k is not possible", "20k is out of my budget", "20k nahi de sakta"])("does not agree a budget the client refuses: %s", (text) => {
  expect(reply("budget", text)).toMatchObject({ status: "unclear", reading: "", approvable: false });
});
it.each(["20 January is too early", "can't be 20 January", "definitely not in 2 weeks", "2 weeks is not enough", "20 January won't work", "can't do 2 weeks, need 3 weeks"])("does not agree a deadline the client refuses: %s", (text) => {
  expect(reply("deadline", text)).toMatchObject({ status: "unclear", reading: "", approvable: false });
});
it.each([["20k", "20,000"], ["not more than 20k", "up to 20,000"], ["can't spend more than 20k", "up to 20,000"], ["don't exceed 20k", "20,000"], ["20k is enough", "20,000"], ["20k se zyada nahi", "20,000"], ["20k, not negotiable", "20,000"], ["20k is not possible to exceed", "20,000"], ["Why not 20k", "20,000"]])("still agrees a budget that is a limit or an offer: %s", (text, reading) => {
  expect(reply("budget", text)).toMatchObject({ status: "confirmed", reading });
});
it.each(["by 20 January", "no later than 20 January", "can't be later than 20 January", "20 January is not too early", "20 January is not flexible", "do not miss 20 January", "20 January not possible to extend", "later than 20 January is too late"])("still agrees a deadline that is a limit or an offer: %s", (text) => {
  expect(reply("deadline", text)).toMatchObject({ status: "confirmed", reading: "20 January 2027" });
});
it("gives a refused budget in the first message no more than an unclear one", () => {
  const b = buildPoints("Need a website for my bakery. I can't pay 20k.", [made, p("budget", "20k")], "website", now).points;
  expect(b.find((x) => x.kind === "budget")!.status).toBe("unclear");
  expect(readiness(statusesOf(b))).toBe(30);
});
it("still takes the amount the client does offer", () => {
  const b = buildPoints("Need a website for my bakery. I can't pay 20k. My budget is 15k.", [made, p("budget", "My budget is 15k")], "website", now).points;
  expect(b.find((x) => x.kind === "budget")!.status).not.toBe("missing");
});
