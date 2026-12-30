import type { AgentErrorKind } from "./acp-agent.js";

const REFUSED =
  /credits_required|requires? (usage|extra) credits|switch to another model|model_not_found|(unknown|invalid|unsupported) model|model\b.{0,80}\b(not found|does not exist|(is )?not (available|supported)|unavailable|no longer available|deprecated)|(no|not have) access to (the |this )?model/i;
const PASSING = /overloaded|try again|temporar/i;

const USED_UP = /(usage|weekly|monthly|\d+-?(hour|day)|plan|free).{0,30}limit|quota.{0,40}(exceeded|exhausted|reached|used up)|(exceeded|exhausted).{0,60}quota/i;
/** A limit that opens again within the retries. */
const BRIEF = /per.?(minute|second)|again in \d+ ?(s|ms|sec)/i;

/** The plan's allowance is spent (on a free plan, often for days), so asking again in a minute cannot help. */
export function limitUsedUp(error?: { kind: AgentErrorKind; message: string }): boolean {
  return error?.kind === "rate_limit" && USED_UP.test(error.message) && !BRIEF.test(error.message);
}

/** The account or the provider refuses this model, so asking the same one again cannot help. */
export function modelRefused(error?: { kind: AgentErrorKind; message: string }): boolean {
  return !!error && error.kind !== "cancelled" && error.kind !== "timeout" && REFUSED.test(error.message) && !PASSING.test(error.message);
}
