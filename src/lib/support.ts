import { DURATION, isEarliest, parseDeadline, parseMoney } from "./rules";
import type { About } from "./types";

// A quote proves the client wrote the words. These rules check that the words answer the question.

/** The sentence around a position. A full stop inside a number does not end it. */
export function sentenceAt(text: string, at: number): { start: number; end: number; text: string } {
  let start = 0;
  let end = text.length;
  for (const m of text.matchAll(/[!?\n;]|\.(?!\d)/g)) {
    if (m.index < at) start = m.index + 1;
    else { end = m.index; break; }
  }
  while (/\s/.test(text[start] ?? "")) start++;
  return { start, end, text: text.slice(start, end) };
}

const EVENT = "(?:fest(?:ival)?|wedding|marriage|engagement|shaadi|function|event|exams?|opening|inauguration|birthday|anniversary|party|conference|expo|fair|exhibition|seminar|workshop|pooja|puja|match|tournament|concert|ceremony|reception|housewarming|show|meeting|sale|annual day|sports day)";
const NEAR = "(?:\\s+(?!(?:is|on|and|but|need|want)\\b)[\\p{L}\\p{N}'’]+){0,4}";
const re = (s: string) => new RegExp(s, "iu");
/** "by 5 May", "deadline is 5 May", "before our fest on 5 May" */
const LIMIT = re("\\b(?:by|before|until|till|latest|(?:not|no) later than|within|due(?: date)?|last date|deadline|submission|up ?to)(?:\\s+(?:is|on|by|of|the|for|will be|around|about|before))*\\s*[:=-]?\\s*$");
const LIMIT_EVENT = re(`\\b(?:before|by|in time for|(?:ready|done|finished|live|completed?) for)${NEAR}\\s+${EVENT}(?:\\s+(?:is|which is|that is))?(?:\\s+(?:on|in))?\\s*$`);
/** "ready on 5 May", "need it on 5 May", "deliver the banner on 5 May" */
const NEED = re("\\b(?:ready|live|up|deliver(?:ed|y)?|launch(?:ed)?|finish(?:ed)?|completed?|done|submit(?:ted)?|need(?:ed)?|want(?:ed)?|required|reach(?:es)?|send|chahiye)((?:\\s+[\\p{L}\\p{N}'’]+){0,5})\\s*[:-]?\\s*$");
const AFTER = /^\s*(?:tak\b|se pehle|ke andar|(?:ko|mein|me) (?:chahiye|ready|de)|latest|at the latest|deadline)|\bby then\b|^\s*(?:க்குள்|க்கு\s*முன்|तक|से पहले|के अंदर|(?:को|में) चाहिए)/iu;
const HAS_EVENT = re(`\\b${EVENT}\\b`);

/** What a date in the client's message is for. "unknown" means the words do not say, so the client is asked. */
export function dateRole(message: string, start: number, end: number): "needed" | "event" | "unknown" {
  const s = sentenceAt(message, start);
  // A new clause has its own meaning: "Fest is on 5 May, need it by 1 May".
  const clause = message.slice(s.start, start).split(/,|\bbut\b/i).at(-1)!;
  const after = message.slice(end, s.end);
  if (LIMIT_EVENT.test(clause) || LIMIT.test(clause) || AFTER.test(after)) return "needed";
  // A line that holds only a date answers the usual question.
  if (!/[\p{L}\p{N}]/u.test(message.slice(s.start, start) + after)) return "needed";
  const need = NEED.exec(clause);
  if (need && !HAS_EVENT.test(need[1]!) && !HAS_EVENT.test(need[0].split(/\s/)[0]!)) return "needed";
  if (HAS_EVENT.test(clause)) return "event";
  // "In 3 weeks" says how long the work may take, unless something else happens in 3 weeks.
  if (DURATION.test(message.slice(start, end)) && !isEarliest(clause)) return "needed";
  return "unknown";
}

const WHOLE = /\b(?:all|everything|both|whole|complete|full|entire|final|sab)\b/i;
const PART = /\b(?:(?<!\b(?:my|our|your)\s)first(?! (?:week|of|time|day|half|month))|initial|drafts?|rough|phase|stage|sample|demo|prototype|start(?:ing)? with|rest|remaining|later(?! than)|baad mein|pehle(?! chahiye))\b/i;
const FILLER = new Set("need want the for our and with new make please design one page chahiye".split(" "));
const itemsIn = (deliverable: string) => deliverable.split(/,|\band\b|\baur\b|&|\+|\bplus\b/i)
  .map((part) => (part.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !FILLER.has(w))).filter((words) => words.length);

/** True when a date's sentence names only some of the things asked for, or speaks of a first step. */
export function coversPart(message: string, start: number, deliverable: string): boolean {
  const s = sentenceAt(message, start);
  if (WHOLE.test(s.text)) return false;
  const items = itemsIn(deliverable);
  const words = new Set(s.text.toLowerCase().match(/\p{L}{3,}/gu) ?? []);
  const named = items.filter((item) => item.some((w) => words.has(w)));
  if (items.length > 1 && named.length > 0 && named.length < items.length) return true;
  // "se pehle" means "before", so it is not a first step.
  return PART.test(s.text.replace(/\bse pehle\b/gi, ""));
}

const ABOUT_BUDGET = /\b(?:budget|spend|afford|max(?:imum)?)\b/i;
/** "Actually can do 8k", "we can go to 25k". "Customers can pay 5k" is about someone else. */
const CAN_PAY = /(?:^\W*|\b(?:i|we|actually|also|maybe)\s+)(?:can|could)\s+(?:also\s+)?(?:do|go|pay|give|stretch|manage)\b/i;
const OTHER_MONEY = /\b(?:sell(?:s|ing)?|pric(?:e|es|ed|ing)|products?|items?|orders?|customers?|fees?|each|advance|up ?front|half|deposit|salary|rent|turnover|revenue|currently|already|paid|discount|free|shipping|delivery|ads?|ad spend|hosting|domain|printing)\b/i;
const OTHERS_PRICE = /\b(?:another|other|previous|last|old|earlier|different)\s+(?:developer|designer|freelancer|agenc|vendor|compan|editor|photographer|writer|guy|person|people)|\bfriend\b.*\b(?:got|paid|charged|done)\b/i;
/** "Another developer quoted 35k" is someone else's price. "My budget is 5k, same as the last designer" is the client's own. */
export const isOthersPrice = (clause: string) => OTHERS_PRICE.test(clause) && !ABOUT_BUDGET.test(clause) && !CAN_PAY.test(clause);
/** A second amount that disagrees with the budget, such as "my partner says max 20k". Returns the client's own words. */
export function otherBudget(message: string, start: number, end: number): string | null {
  const main = parseMoney(message.slice(start, end), true);
  if (!main) return null;
  let from = 0;
  for (let m = parseMoney(message); m; m = parseMoney(message.slice(from))) {
    const at = from + m.start;
    const until = from + m.end;
    from = until;
    if ((at < end && until > start) || m.per !== main.per || (m.low === main.low && m.high === main.high)) continue;
    const s = sentenceAt(message, at);
    const clauseStart = s.start + Math.max(0, ...[...message.slice(s.start, at).matchAll(/,\s*|\bbut\s+/gi)].map((c) => c.index + c[0].length));
    // "2k is the max" puts the limit after the amount.
    const tail = /^\s*(?:is\s+)?(?:(?:the|my|our|his|her|their)\s+)?(?:max(?:imum)?|limit|at most|tops)\b/i.exec(message.slice(until, s.end))?.[0] ?? "";
    const limit = tail ? "most" : m.limit;
    const clause = message.slice(clauseStart, until + tail.length);
    if (OTHER_MONEY.test(message.slice(clauseStart, s.end).split(",")[0]!) || Math.max(m.high, main.high) > 10 * Math.min(m.low, main.low)) continue;
    // "30k, up to 35k" is a range. "30k, max 20k" is a disagreement.
    if (limit === "most" ? m.high < main.low : limit === "least" ? m.low > main.high : ABOUT_BUDGET.test(clause) || CAN_PAY.test(clause)) return s.start >= end || s.end <= start ? s.text : clause;
  }
  return null;
}

const SAYS_BUDGET = /\b(?:budget|spend|afford|max(?:imum)?|(?:can|could|will) only (?:pay|do|give)|(?:no|not) more than)\b/i;
const SAYS_NEEDED = /\b(?:need(?:ed)?|want(?:ed)?|deadline|due|ready|live|launch(?:ed)?|finish(?:ed)?|deliver(?:ed|y)?|complet(?:e|ed)|done|required|chahiye)\b/i;
/** Parts of a reply that can each say something different. "20k and 30k" and "10,000" stay whole. */
const clausesOf = (reply: string) => reply.split(/[!?\n;]+|\.(?!\d)|,(?!\d)|\bbut\b|\band\b(?=\s+(?:i|we|my|our|the|it|need|want|budget|deadline)\b)/i).map((c) => c.trim()).filter(Boolean);

/** The words in a reply that state a budget, with prices of other things left out. */
export const budgetIn = (reply: string) => clausesOf(reply).flatMap((words) => {
  const money = SAYS_BUDGET.test(words) && !OTHER_MONEY.test(words) ? parseMoney(words, true) : null;
  return money ? [{ words, money }] : [];
});
/** "Need the photos by Friday" is about the photos, unless photos are the work. */
const otherThing = (words: string, deliverable: string) => {
  const thing = /\b(?:photo(?:s|graphers?)?|pictures?|pics?|images?|text|content|copy|captions?|logos?|files?|details|documents?|samples?|scripts?|access|log-?ins?|passwords?|payment|advance|invoice)\b/i.exec(words)?.[0];
  return thing !== undefined && !deliverable.toLowerCase().includes(thing.toLowerCase().replace(/s$/, ""));
};
/** The words in a reply that say when all of the work is needed, not when photos arrive or an event happens. */
export const neededIn = (reply: string, deliverable: string, now: Date) => clausesOf(reply).flatMap((words) => {
  const date = SAYS_NEEDED.test(words) && !saysWhoSupplies(words) && !otherThing(words, deliverable) ? parseDeadline(words, now) : null;
  // "Spend 2 weeks on it" is a length of time. "In 2 weeks" is a deadline.
  if (!date || (DURATION.test(words) && !/\b(?:in|within)\s+(?:about\s+)?\S+\s*(?:-|–|to)?\s*\d*\s*(?:day|week|month)/i.test(words))) return [];
  return (/\bdeadline\b/i.test(words) || dateRole(words, date.start, date.end) === "needed") && !coversPart(words, date.start, deliverable) ? [{ words, date }] : [];
});

const PERSON = /\b(?:i|we|you|he|she|they|us|me|my|our|your|client|freelancer|hum|main|mai|aap|tum|please|pls|kindly)\b|['’]ll\b/iu;
const SUPPLY = /\b(?:sen[dt](?:ing)?|email(?:ing)?|mail(?:ing)?|shar(?:e|es|ing)|provid(?:e|es|ed|ing)|giv(?:e|es|ing)|bring(?:ing)?|writ(?:e|es|ing)|suppl(?:y|ies)|upload(?:ing)?|hand over|arrange|(?:take|click|shoot)(?= (?:the |all |some )?(?:photos?|pictures?|pics?|videos?))|from (?:your|our|my) (?:side|end)|(?:come|comes) from (?:us|me|you)|bhej\w*|denge|d(?:un|ung)[ai]|dung[ai]|dena|likh\w*)\b/iu;
const CONTENT = /\b(?:photos?|pictures?|pics?|images?|videos?|footage|clips?|music|songs?|gaan[ae]|text|content|copy|captions?|logos?|names?|lists?|data|files?|details|info(?:rmation)?|material|documents?|records?|samples?|pieces|products?|menu|scripts?|questions?|access|write-?ups?|facts|everything)\b/iu;
const SOMEONE_ELSE = /\b(?:customers?|users?|visitors?|students?|people|patients?|buyers?)\s+(?:will |can |should |to )?\w+/iu;

/** Content owner needs a person, a supplying word and something to supply. "Salary is done in Excel" has none of them. */
export const saysWhoSupplies = (words: string) => PERSON.test(words) && SUPPLY.test(words) && CONTENT.test(words) && !SOMEONE_ELSE.test(words);

/** In "tamil song, 10 photos I will give", only the second part says who supplies something. */
export function quoteSupplies(message: string, start: number, end: number): boolean {
  const s = sentenceAt(message, start);
  const from = Math.max(s.start, message.lastIndexOf(",", start) + 1);
  const comma = message.indexOf(",", end);
  return SUPPLY.test(message.slice(from, Math.max(end, comma < 0 ? s.end : Math.min(comma, s.end))));
}

export interface Support { ok: boolean; /** What the words seem to be about instead. */ about?: "event" | "part"; /** The AI and the rules read it differently, so a person may decide. */ disagree: boolean }

/** Confirmed needs both: the AI must say the date is for the whole job, and the words must show it. */
export function supportsDeadline(message: string, start: number, end: number, deliverable: string, ai: About | undefined): Support {
  const role = dateRole(message, start, end);
  const part = coversPart(message, start, deliverable);
  const rules = role === "needed" && !part;
  const agrees = ai === undefined || ai === "whole_job";
  const about = part || (role === "needed" && ai === "part") ? "part" : role === "event" || ai === "event" ? "event" : undefined;
  return { ok: rules && agrees, ...(!(rules && agrees) && about && { about }), disagree: ai !== undefined && rules !== agrees };
}
