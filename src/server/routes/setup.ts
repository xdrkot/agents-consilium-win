import { mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { ProviderId } from "../../agents/providers.js";
import { BUILTIN_DIR, deleteUserRole, presetSource, saveUserRole, USER_DIR } from "../../config/load.js";
import type { RouteRequest, ServerContext } from "../context.js";
import { HttpError, readJson, sendJson } from "../http.js";
import { mcpBridge } from "../paths.js";
import { RoleBodySchema, SetupSchema } from "../schemas.js";
import { UploadStore } from "../uploads.js";
import { expireWindows } from "../usage.js";
import { ALL_PROVIDERS, checkAgents, listModels, readSettings, writeSettings } from "../../setup/setup.js";
import { summarizeLedger } from "../../usage/ledger.js";

/** GET /api/usage */
export async function handleUsage(ctx: ServerContext, { res }: RouteRequest): Promise<void> {
  const { ledger, currentLimits } = ctx;
  const month = new Date().toISOString().slice(0, 7);
  const rows = ledger ? await summarizeLedger(ledger, month) : [];
  // Claude reports its limits during a session; Codex and Antigravity are asked directly.
  const rateLimits = await currentLimits();
  return sendJson(res, 200, { month, providers: rows, rateLimits: rateLimits.map((l) => expireWindows(l)) });
}

/** POST /api/uploads; PUT|DELETE /api/uploads/:id?path=relative/path */
export async function handleUploads(ctx: ServerContext, { req, res, url, parts }: RouteRequest): Promise<void> {
  await ctx.uploadsReady;
  if (parts.length === 2 && req.method === "POST") return sendJson(res, 201, { id: await ctx.uploads.create() });
  const rel = url.searchParams.get("path") ?? "";
  if (parts.length === 3 && req.method === "PUT") return sendJson(res, 200, { bytes: await ctx.uploads.put(parts[2]!, rel, req) });
  if (parts.length === 3 && req.method === "DELETE") {
    await ctx.uploads.remove(parts[2]!, rel);
    return sendJson(res, 200, { removed: true });
  }
  throw new HttpError(405, "method not allowed");
}

/** GET /api/models?provider=claude: models the agent offers over ACP (opens a session, no prompt) */
export async function handleModels(ctx: ServerContext, { res, url }: RouteRequest): Promise<void> {
  const { opts } = ctx;
  const provider = url.searchParams.get("provider") ?? "";
  if (!(ALL_PROVIDERS as string[]).includes(provider)) throw new HttpError(400, "unknown provider");
  return sendJson(res, 200, await (opts.listModels ?? listModels)(provider as ProviderId));
}

/** GET /api/setup?check=login&only=claude; POST /api/setup {onboarded, sessionsDir} */
export async function handleSetup(ctx: ServerContext, { req, res, url }: RouteRequest): Promise<void> {
  const { opts, sessions, evals, settingsFile } = ctx;
  if (req.method === "GET") {
    const only = (url.searchParams.get("only") ?? "").split(",").filter((p): p is ProviderId => (ALL_PROVIDERS as string[]).includes(p));
    const [agents, settings] = await Promise.all([
      checkAgents({ login: url.searchParams.get("check") === "login", only }),
      readSettings(settingsFile),
    ]);
    return sendJson(res, 200, {
      agents,
      onboarded: settings.onboarded === true,
      sessionsDir: sessions.sessionsDir,
      allowAgents: settings.allowAgents === true,
      agentBridge: opts.agentToken !== undefined ? mcpBridge() : null,
      sessionsDirChangeable: opts.sessionsDirChangeable === true,
    });
  }
  if (req.method === "POST") {
    const body = SetupSchema.safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, z.prettifyError(body.error));
    const { onboarded, sessionsDir, allowAgents, forecast } = body.data;
    if (sessionsDir !== undefined) {
      if (!opts.sessionsDirChangeable) throw new HttpError(403, "the sessions folder is fixed for this server");
      if (!path.isAbsolute(sessionsDir)) throw new HttpError(400, "sessions folder must be an absolute path");
      if (evals.activeId) throw new HttpError(409, "an evaluation is running; pause it before moving the sessions folder");
      await mkdir(sessionsDir, { recursive: true });
      sessions.setSessionsDir(sessionsDir);
      ctx.uploads = new UploadStore(path.join(sessionsDir, ".uploads"));
      ctx.uploadsReady = ctx.uploads.reset();
    }
    const saved = await writeSettings(
      { ...(onboarded !== undefined ? { onboarded } : {}), ...(sessionsDir ? { sessionsDir } : {}), ...(allowAgents !== undefined ? { allowAgents } : {}), ...(opts.devTools && forecast !== undefined ? { forecast } : {}) },
      settingsFile,
    );
    return sendJson(res, 200, { onboarded: saved.onboarded === true, sessionsDir: sessions.sessionsDir, allowAgents: saved.allowAgents === true });
  }
  throw new HttpError(405, "method not allowed");
}

/** PUT /api/roles/:id {title, summary, prompt}: save to the user folder; DELETE removes the user's file. */
export async function handleRoles(ctx: ServerContext, { req, res, parts }: RouteRequest): Promise<void> {
  const { opts } = ctx;
  const roleId = parts[2]!;
  const dirs = opts.configDirs ?? { builtin: BUILTIN_DIR, user: USER_DIR };
  if (req.method === "PUT") {
    const body = RoleBodySchema.safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, z.prettifyError(body.error));
    await saveUserRole({ id: roleId, ...body.data }, dirs);
    return sendJson(res, 200, { id: roleId, source: presetSource("roles", roleId, dirs) });
  }
  if (req.method === "DELETE") {
    await deleteUserRole(roleId, dirs);
    return sendJson(res, 200, { id: roleId, removed: true });
  }
  throw new HttpError(405, "method not allowed");
}
