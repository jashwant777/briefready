import { NextResponse } from "next/server";
import { z } from "zod";
import { AIError } from "@/lib/ai";
import { NAMES } from "@/lib/brief";
import { fromElsewhere, limited, senderOf } from "@/lib/guard";
import { askAI } from "@/lib/options";
import { suggest } from "@/lib/suggest";
import { TEMPLATE_KEYS } from "@/lib/templates";
import type { Kind } from "@/lib/types";

export const maxDuration = 60;
const kind = z.enum(Object.keys(NAMES) as [Kind, ...Kind[]]);
const Body = z.object({
  message: z.string().trim().min(1).max(8000),
  template: z.enum(TEMPLATE_KEYS),
  open: z.array(z.object({ id: z.string().min(1).max(100), kind: kind.refine(askAI), words: z.string().max(300) })).min(1).max(12),
  settled: z.array(z.object({ kind, text: z.string().max(300) })).max(40),
  refused: z.array(z.string().max(300)).max(20),
});

export async function POST(request: Request) {
  if (fromElsewhere(request)) return NextResponse.json({ error: "Please use the BriefReady page." }, { status: 403 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "The questions could not be read." }, { status: 400 });
  if (limited(`suggest ${senderOf(request)}`, Date.now())) return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  try {
    const { choices, provider, usage } = await suggest(body.data, new Date());
    console.info(JSON.stringify({ event: "suggested", provider, ...usage, asked: body.data.open.length, answered: Object.keys(choices).length }));
    return NextResponse.json({ choices });
  } catch (error) {
    console.error(JSON.stringify({ event: "suggest_unavailable", reason: error instanceof AIError ? error.message : "unknown" }));
    return NextResponse.json({ error: "AI options are unavailable." }, { status: 503 });
  }
}
