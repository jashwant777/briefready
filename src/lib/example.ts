import type { Proposal } from "./types";

export const BAKERY_MESSAGE = "Need a premium website for my bakery quickly with online ordering. Should be cheap.";

/** A saved reading for the demo, written by us. It goes through the same validator and rules as a live one. */
export const BAKERY_PROPOSALS: Proposal[] = [
  { kind: "deliverable", proposedLabel: "confirmed", quote: "website for my bakery", reading: "A website for a bakery" },
  { kind: "deadline", proposedLabel: "unclear", quote: "quickly", reading: "Wanted soon" },
  { kind: "budget", proposedLabel: "unclear", quote: "cheap", reading: "A low price" },
  { kind: "feature", proposedLabel: "confirmed", quote: "online ordering", reading: "Customers can order online" },
  { kind: "style", proposedLabel: "unclear", quote: "premium", reading: "High-quality look" },
];

export const BAKERY_REPLIES = {
  deadline: "In 3 weeks", budget: "₹10–25k", definitionOfDone: "I don't know", contentOwner: "I'll provide it",
} as const;
