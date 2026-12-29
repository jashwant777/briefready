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
  if (!String(url).includes("adaptionlabs.ai")) return real(url, init);
  if (JSON.parse(init.body).messages[1].content.includes("BREAK")) return new Response("down", { status: 401 });
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ points: CAFE }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
};
