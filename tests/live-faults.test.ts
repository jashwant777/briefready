import { expect, it } from "vitest";
import { briefText, nothingAsked, questionsText } from "@/lib/brief";
import { addByHand, approve, buildPoints, proposeAnswer } from "@/lib/label";
import { checkChoices, gaveTime } from "@/lib/options";
import { detectTemplate, parseDeadline, parseMoney } from "@/lib/rules";
import { splitReply } from "@/lib/replies";
import { otherBudget } from "@/lib/support";
import type { Proposal } from "@/lib/types";

// Faults found on 30 December 2026 by using the live app with new messages.
const now = new Date("2026-12-30T10:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string, about: Proposal["about"] = "other", proposedLabel: Proposal["proposedLabel"] = "confirmed"): Proposal => ({ kind, quote, reading: "", proposedLabel, about });
const build = (m: string, ...ps: Proposal[]) => buildPoints(m, ps, "general", now).points;
const get = (points: ReturnType<typeof build>, kind: string) => points.find((x) => x.kind === kind)!;

const TIFFIN = "Need an app for my tiffin service. Budget is 30k. My partner says max 20k though.";
it("asks which budget is right, in the client's words", () => {
  const points = build(TIFFIN, p("deliverable", "app for my tiffin service"), p("budget", "Budget is 30k"));
  expect(get(points, "budget")).toMatchObject({ status: "unclear", approvable: false, other: "My partner says max 20k though" });
  expect(questionsText(points)).toContain("You wrote “Budget is 30k” and “My partner says max 20k though”. Which one is right?");
  expect(briefText("", points)).toContain("client wrote “Budget is 30k” and “My partner says max 20k though”");
  expect(proposeAnswer(get(points, "budget"), "20k", now)).toMatchObject({ status: "confirmed", other: undefined });
  expect(addByHand(get(points, "budget"), "20k", now).other).toBeUndefined();
});
it("takes a bare amount as a budget answer, but not a bare letter", () => {
  const budget = get(build("Need a logo"), "budget");
  for (const [reply, reading] of [["20k", "20,000"], ["5 k", "5,000"], ["2L", "2,00,000"]]) expect(proposeAnswer(budget, reply!, now)).toMatchObject({ status: "confirmed", reading });
  expect(proposeAnswer(budget, "2b", now)!.status).toBe("unclear");
  expect(proposeAnswer(get(build("Need a logo"), "contentOwner"), "2k", now)!.status).toBe("unclear");
  expect(splitReply("1. 20k\n2. I will send photos", 2).answers.map((a) => a.text)).toEqual(["20k", "I will send photos"]);
});
const other = (m: string, quote: string) => { const at = m.indexOf(quote); return otherBudget(m, at, at + quote.length); };
it.each([["Budget 30k, but I can't spend more than 20k", "Budget 30k", "I can't spend more than 20k"], ["Budget is 10k. We can spend 15k.", "Budget is 10k", "We can spend 15k"],
  ["I can spend 4k, my husband thinks 2k is the max.", "I can spend 4k", "my husband thinks 2k is the max"], ["Budget 30k. Dad says 20k max.", "Budget 30k", "Dad says 20k max"]])("finds the second budget: %s", (m, q, want) => expect(other(m, q)).toBe(want));
it.each([
  ["Budget is 30k, up to 35k is fine", "Budget is 30k"], ["Budget is 30k. 10k advance", "Budget is 30k"], ["Budget is 30k, 35k is the max", "Budget is 30k"], ["Budget is 30k. We sell products under 500 rupees", "Budget is 30k"],
  ["Budget is 30k. Hosting max 5k", "Budget is 30k"], ["Budget is 30k. We pay 20k salary", "Budget is 30k"], ["Budget 5000 per month. Total max 50k", "Budget 5000 per month"], ["Budget is 30k. Yes 30k max", "Budget is 30k"],
])("does not invent a second budget: %s", (m, q) => expect(other(m, q)).toBeNull());

it("treats small talk as no request, but not a real one", () => {
  expect(nothingAsked(build("Hi, are you free this week? Wanted to discuss something"))).toBe(true);
  expect(nothingAsked(build("Hi, can we talk tomorrow?"))).toBe(true);
  expect(nothingAsked(build("Need a flyer", p("deliverable", "a flyer")))).toBe(false);
  expect(nothingAsked(build("Budget is 5k"))).toBe(false);
});

const WEDDING = "Getting married on 22 Feb in Coimbatore. Need an invite video, around 1 min. Need it 3 weeks before so we can send to relatives.";
it("works out a date that counts back from the event, and still asks", () => {
  const points = build(WEDDING, p("deliverable", "an invite video"), p("deadline", "married on 22 Feb", "event"), p("deadline", "Need it 3 weeks before", "whole_job"));
  const deadline = get(points, "deadline");
  expect(deadline).toMatchObject({ status: "unclear", reading: "1 February 2027", workedOut: "1 February 2027", approvable: true });
  expect(questionsText(points)).toContain("You wrote “Need it 3 weeks before”. We make that 1 February 2027. Is that the date you need it by?");
  expect(approve(deadline)).toMatchObject({ status: "confirmed", reading: "1 February 2027", workedOut: undefined });
});
it("does not work out a date it cannot know, or one that has passed", () => {
  expect(get(build("Need a video 3 weeks before the wedding", p("deadline", "3 weeks before", "whole_job")), "deadline")).toMatchObject({ status: "unclear", approvable: false });
  expect(get(build("Wedding is on 5 January. Need it 3 weeks before", p("deadline", "3 weeks before", "whole_job")), "deadline")).toMatchObject({ status: "unclear", approvable: false });
  expect(get(build("Need a video in 3 weeks", p("deadline", "in 3 weeks", "whole_job")), "deadline").status).toBe("confirmed");
  expect(get(build("Need it 2 weeks before the wedding on 22 Feb", p("deadline", "2 weeks before the wedding on 22 Feb", "whole_job")), "deadline")).toMatchObject({ workedOut: "8 February 2027" });
});
const times = (m: string, asked: string, ...texts: string[]) => checkChoices("deadline", texts.map((text) => ({ text, quote: "" })), m, [], now, asked).map((c) => c.text);
it("does not read the length of a video as a date", () => {
  expect(parseDeadline("a video of around 1 min", now)).toBeNull();
  expect(parseDeadline("two videos of 30 sec, by 5 January", now)).toMatchObject({ reading: "5 January 2027", other: null });
  expect(parseDeadline("by 5 January 5pm", now)).toMatchObject({ reading: "5 January 2027" });
});
it("shows only options it can check, so not ones in another script", () => {
  const raw = ["இரண்டு வடிவங்கள்", "होम, संपर्क: दो पेज", "Two designs, one round of changes"].map((text) => ({ text, quote: "" }));
  expect(checkChoices("revisions", raw, "லோகோ வேண்டும்", [], now).map((c) => c.text)).toEqual(["Two designs, one round of changes"]);
});
it("drops time options that go against the client's date", () => {
  expect(times(WEDDING, "Need it 3 weeks before", "2 weeks before 22 Feb: earlier handover", "2 to 3 weeks: one video", "6 weeks: video and card")).toEqual(["2 to 3 weeks: one video"]);
  expect(times("Need a logo", "", "6 weeks: logo and cards")).toEqual(["6 weeks: logo and cards"]);
  expect(times("First branch live by 15 Feb, other two later", "First branch live by 15 Feb", "9 weeks: all branches")).toEqual(["9 weeks: all branches"]);
  expect(gaveTime(get(build("Need a logo by 25 January", p("deadline", "by 25 January", "part")), "deadline"), now)).toBe(true);
  expect(gaveTime(get(build("Need a logo quickly"), "deadline"), now)).toBe(false);
});

const CLINIC = "Appointments are on WhatsApp and patients forget. We want patients to get a reminder, and our front desk to see all branches.";
it.each([[CLINIC, "software"], ["Hi, can I get an appointment to talk?", "general"], ["Website with appointment booking and reminders", "website"], ["என் கடைக்கு ஒரு லோகோ வேண்டும்", "logo"], ["मुझे एक वेबसाइट चाहिए", "website"], ["बहुत लोगों को चाहिए", "general"], ["शादी का वीडियो चाहिए", "video"]])("project type: %s", (m, t) => expect(detectTemplate(m)).toBe(t));

it.each([["ஜனவரி 25க்குள் வேண்டும்", "25 January 2027"], ["25 ஜனவரிக்குள்", "25 January 2027"], ["10 फरवरी तक चाहिए", "10 February 2027"], ["मार्च 5 से पहले", "5 March 2027"]])("reads a date in Tamil or Hindi: %s", (m, want) => expect(parseDeadline(m, now)).toMatchObject({ reading: want, past: false }));
it("does not read other words or impossible days as dates", () => {
  expect(parseDeadline("5 மேல் வேண்டும்", now)).toBeNull();
  expect(parseDeadline("31 फरवरी", now)).toBeNull();
});
it("confirms a clear Tamil deadline and reads the currency", () => {
  const m = "என் கடைக்கு ஒரு லோகோ வேண்டும். ஜனவரி 25க்குள் வேண்டும். பட்ஜெட் 3000 ரூபாய்.";
  expect(get(build(m, p("deadline", "ஜனவரி 25க்குள் வேண்டும்", "whole_job")), "deadline")).toMatchObject({ status: "confirmed", reading: "25 January 2027" });
  expect(parseMoney("3000 ரூபாய்")).toMatchObject({ low: 3000, currency: "₹" });
  expect(get(build("கடை திறப்பு ஜனவரி 25", p("deadline", "ஜனவரி 25", "event")), "deadline").status).toBe("unclear");
});

it("shows the whole sentence when the quote only points at something", () => {
  const m = "We already pay for Zoho Books and would like invoices to land there. Doctors must not see billing.";
  const points = build(m, p("feature", "invoices to land there"), p("constraint", "Doctors must not see billing"));
  expect(get(points, "feature").evidence!.text).toBe("We already pay for Zoho Books and would like invoices to land there");
  expect(m.slice(get(points, "feature").evidence!.start, get(points, "feature").evidence!.end)).toBe(get(points, "feature").evidence!.text);
  expect(get(points, "constraint").evidence!.text).toBe("Doctors must not see billing");
  expect(get(build("A3 size, our logo must be on it.", p("constraint", "our logo must be on it")), "constraint").evidence!.text).toBe("our logo must be on it");
});
