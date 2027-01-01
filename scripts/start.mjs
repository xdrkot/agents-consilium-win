#!/usr/bin/env node
// One-command start on any system: install dependencies if missing, rebuild when the sources changed, then serve and open the browser.
/* global process, console */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const finish = (r) => r.status !== 0 && process.exit(r.status ?? 1);
/** npm is a .cmd file on Windows, which only a shell can start; the line holds no paths, so nothing needs quotes. */
const npm = (line) => finish(spawnSync(`npm ${line}`, { cwd: root, stdio: "inherit", shell: true }));

const newest = (p) => {
  if (!existsSync(p)) return 0;
  const s = statSync(p);
  if (!s.isDirectory()) return s.mtimeMs;
  return Math.max(s.mtimeMs, ...readdirSync(p).map((n) => newest(path.join(p, n))));
};

if (!existsSync(path.join(root, "node_modules", "@agentclientprotocol", "claude-agent-acp"))) {
  console.log("Встановлюю залежності (лише перший раз)...");
  npm("install --no-audit --no-fund");
}

const built = path.join(root, "dist", "web", "index.html");
const sources = ["src", "web", "package-lock.json"].map((p) => newest(path.join(root, p)));
if (!existsSync(built) || !existsSync(path.join(root, "dist", "cli", "index.js")) || Math.max(...sources) > statSync(built).mtimeMs) {
  console.log("Збираю Consilium...");
  npm("run --silent build");
}

finish(spawnSync(process.execPath, [path.join(root, "dist", "cli", "index.js"), "serve", "--open", ...process.argv.slice(2)], { cwd: root, stdio: "inherit" }));
