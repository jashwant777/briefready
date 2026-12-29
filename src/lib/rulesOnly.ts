import type { Proposal } from "./types";

const THING = /\b(?:(?:(?:web\s?-?)?site|web\s?-?page|landing page|online (?:store|shop)|(?:mobile |android |ios )?app|logo|poster|banner|brochure|dashboard|video|blog)s?)\b(?:\s+for\s+(?:my|our|the|a|an)\s+[\p{L}\p{M}]+)?/iu;

/** Used when the AI is unavailable. It only points at likely words, so its proposals are never Confirmed. */
export function rulesOnlyProposals(message: string): Proposal[] {
  const m = THING.exec(message);
  return m ? [{ kind: "deliverable", proposedLabel: "unclear", quote: m[0], reading: "" }] : [];
}
