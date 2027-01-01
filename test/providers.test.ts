import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAUDE_ISOLATION_ENV, CLAUDE_SESSION_META, PARTICIPANT_TOOLS, claude } from "../src/agents/providers.js";
import { currentModeId } from "../src/agents/acp-agent.js";

afterEach(() => vi.unstubAllEnvs());

type Options = Omit<typeof CLAUDE_SESSION_META.claudeCode.options, never> & { model?: string; agents?: { researcher: { tools: string[] } } };
const options = (...args: Parameters<typeof claude.acpSessionMetaFor>) => (claude.acpSessionMetaFor(...args) as { claudeCode: { options: Options } }).claudeCode.options;

describe("the ACP adapter", () => {
  it("runs on this same Node, without npx or a shell", async () => {
    vi.stubEnv("CLAUDE_CODE_EXECUTABLE", "/opt/claude");
    const launch = await claude.resolveAcp();
    expect(launch.command).toBe(process.execPath);
    expect(launch.args).toHaveLength(1);
    expect(existsSync(launch.args[0]!)).toBe(true);
    expect(launch.env).toMatchObject(CLAUDE_ISOLATION_ENV);
  });

  it("reads the current mode from modes or the mode config option", () => {
    expect(currentModeId({ modes: { currentModeId: "read-only" } })).toBe("read-only");
    expect(currentModeId({ configOptions: [{ id: "mode", currentValue: "agent" }] })).toBe("agent");
    expect(currentModeId({})).toBeUndefined();
  });
});

describe("Claude isolation", () => {
  it("turns off settings, auto memory and claude.ai connectors", () => {
    const o = options();
    expect(o.settingSources).toEqual([]);
    expect(o.settings.autoMemoryEnabled).toBe(false);
    expect(o.strictMcpConfig).toBe(true);
    expect(CLAUDE_ISOLATION_ENV).toEqual({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", ENABLE_CLAUDEAI_MCP_SERVERS: "false" });
  });

  it("offers only reading, searching and the web, on every system's shell", () => {
    const o = options("opus");
    expect(o.model).toBe("opus");
    expect(o.tools).toEqual(PARTICIPANT_TOOLS);
    expect(PARTICIPANT_TOOLS).toEqual(["Read", "Grep", "Glob", "WebSearch", "WebFetch"]);
    expect(o.disallowedTools).toEqual(expect.arrayContaining(["Bash", "PowerShell", "Edit", "Write", "Task", "Agent"]));
    expect(o.settings.permissions.ask).toEqual(["Read", "Grep", "Glob"]);
  });

  it("lets only the research session spawn read-only researcher subagents", () => {
    const o = options("opus", { subagents: true });
    expect(o.tools).toContain("Agent");
    expect(o.disallowedTools).not.toContain("Agent");
    expect(o.disallowedTools).not.toContain("Task");
    expect(o.disallowedTools).toEqual(expect.arrayContaining(["Bash", "PowerShell", "Edit", "Write"]));
    expect(o.agents?.researcher.tools).toEqual(PARTICIPANT_TOOLS);
    expect(o.settingSources).toEqual([]);
  });
});
