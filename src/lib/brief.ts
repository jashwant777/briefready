import { gate, isField, readiness, statusesOf, WEIGHTS } from "./score";
import { EXTRAS, TEMPLATES } from "./templates";
import type { Kind, Point, Status, Template } from "./types";

export const NAMES: Record<Kind, string> = {
  deliverable: "Deliverable", deadline: "Deadline", budget: "Budget", definitionOfDone: "Definition of done", contentOwner: "Content owner",
  pages: "Pages", hosting: "Domain and hosting",
  products: "Products", payments: "Payment and delivery", usage: "Use and files", revisions: "Options and changes", length: "Video length", footage: "Footage",
  posting: "Platforms and posts", approvals: "Post approval", feature: "Feature", constraint: "Constraint", style: "Style", exclusion: "Not wanted", vague: "Vague word",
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
};

export interface Question { point: Point; /** Other points that the same answer settles. */ also: Point[]; ask: string; risk: string; weight: number }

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
      const quotes = [point, ...also].flatMap((p) => (p.evidence?.source === "message" ? [`“${p.evidence.text}”`] : []));
      const words = quotes.length ? `You wrote ${quotes.join(" and ")}. ` : "";
      const ask = point.kind === "contentOwner" ? `Who will provide the ${TEMPLATES[template].content}?` : ASK[point.kind];
      return { point, also, ask: words + ask, risk: (point.kind === "contentOwner" && template !== "website" && template !== "store" ? "Work stops while everyone waits for content." : RISK[point.kind]) ?? "The builder has to guess what was meant.", weight: isField(point.kind) ? WEIGHTS[point.kind] : 0 };
    })
    .sort((a, b) => Number(a.point.status === "dontknow") - Number(b.point.status === "dontknow") || b.weight - a.weight);
}

export const toAsk = (points: Point[], template?: Template) => decisionDebt(points, template).filter((q) => q.point.status !== "dontknow");

/** One line for the brief. Quotation marks appear only around the client's own words. */
export function lineFor(p: Point): string {
  if (p.status === "missing") return "To be confirmed";
  const reading = p.reading && p.reading !== p.evidence?.text ? p.reading : "";
  if (p.status === "dontknow") return "To be confirmed (client does not know yet)";
  const body = p.added ? `${p.added} (added by us)` : p.evidence ? `“${p.evidence.text}”${reading ? ` (our reading: ${reading})` : ""}` : reading;
  return p.status === "unclear" ? `To be confirmed: ${body}` : body;
}

export function briefText(title: string, points: Point[]): string {
  const s = statusesOf(points);
  const section = (heading: string, kinds: Kind[]) => {
    const rows = points.filter((p) => kinds.includes(p.kind));
    return rows.length ? [`\n${heading}`, ...rows.map((p) => `- ${isField(p.kind) || EXTRAS.includes(p.kind) ? `${NAMES[p.kind]}: ` : ""}${lineFor(p)}`)] : [];
  };
  return [
    title.trim() || "Project brief",
    `Brief Readiness: ${readiness(s)}% (${GATE_NAMES[gate(s)]})`,
    ...section("Key decisions", ["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner"]),
    ...section("Project details", EXTRAS),
    ...section("Features", ["feature"]),
    ...section("Constraints and style", ["constraint", "style", "vague"]),
    ...section("Not wanted", ["exclusion"]),
    "\nWords in “quotation marks” are copied from the client. Anything marked “To be confirmed” has not been agreed.",
  ].join("\n");
}

export const checklist = (points: Point[]) => {
  const items = points.filter((p) => p.kind !== "vague" && p.kind !== "exclusion" && p.kind !== "style");
  return {
    agreed: items.filter((p) => p.status === "confirmed" || p.status === "flexible"),
    open: items.filter((p) => p.status !== "confirmed" && p.status !== "flexible"),
  };
};

/** Key questions change the score. A client is more likely to answer a short list, so they can be sent first. */
export function questionsText(points: Point[], which: "all" | "key" | "rest" = "all", template?: Template): string {
  const asks = toAsk(points, template).filter((q) => which === "all" || (q.weight > 0) === (which === "key"));
  const opening = which === "rest" ? "A few smaller points, when you have a moment." : "Before we start, could you help with these points?";
  return [`${opening} “I don’t know” is a fine answer.`, ...asks.map((q, i) => `${i + 1}. ${q.ask}`)].join("\n");
}
