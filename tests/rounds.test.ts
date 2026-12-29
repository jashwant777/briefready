import { expect, it } from "vitest";
import { POST } from "@/app/api/decode/route";
import { briefText } from "@/lib/brief";
import { pieces } from "@/lib/highlight";
import { buildPoints } from "@/lib/label";
import { locate } from "@/lib/quote";
import type { Proposal } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const read = (kind: Proposal["kind"], m: string) => buildPoints(m, [{ kind, quote: m, proposedLabel: "confirmed", reading: "" }], "general", now).points.find((p) => p.kind === kind)!;

it("stays fast on a long message with long, slightly wrong quotes", () => {
  const long = "need a website with booking and menu for my cafe please ".repeat(143).slice(0, 8000);
  const started = performance.now();
  for (const n of [10, 20, 60, 200]) locate(long, long.split(" ").slice(3, 3 + n).join(" ").replace(/booking/g, "bookingg"));
  expect(performance.now() - started).toBeLessThan(2000);
});
it("refuses requests sent by another website", async () => {
  const send = (origin: string) => POST(new Request("http://app.test/api/decode", { method: "POST", headers: { origin, host: "app.test", "x-forwarded-for": origin }, body: "{" }));
  expect((await send("https://evil.example")).status).toBe(403);
  expect((await send("http://app.test")).status).toBe(400);
});
it.each(["next week", "this month", "in a couple of weeks", "in a few days"])("does not settle a deadline: %s", (m) => expect(read("deadline", m).status).toBe("unclear"));
it("still settles a named day", () => expect(read("deadline", "next Friday").status).toBe("confirmed"));
it("reads L as lakh only when the topic is money", () => {
  expect(read("budget", "2.5L")).toMatchObject({ status: "confirmed", reading: "2,50,000" });
  expect(read("budget", "500 USD").reading).toBe("$500");
  expect(buildPoints("Label for a 5 L can", [], "general", now).points.find((p) => p.kind === "budget")!.status).toBe("missing");
});
it("does not accept a vague word as the deliverable", () => {
  expect(read("deliverable", "cheap").status).toBe("unclear");
  expect(read("deliverable", "something nice").status).toBe("unclear");
  expect(read("deliverable", "a simple website").status).toBe("confirmed");
});
it("keeps its promises on 1,500 random messages", () => {
  let seed = 7;
  const pick = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const bits = ["need a website", "maybe a blog", "no logo", "budget 20k", "by 20 January", "quickly", "cheap", "I'll send photos", "should I pay first?", "modern look", "menu page", "20 January 2025", "चाहिए"];
  const kinds: Proposal["kind"][] = ["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner", "pages", "feature", "constraint", "style"];
  for (let i = 0; i < 1500; i++) {
    const parts = Array.from({ length: 1 + pick(6) }, () => bits[pick(bits.length)]!);
    const m = parts.join([". ", ", ", " and "][pick(3)]);
    const proposals = Array.from({ length: pick(7) }, (): Proposal => ({ kind: kinds[pick(kinds.length)]!, quote: pick(4) ? parts[pick(parts.length)]! : "invented words", proposedLabel: pick(2) ? "confirmed" : "unclear", reading: "R" }));
    const { points } = buildPoints(m, proposals, "website", now);
    for (const p of points) {
      if (p.status === "confirmed" || p.status === "unclear") expect(p.evidence).not.toBeNull();
      if (p.evidence) expect(m.slice(p.evidence.start, p.evidence.end)).toBe(p.evidence.text);
      if (p.status === "confirmed") expect(p.evidence!.text).not.toMatch(/^(maybe a blog|quickly|cheap)$/);
    }
    expect(new Set(points.map((p) => p.id)).size).toBe(points.length);
    expect(briefText("", points).split("AGREED")[1]!.split(/NOT INCLUDED|TO BE CONFIRMED/)[0]).not.toContain("To be confirmed");
    expect(pieces(m, points).map((x) => x.text).join("")).toBe(m);
  }
});
