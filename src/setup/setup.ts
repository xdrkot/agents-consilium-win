import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AcpAgent, ModelChoice } from "../agents/acp-agent.js";
import { acpAgent } from "../agents/factory.js";
import { outdated, PROVIDERS, type ProviderId, type SignIn } from "../agents/providers.js";
import { USER_DIR } from "../config/load.js";
import { environmentReady } from "../process/environment.js";
import type { RunResult } from "../process/runner.js";
import { readJsonFile, updateJsonFile } from "../storage/json-file.js";

interface SetupCommands {
  product: string;
  plan: string;
  install: string;
  installNote: string;
  login: string;
  loginNote: string;
}

/**
 * Commands the onboarding shows (and the desktop app may open in a terminal). Consilium never runs
 * them itself: installing and signing in stay in the vendors' own tools. The install command is
 * for the system's usual shell: PowerShell on Windows, sh elsewhere.
 */
export function setupCommands(platform: NodeJS.Platform = process.platform): Record<ProviderId, SetupCommands> {
  const windows = platform === "win32";
  const alternative = (brew: string, winget: string) => (windows ? ` Alternative: winget install ${winget}.` : platform === "darwin" ? ` Alternative: brew install --cask ${brew}.` : "");
  return {
    claude: {
      product: "Claude Code",
      plan: "Pro, Max or Ultra",
      install: windows ? "irm https://claude.ai/install.ps1 | iex" : "curl -fsSL https://claude.ai/install.sh | bash",
      installNote: `The official Anthropic installer${windows ? ", for PowerShell" : ""}.${alternative("claude-code", "Anthropic.ClaudeCode")}`,
      login: PROVIDERS.claude.login.command,
      loginNote: "Opens the browser to sign in to your claude.ai account.",
    },
    gemini: {
      product: "Antigravity CLI (agy)",
      plan: "Google account, the free plan too",
      install: windows ? "irm https://antigravity.google/cli/install.ps1 | iex" : "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      installNote: `The official Google installer${windows ? ", for PowerShell" : ""}. The Antigravity app does not bring this command.${alternative("antigravity-cli", "Google.AntigravityCLI")}`,
      login: PROVIDERS.gemini.login.command,
      loginNote: "Opens the browser to sign in with Google. If you are signed in to the Antigravity app, this may already be done.",
    },
    gpt: {
      product: "Codex (ChatGPT)",
      plan: "ChatGPT account, the free plan too",
      install: "npm install -g @openai/codex",
      installNote: windows ? "Needs Node.js 22 or newer. The ChatGPT app for Windows brings Codex with it, and Consilium finds it there." : "Needs Node.js 22 or newer.",
      login: PROVIDERS.gpt.login.command,
      loginNote: "Opens the browser to sign in to ChatGPT.",
    },
  };
}

export const ALL_PROVIDERS = Object.keys(PROVIDERS) as ProviderId[];

export interface AgentStatus extends SetupCommands {
  provider: ProviderId;
  label: string;
  installed: boolean;
  version?: string;
  /** The installed CLI is older than Consilium needs: the version to update to, and why. */
  outdated?: { version: string; why: string };
  /** Signed in to a plan. null: not checked yet, or the check could not tell. */
  signedIn: boolean | null;
  ready: boolean;
  detail?: string;
}

const firstLine = (s: string) => s.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
const version = (s: string) => /\d+\.\d+(\.\d+)?/.exec(s)?.[0] ?? firstLine(s).slice(0, 40);

export type CliRunner = (id: ProviderId, args: string[], opts: { timeoutMs: number }) => Promise<RunResult>;
const runCli: CliRunner = (id, args, opts) => PROVIDERS[id].run(args, opts);

/** Which CLIs are installed; with `login`, also whether each is signed in to a plan. */
export async function checkAgents(opts: { login: boolean; only?: ProviderId[]; run?: CliRunner; platform?: NodeJS.Platform }): Promise<AgentStatus[]> {
  const ids = opts.only?.length ? opts.only : ALL_PROVIDERS;
  return Promise.all(ids.map((id) => checkAgent(id, opts.login, opts.run ?? runCli, opts.platform)));
}

async function checkAgent(id: ProviderId, login: boolean, run: CliRunner, platform?: NodeJS.Platform): Promise<AgentStatus> {
  await environmentReady();
  const spec = PROVIDERS[id];
  const base = { provider: id, label: spec.label, ...setupCommands(platform)[id] };
  const v = await run(id, spec.cli.versionArgs, { timeoutMs: 20_000 });
  if (!v.ok) return { ...base, installed: false, signedIn: null, ready: false, detail: v.notFound ? "not found" : firstLine(v.stderr || v.stdout) };
  const found = version(v.stdout || v.stderr);
  const old = outdated(spec, found);
  const status = { ...base, installed: true, version: found, ...(old ? { outdated: old } : {}), signedIn: null as boolean | null, ready: false };
  if (!login) return status;
  const signed = await checkLogin(id, run);
  return { ...status, signedIn: signed.signedIn, ready: signed.signedIn === true, ...(signed.detail ? { detail: signed.detail } : {}) };
}

/** Asks the CLI: no model call, nothing is spent. */
async function checkLogin(id: ProviderId, run: CliRunner): Promise<SignIn> {
  const { login } = PROVIDERS[id];
  return login.read(await run(id, login.statusArgs, { timeoutMs: 20_000 }));
}

export interface ProviderModels {
  provider: ProviderId;
  /** Model ids the agent offers on this plan, with the one it starts with. */
  models: ModelChoice[];
  current: string | null;
  /** Why the list is empty: the agent could not start, or it offers no choice. */
  error?: string;
}

const MODELS_TTL_MS = 60 * 60 * 1000;
const modelsCache = new Map<ProviderId, { at: number; value: Promise<ProviderModels> }>();

/**
 * The models the plan offers, read from a fresh ACP session without a prompt (no model call).
 * Cached for an hour; a failed lookup is not cached.
 */
export async function listModels(id: ProviderId): Promise<ProviderModels> {
  const hit = modelsCache.get(id);
  if (hit && Date.now() - hit.at < MODELS_TTL_MS) return hit.value;
  const value = readModels(id);
  modelsCache.set(id, { at: Date.now(), value });
  void value.then((r) => r.error && modelsCache.delete(id));
  return value;
}

/**
 * Drops models Antigravity lists that do not fit a Gemini seat: "Orchestrator" entries hand the
 * work to subagents, and other companies' models have their own seats. The current model stays.
 */
export function visibleModels(id: ProviderId, models: ModelChoice[], current: string | null): ModelChoice[] {
  if (id !== "gemini") return models;
  return models.filter((m) => m.id === current || !/orchestrator|claude|gpt/i.test(m.id));
}

async function readModels(id: ProviderId): Promise<ProviderModels> {
  await environmentReady();
  const spec = PROVIDERS[id];
  const workdir = await mkdtemp(path.join(os.tmpdir(), `consilium-models-${id}-`));
  let agent: AcpAgent | null = null;
  try {
    agent = await acpAgent({ name: spec.label, provider: id, workdir });
    await agent.start(90_000);
    const choices = agent.models;
    if (!choices) return { provider: id, models: [], current: null, error: "the agent offers no model selector over ACP" };
    return { provider: id, models: visibleModels(id, choices.models, choices.current), current: choices.current };
  } catch (err) {
    return { provider: id, models: [], current: null, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
  } finally {
    await agent?.close();
    await removeFolder(workdir);
  }
}

/** Windows keeps the folder of a process that has just ended locked for a moment. */
export async function removeFolder(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
}

/** App settings that outlive a run: `~/.config/consilium/settings.json`. */
export interface AppSettings {
  onboarded?: boolean;
  sessionsDir?: string;
  /** Outside agents (MCP) may start a consilium in the app; off until the person turns it on. */
  allowAgents?: boolean;
  /** The launch forecast is shown on the home screen (dev builds). */
  forecast?: boolean;
}

export const SETTINGS_FILE = path.join(USER_DIR, "settings.json");

export async function readSettings(file = SETTINGS_FILE): Promise<AppSettings> {
  const r = await readJsonFile(file);
  return r.state === "ok" ? (r.data as AppSettings) : {};
}

export function writeSettings(patch: AppSettings, file = SETTINGS_FILE): Promise<AppSettings> {
  return updateJsonFile(file, (now) => {
    const next: AppSettings = { ...now, ...patch };
    return { data: next, result: next };
  });
}
