import { z } from "zod";

// Both providers accept the same OpenAI-style request, so switching is only a setting.
const PROVIDERS = {
  adaption: { name: "Adaption", url: "https://api.prod.adaptionlabs.ai/api/v1/chat/completions", key: "ADAPTION_API_KEY", model: "deepseek-v4.1-flash-1017", reasoning: "none", perMinute: 20 },
  groq: { name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: "GROQ_API_KEY", model: "openai/gpt-oss-120b", reasoning: "low", perMinute: 8 },
};

/** Read on every call, so a changed setting never needs a code change. Anything other than "groq" means Adaption. */
export function aiSettings() {
  const groqFirst = process.env.BRIEFREADY_PROVIDER === "groq";
  const p = groqFirst ? PROVIDERS.groq : PROVIDERS.adaption;
  const b = groqFirst ? PROVIDERS.adaption : PROVIDERS.groq;
  return {
    name: p.name, url: p.url, keyName: p.key, apiKey: process.env[p.key] ?? "",
    model: process.env.BRIEFREADY_MODEL || p.model,
    reasoning: process.env.BRIEFREADY_REASONING || p.reasoning,
    /** Kept a little under the free limit. Only the eval tool uses this. */
    perMinute: p.perMinute,
    /** Used only when the main provider fails, and only when it has a key. */
    backup: { name: b.name, url: b.url, keyName: b.key, apiKey: process.env[b.key] ?? "", model: b.model, reasoning: b.reasoning },
  };
}
type Service = ReturnType<typeof aiSettings>["backup"];

/** Requests each service last said were left today. Kept in memory, so each server copy only knows what it was told. */
const left = new Map<string, { requests: number; at: number }>();
/** The last few requests are kept for a real outage. */
const KEEP = 5;
const BELIEVE = 15 * 60_000;
const nearlyUsedUp = (url: string) => {
  const last = left.get(url);
  return last !== undefined && last.requests < KEEP && Date.now() - last.at < BELIEVE;
};

/** Off unless BRIEFREADY_SECOND_READER is "on" and both services have a key. */
const secondReader = (): Service | null => {
  const { apiKey, backup } = aiSettings();
  return process.env.BRIEFREADY_SECOND_READER === "on" && apiKey && backup.apiKey ? backup : null;
};

/** Names every service that may receive the message, for the notice beside the text box. */
export function whoReads(): string {
  const { name, backup } = aiSettings();
  if (secondReader()) return `${name} and ${backup.name}`;
  return backup.apiKey ? `${name}, or by ${backup.name} if ${name} is unavailable,` : name;
}

export class AIError extends Error { name = "AIError"; }

const Completion = z.object({
  choices: z.array(z.object({ finish_reason: z.string().nullable(), message: z.object({ content: z.string().nullish() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});

const TIMEOUT = 12_000;
const LONGEST_WAIT = 5_000;

async function send(url: string, init: RequestInit, attempts: number): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    let failure: string;
    let wait = 500;
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
      const requests = res.headers.get("x-ratelimit-remaining-requests");
      if (requests && Number.isFinite(Number(requests))) left.set(url, { requests: Number(requests), at: Date.now() });
      if (res.ok) return await res.json();
      failure = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      if (res.status !== 429 && res.status < 500) throw new AIError(failure);
      wait = Number(res.headers.get("retry-after")) * 1000 || wait;
    } catch (e) {
      if (e instanceof AIError) throw e;
      failure = e instanceof Error ? `${e.name}: ${e.message}` : "Unknown error";
    }
    // One retry, as planned. A long wait is treated like an outage, so a person is not left waiting.
    if (attempt >= attempts || wait > LONGEST_WAIT) throw new AIError(failure);
    await new Promise((r) => setTimeout(r, wait));
  }
}

type Messages = { role: "system" | "user" | "assistant"; content: string }[];
interface Answer<T> { data: T; provider: string; usage: { input: number; output: number } }

/** Asks the main provider, then the backup if the main one gave nothing usable. A temperature of 0 makes answers vary less, but not never. */
export async function askForJson<T extends z.ZodType>(shape: T, messages: Messages, temperature?: number): Promise<Answer<z.infer<T>>> {
  const main = aiSettings();
  try { return await askOne(main, shape, messages, 2, temperature); } catch (e) {
    if (!main.backup.apiKey) throw e;
    console.error(JSON.stringify({ event: "using_backup", provider: main.backup.name, reason: e instanceof AIError ? e.message : "unknown" }));
    return askOne(main.backup, shape, messages, 1, temperature);
  }
}

/** How long a finished first reading waits for the second one. */
const EXTRA_WAIT = 2_000;
const after = (ms: number) => new Promise<null>((r) => setTimeout(r, ms, null));

/**
 * Asks both services at the same time when the second reader is on. Otherwise this is askForJson and nothing else.
 * The second answer is a check, so it is never retried and its failure is never an error.
 */
export async function askTwice<T extends z.ZodType>(shape: T, messages: Messages, temperature?: number): Promise<Answer<z.infer<T>> & { second: z.infer<T> | null }> {
  const other = secondReader();
  if (!other || nearlyUsedUp(other.url)) return { ...await askForJson(shape, messages, temperature), second: null };
  const extra = askOne(other, shape, messages, 1, temperature).catch((e) => {
    console.error(JSON.stringify({ event: "no_second_reading", provider: other.name, reason: e instanceof AIError ? e.message : "unknown" }));
    return null;
  });
  // When the main service has taken as long as one full try, a finished second reading is used instead of waiting for a retry.
  const instead = after(TIMEOUT).then(() => extra).then((a) => a ?? new Promise<never>(() => {}));
  let first: Answer<z.infer<T>>;
  try { first = await Promise.race([askOne(aiSettings(), shape, messages, 2, temperature), instead]); } catch (e) {
    const saved = await extra;
    if (!saved) throw e;
    console.error(JSON.stringify({ event: "using_backup", provider: other.name, reason: e instanceof AIError ? e.message : "unknown" }));
    return { ...saved, second: null };
  }
  // One reading cannot check itself.
  if (first.provider === other.name) return { ...first, second: null };
  const checked = await Promise.race([extra, after(EXTRA_WAIT)]);
  return { ...first, second: checked && checked.data };
}

/** Asks for JSON in a fixed shape and checks it. */
async function askOne<T extends z.ZodType>(ai: Service, shape: T, messages: Messages, attempts: number, temperature?: number): Promise<Answer<z.infer<T>>> {
  if (!ai.apiKey) throw new AIError(`${ai.keyName} is not set`);
  const { $schema: _, ...schema } = z.toJSONSchema(shape);
  const ask = (all: Messages, tries: number) => send(ai.url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${ai.apiKey}` },
    body: JSON.stringify({
      model: ai.model, messages: all, max_completion_tokens: 4000, reasoning_effort: ai.reasoning, ...(temperature !== undefined && { temperature }),
      response_format: { type: "json_schema", json_schema: { name: "points", strict: true, schema } },
    }),
  }, tries);
  const first = read(shape, await ask(messages, attempts));
  if ("data" in first) return { data: first.data, provider: ai.name, usage: first.usage };
  // One more try, told what was wrong. The backup gets no such try, so a person is never left waiting.
  if (attempts < 2) throw new AIError(first.problem);
  console.error(JSON.stringify({ event: "asking_again", provider: ai.name, reason: first.problem }));
  const second = read(shape, await ask([...messages, { role: "assistant", content: first.said },
    { role: "user", content: `That reply could not be used: ${first.detail}\nSend the whole reply again as JSON in the requested shape. Fix only that. Add no new points, and copy every quote exactly from the message.` }], 1));
  if (!("data" in second)) throw new AIError(second.problem);
  return { data: second.data, provider: ai.name, usage: { input: first.usage.input + second.usage.input, output: first.usage.output + second.usage.output } };
}

type Usage = { input: number; output: number };
/** A cut-off or declined reply is an error at once, because asking again would end the same way. A badly shaped one can be put right. */
function read<T extends z.ZodType>(shape: T, raw: unknown): { data: z.infer<T>; usage: Usage } | { problem: string; detail: string; said: string; usage: Usage } {
  const reply = Completion.safeParse(raw);
  if (!reply.success) throw new AIError("The reply had an unexpected shape");
  const { finish_reason, message } = reply.data.choices[0]!;
  if (finish_reason !== "stop") throw new AIError(`No usable output: ${finish_reason}`);
  const said = message.content ?? "";
  const usage = { input: reply.data.usage?.prompt_tokens ?? 0, output: reply.data.usage?.completion_tokens ?? 0 };
  let json: unknown;
  try { json = JSON.parse(said); } catch { return { problem: "The reply was not JSON", detail: "it was not valid JSON.", said, usage }; }
  const data = shape.safeParse(json);
  if (!data.success) return { problem: "The JSON did not match the requested shape", detail: data.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "top level"}: ${i.message}`).join("; "), said, usage };
  return { data: data.data, usage };
}
