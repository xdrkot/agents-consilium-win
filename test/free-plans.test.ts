// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { limitUsedUp } from "../src/agents/model-error.js";
import { BUILTIN_DIR, loadPanel } from "../src/config/load.js";
import { fallbackModerator } from "../src/config/schema.js";

// The web sources are typed by web/tsconfig.json, so the tests load them by address.
const web = <T>(file: string) => import(/* @vite-ignore */ `../web/src/${file}`) as Promise<T>;
type Moderator = { provider: string; model?: string; fallback?: string };
const { limitsOf } = await web<{ limitsOf(usage: unknown): { provider: string; percent: number | null; window: string; details: string }[] }>("limitRows.ts");
const { setLang } = await web<{ setLang(lang: string): void }>("i18n/index.tsx");
const { moderatorWith } = await web<{ moderatorWith(m: Moderator, provider: string, model?: string): Moderator }>("panels.ts");

const at = "2026-12-29T12:00:00Z";

describe("a plan's limit", () => {
  const limit = (message: string) => limitUsedUp({ kind: "rate_limit", message });

  it("is told from a short pause: only the pause is worth a retry", () => {
    for (const m of ["You've hit your usage limit. Try again in 29 days.", "weekly limit reached", "Individual quota reached", "5-hour limit reached"]) expect(limit(m), m).toBe(true);
    for (const m of ["429 Too Many Requests", "rate limited, try again in 20s", "quota exceeded: requests per minute", "overloaded"]) expect(limit(m), m).toBe(false);
    expect(limitUsedUp({ kind: "auth", message: "usage limit" })).toBe(false);
  });

  it("shows for the optional agents only once there is something to show", () => {
    setLang("en");
    const usage = { month: "2026-12", providers: [], rateLimits: [{ provider: "gpt", at, plan: "free", month: { percent: 12, resetsAt: "2027-01-28T12:00:00Z" } }] };
    expect(limitsOf(null).map((l) => l.provider)).toEqual(["claude"]);
    const rows = limitsOf(usage);
    expect(rows.map((l) => l.provider)).toEqual(["claude", "gpt"]);
    expect(rows[1]).toMatchObject({ percent: 12, window: "30 days" });
    expect(rows[1]!.details).toMatch(/free plan · 30-day limit: 12%/);
  });
});

describe("the mixed panel", () => {
  it("asks each free plan for one seat and one critique round, and leaves the report to Claude", async () => {
    const { panel } = await loadPanel("mixed", { builtin: BUILTIN_DIR, user: "/nonexistent" });
    expect(panel.participants.map((p) => p.provider).sort()).toEqual(["claude", "gemini", "gpt"]);
    expect(panel.moderator.provider).toBe("claude");
    expect(panel.rounds.critique).toBe(1);
  });
});

describe("the moderator's stand-in", () => {
  it("is another model, or another provider with its own default model", () => {
    expect(fallbackModerator({ provider: "claude", fallback: "haiku" })).toEqual({ provider: "claude", model: "haiku" });
    expect(fallbackModerator({ provider: "claude", model: "opus", fallback: "gpt" })).toEqual({ provider: "gpt" });
    expect(fallbackModerator({ provider: "claude" })).toBeNull();
  });

  it("stays usable when the person changes the moderator", () => {
    expect(moderatorWith({ provider: "claude", model: "opus", fallback: "sonnet" }, "claude", "sonnet")).toEqual({ provider: "claude", model: "sonnet", fallback: "opus" });
    // "sonnet" means nothing to GPT.
    expect(moderatorWith({ provider: "claude", fallback: "sonnet" }, "gpt")).toEqual({ provider: "gpt", fallback: "claude" });
    expect(moderatorWith({ provider: "claude", fallback: "gpt" }, "gpt")).toEqual({ provider: "gpt", fallback: "claude" });
  });
});
