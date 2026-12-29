import { beforeEach, expect, it, vi } from "vitest";
import { BAKERY_MESSAGE, BAKERY_PROPOSALS } from "@/lib/example";

const extract = vi.hoisted(() => vi.fn());
vi.mock("@/lib/extract", () => ({ extract }));
import { POST } from "@/app/api/decode/route";

const post = (body: unknown, ip: string) =>
  POST(new Request("http://x/api/decode", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) }));
beforeEach(() => { extract.mockReset(); vi.spyOn(console, "info").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); });

it("returns validated points", async () => {
  extract.mockResolvedValue({ proposals: [...BAKERY_PROPOSALS, { kind: "feature", proposedLabel: "confirmed", quote: "loyalty cards", reading: "x" }], usage: { input: 1, output: 1 } });
  const r = await (await post({ message: BAKERY_MESSAGE }, "1")).json();
  expect(r).toMatchObject({ mode: "ai", template: "website", rejected: 1 });
});
it("falls back to rules when the AI fails", async () => {
  extract.mockRejectedValue(new Error("down"));
  const r = await (await post({ message: BAKERY_MESSAGE }, "2")).json();
  expect(r.mode).toBe("rules");
  expect(r.notice).toContain("unavailable");
});
it("rejects empty and very long messages", async () => {
  expect((await post({ message: "  " }, "3")).status).toBe(400);
  expect((await post({ message: "a".repeat(8001) }, "3")).status).toBe(400);
  expect(extract).not.toHaveBeenCalled();
});
it("limits requests", async () => {
  extract.mockResolvedValue({ proposals: [], usage: { input: 1, output: 1 } });
  for (let i = 0; i < 10; i++) expect((await post({ message: "hi" }, "4")).status).toBe(200);
  expect((await post({ message: "hi" }, "4")).status).toBe(429);
});
