import { expect, it } from "vitest";
import { buildPoints, proposeAnswer } from "@/lib/label";
import { missing } from "@/lib/templates";

const now = new Date("2026-12-31T14:30:00+05:30");
const reply = (text: string) => proposeAnswer({ ...missing("budget"), id: "budget" }, text, now)!;

it.each(["call me on 9876543210", "9876543210", "+91 9876543210", "+91 98765 43210", "09876543210", "+91-98765-43210", "call 987-654-3210", "call me on 98765 43210"])("does not read a phone number as a budget: %s", (text) => {
  expect(reply(text)).toMatchObject({ status: "unclear", reading: "", approvable: false });
});
it.each([["20k, call me on 9876543210", "20,000"], ["9876543210 is my number, budget 20k", "20,000"], ["70000-80000", "70,000 to 80,000"], ["60000 to 70000", "60,000 to 70,000"], ["call me, 60000-70000", "60,000 to 70,000"],
  ["98765", "98,765"], ["₹9876543210", "₹9,87,65,43,210"], ["9,87,65,43,210", "9,87,65,43,210"], ["10000000", "1,00,00,000"], ["15 lakh", "15,00,000"]])("still reads the budget in %s", (text, reading) => {
  expect(reply(text)).toMatchObject({ status: "confirmed", reading });
});
it("does not confirm a phone number the AI quotes as the budget", () => {
  const { points } = buildPoints("Need a website for my bakery. Call me on 9876543210.", [{ kind: "budget", quote: "9876543210", reading: "", proposedLabel: "confirmed", about: "whole_job" }], "website", now);
  expect(points.find((p) => p.kind === "budget")).toMatchObject({ status: "unclear", reading: "" });
});
