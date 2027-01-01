/* global Buffer, process */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";

/** Programs that open a terminal window on Linux, with the arguments before the command. */
const LINUX_TERMINALS = [
  ["x-terminal-emulator", ["-e"]],
  ["gnome-terminal", ["--"]],
  ["konsole", ["-e"]],
  ["xfce4-terminal", ["-x"]],
  ["xterm", ["-e"]],
];

const shQuote = (s) => `'${s.replaceAll("'", "'\\''")}'`;
const psQuote = (s) => `'${s.replaceAll("'", "''")}'`;

/** The programs to try, first to last, for a window that runs `command` and stays open after it. */
export function terminalLaunches(command, done, platform = process.platform) {
  if (platform === "win32") {
    // Encoded, so neither cmd nor PowerShell reads quotes or pipes of the command on the way.
    const script = `${command}\nWrite-Host ''\nWrite-Host ${psQuote(done)}`;
    return [{ file: "cmd.exe", args: ["/d", "/c", "start", "Consilium", "powershell.exe", "-NoLogo", "-NoExit", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")] }];
  }
  const script = `${command}; echo; echo ${shQuote(done)}; exec "\${SHELL:-sh}"`;
  return LINUX_TERMINALS.map(([file, before]) => ({ file, args: [...before, "sh", "-lc", script] }));
}

const start = ({ file, args }) =>
  new Promise((resolve) => {
    const child = spawn(file, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
    child.once("error", () => resolve(false));
  });

/** Opens a terminal window with the command running in it; false when there is no terminal to open. */
export async function openInTerminal(command, { done, temp, openPath, platform = process.platform }) {
  if (platform === "darwin") {
    // A .command file opens in Terminal without the Automation permission.
    const file = path.join(temp, `consilium-${randomBytes(4).toString("hex")}.command`);
    writeFileSync(file, `#!/bin/zsh -l\nclear\n${command}\necho\necho ${shQuote(done)}\n`, { mode: 0o700 });
    return (await openPath(file)) === "";
  }
  for (const launch of terminalLaunches(command, done, platform)) if (await start(launch)) return true;
  return false;
}
