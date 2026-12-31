import { describe, expect, it } from "vitest";
import { buildPoints, proposeAnswer } from "@/lib/label";
import { missing } from "@/lib/templates";
import type { Kind, Proposal } from "@/lib/types";

// Faults found on 31 December 2026 by reading realistic messages with two AI models.
const now = new Date("2026-12-31T10:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string, about: Proposal["about"] = "other"): Proposal => ({ kind, quote, reading: "", proposedLabel: "confirmed", about });
const get = (m: string, kind: Kind, ...ps: Proposal[]) => buildPoints(m, ps, "general", now).points.find((x) => x.kind === kind)!;
const reply = (kind: Kind, text: string) => proposeAnswer(missing(kind), text, now)!.status;

describe("who decides is not how the work is judged", () => {
  it.each(["My wife will decide the final design.", "Our partner Mr. Suresh will decide", "You decide", "My brother will take the final call", "meri wife decide karegi", "when my wife decides", "My wife will decide and tell you"])("message: %s", (words) => {
    expect(get(`Need a logo for my shop. ${words}`, "definitionOfDone", p("definitionOfDone", words)).status).toBe("unclear");
  });
  it.each(["u only decide", "My wife will decide", "we will decide"])("reply: %s", (words) => expect(reply("definitionOfDone", words)).toBe("unclear"));
  it.each(["When 5 pages are live", "customers can order and I get whatsapp msg", "Done when customers can decide a date and book", "We will decide by checking that all 5 pages open on a phone",
    "It is finished when customers can choose a cake and pay", "Every agreed item works and the client has approved it"])("still a real check: %s", (words) => expect(reply("definitionOfDone", words)).toBe("confirmed"));
});

describe("the quoted words must say who supplies something", () => {
  const m = "Sister marriage on Feb 14. Need wedding invitation video 1 min, tamil song, 10 photos I will give. 2500 rs.";
  it("uses the words that do", () => {
    expect(get(m, "contentOwner", p("contentOwner", "tamil song", "supplier"), p("contentOwner", "10 photos I will give", "supplier"))).toMatchObject({ status: "confirmed", evidence: { text: "10 photos I will give" } });
  });
  it("asks when only the wrong words were quoted", () => expect(get(m, "contentOwner", p("contentOwner", "tamil song", "supplier")).status).toBe("unclear"));
  it.each(["photos main bhej dunga", "I will send the photos and text", "My sister will send the photos", "We will provide all text and photos."])("still settled: %s", (words) => {
    expect(get(`Need a website for my shop. ${words}`, "contentOwner", p("contentOwner", words, "supplier")).status).toBe("confirmed");
  });
  it("still settled when only the thing is quoted and its own clause says who", () =>
    expect(get("Need a website for my shop, I will send the photos.", "contentOwner", p("contentOwner", "the photos", "supplier")).status).toBe("confirmed"));
});

describe("a second amount the client can also pay", () => {
  const budget = (m: string, quote: string) => get(m, "budget", p("budget", quote));
  it.each([["Budget 5k. Actually can do 8k if packaging is good.", "Budget 5k"], ["Budget is 20k. We can go to 25k for a good design.", "Budget is 20k"], ["Budget 10k, could stretch to 12k", "Budget 10k"]])("asks which is right: %s", (m, quote) => {
    expect(budget(m, quote)).toMatchObject({ status: "unclear" });
    expect(budget(m, quote).other).toBeTruthy();
  });
  it.each([["Budget 15k. My friend got it done for 8k.", "Budget 15k"], ["Budget 20k. Customers can pay 5k online.", "Budget 20k"], ["Budget 20k. Our cakes cost 3k each.", "Budget 20k"], ["Budget is 30k, up to 35k", "Budget is 30k"]])("still settled: %s", (m, quote) =>
    expect(budget(m, quote).status).toBe("confirmed"));
});
