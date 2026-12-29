import { FIELDS, type FieldKey, type Point, type Status } from "./types";

/** Starting weights from the plan. They still need checking in interviews. */
export const WEIGHTS: Record<FieldKey, number> = {
  deliverable: 25, deadline: 20, budget: 20, definitionOfDone: 20, contentOwner: 15,
};
const SHARE: Record<Status, number> = { confirmed: 1, flexible: 1, dontknow: 0.5, unclear: 0.25, missing: 0 };

export type Statuses = Record<FieldKey, Status>;
export const isField = (kind: string): kind is FieldKey => (FIELDS as readonly string[]).includes(kind);

export function statusesOf(points: Point[]): Statuses {
  const out = Object.fromEntries(FIELDS.map((f) => [f, "missing"])) as Statuses;
  for (const p of points) if (isField(p.kind)) out[p.kind] = p.status;
  return out;
}

export const earned = (field: FieldKey, status: Status) => WEIGHTS[field] * SHARE[status];
export const readiness = (s: Statuses) => FIELDS.reduce((sum, f) => sum + earned(f, s[f]), 0);

export type Gate = "ready" | "advice" | "blocked";

export function gate(s: Statuses): Gate {
  const settled = (f: FieldKey) => s[f] === "confirmed" || ((f === "deadline" || f === "budget") && s[f] === "flexible");
  const answered = (f: FieldKey) => settled(f) || s[f] === "dontknow";
  if (s.deliverable !== "confirmed" || !FIELDS.every(answered)) return "blocked";
  // The settled decisions already guarantee at least 82.5%, so the 80% check is only a safety net.
  return settled("deadline") && settled("budget") && readiness(s) >= 80 ? "ready" : "advice";
}

export const blockers = (s: Statuses) =>
  FIELDS.filter((f) => s[f] === "missing" || s[f] === "unclear" || (f === "deliverable" && s[f] !== "confirmed"));
