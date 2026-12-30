import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function defaultWebDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // dist/server → dist/web; src/server → dist/web
  for (const dir of [path.resolve(here, "../web"), path.resolve(here, "../../dist/web")]) {
    if (existsSync(path.join(dir, "index.html"))) return dir;
  }
  return path.resolve(here, "../../dist/web");
}

export interface BridgeCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/**
 * How an MCP client starts the bridge: this same Node (or the app's own Electron in Node mode, so
 * no Node install is needed) with the compiled entry. No shell script, so it is the same on every
 * system. The variables that send a dev build's bridge to the dev build go along.
 */
export function mcpBridge(env: NodeJS.ProcessEnv = process.env): BridgeCommand {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // dist/server → dist/mcp; src/server → dist/mcp
  const entry = [path.resolve(here, "../mcp/main.js"), path.resolve(here, "../../dist/mcp/main.js")].find((f) => existsSync(f)) ?? path.resolve(here, "../../dist/mcp/main.js");
  const vars: Record<string, string> = {
    ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    ...(env.CONSILIUM_CONFIG_DIR ? { CONSILIUM_CONFIG_DIR: env.CONSILIUM_CONFIG_DIR } : {}),
    ...(env.CONSILIUM_AGENT_API ? { CONSILIUM_AGENT_API: env.CONSILIUM_AGENT_API } : {}),
  };
  return { command: process.execPath, args: [entry], ...(Object.keys(vars).length ? { env: vars } : {}) };
}
