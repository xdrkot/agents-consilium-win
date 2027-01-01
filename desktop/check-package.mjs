/* global console */
import { listPackage } from "@electron/asar";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const MAX_MB = 60;

/** Stops the build when files that the app never reads are packed again, or its own code grows unnoticed. */
export function problems(files, bytes) {
  const extra = files.filter((f) => /\.(map|[cm]?ts|tsbuildinfo)$/.test(f));
  const claude = files.filter((f) => /claude-agent-sdk-(darwin|linux|win32)/.test(f));
  const codex = files.filter((f) => /[\\/]@openai[\\/]codex/.test(f));
  const mb = bytes / 1e6;
  return [
    ...(extra.length ? [`${extra.length} source maps or TypeScript files, for example ${extra[0]}`] : []),
    ...(claude.length ? [`a copy of Claude Code (${claude[0]}): the app runs the person's own`] : []),
    ...(codex.length ? [`a copy of Codex (${codex[0]}): the app runs the person's own`] : []),
    ...(mb > MAX_MB ? [`app.asar is ${mb.toFixed(1)} MB, over the limit of ${MAX_MB} MB in desktop/check-package.mjs`] : []),
  ];
}

export default function checkPackage({ appOutDir, packager, electronPlatformName }) {
  const mac = electronPlatformName === "darwin" || electronPlatformName === "mas";
  const resources = mac ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, "Contents", "Resources") : path.join(appOutDir, "resources");
  const asar = path.join(resources, "app.asar");
  const found = problems(listPackage(asar, { isPack: false }), statSync(asar).size);
  if (found.length) throw new Error(`The packaged app holds too much: ${found.join("; ")}`);
  // Dictation has helpers for macOS only; without them the app hides it.
  if (mac && ["consilium-parakeet", "consilium-whisper"].some((f) => !existsSync(path.join(resources, "voice", f)))) console.warn("No speech helpers in the package, so no dictation: run npm run build:voice first to have it");
}
