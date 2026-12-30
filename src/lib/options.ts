import { addByHand } from "./label";
import { locate } from "./quote";
import { countsBack, formatMoney, isNonAnswer, mentionsUnknown, parseDeadline, parseMoney } from "./rules";
import { coversPart } from "./support";
import { TEMPLATES } from "./templates";
import type { Choice, Kind, Point, Template } from "./types";

export const MAX_CHOICES = 3;
/** The answer is much the same for every project, or must not come from the AI: a budget, or a limit that only the client knows. */
const NOT_FOR_AI: Kind[] = ["budget", "contentOwner", "hosting", "exclusion", "constraint"];
export const askAI = (kind: Kind) => !NOT_FOR_AI.includes(kind);

const DELIVERABLES: Partial<Record<Template, string[]>> = {
  website: ["A website that shows the business and its contact details", "A website that takes bookings or enquiries", "A single landing page"],
  store: ["An online store with payment and delivery", "A product catalogue with orders by message"],
  software: ["A billing and stock system", "A customer and order tracking system", "A staff and attendance system"],
  app: ["An app for customers to order or book", "An app for staff to use at work"],
  automation: ["A chatbot that answers common questions", "An automatic link between two existing tools", "A report that updates itself"],
  uiux: ["Designs for every screen", "A clickable prototype of the main screens"],
  logo: ["A logo", "A logo with business cards and social media pictures", "A poster or flyer"],
  video: ["One finished video", "A set of short videos for social media"],
  photo: ["Product photos", "Photos of an event", "Photos of the place and the team"],
  writing: ["Text for a website", "A set of articles", "Product descriptions"],
  marketing: ["Search engine improvements for the website", "Paid ads set up and managed"],
  social: ["Posts designed and published each week", "Posts designed only"],
};
/** Used without the AI. The periods are plain choices, not estimates of the work. */
const COMMON: Partial<Record<Kind, string[]>> = {
  deadline: ["Within 2 weeks", "Within 1 month", "Within 3 months"],
  definitionOfDone: ["Every agreed item works and the client has approved it", "It is live and has worked for one week", "The final files are delivered after one round of changes"],
  hosting: ["The client has a domain name and hosting", "A domain name and hosting are needed", "The client has a domain name but needs hosting"],
  pages: ["Home, About and Contact", "Home, About, Services, Gallery and Contact"],
  products: ["Up to 20 products", "20 to 100 products", "More than 100 products"],
  payments: ["Online payment and home delivery", "Cash on delivery", "Online payment and pickup"],
  modules: ["Billing and stock", "Customers and orders", "Billing, stock, orders and reports"],
  users: ["Only the owner, on one computer", "2 to 5 staff, on computers and phones", "More than 5 staff in more than one place"],
  platforms: ["Android only", "iPhone only", "Android and iPhone"],
  accounts: ["Users sign in with a phone number or email", "No sign-in is needed"],
  systems: ["Excel or Google Sheets", "WhatsApp", "Email and a website form"],
  volume: ["Up to 50 a day", "50 to 500 a day", "More than 500 a day"],
  screens: ["Up to 5 screens", "6 to 15 screens", "More than 15 screens"],
  handoff: ["An editable design file", "A clickable prototype", "Design files with notes for a developer"],
  usage: ["Online only, as PNG and SVG files", "Print and online, with PDF, PNG and SVG files"],
  revisions: ["2 options and 2 rounds of changes", "3 options and 3 rounds of changes", "1 option and 1 round of changes"],
  length: ["Under 1 minute", "1 to 3 minutes", "5 to 10 minutes"],
  footage: ["Under 1 hour, sent by a shared folder", "1 to 5 hours, sent by a shared folder", "The footage has not been filmed yet"],
  shots: ["Up to 20 edited photos", "20 to 50 edited photos", "More than 50 edited photos"],
  location: ["At the client’s place", "In a studio", "Outdoors"],
  wordcount: ["Up to 500 words", "500 to 1,000 words", "Several pieces of 1,000 words each"],
  audience: ["Customers who are new to the business", "Existing customers", "Other businesses"],
  goal: ["More calls and enquiries", "More online sales", "More visits to the shop"],
  adspend: ["The client pays the ad platform directly", "Ad spend is included in the budget", "No paid ads for now"],
  posting: ["Instagram, 3 posts a week", "Instagram and Facebook, 3 posts a week", "Instagram, 1 post a day"],
  approvals: ["The client approves every post", "The client approves a monthly plan", "The freelancer posts without approval"],
  style: ["Plain, with lots of white space", "Bright, with large pictures", "Dark, with large text"],
};

/** Our usual times, such as "Within 3 months", would argue with a client who already gave a date. */
export const gaveTime = (p: Point, now: Date) => p.kind === "deadline" && (!!p.about || !!p.other || (p.evidence !== null && parseDeadline(p.evidence.text, now) !== null));

/** The last day the client's own words allow, or null when they do not give one clear day. */
function lastDay(message: string, asked: string, now: Date): Date | null {
  const at = asked ? message.indexOf(asked) : -1;
  const back = at < 0 ? null : countsBack(message, at, at + asked.length, now);
  if (back?.date) return back.date;
  const d = parseDeadline(message, now);
  return d?.date && !d.past && !d.other && !coversPart(message, d.start, "") ? d.date : null;
}

/** Fixed options that we wrote. They fit the type of project, not this client. */
export function commonChoices(kind: Kind, template: Template): Choice[] {
  const { content } = TEMPLATES[template];
  const list = kind === "contentOwner" ? [`The client provides the ${content}`, `The freelancer provides the ${content}`, "Both share it, with a list agreed first"]
    : kind === "deliverable" ? DELIVERABLES[template] : COMMON[kind];
  return (list ?? []).map((text) => ({ text, because: null }));
}

const WORK_DAYS = { day: 1, week: 5, month: 21 };
const LONGEST = 18 * WORK_DAYS.month;
/** Reads "4 to 6 weeks: billing only" as working days. A date, or a period that is not at the start, does not count. */
export function periodOf(text: string): { low: number; high: number; words: string; covers: string } | null {
  const m = /^(?:about |within |in )?((\d+)(?:\s*(?:to|-|–)\s*(\d+))?\s*(day|week|month)s?)\b(.*)$/is.exec(text.trim());
  if (!m) return null;
  const each = WORK_DAYS[m[4]!.toLowerCase() as keyof typeof WORK_DAYS];
  const low = Number(m[2]) * each;
  const high = m[3] ? Number(m[3]) * each : low;
  return low > 0 && high >= low && high <= LONGEST ? { low, high, words: m[1]!, covers: m[5]!.replace(/^\W+/, "") } : null;
}

const SMALL = new Set("no not any the and for with without need needs want wants don't dont doesn't does will won't have include use add put make required necessary from that this website site app logo page pages system software design".split(" "));
const keyWords = (s: string) => (s.toLowerCase().replaceAll("’", "'").match(/[\p{L}\p{N}']{3,}/gu) ?? []).filter((w) => !SMALL.has(w)).map((w) => w.replace(/s$/, ""));

/** Only these are explained by the client's words. "Ten staff, because customers complain" would be a false reason. */
const EXPLAINED: Kind[] = ["deliverable", "modules"];

/** Nobody can guarantee these, so they must not become the test of whether the work is finished. */
const OUTSIDE_CONTROL = /\b(?:rank(?:s|ed|ing)?|(?:first|top) page|(?:appears?|shows?(?: up)?|listed|visible|found) (?:in|on|at) (?:the )?(?:top|google|local|maps?|search)|search results?|(?:new|more|extra) (?:customers?|patients?|clients?|sales|orders|bookings?|leads?|visitors?|followers?|enquiries))\b/i;
/** Makes sense only beside the other options, but a picked option stands alone in the brief. */
const LEANS_ON_OTHERS = /\b(?:(?:all|everything)(?: of the)? above|same as|as above|option [abc]|the (?:first|second|previous) option)\b/i;
/** "Two examples sent" says the client did something they did not do. */
const ABOUT_EXAMPLES = /\b(?:examples?|share|send|sent)\b/i;

interface Raw { text: string; quote: string }
/** Code decides which AI options may be shown. An option must settle the question under the same rules as any other answer. */
export function checkChoices(kind: Kind, raw: Raw[], message: string, refused: string[], now: Date, asked = ""): Choice[] {
  const blocked = new Set(refused.flatMap(keyWords));
  const blank = { id: kind, kind, status: "missing", reading: "", evidence: null, added: null, why: "", approvable: false } satisfies Point;
  const last = kind === "deadline" ? lastDay(message, asked, now) : null;
  const out: Choice[] = [];
  for (const { text: given, quote } of raw) {
    const text = given.replace(/\s+/g, " ").trim().replace(/\.$/, "").replace(/^yes\s*[:,]\s*(.)/i, (_, c: string) => c.toUpperCase()).replace(/^(client|freelancer)\b/i, (w) => `The ${w.toLowerCase()}`);
    if (text.length < 2 || text.length > 140 || out.some((o) => o.text.toLowerCase() === text.toLowerCase())) continue;
    const period = kind === "deadline" ? periodOf(text) : null;
    // "2 weeks before the wedding" is a date to finish, not how long the work takes.
    if (kind === "deadline" && (!period || /^(?:before|after|prior|earlier|ahead)\b/i.test(period.covers))) continue;
    if (period && last && now.getTime() + (period.low / 5) * 7 * 86_400_000 > last.getTime() + 86_400_000) continue; // it would finish too late
    if (/\b(?:i|we|you|my|our|your|us)\b/i.test(text)) continue; // it would not be clear who "you" is in the brief
    if (/(?!\p{Script=Latin})\p{L}/u.test(text)) continue; // these checks only understand English
    if (LEANS_ON_OTHERS.test(text) || (kind === "definitionOfDone" && OUTSIDE_CONTROL.test(text)) || ((kind === "style" || kind === "vague") && ABOUT_EXAMPLES.test(text))) continue;
    if (parseMoney(text)) continue; // the AI does not know anyone's prices
    if (isNonAnswer(text, kind) || mentionsUnknown(text) || keyWords(text).some((w) => blocked.has(w))) continue;
    if (addByHand(blank, text, now).status !== "confirmed") continue;
    const found = EXPLAINED.includes(kind) && quote.trim() ? locate(message, quote) : null;
    // Words that the question already repeats, or that another option used, explain nothing.
    const reason = found && found.match !== "near" && !asked.includes(found.text) && !out.some((o) => o.because === found.text) ? found.text : null;
    out.push({ text, because: reason });
  }
  return out.slice(0, MAX_CHOICES);
}

/** Day rate times working days, for one person working full time. The rate is the freelancer's own. */
export function pricedChoices(times: Choice[], rate: string): Choice[] {
  const money = parseMoney(rate, true);
  if (!money) return [];
  return times.flatMap(({ text }) => {
    const p = periodOf(text);
    if (!p) return [];
    const total = formatMoney({ low: money.low * p.low, high: money.high * p.high, currency: money.currency ?? "₹" });
    return [{ text: `${total} for ${p.words}${p.covers ? `: ${p.covers}` : ""}`, because: null }];
  });
}

/** The client picked one of our options. It is recorded that way, never as the client's own words. */
export const pick = (point: Point, text: string, now: Date, reply?: string): Point =>
  ({ ...addByHand(point, text, now), picked: true, why: reply ? `The client replied “${reply.trim()}”, which is this option.` : "Approve this only if the client chose it." });

/** Reads a reply such as "b", "2b" or "option B" as one of the options that were sent. */
export function letterChoice(reply: string, sent: string[] | undefined): string | null {
  const m = /^\W*(?:\d{1,2}\W*)?(?:option\s+)?([a-c])(?:\W+(?:please|pls|thanks|thank you|ok(?:ay)?|works|(?:is|looks) (?:fine|good|ok(?:ay)?)))*\W*$/i.exec(reply);
  return (m && sent?.["abc".indexOf(m[1]!.toLowerCase())]) || null;
}
