import { Skel } from "./Skeleton";
import { useKept } from "../kept";
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { host } from "../host";
import { withTransition } from "../motion";
import { goBack, href, navigate } from "../router";
import type { AgentStatus, ProviderId, SessionSummary, SetupStatus } from "../types";
import { LIMIT_COLORS, limitsOf } from "../limitRows";
import { PROVIDER_NAMES } from "../model";
import { Logo } from "./Logo";
import { forgetModels } from "./ModelSelect";
import { t } from "../i18n";
import { mcpAddCommand } from "../system";
import { Back } from "./Back";
import { VoiceField } from "./Dictation";

const STEPS = ["Welcome", "Agents", "Sessions folder", "Agent permissions", "Calls from other agents", "Trial consilium"];
const DEMO_QUESTION = () => t("Should our team move from npm to pnpm?");

type Mark = "ok" | "warn" | "none" | "busy";

export function Onboarding({ sessions, onDone }: { sessions: SessionSummary[]; onDone: () => void }) {
  const [step, setStep] = useKept("step", 0);
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [checking, setChecking] = useState<"install" | "login" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checked = useRef(false);

  const ready = (setup?.agents ?? []).filter((a) => a.ready).map((a) => a.provider);

  /** Installed first (fast), then the sign-in check. */
  const check = async () => {
    setError(null);
    try {
      setChecking("install");
      setSetup(await api.setup());
      setChecking("login");
      setSetup(await api.setup({ login: true }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(null);
    }
  };

  useEffect(() => {
    void api.setup().then(setSetup, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (step === 1 && !checked.current) {
      checked.current = true;
      void check();
    }
  }, [step]);

  const go = (n: number) => withTransition(() => setStep(Math.max(0, Math.min(STEPS.length - 1, n))));
  /** Without an address: back to wherever the setup was opened from. */
  const finish = async (to?: string) => {
    await api.saveSetup({ onboarded: true }).catch(() => {});
    onDone();
    if (to) navigate(to, { replace: true });
    else goBack("/");
  };

  return (
    <div class="ob">
      <aside class="ob-steps" style="view-transition-name:ob-steps">
        <Back sessions={sessions} named />
        <div class="brand-row">
          <div class="brand">
            <Logo />
            <span>{t("Consilium")}</span>
          </div>
        </div>
        <ol>
          {STEPS.map((title, i) => (
            <li key={title} class={i === step ? "current" : i < step ? "done" : ""}>
              <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined}>
                <span class="ob-num">{i < step ? "✓" : i + 1}</span>
                {t(title)}
              </button>
            </li>
          ))}
        </ol>
        <button type="button" class="ob-later" onClick={() => void finish()}>
          {t("Set up later")}
        </button>
      </aside>
      <div class="ob-body">
        <main class="ob-main" key={step} style="view-transition-name:ob-main">
          <div class="ob-count">
            {t("Step {n} of {total}", { n: step + 1, total: STEPS.length })}
          </div>
          {error && <div class="error enter">{error}</div>}
          {step === 0 && <Welcome />}
          {step === 1 && (
            <div class="ob-stack">
              <h1>{t("Agents")}</h1>
              <p class="ob-text">{t("The participants run on the programs installed on this computer, each with your own sign-in. One agent is enough; models of several companies disagree more usefully. Consilium never sees your passwords, and API keys are not used.")}</p>
              {setup ? <AgentList agents={setup.agents} checking={checking} onCheck={check} onStatus={setSetup} /> : <AgentSkeleton />}
            </div>
          )}
          {step === 2 && setup && <Folder setup={setup} onChange={setSetup} />}
          {step === 3 && <Permissions />}
          {step === 4 && setup && <AgentAccess setup={setup} onChange={setSetup} />}
          {step === 5 && <Trial ready={ready} onStarted={(id) => void finish(href({ page: "session", id, tab: "stream" }))} />}
        </main>
        <footer class="ob-foot" style="view-transition-name:ob-foot">
          {step > 0 && (
            <button type="button" class="btn ghost" onClick={() => go(step - 1)}>
              {t("Back")}
            </button>
          )}
          <span style="flex:1" />
          {step === 0 && (
            <button type="button" class="btn" onClick={() => go(1)}>
              {t("Start setup")}
            </button>
          )}
          {step > 0 && step < STEPS.length - 1 && (
            <button type="button" class="btn" onClick={() => go(step + 1)}>
              {step === 3 ? t("Got it") : t("Next")}
            </button>
          )}
          {step === STEPS.length - 1 && (
            <button type="button" class="btn" onClick={() => void finish("/")}>
              {t("Open the composer")}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function Welcome() {
  return (
    <div class="ob-welcome">
      <div class="ob-logo">
        <Logo size={88} />
      </div>
      <h1>{t("Welcome to Consilium")}</h1>
      <p class="ob-lead">{t("You ask a question, several agents answer independently, critique each other's positions, and a moderator brings it all together in a report.")}</p>
      <ul class="ob-points">
        <li style="--c:var(--blue)">{t("Runs on your own Claude, ChatGPT and Google sign-ins, with no API keys.")}</li>
        <li style="--c:var(--orange)">{t("Everything runs on this computer, and sessions are saved in your folder.")}</li>
        <li style="--c:var(--purple)">{t("Setup takes a few minutes.")}</li>
      </ul>
    </div>
  );
}

function StatusMark({ mark, children }: { mark: Mark; children: string }) {
  return (
    <span class={`ob-mark ${mark}`}>
      {mark === "busy" ? (
        <span class="ob-spin" aria-hidden="true" />
      ) : (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          {mark === "ok" && <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />}
          {mark === "warn" && (
            <>
              <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M8 5v3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </>
          )}
          {mark === "none" && <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3" />}
        </svg>
      )}
      {children}
    </span>
  );
}

function AgentSkeleton() {
  return (
    <div class="card ob-row" aria-busy="true">
      <span class="skel-stack" style="gap:6px;flex:1">
        <Skel w="60%" h={14} />
        <Skel w="40%" h={10} />
      </span>
      {[0, 1].map((k) => (
        <div class="ob-cell" key={k}>
          <Skel w={64} h={10} />
          <Skel w={78} h={14} />
        </div>
      ))}
    </div>
  );
}

/** Every agent with its state, and the command for what is missing. Claude does most of the work, so it comes first; the others are optional. */
export function AgentList({ agents, checking, onCheck, onStatus }: { agents: AgentStatus[]; checking: "install" | "login" | null; onCheck: () => Promise<void>; onStatus: (s: SetupStatus) => void }) {
  const [waiting, setWaiting] = useState<ProviderId | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    void api.usage().then((u) => setNotes(Object.fromEntries(limitsOf(u).filter((l) => l.percent !== null).map((l) => [l.provider, l.details]))), () => {});
  }, []);
  // The models on offer belong to the plans that are signed in.
  const signedIn = agents.map((a) => a.signedIn).join();
  useEffect(() => forgetModels(), [signedIn]);
  // While a sign-in runs in a terminal, look again every few seconds.
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const tick = async () => {
      const s = await api.setup({ login: true }).catch(() => null);
      if (stop) return;
      if (s) onStatus(s);
      if (s?.agents.find((a) => a.provider === waiting)?.signedIn === true || Date.now() - started > 5 * 60_000) setWaiting(null);
      else timer = setTimeout(() => void tick(), 5000);
    };
    timer = setTimeout(() => void tick(), 4000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [waiting]);
  const ready = agents.filter((a) => a.ready).map((a) => PROVIDER_NAMES[a.provider]);
  return (
    <>
      {agents.map((a) => (
        <AgentCard key={a.provider} a={a} note={notes[a.provider]} checking={checking} waiting={waiting === a.provider} onOpened={() => setWaiting(a.provider)} />
      ))}
      {ready.length > 0 && (
        <div class="ob-banner good enter">
          <b>{t("Ready: {names}.", { names: ready.join(", ") })}</b>
        </div>
      )}
      <div>
        <button type="button" class="btn ghost small" onClick={() => void onCheck()} disabled={checking !== null}>
          {checking ? t("Checking…") : t("Check again")}
        </button>
      </div>
    </>
  );
}

function AgentCard({ a, note, checking, waiting, onOpened }: { a: AgentStatus; note?: string; checking: "install" | "login" | null; waiting: boolean; onOpened: () => void }) {
  const optional = a.provider !== "claude";
  const install: [Mark, string] =
    checking === "install" && !a.version
      ? ["busy", t("checking")]
      : !a.installed
        ? ["none", t("not found")]
        : a.outdated
          ? ["warn", t("{v}, update to {min}", { v: a.version ?? "", min: a.outdated.version })]
          : ["ok", a.version ?? t("yes")];
  const login: [Mark, string] = !a.installed
    ? ["none", "—"]
    : a.signedIn === true
      ? ["ok", t("done")]
      : waiting
        ? ["busy", t("waiting for sign-in…")]
        : checking
          ? ["busy", t("checking")]
          : ["warn", a.signedIn === false ? t("required") : t("unknown")];
  return (
    <>
      <div class="card ob-row enter" title={a.outdated ? t(a.outdated.why) : undefined}>
        <span class="ob-dot" style={`background:${LIMIT_COLORS[a.provider]}`} aria-hidden="true" />
        <div class="ob-agent">
          <b>
            {PROVIDER_NAMES[a.provider]}
            {optional && <span class="muted"> · {t("optional")}</span>}
          </b>
          <span>
            {a.product} · {t(a.plan)}
          </span>
          {a.ready && note && <span>{note}</span>}
        </div>
        <div class="ob-cell">
          <span>{t("Installed")}</span>
          <StatusMark mark={install[0]}>{install[1]}</StatusMark>
        </div>
        <div class="ob-cell">
          <span>{t("Sign-in")}</span>
          <StatusMark mark={login[0]}>{login[1]}</StatusMark>
        </div>
      </div>
      {!a.installed && !checking && (
        <div class="card ob-install enter">
          <span class="ob-note">{t("Consilium installs nothing by itself. Run this command in a terminal, then press “Check again”.")}</span>
          <CommandBox command={a.install} />
          <span class="ob-note">{t(a.installNote)}</span>
        </div>
      )}
      {a.installed && a.signedIn !== true && !checking && (
        <div class="card ob-install enter">
          {a.detail && <span class="ob-note">{t(a.detail)}</span>}
          <span class="ob-note">
            {t("Run in a terminal:")} {t(a.loginNote)}
          </span>
          <CommandBox command={a.login} onOpened={onOpened} />
        </div>
      )}
    </>
  );
}

export function CommandBox({ command, terminal = true, onOpened }: { command: string; terminal?: boolean; onOpened?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(command).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div class="ob-cmd">
      <code>{command}</code>
      <button type="button" class="btn ghost small" onClick={() => void copy()}>
        {copied ? t("Copied") : t("Copy")}
      </button>
      {terminal && host.openTerminal && (
        <button type="button" class="btn small" onClick={() => void host.openTerminal!(command).then((ok) => (setOpened(ok), ok && onOpened?.()))}>
          {opened ? t("Opened") : t("Open in a terminal")}
        </button>
      )}
    </div>
  );
}

/** The sessions folder and, in the desktop app, a way to choose another. */
export function useSessionsFolder(setup: SetupStatus, onChange: (s: SetupStatus) => void) {
  const [error, setError] = useState<string | null>(null);
  const change = async () => {
    const [dir] = (await host.pickPaths?.({ files: false, folders: true })) ?? [];
    if (!dir) return;
    try {
      const saved = await api.saveSetup({ sessionsDir: dir });
      onChange({ ...setup, sessionsDir: saved.sessionsDir });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return { shown: setup.sessionsDir.replace(/^(\/Users|\/home|[A-Za-z]:\\Users)[\\/][^\\/]+/, "~"), error, change: setup.sessionsDirChangeable && host.pickPaths ? change : undefined };
}

function Folder({ setup, onChange }: { setup: SetupStatus; onChange: (s: SetupStatus) => void }) {
  const { shown, error, change } = useSessionsFolder(setup, onChange);
  return (
    <div class="ob-stack">
      <h1>{t("Where to keep sessions")}</h1>
      <p class="ob-text">{t("Each consilium is a separate folder with the transcript, the report and copies of the materials.")}</p>
      <div class="card ob-folder">
        <div class="ob-install-head">
          <div class="ob-agent">
            <b>{t("Sessions folder")}</b>
            <span>{shown}</span>
          </div>
          {change && (
            <button type="button" class="btn ghost small" onClick={() => void change()}>
              {t("Change…")}
            </button>
          )}
        </div>
        <pre class="ob-tree">{`${shown}${shown.includes("\\") ? "\\" : "/"}\n└ 2026-12-07-pnpm-migration/\n   ├ transcript.json\n   ├ report.md\n   └ materials/`}</pre>
        {!setup.sessionsDirChangeable && <span class="ob-note">{t("The folder was set when the server started (option -o).")}</span>}
        {error && <div class="error">{error}</div>}
      </div>
    </div>
  );
}

function Permissions() {
  return (
    <div class="ob-stack">
      <h1>{t("What agents can do")}</h1>
      <p class="ob-text">{t("Agents only think and search. Your own CLI settings, hooks and plugins are not loaded in a session.")}</p>
      <div class="ob-perms">
        <div class="card">
          <h2>{t("Allowed")}</h2>
          <ul class="ob-list ok">
            <li>{t("Read the files, folders and URLs you provide")}</li>
            <li>{t("Search and read web pages")}</li>
          </ul>
        </div>
        <div class="card">
          <h2>{t("Not allowed")}</h2>
          <ul class="ob-list no">
            <li>{t("Write or change files")}</li>
            <li>{t("Run commands")}</li>
            <li>{t("Read anything outside the session materials")}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Lets Claude Code and other MCP clients start a consilium here and get the report back. */
export function AgentAccess({ setup, heading = true, onChange }: { setup: SetupStatus; heading?: boolean; onChange: (s: SetupStatus) => void }) {
  const [error, setError] = useState<string | null>(null);
  const toggle = async (allowAgents: boolean) => {
    try {
      const saved = await api.saveSetup({ allowAgents });
      onChange({ ...setup, allowAgents: saved.allowAgents });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const bridge = setup.agentBridge;
  const config = bridge ? JSON.stringify({ mcpServers: { consilium: bridge } }, null, 2) : "";
  return (
    <div class="ob-stack">
      {heading && <h1>{t("Calls from other agents")}</h1>}
      <p class="ob-text">
        {t("Claude Code or another agent with MCP support can start a consilium here with a scenario, wait for it and get the report with a link that opens it in Consilium. Each such run shows in the sidebar with the agent's mark, and a space's context still waits for your approval.")}
      </p>
      <div class="card ob-folder">
        <label class="menu-row field-switch">
          <span>
            <b>{t("Allow agents to start a consilium")}</b>
            <br />
            <span class="hint muted">{t("Agents will spend your subscription limits, like a regular consilium.")}</span>
          </span>
          <input type="checkbox" role="switch" class="switch" checked={setup.allowAgents} disabled={!bridge} onChange={(e) => void toggle((e.target as HTMLInputElement).checked)} />
        </label>
        {!bridge && <span class="ob-note">{t("This server was started without agent access.")}</span>}
        {error && <div class="error">{error}</div>}
      </div>
      {bridge && setup.allowAgents && (
        <div class="card ob-folder enter">
          <b>Claude Code</b>
          <CommandBox command={mcpAddCommand(bridge)} terminal={false} />
          <b style="margin-top:8px">{t("Other agents (MCP config)")}</b>
          <pre class="ob-tree">{config}</pre>
          <span class="ob-note">{t("If Consilium is open, the new session shows up here right away. If it is closed, the consilium runs in the background without a window, and the report lands in this same sessions folder.")}</span>
        </div>
      )}
    </div>
  );
}

/** The smallest real consilium the ready agents can hold: two short seats of one provider, one critique round. */
function trialPanel(ready: ProviderId[]) {
  const provider = ready.includes("claude") ? undefined : ready[0];
  return provider ? { participants: [{ id: "analyst", provider, role: "analyst" }, { id: "skeptic", provider, role: "skeptic" }], moderator: { provider } } : {};
}

function Trial({ ready, onStarted }: { ready: ProviderId[]; onStarted: (id: string) => void }) {
  const [mode, setMode] = useState<"demo" | "real">("demo");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } =
        mode === "demo"
          ? await api.start({ question: DEMO_QUESTION(), panel: "smoke", rounds: 1, demo: true })
          : await api.start({ question: question.trim(), panel: "smoke", rounds: 1, ...trialPanel(ready) });
      onStarted(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div class="ob-stack">
      <h1>{t("Try your first consilium")}</h1>
      <button type="button" class="scenario ob-choice" aria-pressed={mode === "demo"} onClick={() => setMode("demo")}>
        <b>{t("Demo")}</b>
        <span>{t("Demo agents discuss moving to pnpm. Shows the rounds, the critique and the report. No limits are spent.")}</span>
        <em>{t("0 calls · ~1 min")}</em>
      </button>
      <button
        type="button"
        class="scenario ob-choice"
        aria-pressed={mode === "real"}
        disabled={!ready.length}
        onClick={() => setMode("real")}
        title={ready.length ? undefined : t("Needs an agent installed and signed in.")}
      >
        <b>{t("A real short question")}</b>
        <span>{!ready.length ? t("Needs an agent installed and signed in.") : ready.includes("claude") ? t("Sonnet and Haiku, one critique round.") : t("Two {name} agents, one critique round.", { name: PROVIDER_NAMES[ready[0]!]! })}</span>
        <em>{t("~5 calls · ~3 min")}</em>
      </button>
      {mode === "real" && (
        <VoiceField>
          <textarea
            data-voice="text"
            aria-label={t("Your question")}
            class="ob-question enter"
            rows={2}
            value={question}
            placeholder={t("Your question")}
            onInput={(e) => setQuestion((e.target as HTMLTextAreaElement).value)}
          />
        </VoiceField>
      )}
      {error && <div class="error">{error}</div>}
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
        <button type="button" class="btn" disabled={busy || (mode === "real" && !question.trim())} onClick={() => void start()}>
          {busy ? t("Starting…") : mode === "demo" ? t("Start the demo") : t("Start the consilium")}
        </button>
        <span class="ob-note">{host.platform ? t("You can open the onboarding again: menu File › Agent settings.") : t("You can open the onboarding again from the sidebar.")}</span>
      </div>
    </div>
  );
}
