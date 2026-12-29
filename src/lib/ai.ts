import { z } from "zod";

// Both providers accept the same OpenAI-style request, so switching is only a setting.
const PROVIDERS = {
  adaption: { name: "Adaption", url: "https://api.prod.adaptionlabs.ai/api/v1/chat/completions", key: "ADAPTION_API_KEY", model: "deepseek-v4.1-flash-1017", reasoning: "none", perMinute: 20 },
  groq: { name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: "GROQ_API_KEY", model: "openai/gpt-oss-120b", reasoning: "low", perMinute: 8 },
};

/** Read on every call, so a changed setting never needs a code change. Anything other than "groq" means Adaption. */
export function aiSettings() {
  const p = process.env.BRIEFREADY_PROVIDER === "groq" ? PROVIDERS.groq : PROVIDERS.adaption;
  return {
    name: p.name, url: p.url, keyName: p.key, apiKey: process.env[p.key] ?? "",
    model: process.env.BRIEFREADY_MODEL || p.model,
    reasoning: process.env.BRIEFREADY_REASONING || p.reasoning,
    /** Kept a little under the free limit. Only the eval tool uses this. */
    perMinute: p.perMinute,
  };
}

export class AIError extends Error { name = "AIError"; }

const Completion = z.object({
  choices: z.array(z.object({ finish_reason: z.string().nullable(), message: z.object({ content: z.string().nullish() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});

const TIMEOUT = 20_000;
const LONGEST_WAIT = 5_000;

async function send(url: string, init: RequestInit): Promise<unknown> {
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
    if (attempt === 2 || wait > LONGEST_WAIT) throw new AIError(failure);
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** Asks for JSON in a fixed shape and checks it. A cut-off, declined or badly shaped reply is an error. */
export async function askForJson<T extends z.ZodType>(shape: T, messages: { role: "system" | "user"; content: string }[]): Promise<{ data: z.infer<T>; usage: { input: number; output: number } }> {
  const ai = aiSettings();
  if (!ai.apiKey) throw new AIError(`${ai.keyName} is not set`);
  const { $schema: _, ...schema } = z.toJSONSchema(shape);
  const raw = await send(ai.url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${ai.apiKey}` },
    body: JSON.stringify({
      model: ai.model, messages, max_completion_tokens: 4000, reasoning_effort: ai.reasoning,
      response_format: { type: "json_schema", json_schema: { name: "points", strict: true, schema } },
    }),
  });
  const reply = Completion.safeParse(raw);
  if (!reply.success) throw new AIError("The reply had an unexpected shape");
  const { finish_reason, message } = reply.data.choices[0]!;
  if (finish_reason !== "stop") throw new AIError(`No usable output: ${finish_reason}`);
  let json: unknown;
  try { json = JSON.parse(message.content ?? ""); } catch { throw new AIError("The reply was not JSON"); }
  const data = shape.safeParse(json);
  if (!data.success) throw new AIError("The JSON did not match the requested shape");
  return { data: data.data, usage: { input: reply.data.usage?.prompt_tokens ?? 0, output: reply.data.usage?.completion_tokens ?? 0 } };
}
