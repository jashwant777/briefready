import { gate, isField, readiness, statusesOf, WEIGHTS } from "./score";
import { EXTRAS, TEMPLATES } from "./templates";
import type { Kind, Point, Status, Template } from "./types";

export const NAMES: Record<Kind, string> = {
  deliverable: "Deliverable", deadline: "Deadline", budget: "Budget", definitionOfDone: "Definition of done", contentOwner: "Content owner",
  pages: "Pages", hosting: "Domain and hosting",
  products: "Products", payments: "Payment and delivery", usage: "Use and files", revisions: "Options and changes", length: "Video length", footage: "Footage",
  posting: "Platforms and posts", approvals: "Post approval",
  modules: "Jobs to handle", users: "Users and devices", platforms: "Phones", accounts: "Sign-in", systems: "Tools to connect", volume: "Amount of work",
  screens: "Screens", handoff: "Design files", shots: "Photos", location: "Place", wordcount: "Length", audience: "Readers", goal: "Goal", adspend: "Ad spend", feature: "Feature", constraint: "Constraint", style: "Style", exclusion: "Not wanted", vague: "Vague word",
};
export const STATUS_NAMES: Record<Status, string> = {
  confirmed: "Confirmed", unclear: "Unclear", missing: "Missing", flexible: "Flexible", dontknow: "I don’t know",
};
export const GATE_NAMES = { ready: "Ready to quote", advice: "Advice requested", blocked: "Not ready" } as const;

const ASK: Record<Kind, string> = {
  deliverable: "What exactly should be delivered at the end?",
  deadline: "What date do you need this by, or is it flexible?",
  budget: "What amount or range can you spend, or are you open to quotes?",
  definitionOfDone: "How will you decide that the work is finished?",
  contentOwner: "Who will provide the text, photos and logo?",
  pages: "Which pages do you need?",
  hosting: "Do you already have a domain name and hosting?",
  products: "About how many products will you sell?",
  payments: "How will buyers pay, and how will orders reach them?",
  usage: "Where will this be used, such as online, print or signs, and which file types do you need?",
  revisions: "How many options do you want to see, and how many rounds of changes?",
  length: "How long should the finished video be?",
  footage: "How much raw footage is there, and how will you send it?",
  posting: "Which platforms, and how many posts each week or month?",
  approvals: "Who approves posts before they go out?",
  modules: "Which jobs should the software handle first, such as billing, stock, orders or staff?",
  users: "Who will use it, about how many people, and on which devices?",
  platforms: "Should it work on Android, iPhone or both?",
  accounts: "Do people need to sign in?",
  systems: "Which tools or files do you use today that this must connect to?",
  volume: "About how many messages, records or tasks are there each day?",
  screens: "Which screens need a design, or about how many?",
  handoff: "Which files do you need at the end?",
  shots: "What should be photographed, and about how many finished photos do you need?",
  location: "Where will the photos be taken?",
  wordcount: "How many pieces do you need, and about how long is each one?",
  audience: "Who will read this?",
  goal: "What result matters most, such as calls, sales or visits?",
  adspend: "Who pays the ad platform, and is that separate from this budget?",
  feature: "Can you say exactly how this should work, and whether you need it now?",
  constraint: "Can you explain this requirement in more detail?",
  style: "Can you share one or two examples of what you mean by this?",
  vague: "Can you share one or two examples of what you mean by this?",
  exclusion: "Can you confirm that you do not need this?",
};
const RISK: Partial<Record<Kind, string>> = {
  deliverable: "The wrong thing is built.",
  deadline: "Work is planned for a date the client never agreed.",
  budget: "The quote is far from what the client can pay.",
  definitionOfDone: "Neither side can say when the work is finished.",
  contentOwner: "Pages are built but cannot launch.",
  pages: "Pages are left out of the quote.",
  hosting: "The site is finished with nowhere to put it.",
  products: "The quote covers far too few or too many products.",
  payments: "The store opens but cannot take or deliver orders.",
  usage: "The files do not work where the client needs them.",
  revisions: "The client expects more changes than the quote covers.",
  length: "The video has to be cut again.",
  footage: "Sorting the footage takes longer than the quote allows.",
  posting: "The quote covers fewer posts than the client expects.",
  approvals: "Posts go out that nobody agreed, or wait with no answer.",
  modules: "Time goes into parts the business does not need yet.",
  users: "The software does not fit the people or devices that use it.",
  platforms: "Half the users cannot install it.",
  accounts: "Sign-in has to be added after the app is built.",
  systems: "The work cannot connect to what the client already uses.",
  volume: "It works in a test but not on a normal day.",
  screens: "Screens are left out of the quote.",
  handoff: "The developer cannot use the files.",
  shots: "Photos the client expected are never taken.",
  location: "Travel or studio costs are left out of the quote.",
  wordcount: "The client expects more writing than the quote covers.",
  audience: "The writing suits the wrong readers.",
  goal: "The work improves a number the client does not care about.",
  adspend: "The client thinks ad costs are part of the fee.",
};

export interface Question { point: Point; /** Other points that the same answer settles. */ also: Point[]; ask: string; risk: string; weight: number }

export const questionFor = (kind: Kind, template: Template) => kind === "contentOwner" ? `Who will provide the ${TEMPLATES[template].content}?` : ASK[kind];

/** Decision Debt: every open decision, with the heaviest first. */
export function decisionDebt(points: Point[], template: Template = "website"): Question[] {
  const open = points.filter((p) => p.status === "unclear" || p.status === "missing" || p.status === "dontknow");
  // "Nice" and "modern" need the same examples, so they become one question.
  const looks = open.filter((p) => (p.kind === "style" || p.kind === "vague") && p.status === "unclear" && p.evidence?.source === "message")
    .sort((a, b) => a.evidence!.start - b.evidence!.start);
  return open
    .filter((p) => !looks.includes(p) || p === looks[0])
    .map((point) => {
      const also = point === looks[0] ? looks.slice(1) : [];
      const quotes = [point, ...also].flatMap((p) => (p.evidence?.source === "message" ? [`“${p.evidence.text}”`, ...(p.other ? [`“${p.other}”`] : [])] : []));
      const words = quotes.length ? `You wrote ${quotes.join(" and ")}${/[.?!]”$/.test(quotes.at(-1)!) ? "" : "."} ` : "";
      const ask = point.other ? "Which one is right?" : point.workedOut ? `We make that ${point.workedOut}. Is that the date you need it by?` : point.about === "event" ? "Is that the day of the event? What date do you need the work by?"
        : point.about === "part" ? "Is that date for only part of the work? What date do you need all of it by?" : questionFor(point.kind, template);
      return { point, also, ask: words + ask, risk: (point.kind === "contentOwner" && template !== "website" && template !== "store" ? "Work stops while everyone waits for content." : RISK[point.kind]) ?? "The builder has to guess what was meant.", weight: isField(point.kind) ? WEIGHTS[point.kind] : 0 };
    })
    .sort((a, b) => Number(a.point.status === "dontknow") - Number(b.point.status === "dontknow") || b.weight - a.weight);
}

/** Small talk: no work is described, so there is nothing to suggest answers for. A date alone is not a request. */
export const nothingAsked = (points: Point[]) => points.every((p) => p.status === "missing" || (p.kind === "deadline" && p.status === "unclear"));

export const toAsk = (points: Point[], template?: Template) => decisionDebt(points, template).filter((q) => q.point.status !== "dontknow");

const FILLER = new Set("a an the my our your their its it is are be on in for of to with and or this that new".split(" "));
const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}₹$]+/gu) ?? [];
/** "A website for a cafe" says nothing that “website for my new cafe” does not. */
const addsNothing = (reading: string, quote: string) => {
  const said = new Set(wordsOf(quote));
  return wordsOf(reading).every((w) => FILLER.has(w) || said.has(w));
};

/** One line for the brief. Quotation marks appear only around the client's own words. */
export function lineFor(p: Point): string {
  if (p.status === "missing") return "To be confirmed";
  if (p.status === "dontknow") return "To be confirmed (client does not know yet)";
  const quote = p.evidence?.text;
  // For something refused, a reading such as "a blog" would look like a request for one.
  const reading = p.reading && p.kind !== "exclusion" && !(quote && addsNothing(p.reading, quote)) ? p.reading : "";
  if (p.status === "unclear") {
    const parts = [p.added ? `we wrote: ${p.added}` : quote ? `client wrote “${quote}”${p.other ? ` and “${p.other}”` : ""}` : "", reading && `our reading: ${reading}`].filter(Boolean);
    return parts.length ? `To be confirmed (${parts.join("; ")})` : "To be confirmed";
  }
  return p.added ? `${p.added} (${p.picked ? "chosen from options we suggested" : "added by us"})` : quote ? `“${quote}”${reading ? ` (our reading: ${reading})` : ""}` : reading;
}

const settled = (p: Point) => p.status === "confirmed" || p.status === "flexible";

/** Agreed points come first and alone, so nothing open can be mistaken for something agreed. */
export function briefText(title: string, points: Point[]): string {
  const s = statusesOf(points);
  const section = (heading: string, rows: Point[], none?: string) =>
    rows.length || none ? [`\n${heading}`, ...(rows.length ? rows.map((p) => `- ${p.kind === "exclusion" && settled(p) ? "" : `${NAMES[p.kind]}: `}${lineFor(p)}`) : [none!])] : [];
  const refused = points.filter((p) => p.kind === "exclusion" && settled(p));
  return [
    title.trim() || "Project brief",
    `Brief Readiness: ${readiness(s)}% (${GATE_NAMES[gate(s)]})`,
    ...section("AGREED", points.filter((p) => settled(p) && p.kind !== "exclusion"), "- Nothing yet"),
    ...section("NOT INCLUDED", refused),
    ...section("TO BE CONFIRMED", points.filter((p) => !settled(p))),
    "\nWords in “quotation marks” are copied from the client. Anything marked “To be confirmed” has not been agreed.",
  ].join("\n");
}

const TERMS: Kind[] = ["deadline", "budget", "definitionOfDone", "contentOwner"];
/** Things to deliver can be ticked off. A deadline or a budget is a term, not a task. Every open point in the brief is open here too. */
export const checklist = (points: Point[]) => {
  const agreed = points.filter((p) => settled(p) && p.kind !== "exclusion");
  return {
    deliver: agreed.filter((p) => !TERMS.includes(p.kind)),
    terms: agreed.filter((p) => TERMS.includes(p.kind)),
    open: points.filter((p) => !settled(p)),
  };
};
/** Names an open point. A vague word or a refusal means nothing without the client's words. */
export const openName = (p: Point) => NAMES[p.kind] + ((p.kind === "vague" || p.kind === "exclusion") && p.evidence ? ` “${p.evidence.text}”` : "");
export function checklistText(title: string, points: Point[], ticked: string[]): string {
  const { deliver, terms, open } = checklist(points);
  const list = (heading: string, rows: string[]) => (rows.length ? [`\n${heading}`, ...rows] : []);
  return [`${title.trim() || "Project"}: checklist`,
    ...list("To deliver", deliver.map((p) => `[${ticked.includes(p.id) ? "x" : " "}] ${NAMES[p.kind]}: ${lineFor(p)}`)),
    ...list("Agreed terms", terms.map((p) => `- ${NAMES[p.kind]}: ${lineFor(p)}`)),
    ...list("To be confirmed first", open.map((p) => `- ${openName(p)}`))].join("\n");
}

const VERBS: Record<string, string> = { has: "have", is: "are", does: "do" };
/** The brief talks about the client. A copied question talks to them. */
export const toClient = (text: string) => [["client", "you", "your"], ["freelancer", "we", "our"]].reduce((t, [who, they, their]) =>
  t!.replace(new RegExp(`\\bthe ${who}['’]s\\b`, "gi"), their!)
    .replace(new RegExp(`\\bthe ${who} (has|is|does|provides|approves|pays|posts|sends|writes|chooses|needs|supplies|okays|signs|confirms|receives|checks|reviews|uses|completes|tests|opens)\\b`, "gi"), (_, v: string) => `${they} ${VERBS[v] ?? (v === "supplies" ? "supply" : v.slice(0, -1))}`), text)
  .replace(/^./, (c) => c.toUpperCase());

/**
 * A question keeps the number it was first sent with, so a late "3b" still means the same question.
 * "I don't know" questions come last and are numbered too: without a number, a later answer to one would join the answer before it.
 */
export function numbersFor(points: Point[], template: Template | undefined, sent: Record<string, number> = {}): Record<string, number> {
  let next = Math.max(0, ...Object.values(sent)) + 1;
  return Object.fromEntries(decisionDebt(points, template).map((q) => [q.point.id, sent[q.point.id] ?? next++]));
}

/** Key questions change the score. A client is more likely to answer a short list, so they can be sent first. */
export function questionsText(points: Point[], which: "all" | "key" | "rest" = "all", template?: Template, options: Record<string, string[]> = {}, numbers = numbersFor(points, template)): string {
  const asks = toAsk(points, template).filter((q) => which === "all" || (q.weight > 0) === (which === "key"));
  const opening = which === "rest" ? "A few smaller points, when you have a moment." : "Before we start, could you help with these points?";
  const some = asks.some((q) => options[q.point.id]?.length);
  return [`${opening} ${some ? "Reply with a letter or in your own words. " : ""}“I don’t know” is a fine answer.`,
    ...asks.flatMap((q) => [`${numbers[q.point.id]}. ${q.ask}`, ...(options[q.point.id] ?? []).map((o, n) => `   ${"abc"[n]}) ${toClient(o)}`)])].join("\n");
}
