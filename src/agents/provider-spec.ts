import type { RunResult } from "../process/runner.js";
import type { AcpLaunch } from "./acp-agent.js";

/**
 * Consilium runs on the CLIs installed on this computer, each signed in to the person's own plan,
 * free or paid. Claude is the main one; Gemini and GPT are optional seats. The id stays in panels
 * and saved sessions, so a transcript still says who answered.
 */
export type ProviderId = "claude" | "gemini" | "gpt";

export interface HeadlessResult {
  ok: boolean;
  text: string;
  error?: string;
  run: RunResult;
}

export interface SignIn {
  /** Signed in to a plan, not to pay-per-token access. null: the CLI's answer does not tell. */
  signedIn: boolean | null;
  detail?: string;
}

export interface ProviderSpec {
  id: ProviderId;
  label: string;
  /**
   * The CLI that holds the sign-in. `min`: the oldest version Consilium is known
   * to work well with, and why (shown to the user when theirs is older).
   */
  cli: { command: string; versionArgs: string[]; min?: { version: string; why: string } };
  /** Asks the CLI whether it is signed in: no model call, nothing is spent. */
  login: { command: string; statusArgs: string[]; read(r: RunResult): SignIn };
  /** Runs the installed CLI without API keys in its environment; `notFound` when there is none. */
  run(args: string[], opts: { cwd?: string; timeoutMs: number; input?: string }): Promise<RunResult>;
  /** Resolves how to start the ACP agent. */
  resolveAcp(): Promise<AcpLaunch>;
  /** `_meta` sent with `session/new`: locks the agent down and picks the model (Claude). */
  acpSessionMetaFor?(model?: string, opts?: { subagents?: boolean }): Record<string, unknown>;
  /** The model goes with `session/new`; other agents switch through their ACP model selector, by the ids it lists. */
  acpModelAtLaunch?: boolean;
  /** Session mode the agent must report after `session/new`, else Consilium refuses to run it. */
  acpRequiredMode?: string;
  /** The agent reads a PDF sent as an embedded resource as a document. */
  acpPdfBlocks?: boolean;
  /** Over ACP the agent can run Deep Research in a separate session with read-only research subagents. */
  researchSubagents?: boolean;
  /** The agent has no file tools here: the text of the materials goes with its first prompt. */
  materialsInPrompt?: boolean;
  /** Minimal non-interactive call through the CLI. */
  headless(prompt: string, opts: { cwd: string; timeoutMs: number; model?: string }): Promise<HeadlessResult>;
}

/** A JSON object a CLI printed, also when log lines came before it. */
export function parseJson(stdout: string): Record<string, unknown> | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    // Log lines can come before the JSON object: take the last {...} line.
    const last = trimmed.split("\n").reverse().find((l) => l.trim().startsWith("{"));
    if (!last) return null;
    try {
      return JSON.parse(last) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

/** Why a CLI run failed, in one line; undefined when it did not. */
export function errorOf(run: RunResult, json: Record<string, unknown> | null): string | undefined {
  if (run.notFound) return "command not found";
  if (run.timedOut) return "timed out";
  const fromJson = json?.error;
  if (fromJson) return typeof fromJson === "string" ? fromJson : JSON.stringify(fromJson);
  if (!run.ok) return (run.stderr || run.stdout).trim().split("\n").slice(-3).join(" | ") || `exit ${run.exitCode}`;
  return undefined;
}

/** `env` without the given variables, and with `extra`. */
export function without(names: string[], extra: Record<string, string> = {}, env: NodeJS.ProcessEnv = process.env): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { ...env };
  for (const k of names) delete out[k];
  return { ...out, ...extra };
}
