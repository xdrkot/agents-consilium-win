/* global process, setTimeout, clearTimeout */
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

const MARKER = "__CONSILIUM_PATH__";

/**
 * An app started from the Dock or a Linux launcher gets a bare PATH, so `claude` from ~/.local/bin,
 * Homebrew or nvm is missing. Ask the user's login shell. A shell that fails or hangs leaves the
 * usual install folders in PATH. Windows gives every program the user's full PATH.
 */
export async function loginShellPath({ shell = process.env.SHELL || (process.platform === "darwin" ? "/bin/zsh" : "/bin/sh"), timeoutMs = 8000, platform = process.platform } = {}) {
  if (platform === "win32") return process.env.PATH ?? "";
  const out = await new Promise((resolve) => {
    // Not execFile's own timeout alone: a program the shell left behind can keep its output open for good.
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve("");
    }, timeoutMs);
    const child = execFile(shell, ["-ilc", `printf '${MARKER}%s${MARKER}' "$PATH"`], { env: { ...process.env, TERM: "dumb" } }, (err, stdout) => {
      clearTimeout(timer);
      resolve(err ? "" : String(stdout));
    });
  });
  const found = new RegExp(`${MARKER}(.*?)${MARKER}`, "s").exec(out)?.[1] ?? "";
  const extra = [path.join(os.homedir(), ".local/bin"), ...(platform === "darwin" ? ["/opt/homebrew/bin"] : []), "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
  return [...new Set([...found.split(":"), ...(process.env.PATH ?? "").split(":"), ...extra].filter(Boolean))].join(":");
}
