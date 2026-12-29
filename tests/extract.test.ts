import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { extract } from "@/lib/extract";

// A stand-in for the Anthropic API. It checks what we send and how we read replies, not the AI's quality.
let server: Server;
let sent: Record<string, any> = {};
let reply = { stop_reason: "end_turn", text: "" };
beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c)).on("end", () => {
      sent = JSON.parse(raw);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: sent.model, stop_sequence: null, stop_reason: reply.stop_reason,
        content: reply.text ? [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: reply.text }] : [], usage: { input_tokens: 5, output_tokens: 7 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
});
afterAll(() => { vi.unstubAllEnvs(); server.close(); });

it("sends a request Haiku 5.5 accepts and reads past thinking blocks", async () => {
  reply = { stop_reason: "end_turn", text: JSON.stringify({ points: [{ kind: "budget", proposedLabel: "unclear", quote: "cheap", reading: "Low price" }] }) };
  const r = await extract("make it cheap");
  expect(r).toEqual({ proposals: [{ kind: "budget", proposedLabel: "unclear", quote: "cheap", reading: "Low price" }], usage: { input: 5, output: 7 } });
  expect(sent.model).toBe("claude-haiku-5-5");
  expect(sent.temperature).toBeUndefined();
  expect(sent.output_config.format.type).toBe("json_schema");
});
it.each(["refusal", "max_tokens"])("treats %s as unusable", async (stop_reason) => {
  reply = { stop_reason, text: "" };
  await expect(extract("hello")).rejects.toThrow();
});
it("rejects a badly shaped reply", async () => {
  reply = { stop_reason: "end_turn", text: '{"points":[{"kind":"wrong"}]}' };
  await expect(extract("hello")).rejects.toThrow();
});
