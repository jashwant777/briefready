import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compare } from "@/lib/compare";
import { buildPoints } from "@/lib/label";
import { readiness, statusesOf } from "@/lib/score";
import type { Kind, Point, Proposal } from "@/lib/types";

const now = new Date("2026-12-31T10:00:00+05:30");
const p = (kind: Proposal["kind"], quote: string, about: Proposal["about"] = "other", proposedLabel: Proposal["proposedLabel"] = "confirmed"): Proposal => ({ kind, quote, reading: "", proposedLabel, about });
const get = (points: Point[], kind: Kind) => points.find((x) => x.kind === kind)!;

describe("comparing two readings", () => {
  const M = "I need a logo for my shop in 30 days. Budget is 5k. Pay 8k for packaging. I will send the text. Done when 5 pages are live.";
  const FULL = [p("deliverable", "a logo for my shop"), p("deadline", "in 30 days", "whole_job"), p("budget", "Budget is 5k"), p("contentOwner", "I will send the text", "supplier"), p("definitionOfDone", "Done when 5 pages are live")];
  const build = (...ps: Proposal[]) => buildPoints(M, ps, "logo", now).points;
  const against = (...ps: Proposal[]) => compare(build(...FULL), build(...ps));
  const swap = (kind: Kind, ...by: Proposal[]) => [...FULL.filter((x) => x.kind !== kind), ...by];

  it("keeps everything when they agree", () => expect(against(...FULL)).toEqual({ points: build(...FULL), differed: 0 }));
  it("does not mind different wording for the same date, or a shorter quote", () =>
    expect(against(p("deliverable", "logo"), p("deadline", "30 days", "whole_job"), p("budget", "5k"), p("contentOwner", "send the text", "supplier"), p("definitionOfDone", "5 pages are live")).differed).toBe(0));
  it("asks which is right when the amounts differ", () => {
    const points = compare(build(...FULL), [{ ...get(build(...FULL), "budget"), reading: "8,000", evidence: { source: "message", start: 53, end: 59, text: "Pay 8k", match: "exact" } }, ...build(...FULL).filter((x) => x.kind !== "budget")]).points;
    expect(get(points, "budget")).toMatchObject({ status: "unclear", approvable: false, other: "Pay 8k" });
  });
  it.each([["missed it", swap("definitionOfDone")], ["used the words for something else", swap("definitionOfDone", p("constraint", "Done when 5 pages are live"))], ["was unsure", swap("definitionOfDone", p("definitionOfDone", "Done when 5 pages are live", "other", "unclear"))]])("lets a person decide when the second AI %s", (_, second) => {
    const { points, differed } = against(...second);
    expect(differed).toBe(1);
    expect(get(points, "definitionOfDone")).toMatchObject({ status: "unclear", approvable: true, evidence: { text: "Done when 5 pages are live" } });
  });
  it("never settles a point or raises the score", () => {
    const poor = build(p("deliverable", "a logo for my shop"));
    const { points, differed } = compare(poor, build(...FULL));
    expect(points).toEqual(poor);
    expect(differed).toBe(0);
    for (const kind of ["deliverable", "deadline", "budget", "contentOwner", "definitionOfDone"] as Kind[])
      expect(readiness(statusesOf(against(...swap(kind)).points))).toBeLessThanOrEqual(readiness(statusesOf(build(...FULL))));
  });
  it("leaves smaller points alone", () => {
    const extra = build(...FULL, p("feature", "Pay 8k for packaging"));
    expect(compare(extra, build(...FULL)).points).toEqual(extra);
  });
});

describe("asking both services", () => {
  const point = p("budget", "cheap");
  const body = (quote: string) => ({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: [{ ...point, quote }] }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  type Fake = () => Promise<Response>;
  const says = (quote: string, ms = 0, headers = {}): Fake => () => new Promise((r) => setTimeout(() => r(Response.json(body(quote), { headers })), ms));
  const fails = (status: number, ms = 0): Fake => () => new Promise((r) => setTimeout(() => r(new Response("no", { status })), ms));
  const calls = { adaption: 0, groq: 0 };
  /** A fresh copy each time, because the requests left are kept in memory. */
  async function run(adaption: Fake, groq: Fake, again = false) {
    if (!again) vi.resetModules();
    vi.stubGlobal("fetch", vi.fn((url: string) => { if (url.includes("groq")) { calls.groq++; return groq(); } calls.adaption++; return adaption(); }));
    const { extract } = await import("@/lib/extract");
    const started = Date.now();
    const result = extract("cheap").then((r) => ({ first: r.proposals[0]?.quote, second: r.second?.[0]?.quote, provider: r.provider, ms: Date.now() - started }), (e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(40_000);
    return result;
  }
  beforeEach(() => {
    vi.useFakeTimers(); calls.adaption = 0; calls.groq = 0;
    for (const n of ["BRIEFREADY_PROVIDER", "BRIEFREADY_MODEL", "BRIEFREADY_REASONING"]) vi.stubEnv(n, "");
    vi.stubEnv("ADAPTION_API_KEY", "a"); vi.stubEnv("GROQ_API_KEY", "g"); vi.stubEnv("BRIEFREADY_SECOND_READER", "on");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each([["", "g"], ["off", "g"], ["on", ""]])("setting “%s”, Groq key “%s”: one call, to Adaption", async (setting, key) => {
    vi.stubEnv("BRIEFREADY_SECOND_READER", setting); vi.stubEnv("GROQ_API_KEY", key);
    expect(await run(says("one"), says("two"))).toMatchObject({ first: "one", second: undefined, provider: "Adaption" });
    expect(calls).toEqual({ adaption: 1, groq: 0 });
  });
  it("starts both together, so the wait is the slower one", async () => expect(await run(says("one", 3000), says("two", 3000))).toEqual({ first: "one", second: "two", provider: "Adaption", ms: 3000 }));
  it("waits 2 seconds at most for a slow second reading", async () => expect(await run(says("one", 1000), says("two", 9000))).toEqual({ first: "one", second: undefined, provider: "Adaption", ms: 3000 }));
  it.each([["over its limit", fails(429)], ["down", fails(503)], ["badly shaped", fails(400)]])("goes on alone and never retries when Groq is %s", async (_, groq) => {
    expect(await run(says("one", 1000), groq)).toMatchObject({ first: "one", second: undefined, ms: 1000 });
    expect(calls).toEqual({ adaption: 1, groq: 1 });
  });
  it("uses the reading already on its way when Adaption fails", async () => {
    expect(await run(fails(401), says("two", 1500))).toEqual({ first: "two", second: undefined, provider: "Groq", ms: 1500 });
    expect(calls.groq).toBe(1);
  });
  it("does not wait for a second try when Adaption hangs and Groq has answered", async () => expect(await run(says("one", 30_000), says("two", 1500))).toEqual({ first: "two", second: undefined, provider: "Groq", ms: 12_000 }));
  it("fails when both fail, so the word rules are used", async () => expect(await run(fails(401), fails(401))).toContain("HTTP 401"));
  it.each([["4", 1], ["5", 2]])("with %s requests left it makes %i Groq calls in two messages", async (left, total) => {
    await run(says("one"), says("two", 0, { "x-ratelimit-remaining-requests": left }));
    await run(says("one"), says("two"), true);
    expect(calls.groq).toBe(total);
  });
  it("still uses the last requests when Adaption is down", async () => {
    await run(says("one"), says("two", 0, { "x-ratelimit-remaining-requests": "2" }));
    expect(await run(fails(401), says("two"), true)).toMatchObject({ first: "two", provider: "Groq" });
  });
  it("names both services in the privacy line", async () => {
    const { whoReads } = await import("@/lib/ai");
    expect(whoReads()).toBe("Adaption and Groq");
    vi.stubEnv("BRIEFREADY_SECOND_READER", "");
    expect(whoReads()).toBe("Adaption, or by Groq if Adaption is unavailable,");
  });
});
