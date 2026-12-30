import { link, lstat, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CODEX_CONFIG, codexExecutable, gpt } from "../src/agents/codex.js";
import { prepareCodexHome } from "../src/agents/codex-home.js";

let root: string;
let user: string;
let own: string;
let env: NodeJS.ProcessEnv;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "consilium-codex-home-"));
  user = path.join(root, ".codex");
  own = path.join(root, "config", "codex-home");
  env = { CONSILIUM_CONFIG_DIR: path.join(root, "config") };
  await mkdir(user, { recursive: true });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

const signIn = (tokens: string) => writeFile(path.join(user, "auth.json"), tokens);
const login = (dir: string) => readFile(path.join(dir, "auth.json"), "utf8");
/** Windows without Developer Mode. */
const refused = async () => {
  throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
};

describe("Consilium's own Codex home", () => {
  it("shares the sign-in, and none of the person's instructions, tools or default model", async () => {
    await signIn("tokens");
    await writeFile(path.join(user, "AGENTS.md"), "personal rules\n");
    await writeFile(path.join(user, "config.toml"), 'model = "one-this-plan-lacks"\n');
    expect(await prepareCodexHome("web_search = \"live\"\n", env, root)).toBe(own);
    expect(await login(own)).toBe("tokens");
    await expect(lstat(path.join(own, "AGENTS.md"))).rejects.toThrow();
    expect(await readFile(path.join(own, "config.toml"), "utf8")).toBe("web_search = \"live\"\n");
  });

  it("keeps one login, not a copy: a renewed token is seen on both sides", async () => {
    for (const linkFile of [undefined, refused]) {
      await signIn("old");
      await prepareCodexHome("", env, root, linkFile);
      await writeFile(path.join(own, "auth.json"), "renewed by the seat");
      expect(await login(user)).toBe("renewed by the seat");
      await writeFile(path.join(user, "auth.json"), "renewed by the person");
      expect(await login(own)).toBe("renewed by the person");
      await rm(own, { recursive: true });
    }
  });

  it("repairs a link that Codex replaced with a file, and never loses the newest tokens", async () => {
    const at = (file: string, seconds: number) => utimes(file, new Date(seconds * 1000), new Date(seconds * 1000));
    await mkdir(own, { recursive: true });
    await signIn("older");
    await at(path.join(user, "auth.json"), 1000);
    await writeFile(path.join(own, "auth.json"), "newer");
    await prepareCodexHome("", env, root, refused);
    expect(await login(user)).toBe("newer");

    // The other way round: the person signed in again.
    await rm(path.join(own, "auth.json"));
    await writeFile(path.join(own, "auth.json"), "stale");
    await at(path.join(own, "auth.json"), 500);
    await prepareCodexHome("", env, root, refused);
    expect([await login(user), await login(own)]).toEqual(["newer", "newer"]);
  });

  it("stands several seats starting at once", async () => {
    await signIn("tokens");
    await Promise.all(Array.from({ length: 6 }, () => prepareCodexHome("x = 1\n", env, root)));
    expect(await login(own)).toBe("tokens");
  });

  it("says what to do without a sign-in", async () => {
    await expect(prepareCodexHome("", env, root)).rejects.toThrow(/codex login/);
    // Its own folder given as the person's one would link the login to itself.
    await expect(prepareCodexHome("", { ...env, CODEX_HOME: own }, root)).rejects.toThrow(/Consilium's own/);
  });

  it("does not take a hard link to the login for a replaced file", async () => {
    await signIn("tokens");
    await mkdir(own, { recursive: true });
    await link(path.join(user, "auth.json"), path.join(own, "auth.json"));
    const before = (await lstat(path.join(own, "auth.json"))).ino;
    await prepareCodexHome("", env, root);
    expect((await lstat(path.join(own, "auth.json"))).ino).toBe(before);
  });
});

describe("a GPT seat", () => {
  it("has no shell, no subagents and nothing of the person's setup", () => {
    for (const off of ["shell_tool", "unified_exec", "multi_agent", "apps", "hooks", "memories", "view_image"]) expect(CODEX_CONFIG).toContain(`${off} = false`);
    expect(CODEX_CONFIG).toContain('sandbox_mode = "read-only"');
    expect(gpt.acpRequiredMode).toBe("read-only");
  });

  it("runs the installed Codex on the ChatGPT plan, never on an API key", async () => {
    await signIn("tokens");
    vi.stubEnv("CODEX_HOME", user);
    vi.stubEnv("CONSILIUM_CONFIG_DIR", path.join(root, "config"));
    vi.stubEnv("CODEX_PATH", "/opt/codex");
    const { env: e } = await gpt.resolveAcp();
    expect(e).toMatchObject({ CODEX_PATH: "/opt/codex", CODEX_HOME: own, INITIAL_AGENT_MODE: "read-only", NO_BROWSER: "1" });
    for (const k of ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"]) expect(k in e! && e![k] === undefined, k).toBe(true);
  });

  it.runIf(process.platform === "win32")("finds the newest Codex of the ChatGPT app when there is no CLI", async () => {
    const bin = path.join(root, "OpenAI", "Codex", "bin");
    for (const [build, seconds] of [["aaa", 2000], ["bbb", 1000]] as const) {
      await mkdir(path.join(bin, build), { recursive: true });
      await writeFile(path.join(bin, build, "codex.exe"), "");
      await utimes(path.join(bin, build, "codex.exe"), new Date(seconds * 1000), new Date(seconds * 1000));
    }
    expect(await codexExecutable({ LOCALAPPDATA: root, PATH: root })).toBe(path.join(bin, "aaa", "codex.exe"));
  });
});
