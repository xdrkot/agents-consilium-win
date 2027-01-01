import { describe, expect, it } from "vitest";
import type { RunResult } from "../src/process/runner.js";
import { googleLogin } from "../src/agents/antigravity.js";
import { chatgptLogin } from "../src/agents/codex.js";
import { subscriptionLogin } from "../src/agents/providers.js";
import { checkAgents, setupCommands, type CliRunner } from "../src/setup/setup.js";

const status = (o: Record<string, unknown>) => JSON.stringify(o, null, 2);
const result = (o: Partial<RunResult>): RunResult => ({ ok: true, exitCode: 0, stdout: "", stderr: "", timedOut: false, notFound: false, durationMs: 1, ...o });
const claude = (version: Partial<RunResult>, auth: Partial<RunResult> = {}): CliRunner => async (_id, args) => result(args[0] === "auth" ? auth : version);

describe("the sign-in", () => {
  it("counts only when it is a Claude plan", () => {
    expect(subscriptionLogin(status({ loggedIn: true, authMethod: "claude.ai" }))).toEqual({ signedIn: true });
    expect(subscriptionLogin(status({ loggedIn: true, authMethod: "oauth_token" }))).toEqual({ signedIn: true });
    expect(subscriptionLogin(status({ loggedIn: false, authMethod: "none" }))).toEqual({ signedIn: false });
    for (const authMethod of ["api_key", "third_party", undefined]) expect(subscriptionLogin(status({ loggedIn: true, authMethod }))).toMatchObject({ signedIn: false, detail: expect.stringMatching(/not with a Claude subscription/) });
  });

  it("stays unknown when Claude Code answers something else", () => {
    expect(subscriptionLogin("segfault").signedIn).toBeNull();
    expect(subscriptionLogin("Not logged in").signedIn).toBe(false);
  });
});

describe("the free plans", () => {
  it("count as a ChatGPT sign-in, and an API key does not", () => {
    expect(chatgptLogin("Logged in using ChatGPT")).toEqual({ signedIn: true });
    expect(chatgptLogin("Not logged in")).toEqual({ signedIn: false });
    expect(chatgptLogin("Logged in using an API key - sk-***")).toMatchObject({ signedIn: false, detail: expect.stringMatching(/API key/) });
    expect(chatgptLogin("").signedIn).toBeNull();
  });

  it("count as a Google sign-in, told by the exit code", () => {
    expect(googleLogin(result({ exitCode: 0 }))).toEqual({ signedIn: true });
    expect(googleLogin(result({ exitCode: 1 }))).toEqual({ signedIn: false });
    // A version without the command must not look like a missing sign-in.
    expect(googleLogin(result({ exitCode: 1, stderr: "unknown command: login" })).signedIn).toBeNull();
    expect(googleLogin(result({ exitCode: undefined })).signedIn).toBeNull();
  });
});

describe("the state of Claude Code", () => {
  it("is ready once installed and signed in", async () => {
    const run = claude({ stdout: "2.1.357 (Claude Code)" }, { stdout: status({ loggedIn: true, authMethod: "claude.ai" }) });
    expect((await checkAgents({ login: false, run })).map((a) => a.provider)).toEqual(["claude", "gemini", "gpt"]);
    expect((await checkAgents({ login: false, run }))[0]).toMatchObject({ installed: true, version: "2.1.357", signedIn: null, ready: false });
    expect((await checkAgents({ login: true, run }))[0]).toMatchObject({ provider: "claude", signedIn: true, ready: true });
  });

  it("says what is missing", async () => {
    expect((await checkAgents({ login: true, run: claude({ ok: false, notFound: true, exitCode: undefined }) }))[0]).toMatchObject({ installed: false, ready: false, detail: "not found" });
    const old = (await checkAgents({ login: true, run: claude({ stdout: "2.0.1" }, { ok: false, exitCode: 1, stdout: status({ loggedIn: false }) }) }))[0];
    expect(old).toMatchObject({ installed: true, signedIn: false, ready: false, outdated: { version: "2.1.352" } });
  });

  it("gives the install command of the system it runs on", () => {
    expect(setupCommands("win32").claude.install).toMatch(/^irm .*install\.ps1/);
    for (const p of ["darwin", "linux"] as const) expect(setupCommands(p).claude.install).toMatch(/^curl .*install\.sh/);
    for (const c of Object.values(setupCommands("linux"))) expect(c.installNote).not.toMatch(/brew|winget/);
  });
});
