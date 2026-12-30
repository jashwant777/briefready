import { NAMES, STATUS_NAMES } from "./brief";
import { TEMPLATES } from "./templates";
import type { Choice, Decoded } from "./types";

/** Where the browser keeps the draft. */
export const DRAFT_KEY = "briefready-draft-v1";

export interface Draft extends Decoded {
  message: string; title: string; ticked: string[];
  /** Wording changed by hand, with the generated text it was based on. */
  edited?: { base: string; text: string };
  /** Suggested answers. `basis` is what they were made for, so a new deliverable gets new ones. */
  options?: { basis: string; failed: boolean; choices: Record<string, Choice[]> };
  /** The options as last copied, by question, so a reply of "b" means what the client saw. */
  sent?: Record<string, string[]>;
  /** The number each question was first copied with, by question. */
  asked?: Record<string, number>;
  /** Options taken out by hand, as "question id|text". */
  removed?: string[];
  /** The freelancer's own day rate, used only to work out budget options. */
  rate?: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isEvidence = (e: unknown) => e === null || (isObject(e) && typeof e.text === "string" && typeof e.start === "number" && typeof e.end === "number");
const isPoint = (p: unknown) => isObject(p) && typeof p.id === "string" && Object.hasOwn(NAMES, String(p.kind)) && Object.hasOwn(STATUS_NAMES, String(p.status))
  && typeof p.reading === "string" && typeof p.why === "string" && (p.added === null || typeof p.added === "string") && isEvidence(p.evidence)
  && [p.other, p.workedOut].every((v) => v === undefined || typeof v === "string");

const isTexts = (v: unknown) => Array.isArray(v) && v.every((t) => typeof t === "string");
const isChoices = (v: unknown) => Array.isArray(v) && v.every((c) => isObject(c) && typeof c.text === "string" && (c.because === null || typeof c.because === "string"));
/** Options can always be made again, so damaged ones are dropped without losing the brief. */
function withGoodOptions(d: Record<string, unknown>) {
  const { options: o, sent, asked, removed, rate, ...rest } = d;
  return { ...rest,
    ...(isObject(o) && typeof o.basis === "string" && typeof o.failed === "boolean" && isObject(o.choices) && Object.values(o.choices).every(isChoices) && { options: o }),
    ...(isObject(sent) && Object.values(sent).every(isTexts) && { sent }),
    ...(isObject(asked) && Object.values(asked).every((n) => Number.isInteger(n)) && { asked }),
    ...(isTexts(removed) && { removed }), ...(typeof rate === "string" && { rate }) };
}

/** Reads what the browser saved. A damaged brief is dropped, but the client's message is kept whenever it can be read. */
export function readDraft(raw: string | null): { text: string; draft: Draft | null } | null {
  let saved: unknown;
  try { saved = JSON.parse(raw ?? "null"); } catch { return null; }
  if (!isObject(saved) || typeof saved.text !== "string") return null;
  const d = saved.draft;
  const good = isObject(d) && typeof d.message === "string" && typeof d.title === "string" && typeof d.rejected === "number"
    && (d.notice === null || typeof d.notice === "string") && Object.hasOwn(TEMPLATES, String(d.template))
    && Array.isArray(d.ticked) && Array.isArray(d.points) && d.points.every(isPoint)
    && (d.edited === undefined || (isObject(d.edited) && typeof d.edited.base === "string" && typeof d.edited.text === "string"));
  return { text: saved.text, draft: good ? (withGoodOptions(d) as unknown as Draft) : null };
}
