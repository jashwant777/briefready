import { NAMES, STATUS_NAMES } from "./brief";
import { TEMPLATES } from "./templates";
import type { Decoded } from "./types";

export interface Draft extends Decoded {
  message: string; title: string; ticked: string[];
  /** Wording changed by hand, with the generated text it was based on. */
  edited?: { base: string; text: string };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isEvidence = (e: unknown) => e === null || (isObject(e) && typeof e.text === "string" && typeof e.start === "number" && typeof e.end === "number");
const isPoint = (p: unknown) => isObject(p) && typeof p.id === "string" && Object.hasOwn(NAMES, String(p.kind)) && Object.hasOwn(STATUS_NAMES, String(p.status))
  && typeof p.reading === "string" && typeof p.why === "string" && (p.added === null || typeof p.added === "string") && isEvidence(p.evidence);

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
  return { text: saved.text, draft: good ? (d as unknown as Draft) : null };
}
