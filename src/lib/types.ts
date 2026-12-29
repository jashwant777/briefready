export const FIELDS = ["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner"] as const;
export type FieldKey = (typeof FIELDS)[number];
export type ExtraKey = "pages" | "hosting" | "products" | "payments" | "usage" | "revisions" | "length" | "footage" | "posting" | "approvals";
export type Kind = FieldKey | ExtraKey | "feature" | "constraint" | "style" | "exclusion" | "vague";

/** "flexible" and "dontknow" are deliberate answers, so they are never the same as "missing". */
export type Status = "confirmed" | "unclear" | "missing" | "flexible" | "dontknow";
export type MatchType = "exact" | "normalised" | "near";
export type Template = "website" | "store" | "logo" | "video" | "social" | "general";

/** `text` is always sliced out of the source by code. It never comes from the AI's reply. */
export interface Evidence {
  source: "message" | "reply";
  start: number;
  end: number;
  text: string;
  match: MatchType;
  /** Full approved reply, kept so the words can always be checked in context. */
  reply?: string;
}

export interface Point {
  id: string;
  kind: Kind;
  status: Status;
  /** The AI's or the rules' interpretation. Shown as "Our reading", never in quotation marks. */
  reading: string;
  evidence: Evidence | null;
  /** Typed by the person using the app. Shown as "Added by you", never as the client's words. */
  added: string | null;
  /** Why the rules chose this label. */
  why: string;
  /** Unclear only because a person has not checked it. Vague or hedged words need a real answer instead. */
  approvable: boolean;
}

/** What the AI, or the rules-only fallback, is allowed to propose. */
export interface Proposal {
  kind: Exclude<Kind, "vague" | "exclusion">;
  proposedLabel: "confirmed" | "unclear";
  quote: string;
  reading: string;
}

export interface Decoded {
  mode: "ai" | "rules" | "example";
  notice: string | null;
  template: Template;
  points: Point[];
  rejected: number;
}
