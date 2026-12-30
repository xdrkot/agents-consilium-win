import { execFileSync } from "node:child_process";
import { readFile, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- a plain script without types
import { openInTerminal, terminalLaunches } from "../desktop/terminal.mjs";

const DONE = "Don't close: press “Check again”.";

describe("a command in a terminal window", () => {
  it("reaches PowerShell unchanged, pipes and quotes included", () => {
    const [{ file, args }] = terminalLaunches("irm https://x.test/i.ps1 | iex", DONE, "win32");
    expect(file).toBe("cmd.exe");
    expect(args).toContain("-NoExit");
    const script = Buffer.from(args.at(-1), "base64").toString("utf16le");
    expect(script).toContain("irm https://x.test/i.ps1 | iex\n");
    expect(script).toContain("'Don''t close: press “Check again”.'");
  });

  it.runIf(process.platform === "win32")("is something PowerShell can run", () => {
    const [{ args }] = terminalLaunches("Write-Output ('a' + 'b')", DONE, "win32");
    const out = execFileSync("powershell.exe", ["-NoLogo", "-NoProfile", "-EncodedCommand", args.at(-1)], { encoding: "utf8" });
    expect(out).toMatch(/^ab\r?\n/);
    expect(out).toContain("close: press");
  });

  it("tries the usual Linux terminals in turn", () => {
    const list = terminalLaunches("claude auth login", DONE, "linux") as { file: string; args: string[] }[];
    expect(list.map((x) => x.file)).toEqual(["x-terminal-emulator", "gnome-terminal", "konsole", "xfce4-terminal", "xterm"]);
    for (const x of list) expect(x.args.at(-1)).toContain("claude auth login; echo; echo 'Don'\\''t close");
  });

  it("is a .command file on macOS", async () => {
    const temp = await mkdtemp(path.join(os.tmpdir(), "consilium-term-"));
    let opened = "";
    expect(await openInTerminal("claude auth login", { done: DONE, temp, platform: "darwin", openPath: async (f: string) => ((opened = f), "") })).toBe(true);
    expect(await readFile(opened, "utf8")).toContain("\nclaude auth login\n");
  });
});
