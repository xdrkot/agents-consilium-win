import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** File names a command can have on this system: on Windows, one per PATHEXT extension. */
function namesOf(command: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string[] {
  if (platform !== "win32") return [command];
  if (path.extname(command)) return [command];
  return (env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean).map((ext) => command + ext.toLowerCase());
}

/** Where installers put CLIs that a program started from the desktop may not have on its PATH. */
function usualFolders(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] {
  if (platform === "win32") {
    const local = env.LOCALAPPDATA;
    return [path.join(home, ".local", "bin"), ...(env.APPDATA ? [path.join(env.APPDATA, "npm")] : []), ...(local ? [path.join(local, "agy", "bin"), path.join(local, "Microsoft", "WinGet", "Links")] : [])];
  }
  return [path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"];
}

async function runnable(file: string, platform: NodeJS.Platform): Promise<boolean> {
  try {
    if (!(await stat(file)).isFile()) return false;
    // Windows has no execute bit: the extension decides.
    if (platform !== "win32") await access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The full path of a command, looked up as the system would (no `which` on Windows), or null. */
export async function findCommand(command: string, opts: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; home?: string } = {}): Promise<string | null> {
  const { env = process.env, platform = process.platform, home = os.homedir() } = opts;
  const PATH = Object.entries(env).find(([k]) => (platform === "win32" ? k.toUpperCase() === "PATH" : k === "PATH"))?.[1] ?? "";
  // npm puts its own project's node_modules/.bin first: the CLIs there came with a package, not from the person.
  const dirs = [...PATH.split(path.delimiter).filter((d) => path.isAbsolute(d) && !/[\\/]node_modules[\\/]\.bin[\\/]?$/.test(d)), ...usualFolders(platform, env, home)];
  for (const dir of dirs) {
    for (const name of namesOf(command, platform, env)) {
      const file = path.join(dir, name);
      if (await runnable(file, platform)) return file;
    }
  }
  return null;
}
