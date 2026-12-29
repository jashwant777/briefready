import { describe, expect, it } from "vitest";
import { questionsText, toAsk } from "@/lib/brief";
import { readDraft } from "@/lib/draft";
import { buildPoints, proposeAnswer } from "@/lib/label";
import { locate } from "@/lib/quote";
import { detectTemplate } from "@/lib/rules";
import { readiness, statusesOf } from "@/lib/score";
import { switchTemplate, TEMPLATE_KEYS, TEMPLATES } from "@/lib/templates";
import type { Kind, Proposal } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string): Proposal => ({ kind, quote, proposedLabel: "confirmed", reading: "r" });
const label = (m: string, kind: Proposal["kind"], quote: string) => {
  const e = buildPoints(m, [p(kind, quote)], "general", now).points.find((x) => x.evidence?.text === quote)!;
  return `${e.kind} ${e.status}`;
};

describe("things the client refuses are never features", () => {
  it.each([
    ["Website, budget 20k, no logo needed", "no logo needed"], ["We won't need a blog", "a blog"], ["We will not need a blog", "a blog"],
    ["Not a shop, just a menu page", "a shop"], ["Not a shop, just a menu page", "Not a shop"],
    ["No blog or shop please", "shop"], ["Please don't add a chat window", "a chat window"],
  ])("%s", (m, q) => expect(label(m, "feature", q)).toBe("exclusion confirmed"));
  it.each([
    ["No problem, add online ordering", "online ordering"], ["Not only a menu but a shop", "a shop"], ["Add a cart without delay", "a cart"], ["Why not add a gallery", "a gallery"],
  ])("still wanted: %s", (m, q) => expect(label(m, "feature", q)).toBe("feature confirmed"));
  it("reaches the second item in a list", () => {
    const { points } = buildPoints("Simple site, no animations or popups", [p("feature", "popups")], "general", now);
    expect(points.find((x) => x.evidence?.text === "popups")).toMatchObject({ kind: "exclusion", status: "confirmed" });
  });
  it("asks when \"without\" could mean either", () => {
    expect(label("A site without a cart", "feature", "a cart")).toBe("exclusion unclear");
    expect(label("No one should see prices without login", "feature", "login")).toBe("exclusion unclear");
  });
  it("keeps a limit that says no, and flips one whose no was left out", () => {
    expect(label("Must work with no internet", "constraint", "no internet")).toBe("constraint confirmed");
    expect(label("It should not be a template", "constraint", "a template")).toBe("exclusion confirmed");
  });
  it("does not read a missing thing as a refusal", () => {
    expect(label("I have no website yet", "deliverable", "website")).toBe("deliverable confirmed");
    expect(label("No domain yet", "hosting", "No domain yet")).toBe("hosting confirmed");
    expect(label("Needed no later than 20 January", "deadline", "no later than 20 January")).toBe("deadline confirmed");
    expect(label("Budget is no more than 20k", "budget", "no more than 20k")).toBe("budget confirmed");
  });
});

it("a client's question settles nothing, but a polite request does", () => {
  expect(label("Need a site. Should I provide photos?", "contentOwner", "Should I provide photos?")).toBe("contentOwner unclear");
  expect(label("Will you write the text?", "contentOwner", "you write the text")).toBe("contentOwner unclear");
  expect(label("Can you build a website?", "deliverable", "build a website")).toBe("deliverable confirmed");
  expect(label("Can you add online ordering?", "feature", "online ordering")).toBe("feature confirmed");
  expect(label("Is it possible to add booking?", "feature", "booking")).toBe("feature confirmed");
  expect(label("How about a gallery page?", "feature", "a gallery page")).toBe("feature unclear");
  expect(label("I'll send photos. Is that fine?", "contentOwner", "I'll send photos")).toBe("contentOwner confirmed");
});
it("a past date or a quantity is not a settled deadline or budget", () => {
  expect(label("Finish by 20 January 2025", "deadline", "by 20 January 2025")).toBe("deadline unclear");
  expect(label("Need it today", "deadline", "today")).toBe("deadline confirmed");
  expect(label("Need 300 product photos", "budget", "300 product photos")).toBe("budget unclear");
  expect(label("I can pay 5000 max", "budget", "5000 max")).toBe("budget confirmed");
});
it("one letter is not a quote", () => expect(locate("Need a site", "a")).toBeNull());

describe("replies", () => {
  const ask = (kind: Kind, reply: string) => proposeAnswer(buildPoints("x", [], "website", now).points.find((x) => x.kind === kind)!, reply, now)!.status;
  it.each(["ok", "later", "what do you mean?", "I'll check and tell you", "Let me think", "yes", "theek hai"])("does not settle anything: %s", (r) => {
    expect(ask("definitionOfDone", r)).toBe("unclear");
    expect(ask("contentOwner", r)).toBe("unclear");
  });
  it.each(["idk", "dont know", "dunno", "pta nahi", "no clue"])("means I don't know: %s", (r) => expect(ask("deadline", r)).toBe("dontknow"));
  it("keeps the useful half of a mixed answer", () => expect(ask("definitionOfDone", "I don't know the date but all pages must open")).toBe("unclear"));
  it("still accepts real answers", () => {
    expect(ask("contentOwner", "I'll send photos later")).toBe("confirmed");
    expect(ask("definitionOfDone", "When customers can order online")).toBe("confirmed");
    expect(ask("hosting", "yes")).toBe("confirmed");
    expect(ask("definitionOfDone", "We will check that every page opens on a phone")).toBe("confirmed");
  });
});

describe("project types", () => {
  it.each([
    ["Need a website for my cafe", "website"], ["Need an online store for sarees", "store"], ["e-commerce website chahiye", "store"], ["Website to sell online", "store"], ["website for selling sarees online", "store"], ["YouTube channel ke liye logo", "logo"],
    ["For my online store I need a logo", "logo"], ["Visiting card design", "logo"], ["Edit reels for my gym", "video"], ["Handle my Instagram, post reels", "social"],
    ["I don't need a logo, just a website", "website"], ["Need help with accounts", "general"],
    ["Can you develop a software solution for my business?", "software"], ["We need an ERP for our factory", "software"], ["inventory app for my shop", "software"], ["restaurant billing system", "software"],
    ["Android app for my gym", "app"], ["app like Uber for tutors", "app"], ["whatsapp bot for my clinic", "automation"], ["UI/UX design for our app", "uiux"], ["product photography for my store", "photo"],
    ["need 5 blog posts", "writing"], ["website content for my school", "writing"], ["run facebook ads for us", "marketing"], ["SEO for my website", "marketing"],
    ["I want to digitise my shop", "software"], ["Excel sheet for salary", "automation"], ["make me a ppt for investors", "logo"], ["packaging design for my spice brand", "logo"], ["need a portfolio", "website"],
    ["I will send an excel sheet with products for my online store", "store"], ["I saw your portfolio and need a logo", "logo"], ["Your presentation was good. Need a video.", "video"], ["integrate payment in my website", "website"],
    ["seo friendly website", "website"], ["website with booking system", "website"], ["message me on whatsapp", "general"], ["instagram posts for my cafe", "social"],
  ])("%s: %s", (m, t) => expect(detectTemplate(m)).toBe(t));
  it("adds at most two questions and never changes the score", () => {
    for (const t of TEMPLATE_KEYS) {
      expect(TEMPLATES[t].extras.length).toBeLessThanOrEqual(2);
      expect(readiness(statusesOf(buildPoints("Website for my cafe", [p("deliverable", "Website for my cafe")], t, now).points))).toBe(25);
    }
  });
  it("keeps what was stated when the type changes", () => {
    const { points } = buildPoints("Website with Home and Menu pages", [p("deliverable", "Website"), p("pages", "Home and Menu pages")], "website", now);
    const video = switchTemplate(points, "video").map((x) => x.kind);
    expect(video).toEqual(expect.arrayContaining(["pages", "length", "footage"]));
    expect(video).not.toContain("hosting");
  });
});

it("asks about look only once, and can send the key questions alone", () => {
  const { points } = buildPoints("Need a nice website for my cafe. It should look modern", [p("deliverable", "website for my cafe")], "website", now);
  expect(toAsk(points).filter((q) => q.ask.includes("examples"))).toHaveLength(1);
  expect(questionsText(points, "key")).not.toContain("Which pages");
  expect(questionsText(points, "key").split("\n")).toHaveLength(5);
  expect(questionsText(points, "rest")).toContain("“nice” and “modern”");
});

it("drops a damaged brief but keeps the message", () => {
  const draft = { mode: "ai", notice: null, template: "website", rejected: 0, message: "m", title: "", ticked: [], points: buildPoints("Website", [], "website", now).points };
  expect(readDraft(JSON.stringify({ text: "m", draft }))!.draft).toMatchObject({ message: "m" });
  for (const bad of [{ message: "x" }, { ...draft, points: [{ id: "z", kind: "odd", status: "weird" }] }, { ...draft, template: "odd" }, 5]) {
    expect(readDraft(JSON.stringify({ text: "m", draft: bad }))).toEqual({ text: "m", draft: null });
  }
  expect(readDraft("{broken")).toBeNull();
  expect(readDraft(null)).toBeNull();
});
