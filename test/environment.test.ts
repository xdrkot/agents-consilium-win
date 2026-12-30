import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgent } from "../src/agents/factory.js";
import { PROVIDERS } from "../src/agents/providers.js";
import { environmentReady, holdUntilLoaded } from "../src/process/environment.js";
import { runProcess } from "../src/process/runner.js";
// @ts-expect-error -- a plain script without types
import { loginShellPath } from "../desktop/login-shell.mjs";

let dir: string;
const PATH = process.env.PATH;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "consilium-env-"));
});
afterEach(() => {
  process.env.PATH = PATH;
  holdUntilLoaded(Promise.resolve());
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const WINDOWS = process.platform === "win32";

/** A program made of a shell script, or of a batch file on Windows. */
function script(name: string, body: string, batch = ""): string {
  const file = path.join(dir, WINDOWS ? `${name}.cmd` : name);
  writeFileSync(file, WINDOWS ? `@echo off\r\n${batch}\r\n` : `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
}

/** The PATH arrives later, as from a slow login shell; `state` tells whether the work under test got ahead of it. */
function slowPath() {
  const state = { loaded: false };
  let load!: () => void;
  holdUntilLoaded(
    new Promise<void>((r) => (load = r)).then(() => {
      process.env.PATH = `${dir}${path.delimiter}${PATH}`;
      state.loaded = true;
    }),
  );
  return { state, load };
}

const pause = () => new Promise((r) => setTimeout(r, 60));

describe("what starts before the login shell has answered", () => {
  it("runs a CLI only once PATH is there, and finds it", async () => {
    script("late-cli", "echo hello", "echo hello");
    const { state, load } = slowPath();
    let done = false;
    const run = runProcess("late-cli", []).then((r) => ((done = true), r));
    await pause();
    expect(done).toBe(false);
    load();
    expect((await run).stdout.trim()).toBe("hello");
    expect(state.loaded).toBe(true);
  });

  it("resolves an agent's launch only then", async () => {
    const { state, load } = slowPath();
    const seen: boolean[] = [];
    vi.spyOn(PROVIDERS.claude, "resolveAcp").mockImplementation(async () => (seen.push(state.loaded), { command: "claude", args: [] }));
    const agent = createAgent({ name: "a", provider: "claude", transport: "acp", workdir: dir });
    await pause();
    expect(seen).toEqual([]);
    load();
    await agent;
    expect(seen).toEqual([true]);
  });

  it("goes on when loading fails", async () => {
    holdUntilLoaded(Promise.reject(new Error("no shell")));
    await expect(environmentReady()).resolves.toBeUndefined();
  });
});

describe.skipIf(WINDOWS)("the login shell's PATH", () => {
  it("is taken past anything the profile prints", async () => {
    const shell = script("shell", `echo welcome; PATH="/from/profile:$PATH"; eval "$2"; echo bye`);
    expect((await loginShellPath({ shell })).split(":")[0]).toBe("/from/profile");
  });

  it("falls back to the usual folders when the shell fails or is missing", async () => {
    for (const shell of [script("broken", "exit 3"), path.join(dir, "missing")]) {
      expect((await loginShellPath({ shell, platform: "darwin" })).split(":")).toEqual(expect.arrayContaining(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]));
    }
  });

  it("stops waiting for a shell that hangs, even one that left a program behind", async () => {
    const shell = script("hangs", "trap '' TERM; sleep 3 & wait; sleep 3");
    const started = Date.now();
    const found = await loginShellPath({ shell, timeoutMs: 200 });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(found).toContain("/usr/bin");
  });
});

it("Windows keeps the PATH the program was given: there is no login shell to ask", async () => {
  expect(await loginShellPath({ shell: path.join(dir, "missing"), platform: "win32" })).toBe(process.env.PATH);
});
