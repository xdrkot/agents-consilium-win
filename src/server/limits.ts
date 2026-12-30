import { readAgyLimits } from "../usage/agyLimits.js";
import { readCodexLimits } from "../usage/codexLimits.js";
import type { SessionManager } from "./sessions.js";
import { latestRateLimits, type ProviderRateLimits } from "./usage.js";

const KEEP_MS = 60_000;

/**
 * The reader of the plans' limits. Claude Code reports them while it works, so its newest session
 * knows best; Codex and Antigravity are asked directly, which costs nothing but takes seconds, so
 * their answer is kept for a minute. `fresh` skips that (a session's start and end).
 */
export function limitsReader(opts: { sessions: () => SessionManager; live?: boolean }): (fresh?: boolean) => Promise<ProviderRateLimits[]> {
  const kept = new Map<() => Promise<ProviderRateLimits | null>, { at: number; value: Promise<ProviderRateLimits | null> }>();
  const ask = (read: () => Promise<ProviderRateLimits | null>) => {
    const hit = kept.get(read);
    if (hit && Date.now() - hit.at <= KEEP_MS) return hit.value;
    const value = read().catch(() => null);
    kept.set(read, { at: Date.now(), value });
    return value;
  };
  return async (fresh = false) => {
    if (fresh) kept.clear();
    const [reported, ...live] = await Promise.all([
      opts.sessions().recentResults(5).then(latestRateLimits),
      ...(opts.live ? [ask(readAgyLimits), ask(readCodexLimits)] : []),
    ]);
    const known = live.filter((l) => l !== null);
    return [...reported.filter((r) => !known.some((l) => l.provider === r.provider)), ...known];
  };
}
