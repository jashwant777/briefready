import { describe, expect, it } from "vitest";
import { locate } from "@/lib/quote";

const M = "Need a premium website for my bakery quickly. Budget 1.5 lakh, don’t need a blog. Jaldi chahiye!";
describe("locate", () => {
  it("finds exact words and returns the client's characters", () => {
    const e = locate(M, "website for my bakery")!;
    expect(e.match).toBe("exact");
    expect(M.slice(e.start, e.end)).toBe(e.text);
  });
  it.each([["Website  for my BAKERY", "website for my bakery"], ["dont need a blog", "don’t need a blog"], ["jaldi chahiye", "Jaldi chahiye"]])(
    "ignores case, spacing and punctuation: %s", (q, text) => {
      expect(locate(M, q)).toMatchObject({ match: "normalised", text });
    });
  it("marks a spelling change as near and shows the original spelling", () => {
    expect(locate("I want a resturant website", "restaurant website")).toMatchObject({ match: "near", text: "resturant website" });
  });
  it.each(["an online shop for baked goods", "", "  ", "!!", "web", "bake"])("rejects a paraphrase, blank or part of a word: %j", (q) => {
    expect(locate(M, q)).toBeNull();
  });
  it("never near-matches a different number or a dropped negative", () => {
    expect(locate("The total budget is 15000 rupees", "The total budget is 25000 rupees")).toBeNull();
    expect(locate("we do not want an online shop page", "we do want an online shop page")).toBeNull();
  });
  it("works with Devanagari and emoji", () => {
    const s = "🎂 मुझे वेबसाइट चाहिए 🎂 please";
    const e = locate(s, "वेबसाइट  चाहिए")!;
    expect(e.text).toBe("वेबसाइट चाहिए");
  });
  it("always returns a slice of the source", () => {
    for (const q of ["premium", "BUDGET 1.5 LAKH", "need a blog jaldi", "premum website for my bakery"]) {
      const e = locate(M, q);
      if (e) expect(M.slice(e.start, e.end)).toBe(e.text);
    }
  });
});
