import { expect, it } from "vitest";
import { buildPoints } from "@/lib/label";
import type { Proposal } from "@/lib/types";

const NOW = new Date("2026-12-29T10:00:00+05:30");
const propose = (kind: Proposal["kind"], quote: string, proposedLabel: Proposal["proposedLabel"] = "confirmed"): Proposal => ({ kind, quote, proposedLabel, reading: "" });
const shown = (message: string, proposals: Proposal[]) =>
  buildPoints(message, proposals, "general", NOW).points.filter((p) => p.evidence).map((p) => `${p.kind} ${p.status}: ${p.evidence!.text}`);

it("keeps a tentative second deliverable as an unclear point", () => {
  expect(shown("Logo for my tuition centre. Maybe a poster too.", [propose("deliverable", "Logo for my tuition centre"), propose("deliverable", "Maybe a poster too", "unclear")]))
    .toEqual(["deliverable confirmed: Logo for my tuition centre", "feature unclear: Maybe a poster too"]);
});
it("keeps a second deliverable the client does not want as an exclusion", () => {
  expect(shown("I need a website. I don't need a logo.", [propose("deliverable", "website"), propose("deliverable", "logo")]))
    .toEqual(["deliverable confirmed: website", "exclusion confirmed: logo"]);
});
it("keeps split content duties", () => {
  expect(shown("I will send photos. You write the text.", [propose("contentOwner", "I will send photos"), propose("contentOwner", "You write the text")]))
    .toEqual(["contentOwner confirmed: I will send photos", "constraint confirmed: You write the text"]);
});
it("does not repeat words that are already shown", () => {
  expect(shown("Website with a booking form", [propose("deliverable", "Website with a booking form"), propose("deliverable", "Website"), propose("feature", "booking form")]))
    .toEqual(["deliverable confirmed: Website with a booking form", "feature confirmed: booking form"]);
});
