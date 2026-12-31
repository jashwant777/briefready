import * as chrono from "chrono-node";
import type { Kind, Template } from "./types";

/** One letter, or only numbers and symbols, cannot be a request. Two letters are enough, because short messages can be real. */
export const hasWords = (message: string) => (message.match(/\p{L}/gu) ?? []).length >= 2;

const HEDGE = /\b(maybe|may be|probably|perhaps|possibly|if|might|may (?:need|want|add)|not sure|unsure|thinking (?:of|about)|ideally|shayad)\b/i;
// "I don't want to spend too much" is a limit, not something refused.
const NEGATION_BEFORE = /\b(?:do(?:es)?\s?n['’]?t (?:need|want)|do(?:es)? not (?:need|want)|wo\s?n['’]?t (?:need|want)|will not (?:need|want)|do(?:\s?n['’]?t| not) (?:add|include|put|make)|no need (?:for|of|to have)|not looking for)\b(?!\s+to\s+(?:spend|pay|waste|overpay|overspend|lose|miss|wait|worry|delay|rush|compromise))/i;
const NEGATION_AFTER = /\b(?:(?:not|isn['’]?t|aren['’]?t) (?:needed|required|necessary)|nahi chahiye|nahin chahiye|mat (?:rakhna|banana|dalna))\b/i;
// "No blog", "without a cart", "not a shop". Phrases such as "no later than" and "I have no website" are not refusals.
const NO = "(?<!\\b(?:have|has|had|is|are|got|there['’]?s)\\s+)\\bno (?!later|more|less|rush|hurry|problem|issue|fixed|idea|clue|doubt|longer|budget|deadline|specific|particular|preference|need)|\\bwithout (?!(?:any )?(?:delay|fail|compromis))|\\bnot (?:(?:be|have|include|use) )?(?=(?:an?|any|the)\\b)";
const REFUSED_BEFORE = new RegExp(`(?:${NO})(?:[\\p{L}\\p{N}'’-]+\\s+){0,2}$`, "iu");
const REFUSED_START = new RegExp(`^\\W*(?:${NO})`, "iu");
const UNKNOWN = /\b(?:i|we)\s*(?:really\s*)?(?:do\s?n['’]?t|do not) (?:really )?know\b|^\W*(?:do\s?n['’]?t|do not) know\b|\b(?:idk|dunno)\b|\bno (?:idea|clue)\b|\bnot sure\b|\b(?:pata|pta) (?:nahi|nahin|nhi)\b|\b(?:nahi|nahin|nhi) (?:pata|pta)\b|\bneed (?:freelancer )?advice\b/i;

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
  // A quote that includes its full stop must not take its meaning from the next sentence.
  while (end > start + 1 && /[.!?;,\s]/.test(text[end - 1]!)) end--;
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

/** `plainNo` also reads "no", "not a" and "without". Turn it off where "no domain yet" is an answer, not a refusal. */
export function isExcluded(text: string, start: number, end: number, plainNo = true): boolean {
  const c = context(text, start, end);
  // "I don't need a blog and I want a shop": the new subject ends the exclusion.
  const before = c.before.split(/\band (?:i|we)\b/i).at(-1)!;
  // The quote's own first word can complete the phrase, as in "not" + "a shop".
  if (plainNo && (REFUSED_START.test(c.inside) || REFUSED_BEFORE.test(before) || (/\bnot\s+(?:(?:be|have|include|use)\s+)?$/i.test(before) && /^(?:an?|any|the)\b/i.test(c.inside)))) return true;
  return NEGATION_BEFORE.test(before) || NEGATION_BEFORE.test(c.inside) || NEGATION_AFTER.test(c.inside + c.after);
}

const ASKING = /^\W*(?:(?:also|and|so|but|ok|okay|hi|hello)\b\W*)*(?:should|shall|do (?:i|we)|will (?:i|we)|who|what|which|how|when|is (?!it possible|there a way)|are)\b/i;

/** "Should I provide photos?" asks something. "Can you add online ordering?" is a request, so it still counts. */
export function isQuestion(text: string, kind: Kind, start: number, end: number): boolean {
  if (kind === "deliverable") return false;
  const stop = /[!?\n]|\.(?!\d)/g;
  let from = 0;
  let mark = "";
  for (const m of text.matchAll(stop)) {
    if (m.index < start) from = m.index + 1;
    else if (m.index >= end - 1) { mark = m[0]; break; }
  }
  if (mark !== "?") return false;
  return kind === "contentOwner" || kind === "definitionOfDone" || ASKING.test(text.slice(from));
}

const ACKNOWLEDGED = /^\W*(?:ok(?:ay)?|k|sure|fine|great|cool|thanks?|thank you|hmm+|later|not yet|tbd|to be decided|theek hai|thik hai|accha|baad (?:me|mein))\W*$/i;
const YES_NO = /^\W*(?:yes|yeah|yep|no|nope|haan?|nahi)\W*$/i;
const PUT_OFF = /\b(?:(?:i|we)(?:['’]?ll| will)|let me) (?:check|think|see|ask|confirm|decide|tell you|let you know|get back)(?=\W*$|\W+(?:and|with|later|soon|to you|about|on)\b)/i;

/** "Not before 5 March" gives the earliest day, not the day the work is needed. */
export const isEarliest = (before: string) => /\b(?:not? (?:before|earlier than|sooner than)|(?:only )?after|starting(?: from)?|start(?:s|ing)? on|from)\s+(?:the\s+)?$/i.test(before);
// Only small words may stand between the refusal and the value, so "can't pay more than 20k" stays a limit.
const CANNOT = "(?:(?:ca|wo|do|could)n['’]?t|cannot|can not|could not|will not|do not|(?:not |un)able to)";
const REFUSED_VALUE_BEFORE = new RegExp(`(?:(?<!why )\\bnot|\\b${CANNOT}(?:[ \\t]+(?:pay|afford|spend|give|have|manage|accept|do|be|wait))?)(?:[ \\t]+(?:it|the|a|that|this|you|for|at|in|on|by|till|until|even))*[ \\t]+$`, "i");
const REFUSED_VALUE_AFTER = new RegExp("^[ \\t]*(?:(?:is|was|are|would be|will be|seems|sounds|looks|['’]s)[ \\t]+)?(?:(?:a bit|a little|way|far|just|really|much|simply)[ \\t]+)*(?:"
  + "too (?:much|high|expensive|costly|low|little|early|soon|late|long|short|tight)|not (?:be )?(?:possible|enough|feasible|doable|affordable|acceptable|workable)(?![ \\t]+to[ \\t]+(?:exceed|extend|cross|go|increase|raise|move|change|shift|delay|push|postpone))|impossible|out of (?:my|our) (?:budget|range|reach)"
  + `|(?:${CANNOT}|does(?:n['’]?t| not))[ \\t]+(?:work|be (?:possible|enough))|(?:nahi|nahin|nhi)\\b)`, "i");
/** "Later than 20 January is too late" turns down what lies past the value, not the value. */
const PAST_VALUE = /\b(?:than|after|above|over|beyond|past)[ \t]+$/i;
/** "I can't pay 20k" and "20 January is too early" name a value only to turn it down. */
export const isRefusedValue = (text: string, start: number, end: number) => REFUSED_VALUE_BEFORE.test(text.slice(0, start)) || (REFUSED_VALUE_AFTER.test(text.slice(end)) && !PAST_VALUE.test(text.slice(0, start)));

/** "When I am happy" is how payment arguments start: two people can disagree about it. */
export const isOpinion = (words: string) => /\b(?:happy|satisfied|(?:i|we|client) (?:really )?(?:likes?|loves?)|looks? (?:good|nice|great|right|perfect|ok(?:ay)?)|feels? (?:good|right)|good enough|perfect|pasand|accha lage)\b/i.test(words);

const CHECKABLE = /\b(?:when|once|after|if|until|by|works?|working|live|launch\w*|deliver\w*|pass(?:es)?|open(?:s)?)\b|\d/i;
/** "Customers can decide a date" is something the product does. */
const USERS_DECIDE = /\b(?:customers?|users?|visitors?|students?|people|patients?|buyers?|guests?|members?|parents)\b.*\bdecide/is;
const DECIDES = /^\W*(?:(?:when|once|after)\s+)?(?:[\p{L}\p{M}.’']+\s+){1,4}?(?:(?:will|can|should|shall|to|only|would)\s+){0,3}(?:decides?|(?:takes?|makes?|have|has|gets?) the (?:final|last) (?:call|decision|say|word))\b(.*)$/isu;
/** "My wife will decide" names a person, not something that both sides can check. */
export function onlyNamesDecider(words: string): boolean {
  const m = DECIDES.exec(words);
  return m !== null && !USERS_DECIDE.test(words) && !CHECKABLE.test(m[1]!);
}

/** "When it is finished" repeats the question. */
export const isCircular = (words: string) => /^\W*(?:(?:when|once|after|jab)\s+)?(?:(?:i|we|you)\s+(?:say|think|feel)\s+)?(?:it|its|it['’]s|the (?:work|project|job)|everything|all(?: work)?|sab)?\s*(?:is\s+|are\s+|ho\s+)?(?:all\s+)?(?:finished|done|completed?|ready|over|jaye)\W*$/i.test(words);

/** "b but with a logo" changes an option, so a person has to write down what was meant. */
const LETTER_AND_MORE = /^\W*(?:\d{1,2}\W*)?(?:option\s+)?(?:[bc]\s+[\p{L}\p{N}]|a\s+(?:but|and|with|plus|or)\b)/iu;

/** A reply that was sent but does not answer what was asked. */
export function isNonAnswer(reply: string, kind: Kind): boolean {
  const t = reply.trim();
  // "2b" names an option, but "20k" is an amount.
  const letter = /^\W*(?:\d{1,2}\W*)?(?:option\s+)?[a-z]\W*$/i.test(t) && !(kind === "budget" && /^\W*\d+\s*[kl]\W*$/i.test(t));
  if (/\?\W*$/.test(t) || ACKNOWLEDGED.test(t) || letter || LETTER_AND_MORE.test(t) || PUT_OFF.test(t)) return true;
  return YES_NO.test(t) && kind !== "hosting" && kind !== "accounts" && kind !== "exclusion";
}

// Each of these must be the whole reply, so "I will send photos later" and "Nothing is broken on mobile" stay answers.
const whole = (words: string) => new RegExp(`^[^\\p{L}\\p{N}]*(?:${words})[^\\p{L}\\p{N}]*$`, "iu");
const WHEN = "(?:[ ,]+(?:later|soon|now|today|tonight|tomorrow|next week|please|once|back|on (?:call|phone|whatsapp)))*";
const PUTS_OFF = whole(`(?:(?:(?:i|we)(?:['’]?ll| will|)|will|let me) )?(?:tell|inform|confirm|decide|let)(?: (?:you|u))?(?: know)?${WHEN}|(?:please |pls |just )?call (?:me|us)${WHEN}|let(?:['’]?s| us) (?:talk|discuss|speak)${WHEN}|as (?:we )?discussed`);
const BLANK = whole("skip(?: (?:this|it))?|n[./]?a|nothing|none|nil|nobody|no[ -]?one|same|today|tomorrow|soon|next (?:week|month)");
const LEFT_TO_YOU = whole("up to you|whatever|anything|you decide|your choice|as you (?:like|wish)");
/** "Skip", "will tell later" and "😊" are replies, but they say nothing that both sides could agree on. */
export function saysNothing(reply: string, kind: Kind): boolean {
  if (PUTS_OFF.test(reply)) return true;
  // "👍" can mean yes, so it counts only where "yes" does.
  if (!/[\p{L}\p{N}]/u.test(reply)) return kind !== "hosting" && kind !== "accounts" && kind !== "exclusion";
  // For a smaller question, "none" and "skip" can be real answers.
  if (kind !== "deliverable" && kind !== "definitionOfDone" && kind !== "contentOwner") return false;
  // "Up to you" does say who provides the content.
  return BLANK.test(reply) || (kind !== "contentOwner" && LEFT_TO_YOU.test(reply));
}

/** "Without a cart" refuses a cart, but "no prices without login" asks for one. Code cannot tell, so the client is asked. */
export function afterWithout(text: string, start: number, end: number): boolean {
  const c = context(text, start, end);
  return /^\W*without\b/i.test(c.inside) || /\bwithout\s+(?:[\p{L}\p{N}'’-]+\s+){0,2}$/iu.test(c.before);
}
/** "No internet" as a limit already carries its own "no", so it stays a constraint. */
export const startsWithNo = (words: string) => REFUSED_START.test(words);

/** "I don't know, but all pages must open" still says something, so it is not counted as unknown. */
export const mentionsUnknown = (text: string) => UNKNOWN.test(text);
export const saysUnknown = (text: string) => UNKNOWN.test(text) && !/\b(?:know|idea|sure|clue)\b.*\bbut\b/i.test(text);

/** "I don't know who will write the text": the quote alone, "who will write the text", would lose the first half. */
export function underUnknown(text: string, start: number, end: number): "all" | "part" | null {
  const c = context(text, start, end);
  const before = c.before.split(/\b(?:so|because|since|hence|therefore|please|can you|could you)\b|\band (?=(?:i|we|my|our|the)\b)/i).at(-1)!;
  const words = before + c.inside;
  return saysUnknown(words) ? "all" : mentionsUnknown(words) ? "part" : null;
}

const COLOUR = "(?:black|white|red|blue|green|yellow|orange|pink|purple|brown|grey|gray|gold(?:en)?|silver|cream|beige|maroon|navy|teal|pastel|dark|light|bright)";
/** Something a builder could act on: a named example, a colour, a layout or a number with its unit. */
const EXAMPLE = new RegExp([
  "\\b(?:https?://|www\\.)\\S+|\\b[a-z0-9-]+\\.(?:com|in|org|net|co|io)\\b",
  "(?<!\\b(?:i|we|would|really|also|you|they|people|customers)\\s|['’]d\\s)\\b(?:like|similar to|same as|such as|inspired by)\\s+(?:the\\s+)?(?!(?:an?|the|in|on|my|our|your|his|her|their|such|possible|what|how|when|was|is|did|it|this|that|these|those|them|something|anything|you|we|i|to|others?|any|every\\w*|all|best|good|big|top|website|site|before|usual)\\b)[\\p{L}\\p{N}][\\p{L}\\p{N}'’&.-]+",
  `\\b${COLOUR}(?:\\s+(?:and|&)\\s+${COLOUR})?\\s+(?:colou?rs?|background|theme|scheme|text|tones?|shades?)\\b|\\b${COLOUR}\\s+and\\s+${COLOUR}\\b`,
  "\\b(?:large|big|small|full[- ](?:screen|width)|few|no|only)\\s+(?:photos?|pictures?|images?|text|animations?|pop-?ups?|buttons?|menus?|fonts?)\\b|\\bwhite ?space\\b|\\b(?:sans[- ])?serif\\b",
  "\\b\\d+(?:\\.\\d+)?\\s*(?:sec(?:ond)?s?|minutes?|hours?|days?|weeks?|clicks?|pages?|columns?|colou?rs?|fonts?|dpi|%)(?!\\p{L})",
].join("|"), "iu");
/** "Premium means like the Theobroma website" explains the vague word. "Something premium and modern" only repeats it. */
export function explainsVague(words: string): boolean {
  if (/\b(?:(?:i|we)(?:['’]?ll| will)|will|let me|later)\b.*\b(?:send|share|show|find)\b/i.test(words)) return false;
  const m = EXAMPLE.exec(words);
  // "Like modern sites" names no example.
  return m !== null && !/^(?:like|similar|same|such|inspired)/i.test(m[0]) || (m !== null && findVague(m[0]).length === 0);
}

/** True when nothing is left once the vague words are taken out, such as "cheap" or "something nice". */
export const onlyVague = (words: string) =>
  findVague(words).length > 0 && !/[\p{L}\p{N}]/u.test(findVague(words).reduceRight((s, v) => s.slice(0, v.start) + s.slice(v.end), words).replace(/\b(?:something|a|an|the|very|and)\b/gi, ""));

export function saysFlexible(text: string, field: "deadline" | "budget"): boolean {
  if (/\b(?:not|n['’]t|isnt|less) (?:very |too |really )?flexible\b/i.test(text)) return false;
  return field === "deadline"
    ? /\bflexible\b|\bno (?:rush|hurry|fixed deadline)\b|\bwhenever\b/i.test(text)
    : /\bflexible\b|\bopen to quotes?\b|\bquote me\b/i.test(text);
}

export interface Money { low: number; high: number; currency: string | null; /** "month" in "10k per month". */ per?: string; /** "at least 20k" and "up to 20k" are limits, not the amount itself. */ limit?: "least" | "most" }
const MONEY = /(₹|\brs\.?|\binr|\$|\busd|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|l|thousand|hazaa?r|crores?|cr)?\b(?:\s*(?:-|–|—|to|se|(?<=\bbetween\s[^.;\n]{1,20})and)\s*(?:₹|rs\.?|inr|\$|usd|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|l|thousand|hazaa?r|crores?|cr)?\b)?(\s*(?:rupees?|rs\b|inr|dollars?|usd|ரூபாய்|रुपय[ेा]|रुपए))?/gi;

function scale(unit: string | undefined): number {
  if (!unit) return 1;
  if (/^(k|th|ha)/i.test(unit)) return 1_000;
  return /^l/i.test(unit) ? 100_000 : 10_000_000;
}

// "70000-80000" is a range, so a number in two halves is a phone number only after +91, 0 or words such as "call me on".
const PHONE = new RegExp([
  "(?<![\\d,.])(?:(?:\\+|00)?91[ -]?|0)?(?!\\d+0{5}(?!\\d))[6-9]\\d{9}(?![\\d,]|\\.\\d)",
  "(?<![\\d,.])(?:(?:\\+|00)91[ -]?|0)[6-9]\\d{4}[ -]\\d{5}(?![\\d,])",
  "(?<=\\b(?:call|phone|mobile|whats ?app|contact|ping|ring)(?: (?:me|us|number|no\\.?))?(?: (?:on|at|is))?[ :]+)[6-9]\\d{4}[ -]\\d{5}(?![\\d,])",
  "(?<![\\d,.-])\\d{3}-\\d{3}-\\d{4}(?![\\d,-])",
].join("|"), "gi");

/** The same text always gives the same value. Bare numbers count only when we know the topic is money. */
export function parseMoney(text: string, topicIsMoney = false): (Money & { start: number; end: number }) | null {
  const phones = [...text.matchAll(PHONE)];
  for (const m of text.matchAll(MONEY)) {
    const [whole, symbol, a, unitA, b, unitB, word] = m;
    if (!symbol && !unitA && !unitB && !word && phones.some((p) => p.index < m.index + whole.trimEnd().length && m.index + whole.length - whole.trimStart().length < p.index + p[0].length)) continue;
    if (!symbol && !unitA && !unitB && !word && !(topicIsMoney && a!.replace(/\D/g, "").length >= 3)) continue;
    const per = /^\s*(?:\/\s*|(?:per|a|each|every)\s+)(hour|day|week|month|year|post|video|reel|page|word|photo|article)\b/i.exec(text.slice(m.index + whole.length))?.[1]?.toLowerCase();
    // "300 product photos" is a quantity, not a price.
    if (!symbol && !word && !per && /^\s*(?:[\p{L}-]+\s+)?(?:photos?|images?|pictures?|products?|items?|pages?|words?|posts?|videos?|reels?|people|users?|customers?|minutes?|hours?|days?|weeks?|months?)\b/iu.test(text.slice(m.index + whole.length))) continue;
    if (/^l$/i.test(unitA ?? unitB ?? "") && !symbol && !word && !topicIsMoney) continue; // "5 L" could be litres
    const num = (s: string) => Number(s.replaceAll(",", ""));
    const low = num(a!) * scale(unitA ?? unitB);
    const high = b ? num(b) * scale(unitB ?? unitA) : low;
    if (high < low || high === 0) continue;
    const mark = `${symbol ?? ""}${word ?? ""}`.toLowerCase();
    const currency = /\$|usd|dollar/.test(mark) ? "$" : /₹|rs|inr|rup|ரூ|रु/.test(mark) ? "₹" : /€|£/.test(mark) ? mark.trim() : null;
    const lead = whole.length - whole.trimStart().length;
    const before = text.slice(0, m.index + lead);
    const limit = /\b(?:up ?to|under|below|less than|(?:no|not) (?:more|above|over|higher) than|not (?:above|over)|max(?:imum)?(?: of)?|within|(?:ca|wo)n['’]?t (?:go|spend) (?:above|over|more than))[\s:]*$/i.test(before) ? "most"
      : /\b(?:at least|above|over|more than|min(?:imum)?(?: of)?|(?:no|not) less than|starting (?:at|from))[\s:]*$/i.test(before) ? "least" : undefined;
    return { low, high, currency, ...(per && { per }), ...(limit && { limit }), start: m.index + lead, end: m.index + whole.trimEnd().length };
  }
  return null;
}

export function formatMoney(m: Money): string {
  const n = (v: number) => (m.currency ?? "") + v.toLocaleString(m.currency === "$" ? "en-US" : "en-IN");
  const amount = m.low === m.high ? n(m.low) : `${n(m.low)} to ${n(m.high)}`;
  return (m.limit === "most" ? `up to ${amount}` : m.limit === "least" ? `${amount} or more` : amount) + (m.per ? ` per ${m.per}` : "");
}

/** "20,000 now and 30,000 later" holds two amounts, and code cannot tell which one is the budget. */
export function hasSecondAmount(text: string, first: Money & { end: number }): boolean {
  let from = first.end;
  for (let m = parseMoney(text.slice(from), true); m; m = parseMoney(text.slice(from), true)) {
    const year = m.low >= 2020 && m.low <= 2040 && !m.currency;
    if (!year && (m.low !== first.low || m.high !== first.high)) return true;
    from += m.end;
  }
  return false;
}

const A_PERIOD = /\b(?:in|within)\s+(?:about\s+)?an?\s+(?:week|month)\b|^\W*an?\s+(?:week|month)\W*$/i;
/** "15 Feb" is read by the British rules, but they take "Feb 15" to mean the year 2015. */
const MONTH_FIRST = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?!\s*[:/])/i;

export const DURATION = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char)\s*(?:-|–|to)?\s*\d*\s*(?:days?|weeks?|months?|din|haft[ea]|mahin[ea])\b/i;

const LOOSE = /\b(?:(?:next|this|coming) (?:week|month|year)|couple|few)\b/i;

/** Month names in Tamil and Hindi script, January first. The date library does not read them. */
const LOCAL_MONTHS = ["ஜனவரி|जनवरी", "பிப்ரவரி|பெப்ரவரி|फ़रवरी|फरवरी", "மார்ச்|मार्च", "ஏப்ரல்|अप्रैल", "மே(?!ல)|मई", "ஜூன்|जून", "ஜூலை|जुलाई", "ஆகஸ்ட்|अगस्त",
  "செப்டம்பர்|सितंबर|सितम्बर", "அக்டோபர்|अक्टूबर|अक्तूबर", "நவம்பர்|नवंबर|नवम्बर", "டிசம்பர்|दिसंबर|दिसम्बर"];
const LOCAL_MONTH = LOCAL_MONTHS.map((m) => `(?:${m})`).join("|");
const LOCAL_DATE = new RegExp(`(?<!\\d)(\\d{1,2})\\s*(${LOCAL_MONTH})|(${LOCAL_MONTH})\\s*(\\d{1,2})(?!\\d)`);
function localDate(text: string, now: Date): { start: number; end: number; date: Date } | null {
  const m = LOCAL_DATE.exec(text);
  if (!m) return null;
  const day = Number(m[1] ?? m[4]);
  const month = LOCAL_MONTHS.findIndex((names) => new RegExp(`^(?:${names})`).test(m[2] ?? m[3]!));
  const today = new Date(now).setHours(0, 0, 0, 0);
  let date = new Date(now.getFullYear(), month, day);
  if (date.getMonth() !== month) return null; // such as 31 February
  if (date.getTime() < today) date = new Date(now.getFullYear() + 1, month, day);
  return { start: m.index, end: m.index + m[0].length, date };
}
const show = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const BEFORE_EVENT = /\b(\d{1,2}|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(day|week|month)s?\s+(?:before|prior|earlier|in advance)\b/i;
/** "Need it 3 weeks before" counts back from a date elsewhere in the message. Null when the words do not count back, or already give the date. */
export function countsBack(message: string, start: number, end: number, now: Date): { date: Date | null; reading: string; from: string } | null {
  const words = message.slice(start, end);
  const m = BEFORE_EVENT.exec(words);
  if (!m) return null;
  // The date library reads "3 weeks before 22 Feb", but takes "3 weeks before" alone to mean three weeks ago.
  const direct = parseDeadline(words, now);
  if (direct?.dated && !direct.past && !direct.other) return null;
  const after = start + m.index + m[0].length;
  const inside = parseDeadline(" ".repeat(after) + message.slice(after, end), now);
  const event = inside?.dated ? inside : parseDeadline(message.slice(0, start) + " ".repeat(end - start) + message.slice(end), now);
  if (!event?.date || event.past || event.other) return { date: null, reading: "", from: "" };
  const n = COUNT[m[1]!.toLowerCase()] ?? Number(m[1]);
  const date = new Date(event.date);
  if (/month/i.test(m[2]!)) date.setMonth(date.getMonth() - n); else date.setDate(date.getDate() - n * (/week/i.test(m[2]!) ? 7 : 1));
  return { date, reading: show(date), from: message.slice(event.start, event.end) };
}

/** Only a real date or a counted period settles a deadline. "Next month" and "quickly" do not. */
export function parseDeadline(text: string, now: Date): { start: number; end: number; reading: string; past: boolean; dated: boolean; /** Another date that does not agree with this one. */ other: string | null; /** The calendar day, when one is stated. */ date: Date | null } | null {
  const hits = (MONTH_FIRST.test(text) ? chrono.en : chrono.en.GB).parse(text, now, { forwardDate: true })
    // "Around 1 min" is how long a video is, not a day.
    .filter((r) => !/\d\s*(?:min(?:ute)?s?|h(?:ou)?rs?|sec(?:ond)?s?)\b/i.test(r.text) && (r.start.isCertain("day") || r.start.isCertain("weekday")) && (!LOOSE.test(r.text) || /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\b/i.test(r.text)));
  const needed = hits.filter((r) => !isEarliest(text.slice(0, r.index)));
  const hit = needed[0] ?? hits[0];
  const period = DURATION.exec(text) ?? A_PERIOD.exec(text);
  // "2 weeks after payment" counts from a day nobody knows yet, so no calendar date is worked out.
  if (period && /^\s*(?:after|from|of|once)\b(?!\s+(?:now|today)\b)(?=\s+\S)/i.test(text.slice(period.index + period[0].length))) {
    return { start: period.index, end: period.index + period[0].length, reading: `${period[0]}, counted from another event`, past: false, dated: false, other: null, date: null };
  }
  const clash = hit && needed.find((r) => Math.abs((r.end ?? r.start).date().getTime() - (hit.end ?? hit.start).date().getTime()) > 3 * 86_400_000);
  if (hit && !(period && period.index < hit.index)) {
    const date = hit.end && show(hit.end.date()) !== show(hit.start.date()) ? `${show(hit.start.date())} to ${show(hit.end.date())}` : show(hit.start.date());
    const past = (hit.end ?? hit.start).date().getTime() < new Date(now).setHours(0, 0, 0, 0);
    return { start: hit.index, end: hit.index + hit.text.length, reading: period ? `${hit.text}, about ${date}` : date, past, dated: true, other: clash?.text ?? null, date: (hit.end ?? hit.start).date() };
  }
  const local = localDate(text, now);
  if (local) return { start: local.start, end: local.end, reading: show(local.date), past: false, dated: true, other: null, date: local.date };
  return period ? { start: period.index, end: period.index + period[0].length, reading: period[0], past: false, dated: false, other: null, date: null } : null;
}

const TYPE_WORDS: [Template, RegExp][] = [
  ["store", /\b(?:online (?:store|shop)|e-?commerce|shopify|woocommerce|sell(?:ing)?\s+(?:[a-z-]+\s+){0,2}online)\b/gi],
  ["software", /\b(?:digiti[sz]e|digitali[sz]e|erp|crm|softwares?|web ?app(?:s|lications?)?|desktop app(?:s|lications?)?|(?:billing|inventory|stock|booking|management|pos|payroll|attendance|hr|accounting|order|clinic|school|hospital|hotel|restaurant) (?:management )?(?:systems?|apps?|solutions?|portals?|programs?)|dashboards?)\b/gi],
  ["automation", /\b(?:chat ?bots?|(?:whatsapp|telegram|ai|voice) (?:bots?|agents?|assistants?)|automat(?:e|es|ed|ing|ion)|(?:web )?scrap(?:er|ing)|data entry|(?:excel|google) ?sheets?|spreadsheets?|data (?:analysis|cleaning))\b/gi],
  ["uiux", /\b(?:ui ?(?:\/|and|&)? ?ux|(?:ui|ux) design|figma|wireframes?|(?:app|website|web|screen) (?:designs?|mock-?ups?)(?= (?:only|in|file)))\b/gi],
  ["app", /\b(?:(?:mobile|android|ios|iphone) )?(?:apps?|mobile applications?)\b/gi],
  ["writing", /\b(?:(?:content|copy|article|blog|script|technical|resume|ghost)[- ]?writ(?:ing|ers?)|(?:website|web) (?:content|copy)|articles?|blog posts?|product descriptions?|proofread(?:ing)?|translat(?:e|ion|ing))\b/gi],
  ["marketing", /\b(?:seo(?! friendly|-friendly)|(?:google|facebook|fb|instagram|insta|meta|youtube|paid|online) ads?|ad campaigns?|digital marketing|google rank(?:ing)?|rank (?:on|in) google|lead generation)\b/gi],
  ["photo", /\b(?:photo ?shoots?|photograph(?:y|ers?)|product photos? (?:shoot|taken))\b/gi],
  ["website", /(?:வெப்சைட்|இணையதளம்|वेबसाइट)|\b(?:web\s?-?sites?|web\s?-?pages?|landing pages?|wordpress|portfolio (?:web\s?)?(?:sites?|pages?)|(?:online )?portfolios?)\b/gi],
  ["logo", /(?:லோகோ|போஸ்டர்|लोगो(?!ं)|पोस्टर)|\b(?:logos?|branding|(?:visiting|business|menu) cards?|posters?|banners?|flyers?|brochures?|graphic design|(?:packaging|label|sticker|t-?\s?shirt|invitation|card|menu|book cover) designs?|ppts?|powerpoints?|presentations?|pitch decks?|invitation cards?)\b/gi],
  ["video", /(?:வீடியோ|वीडियो)|\b(?:videos?|reels?|youtube)\b/gi],
  ["social", /\b(?:social media|instagram|insta|facebook|linkedin)\b/gi],
];

/** "Photography portfolio website" and "I am a photographer" say whose site it is, not that photos are the work. */
const aboutTheClient = (type: Template, text: string, start: number, end: number) => (type === "photo" || type === "video" || type === "writing")
  && (/^(?:['’]?s)?\s+(?:(?:editing|production|studio|business|company|agency)\s+)?(?:portfolio|web\s?-?\s?(?:site|page)|site|landing page|studio|business|company|agency)\b/i.test(text.slice(end))
    || /\b(?:i am|i['’]?m|we are|we['’]?re)\s+(?:an?\s+)?(?:[\p{L}-]+\s+){0,2}$/iu.test(text.slice(0, start)));

/** Often mentioned in passing, as in "I will send an Excel sheet", so these count only when nothing clearer is there. */
const PASSING = /^(?:excel|google ?sheet|spreadsheet|presentation|ppt|powerpoint|(?:online )?portfolio(?! (?:web|site|page))|invitation cards?$)/i;

/** A client who never says "software" may still describe it. One of these words alone proves nothing, so two are needed. */
const SOFTWARE_HINTS = /\b(?:appointments?|bookings?|reminders?|front desk|invoices?|inventory|payroll|attendance|stock|branches)\b/gi;

/** The first thing asked for decides the type. Refused items do not count, and "for my online shop" or "shop ke liye" counts last. */
export function detectTemplate(text: string): Template {
  const hits = TYPE_WORDS.flatMap(([type, words]) => [...text.matchAll(words)]
    .filter((m) => !isExcluded(text, m.index, m.index + m[0].length))
    .map((m) => ({ type, at: m.index, last: aboutTheClient(type, text, m.index, m.index + m[0].length) ? 3 : PASSING.test(m[0]) ? 2 : Number(/\bfor (?:my|our|the|an?)\s+(?:[\p{L}-]+\s+)?$/iu.test(text.slice(0, m.index)) || /^\s+(?:[\p{L}-]+\s+)?ke liye\b/iu.test(text.slice(m.index + m[0].length))) })))
    .sort((a, b) => a.last - b.last || a.at - b.at);
  const hints = new Set((text.match(SOFTWARE_HINTS) ?? []).map((w) => w.toLowerCase().replace(/s$/, "")));
  const first = hits[0]?.type ?? (hints.size >= 2 ? "software" : "general");
  return first === "website" && hits.some((h) => h.type === "store") ? "store" : first;
}
