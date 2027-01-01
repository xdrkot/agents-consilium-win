import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agyAnswer, AGY_PERMISSIONS, gemini, prepareAgyHome } from "../src/agents/antigravity.js";

let config: string;
beforeEach(async () => {
  config = await mkdtemp(path.join(os.tmpdir(), "consilium-agy-"));
  vi.stubEnv("CONSILIUM_CONFIG_DIR", config);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(config, { recursive: true, force: true });
});

describe("a Gemini seat", () => {
  it("drives the installed agy over ACP, without API keys", async () => {
    vi.stubEnv("AGY_PATH", "/opt/agy");
    const launch = await gemini.resolveAcp();
    expect(launch.command).toBe("/opt/agy");
    expect(launch.args).toEqual(["acp", "--gemini-dir", path.join(config, "antigravity-home"), "--include-default-customizations=false"]);
    for (const k of ["GEMINI_API_KEY", "GOOGLE_API_KEY"]) expect(k in launch.env! && launch.env![k] === undefined, k).toBe(true);
  });

  it("cannot write or run anything, whatever the person's own Antigravity allows", async () => {
    const file = path.join(await prepareAgyHome(), "antigravity-cli", "settings.json");
    const read = async () => JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    expect((await read()).permissions).toEqual(AGY_PERMISSIONS);
    expect(AGY_PERMISSIONS.deny).toEqual(expect.arrayContaining(["command(*)", "write_file(*)"]));
    // agy's own settings stay; permissions someone loosened there do not.
    await writeFile(file, JSON.stringify({ theme: "dark", permissions: { allow: ["command(*)"] } }));
    await Promise.all([prepareAgyHome(), prepareAgyHome(), prepareAgyHome()]);
    expect(await read()).toEqual({ theme: "dark", permissions: AGY_PERMISSIONS });
    expect(gemini.acpRequiredMode).toBe("default");
  });

  it("takes the answer from the last result event", () => {
    const lines = [{ event: "init" }, { event: "step_update", text: "…" }, { event: "result", result: { status: "SUCCESS", response: "OK" } }].map((x) => JSON.stringify(x)).join("\n");
    expect(agyAnswer(`log line\n${lines}\n`)).toMatchObject({ status: "SUCCESS", response: "OK" });
    expect(agyAnswer(JSON.stringify({ event: "result", status: "ERROR", error: "quota" }))).toMatchObject({ error: "quota" });
    expect(agyAnswer("nothing")).toBeNull();
  });
});
