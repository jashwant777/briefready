import { gate, isField, readiness, statusesOf, WEIGHTS } from "./score";
import type { Kind, Point, Status } from "./types";

export const NAMES: Record<Kind, string> = {
  deliverable: "Deliverable", deadline: "Deadline", budget: "Budget", definitionOfDone: "Definition of done", contentOwner: "Content owner",
  pages: "Pages", hosting: "Domain and hosting", feature: "Feature", constraint: "Constraint", style: "Style", exclusion: "Not wanted", vague: "Vague word",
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
};

export interface Question { point: Point; ask: string; risk: string; weight: number }

/** Decision Debt: every open decision, with the heaviest first. */
export function decisionDebt(points: Point[]): Question[] {
  return points
    .filter((p) => p.status === "unclear" || p.status === "missing" || p.status === "dontknow")
    .map((point) => {
      const words = point.evidence?.source === "message" ? `You wrote “${point.evidence.text}”. ` : "";
      return { point, ask: words + ASK[point.kind], risk: RISK[point.kind] ?? "The builder has to guess what was meant.", weight: isField(point.kind) ? WEIGHTS[point.kind] : 0 };
    })
    .sort((a, b) => Number(a.point.status === "dontknow") - Number(b.point.status === "dontknow") || b.weight - a.weight);
}

export const toAsk = (points: Point[]) => decisionDebt(points).filter((q) => q.point.status !== "dontknow");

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
    return rows.length ? [`\n${heading}`, ...rows.map((p) => `- ${isField(p.kind) || p.kind === "pages" || p.kind === "hosting" ? `${NAMES[p.kind]}: ` : ""}${lineFor(p)}`)] : [];
  };
  return [
    title.trim() || "Project brief",
    `Brief Readiness: ${readiness(s)}% (${GATE_NAMES[gate(s)]})`,
    ...section("Key decisions", ["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner"]),
    ...section("Website details", ["pages", "hosting"]),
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

export const questionsText = (points: Point[]) =>
  ["Before we start, could you help with these points? “I don’t know” is a fine answer.", ...toAsk(points).map((q, i) => `${i + 1}. ${q.ask}`)].join("\n");
