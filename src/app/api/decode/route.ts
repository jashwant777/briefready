import { NextResponse } from "next/server";
import { z } from "zod";
import { AIError } from "@/lib/ai";
import { compare } from "@/lib/compare";
import { fromElsewhere, limited, senderOf } from "@/lib/guard";
import { extract } from "@/lib/extract";
import { buildPoints } from "@/lib/label";
import { detectTemplate, hasWords } from "@/lib/rules";
import { rulesOnlyProposals } from "@/lib/rulesOnly";
import { TEMPLATE_KEYS } from "@/lib/templates";
import type { Decoded, Proposal } from "@/lib/types";

export const maxDuration = 60;
const MAX_LENGTH = 8000;
const MAX_POINTS = 60;
const Body = z.object({ message: z.string().trim().min(1).max(MAX_LENGTH), template: z.enum(TEMPLATE_KEYS).optional() });

export async function POST(request: Request) {
  if (fromElsewhere(request)) return NextResponse.json({ error: "Please use the BriefReady page." }, { status: 403 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: `Paste a message of 1 to ${MAX_LENGTH} characters.` }, { status: 400 });
  if (!hasWords(body.data.message)) return NextResponse.json({ error: "There are no words to read. Paste the client’s message." }, { status: 400 });
  if (limited(senderOf(request), Date.now())) return NextResponse.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429 });

  const { message } = body.data;
  const template = body.data.template ?? detectTemplate(message);
  let proposals: Proposal[];
  let second: Proposal[] | undefined;
  let mode: Decoded["mode"] = "ai";
  let notice: string | null = null;
  try {
    const result = await extract(message, template);
    proposals = result.proposals.slice(0, MAX_POINTS);
    second = result.second?.slice(0, MAX_POINTS);
    // Counts only. The client's text is never logged.
    console.info(JSON.stringify({ event: "decoded", provider: result.provider, template, ...result.usage, points: proposals.length }));
  } catch (error) {
    console.error(JSON.stringify({ event: "ai_unavailable", reason: error instanceof AIError ? error.message : "unknown" }));
    proposals = rulesOnlyProposals(message);
    mode = "rules";
    notice = "AI extraction is unavailable, so only the word rules were used. They find dates, amounts and vague words but will miss other points. Please complete the brief by hand.";
  }
  const now = new Date();
  const built = buildPoints(message, proposals, template, now);
  if (second) {
    const { points, differed } = compare(built.points, buildPoints(message, second, template, now).points);
    built.points = points;
    console.info(JSON.stringify({ event: "compared", differed }));
  }
  return NextResponse.json({ mode, notice, template, ...built } satisfies Decoded);
}
