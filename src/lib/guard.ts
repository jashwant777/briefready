// Kept in memory, so the limit is per server instance. Enough to slow casual abuse, not a determined attacker.
const PER_MINUTE = 10;
const recent = new Map<string, number[]>();
export function limited(who: string, now: number): boolean {
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(who) ?? []).filter((t) => now - t < 60_000);
  const over = times.length >= PER_MINUTE;
  if (!over) times.push(now);
  recent.set(who, times);
  return over;
}
export const senderOf = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

/** Stops other websites from spending our AI credits through a visitor's browser. */
export function fromElsewhere(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try { return new URL(origin).host !== host; } catch { return true; }
}
