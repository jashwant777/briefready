import * as chrono from "chrono-node";

const HEDGE = /\b(maybe|may be|probably|perhaps|possibly|if|might|may (?:need|want|add)|not sure|unsure|thinking (?:of|about)|ideally|shayad)\b/i;
const NEGATION_BEFORE = /\b(?:do(?:es)?\s?n['’]?t (?:need|want)|do(?:es)? not (?:need|want)|no need (?:for|of|to have)|not looking for)\b/i;
const NEGATION_AFTER = /\b(?:(?:not|isn['’]?t|aren['’]?t) (?:needed|required|necessary)|nahi chahiye|nahin chahiye|mat (?:rakhna|banana|dalna))\b/i;
const UNKNOWN = /\b(?:i|we)\s*(?:really\s*)?(?:do\s?n['’]?t|do not) (?:really )?know\b|\bno idea\b|\bnot sure\b|\bpata nahi\b|\bneed (?:freelancer )?advice\b/i;

interface Term { re: RegExp; about: "deadline" | "budget" | "style"; ask: string }
const term = (words: string, about: Term["about"], ask: string): Term =>
  ({ re: new RegExp(`\\b(?:${words})\\b`, "gi"), about, ask });

/** Dictionary of vague words, with a few Hinglish ones. It will miss spellings that are not listed. */
const VAGUE: Term[] = [
  term("quickly|asap|a\\.s\\.a\\.p|urgent(?:ly)?|soon|as early as possible|as soon as possible|jaldi|jldi|turant", "deadline", "What date do you need this by?"),
  term("cheap(?:ly)?|(?:tight|limited|small) budget|affordable|low[- ]budget|low[- ]cost|budget[- ]friendly|reasonable (?:price|rate|cost)|sast[aie]|kam (?:paise|budget)", "budget", "What amount or range can you spend?"),
  term("premium|modern|nice|good[- ]looking|beautiful|clean|professional|attractive|stylish|classy|simple|minimal|elegant|cool|eye[- ]catching|accha|achha|badhiya|mast", "style", "Can you share one or two examples of what you mean by this?"),
  term("user[- ]friendly|seo[- ]friendly|fast|responsive|high[- ]quality|world[- ]class|etc|and so on|something like|stuff|basic", "style", "What exactly should this include?"),
];

export interface VagueHit { start: number; end: number; about: Term["about"]; ask: string }

export function findVague(text: string): VagueHit[] {
  return VAGUE.flatMap((t) =>
    [...text.matchAll(t.re)].map((m) => ({ start: m.index, end: m.index + m[0].length, about: t.about, ask: t.ask })),
  ).sort((a, b) => a.start - b.start);
}

/** The part of the sentence that can change what the quoted words mean. */
function context(text: string, start: number, end: number) {
  const stop = /[.!?;\n,]|\bbut\b/gi;
  let from = 0;
  let previous = 0;
  for (const m of text.slice(0, start).matchAll(stop)) {
    // A full stop inside a number such as 1.5 does not end the clause.
    if (m[0] === "." && /\d/.test(text[m.index + 1] ?? "")) continue;
    previous = from;
    from = m.index + m[0].length;
  }
  // "If possible, add a blog": a short opening phrase still applies after its comma.
  const opening = text.slice(previous, from);
  if (/,\s*$/.test(opening) && opening.trim().split(/\s+/).length <= 3 && HEDGE.test(opening)) from = previous;
  const rest = text.slice(end);
  const cut = rest.search(/[.!?;\n,]|\b(?:but|and|plus|aur)\b/i);
  return { before: text.slice(from, start), inside: text.slice(start, end), after: cut === -1 ? rest : rest.slice(0, cut) };
}

export function isHedged(text: string, start: number, end: number): boolean {
  const c = context(text, start, end);
  return HEDGE.test(c.before) || HEDGE.test(c.inside) || HEDGE.test(c.after);
}

export function isExcluded(text: string, start: number, end: number): boolean {
  const c = context(text, start, end);
  // "I don't need a blog and I want a shop": the new subject ends the exclusion.
  const before = c.before.split(/\band (?:i|we)\b/i).at(-1)!;
  return NEGATION_BEFORE.test(before) || NEGATION_BEFORE.test(c.inside) || NEGATION_AFTER.test(c.inside + c.after);
}

export const saysUnknown = (text: string) => UNKNOWN.test(text);

export function saysFlexible(text: string, field: "deadline" | "budget"): boolean {
  if (/\b(?:not|n['’]t|isnt|less) (?:very |too |really )?flexible\b/i.test(text)) return false;
  return field === "deadline"
    ? /\bflexible\b|\bno (?:rush|hurry|fixed deadline)\b|\bwhenever\b/i.test(text)
    : /\bflexible\b|\bopen to quotes?\b|\bquote me\b/i.test(text);
}

export interface Money { low: number; high: number; currency: string | null }
const MONEY = /(₹|\brs\.?|\binr|\$|\busd|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|thousand|hazaa?r|crores?|cr)?\b(?:\s*(?:-|–|—|to|se)\s*(?:₹|rs\.?|inr|\$|usd|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|thousand|hazaa?r|crores?|cr)?\b)?(\s*(?:rupees?|rs\b|inr|dollars?))?/gi;

function scale(unit: string | undefined): number {
  if (!unit) return 1;
  if (/^(k|th|ha)/i.test(unit)) return 1_000;
  return /^l/i.test(unit) ? 100_000 : 10_000_000;
}

/** The same text always gives the same value. Bare numbers count only when we know the topic is money. */
export function parseMoney(text: string, topicIsMoney = false): (Money & { start: number; end: number }) | null {
  for (const m of text.matchAll(MONEY)) {
    const [whole, symbol, a, unitA, b, unitB, word] = m;
    if (!symbol && !unitA && !unitB && !word && !(topicIsMoney && a!.replace(/\D/g, "").length >= 3)) continue;
    const num = (s: string) => Number(s.replaceAll(",", ""));
    const low = num(a!) * scale(unitA ?? unitB);
    const high = b ? num(b) * scale(unitB ?? unitA) : low;
    if (high < low || high === 0) continue;
    const mark = `${symbol ?? ""}${word ?? ""}`.toLowerCase();
    const currency = /₹|rs|inr|rup/.test(mark) ? "₹" : /\$|usd|dollar/.test(mark) ? "$" : /€|£/.test(mark) ? mark.trim() : null;
    const lead = whole.length - whole.trimStart().length;
    return { low, high, currency, start: m.index + lead, end: m.index + whole.trimEnd().length };
  }
  return null;
}

export function formatMoney(m: Money): string {
  const n = (v: number) => (m.currency ?? "") + v.toLocaleString(m.currency === "$" ? "en-US" : "en-IN");
  return m.low === m.high ? n(m.low) : `${n(m.low)} to ${n(m.high)}`;
}

const DURATION = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char)\s*(?:-|–|to)?\s*\d*\s*(?:days?|weeks?|months?|din|haft[ea]|mahin[ea])\b/i;

/** Only a real date or a counted period settles a deadline. "Next month" and "quickly" do not. */
export function parseDeadline(text: string, now: Date): { start: number; end: number; reading: string } | null {
  const hit = chrono.en.GB.parse(text, now, { forwardDate: true })
    .find((r) => r.start.isCertain("day") || r.start.isCertain("weekday"));
  const period = DURATION.exec(text);
  if (hit && !(period && period.index < hit.index)) {
    const date = hit.start.date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    return { start: hit.index, end: hit.index + hit.text.length, reading: period ? `${hit.text}, about ${date}` : date };
  }
  return period ? { start: period.index, end: period.index + period[0].length, reading: period[0] } : null;
}

export const detectTemplate = (text: string): "website" | "general" =>
  /\b(web\s?-?sites?|web\s?-?pages?|landing page|online (?:store|shop)|e-?commerce|wordpress|shopify)\b/i.test(text) ? "website" : "general";
