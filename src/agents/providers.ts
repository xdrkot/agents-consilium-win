import { createRequire } from "node:module";
import path from "node:path";
import { runProcess, type RunResult } from "../process/runner.js";
import { findCommand } from "../process/which.js";
import type { AcpLaunch } from "./acp-agent.js";
import { gemini } from "./antigravity.js";
import { gpt } from "./codex.js";
import { errorOf, parseJson, type ProviderId, type ProviderSpec, type SignIn } from "./provider-spec.js";

export type { ProviderId, ProviderSpec, SignIn } from "./provider-spec.js";

/**
 * Settings that would move Claude Code from the subscription to pay-per-token billing: API keys,
 * and the switches to other clouds or gateways. They never reach an agent.
 */
const BILLED_ELSEWHERE = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CUSTOM_HEADERS",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_USE_ANTHROPIC_AWS",
  "CLAUDE_CODE_USE_MANTLE",
];

/** What the person sets for Claude Code itself; the rest of a running session's variables describe that session. */
const OWN_SETTINGS = new Set(["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_EXECUTABLE", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_CERT_STORE"]);

/**
 * Variables to take away from an agent's environment. When Consilium itself was started from a
 * Claude Code session (`consilium mcp`, a terminal inside it), that session's own variables would
 * make the agents act as a part of it.
 */
export function removedVariables(env: NodeJS.ProcessEnv = process.env): string[] {
  const nested = env.CLAUDECODE ? Object.keys(env).filter((k) => /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_|CLAUDE_EFFORT$|CLAUDE_PID$)/.test(k) && !OWN_SETTINGS.has(k)) : [];
  return [...new Set([...BILLED_ELSEWHERE, ...nested])];
}

/** The complete environment of a Claude Code run on the subscription. */
export function subscriptionEnv(extra: Record<string, string> = {}, env: NodeJS.ProcessEnv = process.env): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { ...env };
  for (const k of removedVariables(env)) delete out[k];
  return { ...out, ...extra };
}

/**
 * Claude Code loads auto memory (~/.claude/projects/<repo>/memory/) and the user's claude.ai
 * connectors even with settingSources: []. The participants should know only what Consilium gives
 * them, so both are switched off for every run.
 */
export const CLAUDE_ISOLATION_ENV = {
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
  ENABLE_CLAUDEAI_MCP_SERVERS: "false",
};

/** The person's own Claude Code: it holds the sign-in, so nothing else is ever started in its place. */
export async function claudeExecutable(): Promise<string> {
  const bin = process.env.CLAUDE_CODE_EXECUTABLE || (await findCommand(claude.cli.command));
  if (!bin) throw new Error("Claude Code not found: install it and sign in with `claude auth login`");
  return bin;
}

/** Runs the installed Claude Code; `notFound` when there is none. */
export async function runClaude(args: string[], opts: { cwd?: string; timeoutMs: number; input?: string }): Promise<RunResult> {
  const bin = await claudeExecutable().catch(() => claude.cli.command);
  return runProcess(bin, args, { ...opts, env: subscriptionEnv(CLAUDE_ISOLATION_ENV) });
}

/** The adapter's entry file. In the packaged app it is inside app.asar, which Electron in Node mode reads like a folder. */
export function adapterEntry(): string {
  const pkg = createRequire(import.meta.url).resolve("@agentclientprotocol/claude-agent-acp/package.json");
  return path.join(path.dirname(pkg), "dist", "index.js");
}

/** What `claude auth status` says about the sign-in: only a Claude plan counts, never pay-per-token access. */
export function subscriptionLogin(out: string): SignIn {
  let status: { loggedIn?: unknown; authMethod?: unknown };
  try {
    status = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)) as typeof status;
  } catch {
    return /not logged in|not signed in/i.test(out) ? { signedIn: false } : { signedIn: null, detail: "could not read the sign-in state" };
  }
  if (status.loggedIn !== true) return { signedIn: false };
  // claude.ai: `claude auth login`; oauth_token: a `claude setup-token` token of the same plan.
  if (status.authMethod === "claude.ai" || status.authMethod === "oauth_token") return { signedIn: true };
  return { signedIn: false, detail: "Claude Code is signed in with an API key or another cloud, not with a Claude subscription" };
}

/** The only built-in tools a participant has: a tool that a later Claude Code adds stays out by itself. */
export const PARTICIPANT_TOOLS = ["Read", "Grep", "Glob", "WebSearch", "WebFetch"];

/** Named as well, in case a session offers them anyway: tools that write, execute or spawn subagents. PowerShell is the shell on Windows. */
const DISALLOWED_TOOLS = ["Bash", "PowerShell", "BashOutput", "KillShell", "Edit", "MultiEdit", "Write", "NotebookEdit", "Task", "Agent"];

/**
 * claude-agent-acp merges `_meta.claudeCode.options` into the Claude Agent SDK options.
 * - settingSources: [] — ignore the user's ~/.claude settings, hooks and permission
 *   allowlists, so every tool call that needs approval reaches our permission policy.
 *   The subscription login is not in the settings, so it still works.
 * - tools, disallowedTools — reading, searching and the web, and nothing that writes, executes
 *   or spawns subagents.
 * - autoMemoryEnabled: false, strictMcpConfig — no auto memory and no claude.ai connectors
 *   (CLAUDE_ISOLATION_ENV repeats both in the adapter's environment).
 */
export const CLAUDE_SESSION_META = {
  claudeCode: {
    options: {
      settingSources: [],
      // Claude Code reads any file without asking. An "ask" rule sends every read and search
      // through ACP permission requests, where our policy keeps them inside the session folder.
      settings: { autoMemoryEnabled: false, permissions: { ask: ["Read", "Grep", "Glob"] } },
      strictMcpConfig: true,
      tools: PARTICIPANT_TOOLS,
      disallowedTools: DISALLOWED_TOOLS,
    },
  },
};

/**
 * The research subagent of a seat's Deep Research session: it searches and reads, and
 * nothing else. The session's own deny list and permission policy still apply to it.
 */
export const CLAUDE_RESEARCHER_AGENT = {
  description: "Investigates one sub-question of the consilium's question on the web and in the materials, and reports cited findings. Use one per sub-question, several in parallel.",
  prompt: [
    "You research one sub-question of a larger question; other researchers cover the adjacent ones, so stay inside your scope. The participant who briefed you writes the dossier from your notes and does no research of its own, so your notes must be complete, self-contained and sourced.",
    "Loop: reflect on what you still need; search with short queries (under 5 words), never repeating a query; open the full pages of promising results instead of trusting snippets; repeat until your key questions are answered, nothing new turns up, or you near 15 tool calls. Run searches and reads in parallel where you can.",
    "Judge each source: confirmed fact or speculation, original or aggregator (prefer primary sources), warning signs such as nameless sources or vague qualifiers, and freshness (for recent topics trust what you find over what you remember). When sources conflict, report both. When nothing reliable exists, say so.",
    "Read files only inside the working directory. Do not create, edit or delete files and do not run commands.",
    "Answer with one section per key question: Takeaway (1-2 sentences), Cited findings (each with an inline [Source](URL) or materials/... path), Inferences, Gaps. A claim without a source goes to Gaps. Never invent a figure, quote, date or source. Mark a source you did not open as (unverified).",
  ].join("\n\n"),
  tools: PARTICIPANT_TOOLS,
};

export const claude = {
  id: "claude",
  label: "Claude",
  cli: {
    command: "claude",
    versionArgs: ["--version"],
    // 2.1.352 fixed `claude -p` returning only the last part of an answer (the headless transport).
    min: { version: "2.1.352", why: "older versions can cut headless answers short" },
  },
  login: { command: "claude auth login", statusArgs: ["auth", "status"], read: (r) => subscriptionLogin(`${r.stdout}\n${r.stderr}`) },
  acpModelAtLaunch: true,
  acpPdfBlocks: true,
  researchSubagents: true,
  run: (args, opts) => runClaude(args, opts),
  acpSessionMetaFor(model?: string, opts?: { subagents?: boolean }): Record<string, unknown> {
    if (!model && !opts?.subagents) return CLAUDE_SESSION_META;
    const base = CLAUDE_SESSION_META.claudeCode.options;
    const research = opts?.subagents
      ? { tools: [...PARTICIPANT_TOOLS, "Agent"], disallowedTools: base.disallowedTools.filter((t) => t !== "Task" && t !== "Agent"), agents: { researcher: CLAUDE_RESEARCHER_AGENT } }
      : {};
    return { claudeCode: { options: { ...base, ...research, ...(model ? { model } : {}) } } };
  },
  /**
   * The adapter is a dependency and runs on this same Node (or the app's Electron in Node mode):
   * no npx, no shell script and no `.cmd` shim, so it starts the same way on every system.
   */
  async resolveAcp(): Promise<AcpLaunch> {
    const removed = Object.fromEntries(removedVariables().map((k) => [k, undefined]));
    return {
      command: process.execPath,
      args: [adapterEntry()],
      env: { ...removed, ...CLAUDE_ISOLATION_ENV, CLAUDE_CODE_EXECUTABLE: await claudeExecutable(), ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
    };
  },
  async headless(prompt, { cwd, timeoutMs, model }) {
    // --setting-sources "" matches settingSources: [] of the ACP session: without it `claude -p`
    // loads the user's ~/.claude settings and CLAUDE.md, which change the report's layout.
    // The prompt goes through stdin: Windows allows 32K characters on a command line, and a
    // critique round quotes every other participant.
    const args = ["-p", "--output-format", "json", "--setting-sources", "", "--tools", PARTICIPANT_TOOLS.join(","), "--disallowedTools", DISALLOWED_TOOLS.join(","), "--strict-mcp-config", ...(model ? ["--model", model] : [])];
    const run = await runClaude(args, { cwd, timeoutMs, input: prompt });
    const json = parseJson(run.stdout);
    const text = typeof json?.result === "string" ? json.result : "";
    const isError = json?.is_error === true;
    return { ok: run.ok && !!json && !isError, text, error: isError ? text || String(json?.subtype ?? "error") : errorOf(run, json), run };
  },
} satisfies ProviderSpec;

/** In the order the app lists them. */
export const PROVIDERS: Record<ProviderId, ProviderSpec> = { claude, gemini, gpt };

/** Compares dotted versions numerically ("2.1.352" vs "2.1.40"); missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/** The minimum this CLI version falls short of, or null when it is new enough or cannot be told. */
export function outdated(spec: ProviderSpec, version: string | undefined): { version: string; why: string } | null {
  const min = spec.cli.min;
  if (!min || !version || !/^\d+(\.\d+)*$/.test(version)) return null;
  return compareVersions(version, min.version) < 0 ? min : null;
}

/** The model family a name belongs to: "claude-opus-5-5", "opus" and "opus[1m]" are all "opus". */
export function modelFamily(model: string | undefined): string | undefined {
  return /opus|sonnet|haiku|fable/i.exec(model ?? "")?.[0].toLowerCase();
}

/** Claude models that judge someone's answer, best first: never the family that wrote it. The free plans of the others are not spent on judging. */
export function judgeModels(author: string | undefined): string[] {
  return ["opus", "sonnet", "haiku"].filter((m) => m !== modelFamily(author)).slice(0, 2);
}
