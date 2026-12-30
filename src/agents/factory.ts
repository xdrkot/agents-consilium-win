import { AcpAgent } from "./acp-agent.js";
import type { ConsiliumAgent } from "./agent.js";
import { HeadlessAgent } from "./headless-agent.js";
import { environmentReady } from "../process/environment.js";
import { PROVIDERS, type ProviderId } from "./providers.js";

export interface AgentRequest {
  name: string;
  provider: ProviderId;
  /** One of the provider's models; absent: the one its CLI starts with. */
  model?: string;
  transport: "acp" | "headless";
  workdir: string;
  /** A Deep Research session that may spawn read-only research subagents. */
  subagents?: boolean;
  /** Standing instructions (the participant's role), kept as a system prompt by agents that support it. */
  instructions?: string;
  /** An ACP session from an interrupted run to continue, when the agent can resume it. */
  resumeSessionId?: string;
}

export type AgentFactory = (req: AgentRequest) => Promise<ConsiliumAgent>;

/** The provider's ACP agent with everything that locks it down; the caller starts it. */
export async function acpAgent(req: Omit<AgentRequest, "transport">): Promise<AcpAgent> {
  const spec = PROVIDERS[req.provider];
  const sessionMeta = spec.acpSessionMetaFor?.(req.model, { subagents: req.subagents });
  return new AcpAgent({
    name: req.name,
    workdir: req.workdir,
    launch: await spec.resolveAcp(),
    ...(sessionMeta ? { sessionMeta } : {}),
    ...(spec.acpRequiredMode ? { requiredModeId: spec.acpRequiredMode } : {}),
    model: req.model,
    modelSetAtLaunch: spec.acpModelAtLaunch === true,
    systemPrompt: req.instructions,
    pdfBlocks: spec.acpPdfBlocks === true,
    materialsInPrompt: spec.materialsInPrompt === true,
    ...(req.resumeSessionId ? { resumeSessionId: req.resumeSessionId } : {}),
  });
}

/** Real agents: ACP by default, one headless CLI call per turn when asked. */
export const createAgent: AgentFactory = async (req) => {
  await environmentReady();
  if (req.transport === "headless") return new HeadlessAgent(req.name, PROVIDERS[req.provider], req.workdir, req.model);
  return acpAgent(req);
};
