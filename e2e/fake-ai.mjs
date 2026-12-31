// Stands in for the AI service during browser tests. Everything after it is the real server code.
const real = globalThis.fetch;
const CAFE = [
  { kind: "deliverable", proposedLabel: "confirmed", quote: "website for my new cafe", reading: "A website for a cafe" },
  { kind: "feature", proposedLabel: "confirmed", quote: "have our menu on it", reading: "Shows the menu" },
  { kind: "feature", proposedLabel: "confirmed", quote: "no blog", reading: "A blog" },
  { kind: "feature", proposedLabel: "confirmed", quote: "table booking", reading: "Invented by the AI" },
  { kind: "style", proposedLabel: "unclear", quote: "modern", reading: "Modern look" },
  { kind: "deadline", proposedLabel: "unclear", quote: "this week", reading: "Within the week" },
];
globalThis.fetch = async (url, init) => {
  // The second reader misses the deliverable, so the two readings differ.
  if (String(url).includes("api.groq.com")) {
    const points = CAFE.filter((p) => p.kind !== "deliverable").map((p) => ({ about: "other", ...p }));
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (!String(url).includes("adaptionlabs.ai")) return real(url, init);
  if (JSON.parse(init.body).messages[1].content.includes("BREAK")) return new Response("down", { status: 401 });
  const { messages } = JSON.parse(init.body);
  if (messages[0].content.startsWith("You help a freelancer")) {
    const asked = messages[1].content;
    if (asked.includes("NOOPTIONS")) return new Response("down", { status: 401 });
    const number = (name) => Number(new RegExp(`^(\\d+)\\. ${name}:`, "m").exec(asked)?.[1] ?? 0);
    const chosen = /Deliverable: A billing and stock system/.test(asked);
    const o = (text, quote = "") => ({ text, quote });
    const questions = [
      { number: number("Deliverable"), options: [o("A billing and stock system", "losing money somewhere"), o("A customer complaint tracker", "words the client never wrote"), o("Something modern"), o("A ₹50,000 package")] },
      { number: number("Deadline"), options: chosen ? [o("4 to 6 weeks: billing and stock", "losing money somewhere"), o("3 weeks: billing only")] : [o("8 to 10 weeks: the whole shop"), o("20 January 2030")] },
      { number: number("Definition of done"), options: [o("One full day of real bills matches the cash count")] },
    ].filter((q) => q.number);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ questions }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (messages[1].content.includes("are you free this week")) {
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: [] }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (messages[1].content.includes("naming ceremony")) {
    const points = [{ kind: "deliverable", quote: "invitation cards", about: "other" }, { kind: "deadline", quote: "10 days before", about: "whole_job" }, { kind: "budget", quote: "I can spend 4k", about: "other" }];
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: points.map((p) => ({ proposedLabel: "confirmed", reading: "", ...p })) }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (messages[1].content.includes("software solution")) {
    const points = [{ kind: "deliverable", proposedLabel: "unclear", quote: "Can you develop a software solution for my business?", reading: "Software for the business" }];
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: points.map((p) => ({ about: "other", ...p })) }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: CAFE.map((p) => ({ about: "other", ...p })) }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
};
