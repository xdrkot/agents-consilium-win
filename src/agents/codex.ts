import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { runProcess } from "../process/runner.js";
import { findCommand } from "../process/which.js";
import { prepareCodexHome } from "./codex-home.js";
import { errorOf, without, type ProviderSpec, type SignIn } from "./provider-spec.js";

/** Settings that would move Codex from the ChatGPT plan to pay-per-token billing. */
const BILLED_ELSEWHERE = ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"];

/**
 * Codex settings for every GPT seat, as the config.toml of Consilium's own Codex home.
 * - No shell: Codex reads files by running commands, and on Windows its sandbox cannot keep
 *   those inside one folder. So the seat gets the text of the materials in its prompt instead,
 *   on every system. The read-only sandbox stays on for whatever else a new version may add.
 * - web_search "live": real web search (the default "cached" serves a pre-built index).
 * - No subagents, goals or images: on the free plan they would only spend the limit.
 * - project_doc_max_bytes 0: no AGENTS.md from the session folder up to its git root.
 */
export const CODEX_CONFIG = `# Written by Consilium: changes here are overwritten.
web_search = "live"
sandbox_mode = "read-only"
project_doc_max_bytes = 0

[skills]
include_instructions = false
bundled = { enabled = false }

[plugins._default]
enabled = false

[features]
shell_tool = false
unified_exec = false
view_image = false
image_generation = false
multi_agent = false
goals = false
apps = false
hooks = false
memories = false
`;

/** The ChatGPT desktop app brings its own Codex, in a folder named by its build. */
async function desktopAppCodex(env: NodeJS.ProcessEnv): Promise<string | null> {
  if (process.platform !== "win32" || !env.LOCALAPPDATA) return null;
  const bin = path.join(env.LOCALAPPDATA, "OpenAI", "Codex", "bin");
  const builds = await readdir(bin, { withFileTypes: true }).catch(() => []);
  const found: { file: string; at: number }[] = [];
  for (const b of builds) {
    const file = path.join(bin, b.name, "codex.exe");
    const s = b.isDirectory() ? await stat(file).catch(() => null) : null;
    if (s?.isFile()) found.push({ file, at: s.mtimeMs });
  }
  return found.sort((a, b) => b.at - a.at)[0]?.file ?? null;
}

/** The person's own Codex: the CLI, or the one inside the ChatGPT app. */
export async function codexExecutable(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const bin = env.CODEX_PATH || (await findCommand("codex", { env })) || (await desktopAppCodex(env));
  if (!bin) throw new Error("Codex not found: install the ChatGPT app or the Codex CLI and sign in with `codex login`");
  return bin;
}

/** What `codex login status` says: only a ChatGPT plan counts, never an API key. */
export function chatgptLogin(out: string): SignIn {
  if (/not logged in/i.test(out)) return { signedIn: false };
  if (/logged in using chatgpt/i.test(out)) return { signedIn: true };
  if (/logged in using/i.test(out)) return { signedIn: false, detail: "Codex is signed in with an API key, not with a ChatGPT plan" };
  return { signedIn: null, detail: "could not read the sign-in state" };
}

/** The environment of any Codex run: the ChatGPT plan pays, never an API key. */
export const codexPlanEnv = (extra: Record<string, string> = {}) => without(BILLED_ELSEWHERE, extra);

/** The adapter's entry file; it starts the Codex named in CODEX_PATH. */
function adapterEntry(): string {
  const pkg = createRequire(import.meta.url).resolve("@agentclientprotocol/codex-acp/package.json");
  return path.join(path.dirname(pkg), "dist", "index.js");
}

export const gpt: ProviderSpec = {
  id: "gpt",
  label: "GPT (Codex)",
  cli: { command: "codex", versionArgs: ["--version"] },
  login: { command: "codex login", statusArgs: ["login", "status"], read: (r) => chatgptLogin(`${r.stdout}\n${r.stderr}`) },
  acpRequiredMode: "read-only",
  materialsInPrompt: true,
  async run(args, opts) {
    const bin = await codexExecutable().catch(() => "codex");
    return runProcess(bin, args, { ...opts, env: codexPlanEnv() });
  },
  async resolveAcp() {
    return {
      command: process.execPath,
      args: [adapterEntry()],
      env: {
        ...Object.fromEntries(BILLED_ELSEWHERE.map((k) => [k, undefined])),
        CODEX_PATH: await codexExecutable(),
        CODEX_HOME: await prepareCodexHome(CODEX_CONFIG),
        INITIAL_AGENT_MODE: "read-only",
        // Never pop up a ChatGPT sign-in page from a background run.
        NO_BROWSER: "1",
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
      },
    };
  },
  async headless(prompt, { cwd, timeoutMs, model }) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "consilium-codex-"));
    const out = path.join(dir, "last.txt");
    try {
      const env = codexPlanEnv({ CODEX_HOME: await prepareCodexHome(CODEX_CONFIG) });
      const args = ["exec", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only", "-o", out, ...(model ? ["-m", model] : []), "-"];
      const run = await runProcess(await codexExecutable(), args, { cwd, timeoutMs, env, input: prompt });
      const text = await readFile(out, "utf8").catch(() => "");
      const ok = run.ok && text.trim().length > 0;
      return { ok, text, error: ok ? undefined : (errorOf(run, null) ?? "no answer"), run };
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
    }
  },
};
