export const FIELDS = ["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner"] as const;
export type FieldKey = (typeof FIELDS)[number];
export type ExtraKey = "pages" | "hosting" | "products" | "payments" | "usage" | "revisions" | "length" | "footage" | "posting" | "approvals"
  | "modules" | "users" | "platforms" | "accounts" | "systems" | "volume" | "screens" | "handoff" | "shots" | "location" | "wordcount" | "audience" | "goal" | "adspend";
export type Kind = FieldKey | ExtraKey | "feature" | "constraint" | "style" | "exclusion" | "vague";

/** "flexible" and "dontknow" are deliberate answers, so they are never the same as "missing". */
export type Status = "confirmed" | "unclear" | "missing" | "flexible" | "dontknow";
export type MatchType = "exact" | "normalised" | "near";
export type Template = "website" | "store" | "software" | "app" | "automation" | "uiux" | "logo" | "video" | "photo" | "writing" | "marketing" | "social" | "general";

/** A suggested answer. `because` is cut from the client's message by code, or null. */
export interface Choice { text: string; because: string | null }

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
  /** `added` is one of our suggested options, and the client chose it. */
  picked?: boolean;
  /** A date that seems to be for an event, or for part of the work. It changes the question. */
  about?: "event" | "part";
  /** A second statement in the client's message that disagrees with this one, in their own words. */
  other?: string;
  /** A date worked out by code from the client's words, such as "3 weeks before" the wedding. A person still has to agree. */
  workedOut?: string;
  /** Why the rules chose this label. */
  why: string;
  /** Unclear only because a person has not checked it. Vague or hedged words need a real answer instead. */
  approvable: boolean;
}

/** What the AI says a date or an owner statement is about. The rules check it. */
export type About = "whole_job" | "part" | "event" | "supplier" | "other";

/** What the AI, or the rules-only fallback, is allowed to propose. */
export interface Proposal {
  kind: Exclude<Kind, "vague" | "exclusion">;
  proposedLabel: "confirmed" | "unclear";
  quote: string;
  reading: string;
  /** Missing in the saved example and in rules-only mode. Then the rules decide alone. */
  about?: About;
}

export interface Decoded {
  mode: "ai" | "rules" | "example";
  notice: string | null;
  template: Template;
  points: Point[];
  rejected: number;
}
