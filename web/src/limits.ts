import type { Usage } from "./types.js";

/** Deep Research asks for a confirmation when the limit it draws on is spent past this share. */
export const RESEARCH_LIMIT_WARN = 50;

export interface HotLimit {
  provider: string;
  percent: number;
  resetsAt?: string;
}

/** Providers of the researching seats whose limit is spent past RESEARCH_LIMIT_WARN: the 5-hour one, or on a free plan the only one it has. */
export function hotLimits(usage: Usage | null, providers: string[]): HotLimit[] {
  const out: HotLimit[] = [];
  for (const p of new Set(providers)) {
    const l = usage?.rateLimits.find((r) => r.provider === p);
    const w = l?.fiveHour ?? (p === "claude" ? undefined : (l?.sevenDay ?? l?.month));
    if (w && w.percent > RESEARCH_LIMIT_WARN) out.push({ provider: p, percent: w.percent, resetsAt: w.resetsAt });
  }
  return out;
}
