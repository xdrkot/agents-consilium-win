import { spawn } from "node:child_process";
import { codexExecutable, codexPlanEnv } from "../agents/codex.js";
import { environmentReady } from "../process/environment.js";
import type { ProviderRateLimits, RateLimitWindow } from "../server/usage.js";

interface CodexWindow {
  usedPercent?: number;
  windowDurationMins?: number | null;
  resetsAt?: number | null;
}

interface CodexSnapshot {
  planType?: string | null;
  primary?: CodexWindow | null;
  secondary?: CodexWindow | null;
}

/**
 * Reads the ChatGPT plan limits the way Codex's own `/status` does: it starts the user's
 * `codex app-server` and asks `account/rateLimits/read`. No model call is made, so nothing
 * is spent. Returns null when codex is missing, not logged in with ChatGPT, or silent.
 */
export async function readCodexLimits(timeoutMs = 15_000): Promise<ProviderRateLimits | null> {
  await environmentReady();
  const bin = await codexExecutable().catch(() => null);
  if (!bin) return null;
  return new Promise((resolve) => {
    let done = false;
    let buf = "";
    // npm installs Codex on Windows as a `.cmd`, which only a shell starts; the path is quoted and nothing else is passed.
    const shell = /\.(cmd|bat)$/i.test(bin);
    const child = spawn(shell ? `"${bin}"` : bin, ["app-server"], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true, shell, env: codexPlanEnv() as NodeJS.ProcessEnv });
    const finish = (v: ProviderRateLimits | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // Its stdin closing ends the server itself, also behind a wrapper script; the kill is for a stuck one.
      child.stdin.end();
      setTimeout(() => child.kill(), 2000).unref();
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const send = (msg: object) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    child.on("error", () => finish(null));
    child.on("exit", () => finish(null));
    child.stdin.on("error", () => finish(null));
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buf += chunk;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg: { id?: number; result?: unknown; error?: unknown };
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1) {
          if (msg.error) return finish(null);
          send({ method: "initialized" });
          send({ id: 2, method: "account/rateLimits/read" });
        } else if (msg.id === 2) {
          finish(msg.error ? null : codexLimitsFrom(msg.result));
        }
      }
    });
    send({
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "consilium", title: "Consilium", version: "0" }, capabilities: { experimentalApi: true, requestAttestation: false } },
    });
  });
}

/** Maps a `account/rateLimits/read` result to our windows; the free plan has only one, of 30 days. */
export function codexLimitsFrom(result: unknown, now = new Date()): ProviderRateLimits | null {
  const r = result as { rateLimits?: CodexSnapshot | null; rateLimitsByLimitId?: Record<string, CodexSnapshot | undefined> } | undefined;
  const snap = r?.rateLimitsByLimitId?.codex ?? r?.rateLimits;
  if (!snap) return null;
  const out: ProviderRateLimits = { provider: "gpt", at: now.toISOString(), ...(snap.planType ? { plan: snap.planType } : {}) };
  for (const w of [snap.primary, snap.secondary]) {
    if (!w || typeof w.usedPercent !== "number") continue;
    const win: RateLimitWindow = { percent: Math.round(w.usedPercent) };
    if (typeof w.resetsAt === "number") win.resetsAt = new Date(w.resetsAt * 1000).toISOString();
    const mins = w.windowDurationMins ?? 0;
    if (mins > 0 && mins <= 24 * 60) out.fiveHour ??= win;
    else if (mins > 14 * 24 * 60) out.month ??= win;
    else out.sevenDay ??= win;
  }
  return out.fiveHour || out.sevenDay || out.month ? out : null;
}
