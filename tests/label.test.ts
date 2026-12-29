import { describe, expect, it } from "vitest";
import { briefText, decisionDebt, questionsText } from "@/lib/brief";
import { BAKERY_MESSAGE, BAKERY_PROPOSALS, BAKERY_REPLIES } from "@/lib/example";
import { addByHand, approve, buildPoints, mark, proposeAnswer } from "@/lib/label";
import { detectTemplate } from "@/lib/rules";
import { rulesOnlyProposals } from "@/lib/rulesOnly";
import { gate, readiness, statusesOf } from "@/lib/score";
import type { Point, Proposal } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string, proposedLabel: Proposal["proposedLabel"] = "confirmed"): Proposal => ({ kind, quote, proposedLabel, reading: "reading" });
const build = (m: string, ps: Proposal[], t: "website" | "general" = "general") => buildPoints(m, ps, t, now);
const get = (points: Point[], kind: string) => points.find((x) => x.kind === kind)!;

describe("bakery example", () => {
  const first = build(BAKERY_MESSAGE, BAKERY_PROPOSALS, "website").points;
  it("starts at 35% and blocked", () => {
    expect(readiness(statusesOf(first))).toBe(35);
    expect(gate(statusesOf(first))).toBe("blocked");
    expect(get(first, "feature").status).toBe("confirmed");
    expect(get(first, "style").status).toBe("unclear");
  });
  it("ranks questions by weight", () => {
    expect(decisionDebt(first).slice(0, 4).map((q) => q.point.kind)).toEqual(["deadline", "budget", "definitionOfDone", "contentOwner"]);
  });
  it("reaches 90% after the four replies, then 80% and back", () => {
    let points = first.map((x) => (x.kind in BAKERY_REPLIES ? proposeAnswer(x, BAKERY_REPLIES[x.kind as keyof typeof BAKERY_REPLIES], now)! : x));
    expect(statusesOf(points)).toEqual({ deliverable: "confirmed", deadline: "confirmed", budget: "confirmed", definitionOfDone: "dontknow", contentOwner: "confirmed" });
    expect(get(points, "budget").reading).toBe("₹10,000 to ₹25,000");
    expect([readiness(statusesOf(points)), gate(statusesOf(points))]).toEqual([90, "ready"]);
    points = points.map((x) => (x.kind === "budget" ? mark(x, "dontknow") : x));
    expect([readiness(statusesOf(points)), gate(statusesOf(points))]).toEqual([80, "advice"]);
    points = points.map((x) => (x.kind === "budget" ? mark(x, "flexible") : x));
    expect([readiness(statusesOf(points)), gate(statusesOf(points))]).toEqual([90, "ready"]);
  });
});

describe("wording rules override the AI", () => {
  it.each([
    ["I need a website, maybe a blog later", "a blog", "website"],
    ["I need a website and maybe a blog", "blog", "a website"],
    ["If possible, add a gallery. I need a website", "a gallery", "a website"],
    ["I need a website. A blog would be nice if there is time", "A blog", "a website"],
    ["Website chahiye. Shayad blog bhi", "blog", "Website"],
  ])("%s", (m, hedged, firm) => {
    const { points } = build(m, [p("feature", hedged), p("deliverable", firm)]);
    expect(get(points, "feature").status).toBe("unclear");
    expect(get(points, "deliverable").status).toBe("confirmed");
  });
  it.each(["I don't need a blog", "We do not want a blog or a shop", "blog nahi chahiye", "A blog is not needed"])("exclusion: %s", (m) => {
    expect(get(build(m, [p("feature", "blog")]).points, "exclusion")).toBeTruthy();
  });
  it("does not exclude what follows a new subject", () => {
    expect(get(build("I don't need a blog but I need a shop", [p("feature", "a shop")]).points, "feature").status).toBe("confirmed");
  });
  it("counts rejected inventions", () => {
    const r = build("Need a logo", [p("feature", "a dark blue colour scheme"), p("deliverable", "a logo")]);
    expect(r.rejected).toBe(1);
    expect(r.points.some((x) => x.kind === "feature")).toBe(false);
  });
  it("keeps a near match Unclear until approved", () => {
    const d = get(build("I want a resturant website", [p("deliverable", "restaurant website")]).points, "deliverable");
    expect(d.status).toBe("unclear");
    expect(approve(d).status).toBe("confirmed");
  });
  it("flags a conflict instead of choosing", () => {
    const b = get(build("Budget is 20k. Actually the budget is 50k.", [p("budget", "20k"), p("budget", "50k")]).points, "budget");
    expect(b).toMatchObject({ status: "unclear", approvable: false });
  });
});

describe("deadlines and budgets", () => {
  it.each([
    ["in 3 weeks", "confirmed"], ["3 weeks", "confirmed"], ["two weeks", "confirmed"], ["do hafte mein", "confirmed"], ["by 15 January", "confirmed"], ["next Friday", "confirmed"], ["15/01/2027", "confirmed"],
    ["next month", "unclear"], ["quickly", "unclear"], ["jaldi chahiye", "unclear"], ["before Diwali", "unclear"], ["maybe in 3 weeks", "unclear"],
    ["no rush", "flexible"], ["the date is flexible", "flexible"], ["it is not flexible", "unclear"],
  ])("deadline %s: %s", (m, status) => { expect(get(build(m, [p("deadline", m)]).points, "deadline").status).toBe(status); });
  it.each([
    ["₹10–25k", "₹10,000 to ₹25,000"], ["Rs. 20,000", "₹20,000"], ["1.5 lakh", "1,50,000"], ["10k to 25k", "10,000 to 25,000"], ["20000", "20,000"], ["$500", "$500"], ["50 hazaar", "50,000"], ["15000 rupees", "₹15,000"],
  ])("budget %s", (m, reading) => { expect(get(build(m, [p("budget", m)]).points, "budget")).toMatchObject({ status: "confirmed", reading }); });
  it.each(["cheap", "sasta", "I am on a tight budget", "as per market"])("budget %s is Unclear and cannot simply be approved", (m) => {
    const b = get(build(m, [p("budget", m)]).points, "budget");
    expect(b.status).toBe("unclear");
    expect(approve(b).status).toBe("unclear");
  });
  it("uses rules when the AI misses a value, but asks for a check", () => {
    const { points } = build("Logo needed in 3 weeks for ₹5000", [p("deliverable", "Logo")]);
    expect(get(points, "deadline")).toMatchObject({ status: "unclear", approvable: true });
    expect(get(points, "budget")).toMatchObject({ status: "unclear", approvable: true, reading: "₹5,000" });
  });
  it("does not mistake quantities for money", () => {
    expect(get(build("I need 5 pages and 200 photos", []).points, "budget").status).toBe("missing");
  });
});

describe("people's input", () => {
  const start = get(build("Need a logo", []).points, "deadline");
  it("never shows typed text as the client's words", () => {
    const t = addByHand(start, "20 January", now);
    expect(t).toMatchObject({ status: "confirmed", evidence: null, added: "20 January" });
    expect(briefText("x", [t])).not.toContain("“20 January”");
  });
  it("does not accept vague typed text as settled", () => expect(addByHand(start, "soon", now).status).toBe("unclear"));
  it("reads unknown replies", () => {
    for (const r of ["I don't know", "i dont know", "pata nahi", "Not sure"]) expect(proposeAnswer(start, r, now)!.status).toBe("dontknow");
    expect(proposeAnswer(start, "maybe in 3 weeks", now)!.status).toBe("unclear");
    expect(proposeAnswer(start, "  ", now)).toBeNull();
    const budget = get(build("Need a logo", []).points, "budget");
    expect(proposeAnswer(budget, "I don't know, maybe 20k", now)).toMatchObject({ status: "unclear", reading: "20,000" });
  });
});

it("rules-only mode never confirms anything", () => {
  const { points } = build(BAKERY_MESSAGE, rulesOnlyProposals(BAKERY_MESSAGE), "website");
  expect(points.some((x) => x.status === "confirmed")).toBe(false);
  expect(get(points, "deliverable").evidence!.text).toBe("website for my bakery");
});
it("detects templates", () => {
  expect(detectTemplate("need a web site")).toBe("website");
  expect(detectTemplate("need a logo")).toBe("general");
});
it("writes questions that quote the client", () => {
  expect(questionsText(build(BAKERY_MESSAGE, BAKERY_PROPOSALS, "website").points)).toContain("You wrote “quickly”.");
});
