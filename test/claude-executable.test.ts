import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claude, claudeExecutable, removedVariables, subscriptionEnv } from "../src/agents/providers.js";
import { findCommand } from "../src/process/which.js";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "consilium-claude-bin-"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const put = async (...parts: string[]) => {
  const file = path.join(dir, ...parts);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "");
  await chmod(file, 0o755);
  return file;
};

describe("looking a command up", () => {
  it("takes the first folder of PATH that has it", async () => {
    const name = process.platform === "win32" ? "tool.exe" : "tool";
    const first = await put("a", name);
    await put("b", name);
    const env = { PATH: [path.join(dir, "none"), path.join(dir, "a"), path.join(dir, "b")].join(path.delimiter), PATHEXT: ".EXE;.CMD" };
    expect(await findCommand("tool", { env, home: dir })).toBe(first);
    expect(await findCommand("other", { env, home: dir })).toBeNull();
  });

  it("knows the Windows extensions, their order and the odd spelling of Path", async () => {
    const exe = await put("bin", "tool.exe");
    await put("bin", "tool.cmd");
    // A script for another shell: not something Windows can start.
    await put("bin", "plain");
    const env = { Path: path.join(dir, "bin"), PATHEXT: ".COM;.EXE;.BAT;.CMD" };
    expect(await findCommand("tool", { env, platform: "win32", home: dir })).toBe(exe);
    expect(await findCommand("plain", { env, platform: "win32", home: dir })).toBeNull();
  });

  it("passes over a copy that npm brought with a package", async () => {
    const name = process.platform === "win32" ? "tool.exe" : "tool";
    const bundled = await put("node_modules", ".bin", name);
    const own = await put("own", name);
    const env = { PATH: [path.dirname(bundled), path.dirname(own)].join(path.delimiter), PATHEXT: ".EXE" };
    expect(await findCommand("tool", { env, home: dir })).toBe(own);
  });

  it("finds a fresh install that this process's PATH does not have yet", async () => {
    const file = await put(".local", "bin", process.platform === "win32" ? "tool.exe" : "tool");
    expect(await findCommand("tool", { env: { PATH: "" }, home: dir })).toBe(file);
  });
});

describe("the Claude Code that answers", () => {
  it("is the installed one, and never a copy that came with a package", async () => {
    vi.stubEnv("CLAUDE_CODE_EXECUTABLE", undefined);
    const bin = await put(process.platform === "win32" ? "claude.exe" : "claude");
    vi.stubEnv("PATH", dir);
    expect(await claudeExecutable()).toBe(bin);
    expect((await claude.resolveAcp()).env?.CLAUDE_CODE_EXECUTABLE).toBe(bin);
  });

  it("is the one the person named in the environment", async () => {
    vi.stubEnv("CLAUDE_CODE_EXECUTABLE", "/opt/claude");
    expect(await claudeExecutable()).toBe("/opt/claude");
  });
});

describe("the subscription", () => {
  const billed = { ANTHROPIC_API_KEY: "k", ANTHROPIC_AUTH_TOKEN: "t", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_USE_FOUNDRY: "1" };

  it("is what every run uses: nothing that bills elsewhere reaches Claude Code", () => {
    const env = subscriptionEnv({ X: "1" }, { ...billed, HOME: "/h", CLAUDE_CODE_OAUTH_TOKEN: "plan" });
    expect(env).toEqual({ HOME: "/h", X: "1", CLAUDE_CODE_OAUTH_TOKEN: "plan" });
  });

  it("is taken out of the adapter's environment as well", async () => {
    vi.stubEnv("CLAUDE_CODE_EXECUTABLE", "/opt/claude");
    const { env } = await claude.resolveAcp();
    for (const k of Object.keys(billed)) expect(k in env! && env![k] === undefined, k).toBe(true);
  });

  it("does not make the agents a part of the Claude Code session that started Consilium", () => {
    const session = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", CLAUDE_CODE_SESSION_ID: "s", CLAUDE_CODE_OAUTH_TOKEN: "plan", CLAUDE_CONFIG_DIR: "/c" };
    expect(removedVariables(session)).toEqual(expect.arrayContaining(["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID"]));
    expect(subscriptionEnv({}, session)).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "plan", CLAUDE_CONFIG_DIR: "/c" });
    // Set by the person outside any session: theirs to decide.
    expect(removedVariables({ CLAUDE_CODE_MAX_OUTPUT_TOKENS: "1" })).not.toContain("CLAUDE_CODE_MAX_OUTPUT_TOKENS");
  });
});
