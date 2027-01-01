import path from "node:path";
import { execa } from "execa";
import { environmentReady } from "./environment.js";
import { findCommand } from "./which.js";

export interface RunOptions {
  cwd?: string;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
  /** Text for the program's stdin; without it stdin is closed. */
  input?: string;
}

export interface RunResult {
  ok: boolean;
  exitCode: number | undefined;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** Command not found or could not be started. */
  notFound: boolean;
  durationMs: number;
}

/**
 * Runs a CLI to completion. Its stdin is closed or ends right after `input`, so a CLI never waits
 * for more. execa finds Windows `.cmd` shims and quotes their arguments.
 */
export async function runProcess(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  await environmentReady();
  const started = Date.now();
  const result = await execa(cmd, args, {
    cwd: opts.cwd,
    // When env is given it is the complete environment (lets callers remove variables).
    env: opts.env,
    extendEnv: opts.env === undefined,
    timeout: opts.timeoutMs,
    ...(opts.input === undefined ? { stdin: "ignore" as const } : { input: opts.input }),
    windowsHide: true,
    reject: false,
    stripFinalNewline: false,
  });
  const notFound = (result as { code?: string }).code === "ENOENT" || (process.platform === "win32" && result.exitCode !== 0 && (await findCommand(cmd, { env: opts.env ?? process.env })) === null && !path.isAbsolute(cmd));
  return {
    ok: result.exitCode === 0 && !result.timedOut,
    exitCode: result.exitCode,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
    timedOut: Boolean(result.timedOut),
    notFound,
    durationMs: Date.now() - started,
  };
}
