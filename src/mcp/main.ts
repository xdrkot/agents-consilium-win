#!/usr/bin/env node
// Lean entry for the MCP bridge (MCP clients run this, see src/server/paths.ts): no CLI, no agents.
import { runBridge } from "./bridge.js";

await runBridge({ demo: process.argv.includes("--demo") });
