import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whoReads } from "@/lib/ai";
import { extract } from "@/lib/extract";

// A stand-in for the AI service. It checks what we send and how we read replies, not the AI's quality.
const fetchMock = vi.fn<typeof fetch>();
const point = { kind: "budget", proposedLabel: "unclear", quote: "cheap", reading: "Low price", about: "other" };
const good = JSON.stringify({ points: [point] });
const reply = (content: string | null, finish_reason = "stop") =>
  Response.json({ choices: [{ finish_reason, message: { role: "assistant", content } }], usage: { prompt_tokens: 5, completion_tokens: 7 } });
const sent = (call = 0) => {
  const [url, init] = fetchMock.mock.calls[call]!;
  return { url, auth: new Headers(init!.headers).get("authorization"), body: JSON.parse(init!.body as string) };
};
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  for (const name of ["BRIEFREADY_PROVIDER", "BRIEFREADY_MODEL", "BRIEFREADY_REASONING"]) vi.stubEnv(name, "");
  vi.stubEnv("ADAPTION_API_KEY", "adaption-test");
  vi.stubEnv("GROQ_API_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("asks Adaption for our exact JSON shape", async () => {
  fetchMock.mockResolvedValueOnce(reply(good));
  expect(await extract("make it cheap")).toEqual({ proposals: [point], provider: "Adaption", usage: { input: 5, output: 7 } });
  const { url, auth, body } = sent();
  expect(url).toContain("adaptionlabs.ai");
  expect(auth).toBe("Bearer adaption-test");
  expect(body.model).toBe("deepseek-v4.1-flash-1017");
  expect(body.temperature).toBe(0);
  expect(body.messages[1].content).toContain("make it cheap");
  const { strict, schema } = body.response_format.json_schema;
  expect(strict).toBe(true);
  expect(schema.additionalProperties).toBe(false);
  expect(schema.properties.points.items.required).toEqual(["kind", "proposedLabel", "quote", "reading", "about"]);
});
it("switches to Groq by setting alone, with Groq's own key", async () => {
  vi.stubEnv("BRIEFREADY_PROVIDER", "groq");
  vi.stubEnv("GROQ_API_KEY", "groq-test");
  fetchMock.mockResolvedValueOnce(reply(good));
  await extract("hello");
  expect(sent().url).toContain("api.groq.com");
  expect(sent().auth).toBe("Bearer groq-test");
  expect(sent().body.model).toBe("openai/gpt-oss-120b");
});
it("makes no call without a key", async () => {
  vi.stubEnv("ADAPTION_API_KEY", "");
  await expect(extract("hello")).rejects.toThrow("ADAPTION_API_KEY is not set");
  expect(fetchMock).not.toHaveBeenCalled();
});
it("retries once after a server error or a lost connection", async () => {
  fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(reply(good));
  expect((await extract("hello")).proposals).toHaveLength(1);
  fetchMock.mockRejectedValue(new TypeError("fetch failed"));
  await expect(extract("hello")).rejects.toThrow("fetch failed");
  expect(fetchMock).toHaveBeenCalledTimes(4);
});
it.each([
  ["a rejected key", () => new Response("bad key", { status: 401 })],
  ["a long rate-limit wait", () => new Response("slow down", { status: 429, headers: { "retry-after": "60" } })],
])("gives up at once on %s", async (_, response) => {
  fetchMock.mockResolvedValue(response());
  await expect(extract("hello")).rejects.toThrow("HTTP 4");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it.each([
  ["cut off", () => reply(good, "length")],
  ["declined", () => reply(null, "content_filter")],
  ["not JSON", () => reply("Sure! Here it is")],
  ["badly shaped", () => reply('{"points":[{"kind":"wrong"}]}')],
  ["not a completion", () => Response.json({ ok: true })],
])("treats a reply that is %s as unusable", async (_, response) => {
  fetchMock.mockResolvedValueOnce(response());
  await expect(extract("hello")).rejects.toThrow();
});

it("asks once more when the reply has the wrong shape, and says what was wrong", async () => {
  fetchMock.mockResolvedValueOnce(reply('{"points":[{"kind":"wrong"}]}')).mockResolvedValueOnce(reply(good));
  expect(await extract("make it cheap")).toEqual({ proposals: [point], provider: "Adaption", usage: { input: 10, output: 14 } });
  const { messages } = sent(1).body;
  expect(messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  expect(messages[3].content).toContain("points.0.kind");
});
it("asks again only once, and never for a cut-off reply", async () => {
  fetchMock.mockImplementation(async () => reply("Sure! Here it is"));
  await expect(extract("hello")).rejects.toThrow("The reply was not JSON");
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => reply(good, "length"));
  await expect(extract("hello")).rejects.toThrow("length");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("uses Groq when Adaption fails twice, and says so in the notice", async () => {
  expect(whoReads()).toBe("Adaption");
  vi.stubEnv("GROQ_API_KEY", "groq-test");
  expect(whoReads()).toBe("Adaption, or by Groq if Adaption is unavailable,");
  fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(reply(good));
  expect((await extract("hello")).provider).toBe("Groq");
  expect(sent(2).auth).toBe("Bearer groq-test");
  expect(sent(2).body.model).toBe("openai/gpt-oss-120b");
});
it("fails when both services fail, so the caller can use the word rules", async () => {
  vi.stubEnv("GROQ_API_KEY", "groq-test");
  fetchMock.mockImplementation(async () => new Response("busy", { status: 503 }));
  await expect(extract("hello")).rejects.toThrow("HTTP 503");
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
it("asks only about details that matter for the project type", async () => {
  fetchMock.mockImplementation(async () => reply(good));
  await extract("hello", "video");
  const kinds = sent().body.response_format.json_schema.schema.properties.points.items.properties.kind.enum;
  expect(kinds).toContain("footage");
  expect(kinds).not.toContain("hosting");
  expect(sent().body.messages[0].content).toContain("footage: how much raw footage");
});
