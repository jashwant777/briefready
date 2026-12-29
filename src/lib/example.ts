import type { Choice, Proposal } from "./types";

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

/** Options for the demo, written by us in the shape the AI returns. */
export const BAKERY_OPTIONS: Record<string, Choice[]> = {
  deadline: [
    { text: "3 to 4 weeks: menu, ordering and payment", because: null },
    { text: "2 weeks: menu and ordering by message", because: null },
    { text: "5 to 6 weeks: ordering, payment and delivery tracking", because: null }],
  definitionOfDone: [
    { text: "A customer can place and pay for a test order on a phone", because: null },
    { text: "The site is live and has taken 5 real orders", because: null }],
  pages: [
    { text: "Home, Menu, Order and Contact", because: null },
    { text: "Home, Menu, Order, Gallery, About and Contact", because: null }],
};
