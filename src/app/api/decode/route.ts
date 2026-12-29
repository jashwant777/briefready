import { NextResponse } from "next/server";
import { z } from "zod";
import { AIError } from "@/lib/ai";
import { extract } from "@/lib/extract";
import { buildPoints } from "@/lib/label";
import { detectTemplate } from "@/lib/rules";
import { rulesOnlyProposals } from "@/lib/rulesOnly";
import { TEMPLATE_KEYS } from "@/lib/templates";
import type { Decoded, Proposal } from "@/lib/types";

export const maxDuration = 60;
const MAX_LENGTH = 8000;
const Body = z.object({ message: z.string().trim().min(1).max(MAX_LENGTH), template: z.enum(TEMPLATE_KEYS).optional() });

// Kept in memory, so the limit is per server instance. Enough to slow casual abuse, not a determined attacker.
const PER_MINUTE = 10;
const recent = new Map<string, number[]>();
function limited(ip: string, now: number): boolean {
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
  const over = times.length >= PER_MINUTE;
  if (!over) times.push(now);
  recent.set(ip, times);
  return over;
}

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: `Paste a message of 1 to ${MAX_LENGTH} characters.` }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip, Date.now())) return NextResponse.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429 });

  const { message } = body.data;
  const template = body.data.template ?? detectTemplate(message);
  let proposals: Proposal[];
  let mode: Decoded["mode"] = "ai";
  let notice: string | null = null;
  try {
    const result = await extract(message, template);
    proposals = result.proposals;
    // Counts only. The client's text is never logged.
    console.info(JSON.stringify({ event: "decoded", provider: result.provider, template, ...result.usage, points: proposals.length }));
  } catch (error) {
    console.error(JSON.stringify({ event: "ai_unavailable", reason: error instanceof AIError ? error.message : "unknown" }));
    proposals = rulesOnlyProposals(message);
    mode = "rules";
    notice = "AI extraction is unavailable, so only the word rules were used. They find dates, amounts and vague words but will miss other points. Please complete the brief by hand.";
  }
  return NextResponse.json({ mode, notice, template, ...buildPoints(message, proposals, template, new Date()) } satisfies Decoded);
}
