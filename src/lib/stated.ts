import { isExcluded, isHedged, parseDeadline, parseMoney, saysUnknown } from "./rules";
import { coversPart, dateRole, sentenceAt } from "./support";
import type { FieldKey } from "./types";

// Things a client can say outright: "the deadline is flexible", "I don't know the budget", "I need a website for my cafe".
// The AI sometimes leaves these out, or is unsure of them on one run and sure on the next. Anything less plain is left to a person.

export interface Said { status: "flexible" | "dontknow"; start: number; end: number }

const re = (s: string) => new RegExp(s, "iu");
const TIMING = "(?:deadline|time ?lines?|time ?frame|timings?|time|schedule|(?:delivery |due |end |finish |launch )?date)";
const PRICE = "(?:budget|price|cost|amount)";
const MY = "(?:(?:the|my|our)\\s+)?";
/** "Time is flexible for staff" describes a feature, so nothing else may follow. */
const END = "(?:\\s+(?:at all|too|also|as well|for (?:us|me|now)|right now|at the moment|here|please|(?:from|on) (?:our|my) side|and\\b.*))?\\W*$";
/** "Flexible dates for guests" is a feature, so the words must be about the job's own deadline or budget. */
const flexible = (one: string, other: string) => re(
  `^\\W*(?:(?:and|also|so|for|on|both|the|my|our|project)\\s+)*(?:${one}(?:\\s*(?:and|&|/)\\s*${MY}${other})?|${other}\\s*(?:and|&|/)\\s*${MY}${one})\\s*(?:is|are|['’]s|can be|[:=–-])?\\s*(?:(?:very|quite|pretty|totally|completely|fully|also|both|a bit|fairly)\\s+)*flexible${END}`
  + `|\\bflexible\\s+(?:on|with|about|regarding)\\s+${MY}(?:${other}\\s*(?:and|&|/)\\s*${MY})?${one}${END}`);
const FLEXIBLE = {
  deadline: [flexible(TIMING, PRICE), re(`\\bflexible (?:deadline|time ?line)${END}`), re(`\\bno (?:rush|hurry|fixed deadline)${END}`)],
  budget: [flexible(PRICE, TIMING), re(`\\bflexible budget${END}`), /\bopen to quotes?\b/i],
};
const NOT_FLEXIBLE = /(?:\b(?:not|isnt|arent|never|less|no longer)|n['’]t)\b.*\bflexible\b/i;

/** What an "I don't know" has to mention before it counts as the answer to one of the key questions. */
const UNKNOWN_ABOUT: Partial<Record<FieldKey, RegExp>> = {
  deadline: /\b(?:deadline|time ?line|time ?frame|due date|delivery date)\b|\b(?:the|a|exact|fixed|what) (?:exact )?(?:date|time)\b(?!\s+(?:of|for))|\bwhen (?:(?:i|we) (?:need|want)|(?:it|this) is needed)\b/i,
  budget: /(?<!\byour\s)\bbudget\b(?!\s+(?:plans?|planner|apps?|phones?|pages?|sections?|tools?|tracker|options?)\b)|\bhow much (?:i|we|it|this|to (?:pay|spend))\b|\b(?:what|the) (?:price|cost|amount)\b|\bwhat (?:it|this) (?:(?:will|should|would|might) )?costs?\b/i,
  definitionOfDone: /\bdefinition of done\b|\bhow\b.*\b(?:decide|know|tell|judge|check|say|define|measure)\b.*\b(?:finished|done|completed?)\b|\bwhat (?:counts as|means) (?:finished|done|completed?)\b/i,
  contentOwner: /\bcontent owner\b|\bwho\s+(?:(?:will|should|would|can|has to|is going to)\s+(?:provide|send|write|give|supply|share|take|arrange)|(?:is|will be) (?:providing|sending|writing|giving|supplying|sharing|taking))\b.*\b(?:content|text|photos?|pictures?|images?|logo|copy|material|data|footage)\b/i,
};
const NOT_ABOUT_THE_JOB = /\b(?:if|whether)\b|\b(?:know|idea) (?:much|anything|a lot)\b/i;
export const unknownAbout = (field: FieldKey, words: string) => !NOT_ABOUT_THE_JOB.test(words) && !!UNKNOWN_ABOUT[field]?.test(words);

/** Splits a message where one statement ends and the next begins. */
function clauses(message: string): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = [];
  let from = 0;
  const add = (to: number) => {
    const raw = message.slice(from, to);
    const text = raw.trim();
    if (text) { const start = from + raw.indexOf(text); out.push({ start, end: start + text.length, text }); }
  };
  for (const m of message.matchAll(/[.!?;\n,]|\bbut\b|\band\b(?=\s+(?:i|we|it)\b|\s+(?:the |my |our )?\p{L}+\s+is\b)/giu)) { add(m.index); from = m.index + m[0].length; }
  add(message.length);
  return out;
}
const asked = (message: string, at: number) => message[sentenceAt(message, at).end] === "?";
export const clauseAt = (message: string, at: number) => clauses(message).find((c) => c.start <= at && at < c.end)?.text ?? "";
export const deniesFlexible = (words: string) => NOT_FLEXIBLE.test(words);

/** Flexible, or "I don't know", said plainly about one key decision. A date or an amount in the message always comes first. */
export function saidOf(message: string, field: FieldKey, now: Date): Said | null {
  if (field === "deliverable" || (field === "deadline" && parseDeadline(message, now)) || (field === "budget" && parseMoney(message))) return null;
  const all = clauses(message).filter((c) => !asked(message, c.start));
  const open = field === "deadline" || field === "budget"
    ? all.find((c) => FLEXIBLE[field].some((r) => r.test(c.text)) && !NOT_FLEXIBLE.test(c.text) && !isHedged(message, c.start, c.end)) : undefined;
  if (open) return { status: "flexible", start: open.start, end: open.end };
  // "Budget: don't know" is how people fill in a list.
  const unknown = all.find((c) => (saysUnknown(c.text) || saysUnknown(c.text.replace(/^[^:]{1,30}:\s*/, ""))) && unknownAbout(field, c.text));
  return unknown ? { status: "dontknow", start: unknown.start, end: unknown.end } : null;
}

const THING = "(?:web\\s?-?\\s?sites?|web\\s?-?pages?|landing pages?|online (?:stores?|shops?)|(?:(?:mobile|android|ios|iphone) )?apps?|logos?|posters?|banners?|brochures?|dashboards?)";
const WANTS = "(?:^|[.!?;\\n,:]\\s*|\\b(?:i|we|and|also|please|hi|hello|hey|just|really|urgently|so|now|am|are)\\s+|['’](?:m|re)\\s+)(?:need|want|require|looking for)";
/** "Make me a logo" and "we want to make a logo" are requests. "We make websites for cafes" is not. */
const MAKES = "(?:^|[.!?;\\n:]\\s*|\\b(?:please|kindly|(?:i|we) (?:need|want) (?:you |someone )?to)\\s+)(?:build|make|create|design|develop)";
const REQUEST = new RegExp(`(?:${WANTS}|${MAKES})\\b(?:\\s+(?:me|us))?(?:\\s+(?!(?:no|not|help|advice|changes?|updates?|fix\\w*|info\\w*|someone|somebody|with|on|in|for|from|to|by|like|my|our|your|this|that|the|existing|old|current|content|text|photos?|copy)\\b)[\\p{L}\\p{M}-]+){0,4}?\\s+(${THING}\\b(?:\\s+for\\s+(?:my|our|the|an?)\\s+[\\p{L}\\p{M}]+)?)`, "giu");
const DOUBT = /\b(?:or|hopefully|think|guess|roughly|around|about|approx\w*|tentativ\w*|could|can|would|depends?|target|aim|hope|like|prefer\w*|try|not sure|decided)\b/i;
const HAPPENS = /\b(?:expir\w*|ends?|ending|starts?|starting|opens?|opening|closes?|begins?|leav\w*|travel\w*|com(?:es?|ing)|arriv\w*|renew\w*|trial)\b/i;
const plain = (message: string, start: number, end: number) => !asked(message, start) && !DOUBT.test(sentenceAt(message, start).text) && !isHedged(message, start, end);

/** "I need a website for my cafe" names the thing to make. "A website or an app" does not. */
export function requestIn(message: string): { start: number; end: number } | null {
  for (const m of message.matchAll(REQUEST)) {
    const end = m.index + m[0].length;
    const start = end - m[1]!.length;
    if (plain(message, start, end) && !isExcluded(message, start, end)) return { start, end };
  }
  return null;
}

/** The date must follow the work itself, so "an app that reminds users in 3 days" does not pass. */
const WORK_THEN_DATE = re(`(?:\\b${THING}(?:\\s+for(?:\\s+(?!(?:that|which|who|to)\\b)[\\p{L}\\p{M}'’-]+){1,5})?|\\b(?:need|want) (?:it|this)|\\b(?:needed|ready|live|deadline(?:\\s+is|\\s*:)?))(?:\\s+(?:in|within|by|before|on|is|needed|ready|live))*\\s*$`);
/** "I need a website in 7 days" is a deadline on every run. "My hosting expires in 7 days" is not one. */
export function plainDeadline(message: string, start: number, end: number, deliverable: string, now: Date): boolean {
  const date = parseDeadline(message.slice(start, end), now);
  if (!date || date.past || date.other) return false;
  const [from, to] = [start + date.start, start + date.end];
  const s = sentenceAt(message, from);
  const before = message.slice(s.start, from).split(/,|\bbut\b|\bbecause\b|\bsince\b/i).at(-1)!;
  const after = message.slice(to, s.end);
  return plain(message, from, to) && !HAPPENS.test(before + after) && !coversPart(message, from, deliverable) && dateRole(message, from, to) === "needed"
    && !parseDeadline(after, now) && !parseDeadline(before, now) && WORK_THEN_DATE.test(before);
}
