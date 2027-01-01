import os from "node:os";
import path from "node:path";
import { updateJsonFile } from "../storage/json-file.js";
import { runProcess, type RunResult } from "../process/runner.js";
import { findCommand } from "../process/which.js";
import { errorOf, parseJson, without, type ProviderSpec, type SignIn } from "./provider-spec.js";

/** Settings that would move Antigravity from the Google account's plan to a billed API. */
const BILLED_ELSEWHERE = ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GEMINI_BASE_URL", "GOOGLE_GENAI_USE_VERTEXAI"];

/**
 * Antigravity's own CLI. The Antigravity app does not bring it, but shares its Google sign-in.
 * Google's terms allow other programs to drive it over ACP and headless; using the account's
 * tokens without it is not allowed, so Consilium never touches them.
 */
export async function agyExecutable(): Promise<string> {
  const bin = process.env.AGY_PATH || (await findCommand("agy"));
  if (!bin) throw new Error("Antigravity CLI (agy) not found: install it and sign in with `agy login`");
  return bin;
}

/**
 * What a Gemini seat may never do. Antigravity writes files in its working folder without asking
 * when the person's own settings allow it, so asking is not enough: these are refused outright.
 */
export const AGY_PERMISSIONS = { allow: [], ask: [], deny: ["command(*)", "write_file(*)", "execute_url(*)", "mcp(*)"] };

/**
 * A separate Antigravity folder for consilium runs, with these permissions only. The person's own
 * one (~/.gemini) holds their rules, skills, permissions and history, which the other seats lack.
 * The Google sign-in is in the system's keyring, so both folders share it.
 */
export async function prepareAgyHome(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): Promise<string> {
  const dir = path.join(env.CONSILIUM_CONFIG_DIR ?? path.join(home, ".config", "consilium"), "antigravity-home");
  // agy keeps settings of its own in the same file.
  await updateJsonFile(path.join(dir, "antigravity-cli", "settings.json"), (data) => ({ data: { ...data, permissions: AGY_PERMISSIONS }, result: undefined }));
  return dir;
}

/** `agy login --status` exits with 0 when signed in and 1 when not. */
export function googleLogin(r: Pick<RunResult, "exitCode" | "stdout" | "stderr">): SignIn {
  if (r.exitCode === 0) return { signedIn: true };
  if (r.exitCode === 1 && !/unknown|unrecognized|not defined|usage:/i.test(`${r.stdout}\n${r.stderr}`)) return { signedIn: false };
  return { signedIn: null, detail: "could not read the sign-in state" };
}

/** What `agy -p --input-format stream-json` prints last: `{"event":"result", ...}` with the answer. */
export function agyAnswer(stdout: string): Record<string, unknown> | null {
  for (const line of stdout.trim().split("\n").reverse()) {
    const json = line.trim().startsWith("{") ? parseJson(line) : null;
    const result = (json?.result ?? json) as Record<string, unknown> | null;
    if (result && typeof result === "object" && typeof result.status === "string") return result;
  }
  return null;
}

export const gemini: ProviderSpec = {
  id: "gemini",
  label: "Gemini (Antigravity)",
  cli: {
    command: "agy",
    versionArgs: ["--version"],
    // 1.5.22 added `agy usage`, which Consilium reads for the Gemini limits.
    min: { version: "1.5.22", why: "older versions cannot report the Gemini limits" },
  },
  // "accept-edits" and "auto" approve things by themselves.
  acpRequiredMode: "default",
  login: { command: "agy login", statusArgs: ["login", "--status"], read: googleLogin },
  async run(args, opts) {
    const bin = await agyExecutable().catch(() => "agy");
    return runProcess(bin, args, { ...opts, env: without(BILLED_ELSEWHERE, { AGY_CLI_DISABLE_AUTO_UPDATE: "1" }) });
  },
  async resolveAcp() {
    const args = ["acp", "--gemini-dir", await prepareAgyHome(), "--include-default-customizations=false"];
    return { command: await agyExecutable(), args, env: Object.fromEntries(BILLED_ELSEWHERE.map((k) => [k, undefined])) };
  },
  async headless(prompt, { cwd, timeoutMs, model }) {
    // The prompt goes through stdin, which agy takes only as stream-json: Windows allows 32K characters on a command line.
    const input = `${JSON.stringify({ event: "user", message: { content: prompt } })}\n`;
    const run = await gemini.run(["--input-format", "stream-json", "--output-format", "stream-json", "--settings", JSON.stringify({ permissions: AGY_PERMISSIONS }), ...(model ? ["--model", model] : []), "-p="], { cwd, timeoutMs, input });
    const json = agyAnswer(run.stdout);
    const text = typeof json?.response === "string" ? json.response : "";
    const ok = run.ok && json?.status === "SUCCESS";
    return { ok, text, error: ok ? undefined : (errorOf(run, json) ?? "no answer"), run };
  },
};
