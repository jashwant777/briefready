import { describe, expect, it } from "vitest";
import { decisionDebt, numbersFor, questionsText } from "@/lib/brief";
import { addByHand, buildPoints, mark, proposeAnswer } from "@/lib/label";
import { splitReply } from "@/lib/replies";
import { detectTemplate, explainsVague } from "@/lib/rules";
import { missing } from "@/lib/templates";
import type { Kind, Point, Proposal } from "@/lib/types";

// Faults Sujanth found on 30 and 31 December 2026 by testing 20 messages by hand on the live app.
const now = new Date("2026-12-31T10:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string, proposedLabel: Proposal["proposedLabel"] = "confirmed", about: Proposal["about"] = "other"): Proposal => ({ kind, quote, reading: "", proposedLabel, about });
const build = (m: string, ...ps: Proposal[]) => buildPoints(m, ps, "general", now).points;
const get = (points: Point[], kind: Kind) => points.find((x) => x.kind === kind)!;
const status = (m: string, kind: Kind, ...ps: Proposal[]) => get(build(m, ...ps), kind).status;

describe("B1: an answer to an “I don’t know” question reaches that question", () => {
  const points = [mark(missing("deadline"), "dontknow"), missing("budget"), missing("contentOwner")];
  it("numbers it after the questions still being asked", () => {
    expect(numbersFor(points, "general")).toEqual({ budget: 1, contentOwner: 2, deadline: 3 });
    expect(splitReply("1. 20k\n2. I will send photos\n3. In 3 weeks", 3).answers.at(-1)).toEqual({ number: 3, text: "In 3 weeks" });
  });
  it("keeps the number it was sent with, and is not asked again", () => {
    const sent = { deadline: 1, budget: 2, contentOwner: 3 };
    expect(numbersFor(points, "general", sent)).toEqual(sent);
    expect(questionsText(points, "all", "general", {}, sent)).not.toContain("What date");
    expect(decisionDebt(points).at(-1)!.point.kind).toBe("deadline");
  });
});

describe("B2: “flexible” and “I don’t know” in the first message", () => {
  it.each<[string, Kind, string]>([
    ["Logo for my shop. Deadline is flexible.", "deadline", "flexible"], ["We are flexible on the deadline and open to quotes.", "deadline", "flexible"], ["We are flexible on the deadline and open to quotes.", "budget", "flexible"],
    ["Our timeline and budget are both flexible", "deadline", "flexible"], ["Our timeline and budget are both flexible", "budget", "flexible"], ["No rush at all", "deadline", "flexible"],
    ["I don't know the budget", "budget", "dontknow"], ["Budget: I don't know", "budget", "dontknow"], ["Budget: don't know", "budget", "dontknow"], ["No idea what it should cost", "budget", "dontknow"], ["Not sure about the budget yet", "budget", "dontknow"],
    ["We don't know the date yet", "deadline", "dontknow"], ["I don't know how to decide it is finished", "definitionOfDone", "dontknow"], ["I don't know who will provide the photos", "contentOwner", "dontknow"],
  ])("%s: %s is %s, even when the AI leaves it out", (m, kind, want) => expect(status(m, kind)).toBe(want));
  it("agrees with an unsure AI, and with a quote that lost its first half", () => {
    expect(status("Deadline is flexible", "deadline", p("deadline", "Deadline is flexible", "unclear"))).toBe("flexible");
    expect(status("I don't know how to decide it is finished", "definitionOfDone", p("definitionOfDone", "how to decide it is finished"))).toBe("dontknow");
    expect(status("I don't know who will write the text", "contentOwner", p("contentOwner", "who will write the text", "confirmed", "supplier"))).toBe("dontknow");
  });
  it("shows the right words when the AI quotes only “I don't know”", () => {
    const m = "Deadline: I don't know. Budget: I don't know. Content owner: I don't know.";
    const points = build(m, p("deadline", "I don't know"), p("budget", "I don't know"), p("contentOwner", "I don't know"));
    expect(get(points, "budget")).toMatchObject({ status: "dontknow", evidence: { text: "Budget: I don't know" } });
    expect(get(points, "contentOwner").evidence!.text).toBe("Content owner: I don't know");
    expect(points.some((x) => x.kind === "constraint")).toBe(false);
  });
  it.each<[string, Kind]>([
    ["The deadline is not flexible", "deadline"], ["Our budget isn't flexible", "budget"], ["Booking app with flexible dates for guests", "deadline"], ["The menu has flexible prices", "budget"], ["Is the deadline flexible?", "deadline"], ["Maybe the deadline is flexible", "deadline"],
    ["I don't know how to get this done", "definitionOfDone"], ["I don't know if the budget is enough", "budget"], ["I don't know the date of the event", "deadline"], ["I don't know much about budget phones", "budget"],
    ["Time tracking app, time is flexible for staff", "deadline"], ["Price is flexible depending on size", "budget"], ["No rush delivery option on the store", "deadline"], ["I don't know who shares photos on our page", "contentOwner"], ["Not sure about your budget plans", "budget"],
  ])("does not read too much into: %s", (m, kind) => expect(["flexible", "dontknow"]).not.toContain(status(m, kind)));
  it("does not call it flexible when the AI quotes only half of “not flexible”", () => expect(status("The deadline is not flexible", "deadline", p("deadline", "flexible"))).toBe("unclear"));
  it("puts a stated date or amount first", () => {
    expect(status("Budget is 20k but flexible", "budget", p("budget", "20k"))).toBe("confirmed");
    expect(status("I don't know the budget, maybe 20k", "budget", p("budget", "maybe 20k"))).toBe("unclear");
    expect(get(build("I don't know the budget. Around ₹20,000", p("budget", "I don't know the budget")), "budget").status).not.toBe("confirmed");
  });
  it("still sees the request behind an “I don't know”", () => expect(status("I don't know how to code so I need a website for my shop", "deliverable", p("deliverable", "a website for my shop"))).toBe("confirmed"));
});

describe("B3: an answer that explains a vague word settles it", () => {
  const style = build("Something premium", p("style", "premium", "unclear")).find((x) => x.kind === "style")!;
  it.each(["Premium means like the Theobroma website: large photos and a dark colour scheme", "Clean and professional like Apple", "Modern, black and gold", "simple, similar to www.muji.com", "fast means it opens in 2 seconds", "Professional: dark blue background"])("accepts %s", (t) => {
    expect(proposeAnswer(style, t, now)!.status).toBe("confirmed");
    expect(addByHand(style, t, now)).toMatchObject({ status: "confirmed", evidence: null });
  });
  it.each(["something modern and nice", "very premium look", "I like modern", "we would like professional websites", "like modern sites", "premium like the others", "premium like it was before", "I will send 2 modern pages later", "nice colours", "1 or 2 nice designs", "maybe premium like Apple", "premium like Apple?"])("still asks after %s", (t) => expect(proposeAnswer(style, t, now)!.status).toBe("unclear"));
  it("does not loosen key decisions", () => {
    expect(proposeAnswer(missing("deadline"), "quickly like Apple", now)!.status).toBe("unclear");
    expect(proposeAnswer(missing("definitionOfDone"), "when it looks modern like Apple", now)!.status).toBe("unclear");
    expect(explainsVague("premium")).toBe(false);
  });
});

describe("B4: plain words get the same label on every run", () => {
  const answers: [Proposal["proposedLabel"], Proposal["about"]][] = [["confirmed", "whole_job"], ["unclear", "whole_job"], ["confirmed", "other"], ["unclear", "other"]];
  it.each([["I need a website in 7 days", "in 7 days"], ["Restaurant app in 30 days", "in 30 days"], ["Need a logo by 20 January", "by 20 January"]])("%s", (m, q) => {
    for (const [label, about] of answers) expect(status(m, "deadline", p("deadline", q, label, about))).toBe("confirmed");
  });
  it.each([["Build a website for my café", "a website for my café"], ["I want an app for my school", "an app for my school"], ["I need a modern website ASAP", "a modern website"]])("%s", (m, q) => {
    for (const label of ["confirmed", "unclear"] as const) expect(status(m, "deliverable", p("deliverable", q, label))).toBe("confirmed");
  });
  it("does not read the next sentence when a quote includes its full stop", () => {
    const m = "Build a website for my café. Maybe a blog. No payments needed.";
    for (const q of ["Build a website for my café.", "Build a website for my café"]) expect(status(m, "deliverable", p("deliverable", q))).toBe("confirmed");
    expect(build(m, p("feature", "Maybe a blog.")).find((x) => x.kind === "feature")!.status).toBe("unclear");
  });
  it("offers a plain request the AI left out, for a person to check", () => expect(get(build("I want an app for my school."), "deliverable")).toMatchObject({ status: "unclear", approvable: true, evidence: { text: "app for my school" } }));
  it.each([["My hosting expires in 7 days, need a website", "in 7 days"], ["I need it because my trial ends in 7 days", "in 7 days"], ["Can you make a logo in 7 days?", "in 7 days"], ["I need a website in 7 days or so", "in 7 days"], ["Need the first draft in 7 days", "in 7 days"],
    ["I want an app that reminds users in 3 days", "in 3 days"], ["Make a website, we deliver cakes in 2 days", "in 2 days"], ["We need your reply by 5 January", "by 5 January"], ["We will pay within 7 days", "within 7 days"], ["Need a logo in 3 days and a website in 3 weeks", "in 3 days"]])("leaves the AI's doubt alone: %s", (m, q) =>
    expect(status(m, "deadline", p("deadline", q, "unclear", "other"))).toBe("unclear"));
  it.each([["I need a website or an app", "a website"], ["I need help with my website", "website"], ["Can you build a website?", "a website"], ["I need something like a website", "a website"]])("leaves the AI's doubt alone: %s", (m, q) =>
    expect(status(m, "deliverable", p("deliverable", q, "unclear"))).toBe("unclear"));
  it.each(["Hi, I saw the website you made", "We don't need a website", "I have a website", "We make websites for cafes", "They want an app", "Do not create an app", "Before you make a logo, call me"])("does not invent a request: %s", (m) => expect(status(m, "deliverable")).toBe("missing"));
});

describe("B5: a vague word is asked about once", () => {
  const twice = (m: string, ...ps: Proposal[]) => build(m, ...ps).filter((x) => x.evidence).map((x) => x.kind);
  it("drops the copy", () => expect(twice("Need it quickly. Should be cheap.", p("deadline", "quickly", "unclear"), p("constraint", "quickly", "unclear"), p("budget", "cheap", "unclear"), p("constraint", "Should be cheap", "unclear"))).toEqual(["deadline", "budget"]));
  it("keeps a limit that says more", () => {
    expect(twice("Pages must load quickly on cheap phones", p("deadline", "quickly", "unclear"), p("constraint", "must load quickly on cheap phones", "unclear"))).toContain("constraint");
    expect(twice("Need it quickly and premium", p("deadline", "quickly", "unclear"), p("constraint", "quickly and premium", "unclear"))).toContain("constraint");
  });
});

it.each([
  ["I need a photography portfolio website in 7 days", "website"], ["Portfolio site for my photography business", "website"], ["I'm a wedding photographer and I need a website", "website"], ["photographer's website", "website"], ["Need a landing page for my video editing business", "website"],
  ["Need product photography for my portfolio website", "photo"], ["Need a photographer for our wedding", "photo"], ["photography for my website", "photo"], ["Need a portfolio photoshoot", "photo"], ["Need a logo for my photography studio", "logo"], ["We are a cafe, need a video", "video"], ["Need a video for my website", "video"], ["website content for my school", "writing"],
])("B6: %s is %s", (m, want) => expect(detectTemplate(m)).toBe(want));
