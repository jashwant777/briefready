import type { ExtraKey, Kind, Point, Template } from "./types";

interface ProjectType { name: string; extras: ExtraKey[]; /** What "content" means for this type. */ content: string }

/** Each type adds at most two questions. They carry no weight, so the score rules are the same for every type. */
export const TEMPLATES: Record<Template, ProjectType> = {
  website: { name: "Website", extras: ["pages", "hosting"], content: "text, photos and logo" },
  store: { name: "Online store", extras: ["products", "payments"], content: "product photos, descriptions and prices" },
  logo: { name: "Logo or graphic design", extras: ["usage", "revisions"], content: "business name, tagline and any text" },
  video: { name: "Video editing", extras: ["length", "footage"], content: "footage, music and on-screen text" },
  social: { name: "Social media", extras: ["posting", "approvals"], content: "photos, captions and offers" },
  general: { name: "Something else", extras: [], content: "text, photos and other material" },
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as [Template, ...Template[]];
export const EXTRAS: Kind[] = TEMPLATE_KEYS.flatMap((t) => TEMPLATES[t].extras);

export const missing = (kind: Kind): Point => ({
  id: kind, kind, status: "missing", reading: "", evidence: null, added: null, why: "Not mentioned in the message.", approvable: false,
});

/** Swaps the unanswered questions of one type for another. Anything already stated or answered stays. */
export function switchTemplate(points: Point[], template: Template): Point[] {
  const kept = points.filter((p) => !(EXTRAS.includes(p.kind) && p.status === "missing"));
  return [...kept, ...TEMPLATES[template].extras.filter((k) => !kept.some((p) => p.kind === k)).map(missing)];
}
