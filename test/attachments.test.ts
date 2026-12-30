import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { AcpAgent } from "../src/agents/acp-agent.js";
import { allAttachments, attachmentBlocks, attachmentsFor, materialsText, MAX_IMAGE_BYTES } from "../src/materials/attachments.js";
import type { Material } from "../src/materials/materials.js";
import { fakeAcpAgent } from "./fakes/fake-acp-agent.js";

const file = (p: string, bytes = 10): Material => ({ path: p, source: p, kind: "file", bytes });

describe("attachmentsFor", () => {
  it("keeps PDFs and images within the caps", () => {
    const list = attachmentsFor(
      [
        file("materials/a.pdf"),
        file("materials/b.PNG"),
        file("materials/notes.md"),
        file("materials/huge.jpg", MAX_IMAGE_BYTES + 1),
        { path: "materials/url-1.md", source: "https://x", kind: "url", bytes: 5 },
      ],
      "/w",
    );
    expect(list.map((a) => [a.path, a.mimeType, a.abs])).toEqual([
      ["materials/a.pdf", "application/pdf", path.resolve("/w/materials/a.pdf")],
      ["materials/b.PNG", "image/png", path.resolve("/w/materials/b.PNG")],
    ]);
  });
});

describe("AcpAgent attachments", () => {
  async function setup(caps: { image?: boolean; embeddedContext?: boolean } | undefined, pdfBlocks: boolean) {
    const workdir = await mkdtemp(path.join(os.tmpdir(), "consilium-att-"));
    await mkdir(path.join(workdir, "materials"));
    await writeFile(path.join(workdir, "materials/a.pdf"), "%PDF-1.4");
    await writeFile(path.join(workdir, "materials/b.png"), "png");
    const fake = fakeAcpAgent([{ chunks: ["ok"] }], caps ? { promptCapabilities: caps } : {});
    const agent = new AcpAgent({ name: "f", workdir, pdfBlocks, connect: (app) => app.connect(fake.app) });
    await agent.start();
    const attachments = attachmentsFor([file("materials/a.pdf"), file("materials/b.png")], workdir);
    const r = await agent.send("look", { attachments });
    await agent.close();
    return { r, log: fake.log, workdir };
  }

  it("sends images and PDFs as content blocks when the agent accepts them", async () => {
    const { r, log, workdir } = await setup({ image: true, embeddedContext: true }, true);
    expect(log.prompts).toEqual(["look"]);
    expect(log.blocks[0]).toEqual([`resource:application/pdf:${pathToFileURL(path.join(workdir, "materials/a.pdf"))}`, `image:image/png:${pathToFileURL(path.join(workdir, "materials/b.png"))}`]);
    expect(r.attached).toEqual(["materials/a.pdf", "materials/b.png"]);
  });

  it("keeps PDFs as paths for agents that do not read PDF blobs", async () => {
    const { r, log } = await setup({ image: true, embeddedContext: true }, false);
    expect(log.blocks[0]).toEqual([expect.stringMatching(/^image:image\/png:/)]);
    expect(r.attached).toEqual(["materials/b.png"]);
  });

  it("sends plain text when the agent advertises no prompt capabilities", async () => {
    const { r, log } = await setup(undefined, true);
    expect(log.blocks[0]).toEqual([]);
    expect(r.attached).toBeUndefined();
  });
});

describe("materials for an agent without file tools", () => {
  const folder = async (files: Record<string, string | Buffer>) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "consilium-inline-"));
    await mkdir(path.join(dir, "materials"), { recursive: true });
    const list: Material[] = [];
    for (const [name, data] of Object.entries(files)) {
      await writeFile(path.join(dir, "materials", name), data);
      list.push(file(`materials/${name}`, Buffer.byteLength(data)));
    }
    return allAttachments(list, dir);
  };

  it("are given as text, once, and only to that agent", async () => {
    const list = await folder({ "notes.md": "the budget is 40", "plan.pdf": "%PDF" });
    const caps = { image: true, embeddedContext: true };
    const gpt = await attachmentBlocks(list, { ...caps, text: true });
    expect(gpt.blocks).toHaveLength(1);
    expect(gpt.blocks[0]).toMatchObject({ type: "text", text: expect.stringContaining("the budget is 40") });
    expect(gpt.attached).toEqual(["materials/notes.md"]);
    // Claude opens the files itself: text twice would only spend tokens.
    expect((await attachmentBlocks(list, { ...caps, pdf: true })).attached).toEqual(["materials/plan.pdf"]);
  });

  it("name what does not fit or is not text, instead of leaving it out silently", async () => {
    const list = await folder({ "a.md": "short", "big.md": "x".repeat(500), "data.bin": Buffer.from([1, 0, 2]), "z.md": "last" });
    const { text, attached } = await materialsText(list, [], 100);
    expect(attached).toEqual(["materials/a.md", "materials/z.md"]);
    expect(text).toMatch(/Not shown.*materials\/big\.md, materials\/data\.bin/);
  });
});
