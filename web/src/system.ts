import { host } from "./host";
import { t } from "./i18n";

/** A full path as people paste it: /…, ~/…, C:\… or \\server\… */
export const isPath = (v: string): boolean => /^(\/|~\/|[a-zA-Z]:[\\/]|\\\\)/.test(v);

/** The page of the browser version has no host, so its own system tells. */
const WINDOWS = host.platform ? host.platform === "win32" : typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);
export const PATH_EXAMPLE = WINDOWS ? "C:\\Users\\you\\code\\app" : "/Users/you/code/app";

/** "Show in Finder" under the name the system's own file manager has. */
export function revealLabel(platform = host.platform): string {
  if (platform === "darwin") return t("Show in Finder");
  if (platform === "win32") return t("Show in Explorer");
  return t("Show in the file manager");
}

/** The same line works in sh, PowerShell and cmd: double quotes only. */
export function mcpAddCommand(b: { command: string; args: string[]; env?: Record<string, string> }): string {
  const quote = (s: string) => (/^[\w@%+=:,./\\-]+$/.test(s) ? s : `"${s}"`);
  const env = Object.entries(b.env ?? {}).map(([k, v]) => `--env ${quote(`${k}=${v}`)} `).join("");
  return `claude mcp add --scope user consilium ${env}-- ${[b.command, ...b.args].map(quote).join(" ")}`;
}
