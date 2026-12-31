import { beforeEach, expect, it, vi } from "vitest";
import { briefText, checklist, checklistText } from "@/lib/brief";
import { buildPoints } from "@/lib/label";
import { hasWords } from "@/lib/rules";

const extract = vi.hoisted(() => vi.fn());
vi.mock("@/lib/extract", () => ({ extract }));
import { POST } from "@/app/api/decode/route";

const now = new Date("2026-12-31T12:00:00+05:30");
const post = (message: string, ip: string) =>
  POST(new Request("http://x/api/decode", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify({ message }) }));
beforeEach(() => { extract.mockReset(); vi.spyOn(console, "info").mockImplementation(() => {}); });

it.each(["a", " a ", "1", "20000", "?!", "👍👍", "a 1 2"])("does not send %j to the AI", async (m) => {
  expect(hasWords(m)).toBe(false);
  expect((await post(m, "20")).status).toBe(400);
  expect(extract).not.toHaveBeenCalled();
});
it.each(["hi", "logo", "Logo 5k", "ek website chahiye", "லோகோ வேண்டும்", "लोगो", "网站"])("still reads %j", async (m) => {
  extract.mockResolvedValue({ proposals: [], usage: { input: 1, output: 1 } });
  expect((await post(m, "21")).status).toBe(200);
  expect(extract).toHaveBeenCalledOnce();
});
it("lists the same open points in the checklist as in the brief", () => {
  const { points } = buildPoints("Need a premium website for my cafe. Make it simple. Maybe no blog.", [
    { kind: "deliverable", quote: "website for my cafe", reading: "", proposedLabel: "confirmed" },
    { kind: "style", quote: "premium", reading: "", proposedLabel: "unclear" },
    { kind: "feature", quote: "no blog", reading: "", proposedLabel: "confirmed" },
  ], "website", now);
  const kinds = checklist(points).open.map((p) => p.kind);
  expect(kinds).toEqual(expect.arrayContaining(["style", "vague", "exclusion", "deadline"]));
  const openRows = (text: string, heading: string) => text.split(heading)[1]!.split("\n\n")[0]!.split("\n").filter((l) => l.startsWith("- "));
  const text = checklistText("", points, []);
  expect(openRows(text, "To be confirmed first")).toHaveLength(openRows(briefText("", points), "TO BE CONFIRMED").length);
  expect(text).toContain("- Style");
  expect(text).toContain("- Vague word “simple”");
});
