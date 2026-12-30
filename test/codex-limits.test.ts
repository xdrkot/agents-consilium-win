import { describe, expect, it } from "vitest";
import { codexLimitsFrom } from "../src/usage/codexLimits.js";

describe("codexLimitsFrom", () => {
  const now = new Date("2026-12-07T12:00:00Z");

  it("maps the primary and weekly windows", () => {
    const r = codexLimitsFrom(
      {
        rateLimits: {
          primary: { usedPercent: 37.4, windowDurationMins: 300, resetsAt: 1_796_000_000 },
          secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: null },
        },
      },
      now,
    );
    expect(r).toEqual({
      provider: "gpt",
      at: now.toISOString(),
      fiveHour: { percent: 37, resetsAt: new Date(1_796_000_000_000).toISOString() },
      sevenDay: { percent: 12 },
    });
  });

  it("reads the free plan, whose only window is 30 days", () => {
    // The answer of codex 0.169 on a free account (2026-12-29).
    const free = { planType: "free", primary: { usedPercent: 3, windowDurationMins: 43200, resetsAt: 1801143779 }, secondary: null };
    expect(codexLimitsFrom({ rateLimits: free, rateLimitsByLimitId: { codex: free } }, now)).toEqual({ provider: "gpt", at: now.toISOString(), plan: "free", month: { percent: 3, resetsAt: new Date(1801143779000).toISOString() } });
  });

  it("prefers the codex bucket and ignores empty answers", () => {
    expect(codexLimitsFrom({ rateLimitsByLimitId: { codex: { primary: { usedPercent: 5, windowDurationMins: 300 } } } }, now)?.fiveHour).toEqual({ percent: 5 });
    expect(codexLimitsFrom({ rateLimits: { primary: null, secondary: null } }, now)).toBeNull();
    expect(codexLimitsFrom(undefined, now)).toBeNull();
  });
});
