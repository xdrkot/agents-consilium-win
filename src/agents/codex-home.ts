import { copyFile, link, lstat, mkdir, readFile, readlink, rm, stat, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { oneAtATime, writeFileAtomic } from "../storage/json-file.js";

/**
 * A separate CODEX_HOME for consilium runs, with Consilium's own config.toml and a link to the
 * person's `auth.json`.
 *
 * Codex loads `$CODEX_HOME/AGENTS.md`, MCP servers, plugins and the default model from its home, so
 * with the person's own one the GPT seat would carry instructions and tools the others lack, and
 * could start on a model that their plan does not have. Consilium's sessions also stay out of the
 * person's Codex history. The login is linked, not copied: Codex renews its tokens in one place.
 */

export function userCodexHome(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  return env.CODEX_HOME || path.join(home, ".codex");
}

export function consiliumCodexHome(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  return path.join(env.CONSILIUM_CONFIG_DIR ?? path.join(home, ".config", "consilium"), "codex-home");
}

/** Creates (or repairs) Consilium's Codex home with this config and returns its path. */
export function prepareCodexHome(config: string, env: NodeJS.ProcessEnv = process.env, home: string = os.homedir(), linkFile: typeof symlink = symlink): Promise<string> {
  const auth = path.join(path.resolve(userCodexHome(env, home)), "auth.json");
  const dir = path.resolve(consiliumCodexHome(env, home));
  // Several seats start at once.
  return oneAtATime(dir, async () => {
    if (path.dirname(auth) === dir) throw new Error("CODEX_HOME points at Consilium's own Codex folder: set it to the one you sign in with");
    const login = await stat(auth).catch(() => null);
    if (!login?.isFile()) throw new Error(`Codex is not signed in, or keeps the login outside ${auth}: run \`codex login\` (with cli_auth_credentials_store = "file" if you changed that setting)`);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await linkLogin(auth, path.join(dir, "auth.json"), linkFile);
    const file = path.join(dir, "config.toml");
    if ((await readFile(file, "utf8").catch(() => null)) !== config) await writeFileAtomic(file, config);
    return dir;
  });
}

async function linkLogin(auth: string, own: string, linkFile: typeof symlink): Promise<void> {
  const current = await lstat(own).catch(() => null);
  if (current?.isSymbolicLink() && path.resolve(await readlink(own)) === auth) return;
  if (current?.isFile()) {
    const login = await stat(auth);
    // The same file under two names (a hard link).
    if (login.ino === current.ino && login.dev === current.dev) return;
    // A Codex that replaced the link instead of writing through it left the newest tokens here:
    // give them back to the person's login first.
    if (current.mtimeMs > login.mtimeMs) await copyFile(own, auth);
  }
  if (current) await rm(own, { force: true });
  try {
    await linkFile(auth, own);
  } catch (e) {
    // Windows allows symbolic links only to administrators and in Developer Mode; a hard link needs neither.
    if ((e as NodeJS.ErrnoException).code !== "EPERM") throw e;
    await link(auth, own);
  }
}
