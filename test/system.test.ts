import { describe, expect, it } from "vitest";

type System = { isPath: (v: string) => boolean; revealLabel: (platform?: string) => string; mcpAddCommand: (b: { command: string; args: string[]; env?: Record<string, string> }) => string };
// The web sources are typed by web/tsconfig.json, so the tests load them by address.
const file = "system.ts";
const { isPath, mcpAddCommand, revealLabel } = (await import(/* @vite-ignore */ `../web/src/${file}`)) as System;

describe("the system in the interface", () => {
  it("takes full paths of every system, and nothing else", () => {
    for (const p of ["/home/me/app", "~/app", "C:\\code\\app", "d:/code", "\\\\server\\share"]) expect(isPath(p), p).toBe(true);
    for (const p of ["app", "./app", "https://x.test", "C:"]) expect(isPath(p), p).toBe(false);
  });

  it("names the file manager people know", () => {
    expect(new Set(["darwin", "win32", "linux"].map((p) => revealLabel(p))).size).toBe(3);
  });

  it("writes one command line for the bridge that every shell reads the same", () => {
    expect(mcpAddCommand({ command: "C:\\Program Files\\Consilium\\Consilium.exe", args: ["C:\\x\\main.js"], env: { ELECTRON_RUN_AS_NODE: "1" } })).toBe(
      'claude mcp add --scope user consilium --env ELECTRON_RUN_AS_NODE=1 -- "C:\\Program Files\\Consilium\\Consilium.exe" C:\\x\\main.js',
    );
  });
});
