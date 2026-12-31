import { expect, it } from "vitest";
import { proposeAnswer } from "@/lib/label";
import { missing } from "@/lib/templates";
import type { Kind } from "@/lib/types";

const now = new Date("2026-12-31T14:30:00+05:30");
const status = (kind: Kind, text: string) => proposeAnswer({ ...missing(kind), id: kind }, text, now)!.status;
const NOTHING = ["skip", "n/a", "will tell later", "I'll tell later", "call me", "call me tomorrow", "let's discuss on call", "as discussed", "nothing", "none", "nobody", "same", "tomorrow", "😊", "-"];

it.each(NOTHING.flatMap((t) => (["definitionOfDone", "contentOwner", "deliverable"] as const).map((k) => [k, t] as const)))("does not agree %s from “%s”", (kind, text) => {
  expect(proposeAnswer({ ...missing(kind), id: kind }, text, now)).toMatchObject({ status: "unclear", approvable: false, why: "This does not answer the question. Ask again." });
});
it.each(["up to you", "whatever", "you decide"])("does not take “%s” as a way to check the work", (text) => {
  expect(status("definitionOfDone", text)).toBe("unclear");
});
it.each([
  ["contentOwner", "up to you"], ["contentOwner", "I will send photos later"], ["contentOwner", "I will send later"], ["contentOwner", "Nil Kumar"], ["contentOwner", "No one from my side, you write it"], ["contentOwner", "मैं दूँगा"],
  ["definitionOfDone", "Nothing is broken on mobile"], ["definitionOfDone", "Same day delivery works"], ["definitionOfDone", "Client can call me from the contact page"], ["definitionOfDone", "साइट लाइव हो"],
  ["deliverable", "Tomorrow app"], ["deliverable", "None of these, a logo"],
  ["deadline", "tomorrow"], ["deadline", "call me when ready by 20 January"], ["budget", "20k, call me"],
  ["hosting", "none"], ["hosting", "n/a"], ["hosting", "👍"], ["accounts", "skip"], ["exclusion", "nothing"], ["feature", "skip"],
] as const)("still agrees %s from “%s”", (kind, text) => expect(status(kind, text)).toBe("confirmed"));
it("does not agree a deadline from “call me tomorrow”", () => expect(status("deadline", "call me tomorrow")).toBe("unclear"));
