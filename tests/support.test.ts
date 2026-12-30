import { expect, it } from "vitest";
import { briefText, questionsText } from "@/lib/brief";
import { buildPoints, proposeAnswer } from "@/lib/label";
import { parseDeadline } from "@/lib/rules";
import { coversPart, dateRole, saysWhoSupplies } from "@/lib/support";
import type { About, Proposal } from "@/lib/types";

const now = new Date("2026-12-30T10:00:00+05:30");
const role = (m: string) => { const d = parseDeadline(m, now)!; return dateRole(m, d.start, d.end); };
it.each(["Our annual day is 28 January, need a stage banner", "My wedding is on 14 February, need invitation cards", "shaadi 20 February ko hai, card chahiye", "Need banners for expo on 20 January", "Birthday video for my son on 12 February", "My wedding is in 3 weeks, need a video",
  "We are moving to the new office on 1 April. Need signboards", "Need a menu card, restaurant opens 10 February", "We started on 5 January"])("does not take an event date as the deadline: %s", (m) => expect(role(m)).not.toBe("needed"));
it.each(["Need the poster by 5 February", "Poster before our fest on 5 February", "website should be ready for our opening on 1 March", "20 January tak chahiye", "28 January se pehle chahiye", "Last date is 15 January", "Needed no later than 20 January", "Launch is on 1 March", "need website in 2 weeks", "Need edited photos in 5 days after shoot", "Website needed 20 January", "15/01/2027", "We open on 1 March and it has to be ready by then"])("keeps a real deadline: %s", (m) => expect(role(m)).toBe("needed"));
it.each([["logo, visiting card and a one page website", "Logo first, by Friday."], ["logo and letterhead", "Send the logo by 5 January."], ["product video", "Rough cut by Friday."]])("sees a date for part of the work: %s / %s", (d, m) => expect(coversPart(m, m.search(/Friday|5 Jan/), d)).toBe(true));
it.each([["logo and letterhead", "Both by 5 January."], ["website and app", "Need website and app by 5 January."], ["website", "My first website, by 5 January."], ["website", "No later than 5 January."]])("sees a date for all of it: %s / %s", (d, m) => expect(coversPart(m, m.indexOf("5 Jan"), d)).toBe(false));
it.each<[string, boolean]>([["Attendance and salary are done in Excel", false], ["We write bills by hand", false], ["our logo must be on it", false], ["Customers share photos on our page", false], ["photos are with my photographer", false], ["I'll send photos and text", true], ["Photos hum denge", true], ["You need to click the photos", true]])("%s supplies content: %s", (m, want) => expect(saysWhoSupplies(m)).toBe(want));

const build = (message: string, kind: Proposal["kind"], quote: string, about?: About, deliverable = "poster") => buildPoints(message, [
  { kind: "deliverable", quote: deliverable, reading: "", proposedLabel: "confirmed", about: "other" }, { kind, quote, reading: "", proposedLabel: "confirmed", about }], "general", now).points;
const find = (points: ReturnType<typeof build>, kind: string) => points.find((p) => p.kind === kind)!;
it.each<[string, string, About | undefined, string, boolean]>([
  ["Need a poster by 5 February", "by 5 February", "whole_job", "confirmed", false],
  ["Need a poster by 5 February", "by 5 February", "event", "unclear", true],
  ["Need a poster for our fest on 5 February", "on 5 February", "whole_job", "unclear", true],
  ["Need a poster for our fest on 5 February", "on 5 February", "event", "unclear", false],
  ["Need a poster by 5 February", "by 5 February", undefined, "confirmed", false],
])("confirms a deadline only when the AI and the rules agree: %s (%s, %s)", (m, q, about, status, approvable) => expect(find(build(m, "deadline", q, about), "deadline")).toMatchObject({ status, approvable }));
it("asks about the event, and keeps its date after the client answers", () => {
  const points = build("Need a poster for our fest on 5 February", "deadline", "on 5 February", "event");
  expect(questionsText(points)).toContain("You wrote “on 5 February”. Is that the day of the event? What date do you need the work by?");
  const answered = points.map((p) => (p.kind === "deadline" ? proposeAnswer(p, "1 February", now)! : p));
  expect(find(answered, "deadline")).toMatchObject({ status: "confirmed", reading: "1 February 2027", about: undefined });
  expect(briefText("", answered)).toContain("our fest on 5 February” (our reading: An event date, not the deadline)");
});
it("asks about the event even when the AI is unsure, and keeps an event date beside a real deadline", () => {
  const p = (quote: string, about: About, proposedLabel: Proposal["proposedLabel"]): Proposal => ({ kind: "deadline", quote, reading: "", proposedLabel, about });
  const unsure = buildPoints("Need a poster for our fest on 5 February", [p("on 5 February", "event", "unclear")], "general", now).points;
  expect(find(unsure, "deadline")).toMatchObject({ status: "unclear", about: "event", approvable: false });
  const both = buildPoints("Our annual day is 28 January. Need the banner by 24 January.", [p("annual day is 28 January", "event", "confirmed"), p("by 24 January", "whole_job", "confirmed")], "general", now).points;
  expect(find(both, "deadline")).toMatchObject({ status: "confirmed", reading: "24 January 2027" });
  expect(find(both, "constraint").evidence!.text).toBe("Our annual day is 28 January");
});
it("does not note a part date as agreed when only the AI sees one", () => {
  const points = build("Need a poster by 24 January.", "deadline", "by 24 January", "part");
  expect(find(points, "deadline")).toMatchObject({ status: "unclear", about: "part", approvable: true });
  expect(points.some((p) => p.kind === "constraint")).toBe(false);
});
it("asks for the rest when a date covers one item", () => {
  const points = build("Need logo and website. Logo first, by Friday.", "deadline", "by Friday", "part", "logo and website");
  expect(find(points, "deadline").status).toBe("unclear");
  expect(questionsText(points)).toContain("Is that date for only part of the work?");
  expect(find(points, "constraint").evidence!.text).toBe("Logo first, by Friday");
});
it("confirms who supplies content only when both agree", () => {
  const excel = "Need a poster. Salary data is done in Excel";
  expect(find(build(excel, "contentOwner", "done in Excel", "other"), "contentOwner").status).toBe("missing");
  expect(find(build(excel, "contentOwner", "done in Excel", "supplier"), "contentOwner")).toMatchObject({ status: "unclear", approvable: true });
  expect(find(build("Need a poster. I will send photos", "contentOwner", "I will send photos", "supplier"), "contentOwner").status).toBe("confirmed");
});
