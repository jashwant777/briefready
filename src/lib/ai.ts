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

/** Names every service that may receive the message, for the notice beside the text box. */
export function whoReads(): string {
  const { name, backup } = aiSettings();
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

type Messages = { role: "system" | "user"; content: string }[];
interface Answer<T> { data: T; provider: string; usage: { input: number; output: number } }

/** Asks the main provider, then the backup if the main one gave nothing usable. */
export async function askForJson<T extends z.ZodType>(shape: T, messages: Messages): Promise<Answer<z.infer<T>>> {
  const main = aiSettings();
  try { return await askOne(main, shape, messages, 2); } catch (e) {
    if (!main.backup.apiKey) throw e;
    console.error(JSON.stringify({ event: "using_backup", provider: main.backup.name, reason: e instanceof AIError ? e.message : "unknown" }));
    return askOne(main.backup, shape, messages, 1);
  }
}

/** Asks for JSON in a fixed shape and checks it. A cut-off, declined or badly shaped reply is an error. */
async function askOne<T extends z.ZodType>(ai: Service, shape: T, messages: Messages, attempts: number): Promise<Answer<z.infer<T>>> {
  if (!ai.apiKey) throw new AIError(`${ai.keyName} is not set`);
  const { $schema: _, ...schema } = z.toJSONSchema(shape);
  const raw = await send(ai.url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${ai.apiKey}` },
    body: JSON.stringify({
      model: ai.model, messages, max_completion_tokens: 4000, reasoning_effort: ai.reasoning,
      response_format: { type: "json_schema", json_schema: { name: "points", strict: true, schema } },
    }),
  }, attempts);
  const reply = Completion.safeParse(raw);
  if (!reply.success) throw new AIError("The reply had an unexpected shape");
  const { finish_reason, message } = reply.data.choices[0]!;
  if (finish_reason !== "stop") throw new AIError(`No usable output: ${finish_reason}`);
  let json: unknown;
  try { json = JSON.parse(message.content ?? ""); } catch { throw new AIError("The reply was not JSON"); }
  const data = shape.safeParse(json);
  if (!data.success) throw new AIError("The JSON did not match the requested shape");
  return { data: data.data, provider: ai.name, usage: { input: reply.data.usage?.prompt_tokens ?? 0, output: reply.data.usage?.completion_tokens ?? 0 } };
}
