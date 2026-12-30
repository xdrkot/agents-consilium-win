# Consilium: full reference

[Українська](../uk/GUIDE.md) · **English**

This page collects every detail that did not fit into the [README](../../README.en.md): agent isolation, the desktop app, the command line, MCP, panels, the output format and the server API. The project's original plan (archived): [PLAN.md](PLAN.md).

## Requirements and checking the environment

- Node.js 22+
- [Claude Code](https://code.claude.com), signed in to your Claude plan: `claude auth login`
- Optional: Codex, signed in to ChatGPT (`codex login`), and Antigravity CLI, signed in to Google (`agy login`). Free plans work.

Every participant is a separate run of its agent's own program. Consilium finds `claude`, `codex` and `agy` on PATH or in the usual install folders, and on Windows also the Codex inside the ChatGPT app; `CLAUDE_CODE_EXECUTABLE`, `CODEX_PATH` and `AGY_PATH` name another one. The ACP adapters for Claude and Codex are ordinary dependencies and run on the same Node, so there is no `npx` and no shell script on the way; `agy acp` speaks ACP itself. npm downloads another copy of Codex with its adapter; Consilium never starts it, always yours, and the desktop packages leave it out.

Only a plan counts as signed in, never an API key (for Claude: `claude auth login`, or a `claude setup-token` token in `CLAUDE_CODE_OAUTH_TOKEN`). Consilium removes the `ANTHROPIC_*`, `OPENAI_*`, `CODEX_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY` keys and the switches to other clouds from the agents' environment, so nothing is billed per token.

Check that everything is ready:

```
npm install
npm run dev -- doctor                  # which agents are installed and signed in; --only gpt checks one
npm run dev -- doctor --live           # minimal real calls (spends a little of the limits)
npm run dev -- doctor --live --probe   # + reading a file, and that writing, commands and outside files are blocked
```

How each agent is kept to reading and searching:

- **Claude** starts without `CLAUDE.md`, your settings, hooks, auto memory and claude.ai connectors, and with five tools only: Read, Grep, Glob, WebSearch and WebFetch.
- **GPT** has web search and no shell, on every system: Codex reads files by running commands, and on Windows its sandbox cannot keep those inside one folder. So the text of the materials goes into its first prompt, up to 160 KB; what does not fit is named there, and PDFs are not sent. It runs in its own Codex folder, `~/.config/consilium/codex-home`, which holds a link to your sign-in and none of your `config.toml`, `AGENTS.md`, MCP servers or history.
- **Gemini** runs in its own Antigravity folder, `~/.config/consilium/antigravity-home`, without your rules, skills, permissions and history. There, commands and writing files are refused outright; other requests come to Consilium, which allows only reading inside the session folder, searching and the web.

## Web UI

```bash
npm start
```

The first run installs dependencies and builds the UI by itself, then the server starts and the browser opens. On macOS you can simply double-click `Consilium.command` in the project folder (the first time: right click → "Open"). To stop: Ctrl+C in the terminal window.

To look at the UI without spending subscriptions: `npm start -- --demo`.

What the UI has:

- **New question**: the question text, context (drag files or folders, pick them with a button, paste a link or path, or mention a space with `@`), the choice of panel, scenario, depth and number of rounds.
- **Chat**: the agents' answers live, what they are doing now (searching, reading files), the moderator's checks. Between rounds you can add a note for the participants, and an interrupted consilium can be continued.
- **Report**: the moderator's summary, sources, open questions, export to Markdown, PDF and `.zip`. After the report you can ask a participant or the moderator, or start a "What if" branch from any round.
- **Position map**: how each participant's confidence changed, who agreed with whom, theses by round.
- **Recurring consilium**: the same question daily, weekly or monthly, with a list of changes since the previous report.
- The sidebar: session history, spaces, decisions, subscription usage for the month and the current limits.

Each part is described in the [user guide](user/README.md).

## The desktop app

```
npm run desktop:dist      # packages for the system you are on, into release/
npm run desktop:dist:dev  # "Consilium Dev", into release-dev/
npm run desktop           # run without packaging, for development
```

| System | Package |
|---|---|
| Windows | an installer, `Consilium Setup <version>.exe` |
| macOS | `.dmg` and `.zip` (Apple Silicon) |
| Linux | `.deb` and `.tar.gz` |

The packages are not signed, so Windows and macOS warn on first launch ([signing on macOS](signing.md)). There are no automatic updates. An AppImage is not built: its files move on every start, so other agents could not be given the bridge's address.

Inside are the same server and web UI, but:
- files and folders are read in place, without uploading, and the system picker chooses them;
- sessions are stored in `Documents/Consilium` (another folder: the `CONSILIUM_SESSIONS` variable);
- on macOS and Linux PATH comes from your login shell, so the agents are found the same way as in the terminal;
- quitting during a consilium asks for confirmation, because the agents will stop;
- the first launch opens the setup: the agents and their sign-ins, the sessions folder, permissions and a trial consilium. The install and sign-in commands can be opened in a terminal;
- dictation exists on macOS only, and only when `npm run build:voice` was run before packaging (needs Xcode 26).

"Consilium Dev" installs next to the release and shares its settings, spaces and sessions folder. It writes the address for agents into `agent-api-dev.json` and adds the "Regenerate report" button, the evaluation and the launch forecast.

## Command line

```bash
npm run dev -- ask "Should our team move to GraphQL?"                        # expert panel
npm run dev -- ask "..." --panel economy -f ./docs -u https://example.com/spec  # with materials
npm run dev -- ask @question.md --panel smoke --rounds 1                      # question from a file
npm run dev -- ask "..." --interactive                                        # notes between rounds
npm run dev -- ask "..." --panel expert --scenario devils-advocate            # a scenario on top of another panel
npm run dev -- ask "..." --project ~/code/app                               # shared context pack from a project
npm run dev -- panels   # panels, roles and scenarios
npm run dev -- usage    # subscription usage for the month
```

`ask` options: `-p/--panel` (a preset or a path to YAML), `-s/--scenario`, `-f/--files` and `-u/--url` (can repeat), `-r/--rounds` (critique rounds), `-l/--language` (the question's language by default), `-t/--transport acp|headless`, `-i/--interactive`, `-d/--depth fast|standard|deep`, `--research <id,…>|all` (Deep Research before round 1), `--named` (the critique shows which model wrote what; anonymous by default), `-o/--out` (sessions folder), `--project <dir>` with `--selection librarian|keyword`, `--budget <KB>`, `--agent-notes`, `-y/--yes`.

### An existing project

If the question is about your project, add its folder as a space and mention it with `@` in the web UI, or pass it to `--project`. Participants don't see the whole project. The moderator as librarian (or keyword search, with no model) picks the README, the relevant documentation sections and, if needed, code within 160 KB. You check the list, and Consilium copies these fragments into the session's `materials/project/`. All participants read the same copy, and the pack's hash goes into the report. Agent files (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) are added only if you choose so, as a separate section. The design is described in [design/context-pack.md](design/context-pack.md).

## Starting a consilium from other AI agents (MCP)

Claude Code or any MCP client can start a consilium in the app itself, wait for it and get the report.

1. In the app: Agent settings › "Calls from other agents" › "Allow agents to start a consilium".
2. Copy the `claude mcp add …` command (or the JSON for another client) from that step and run it. It starts the bridge with the app's own executable, so it is the same on every system and needs no Node.js.

From the repository, after `npm run build`:

```
claude mcp add --scope user consilium -- node /path/to/consilium-app/dist/mcp/main.js
```

Tools: `consilium_options` (scenarios, panels, spaces), `consilium_create_space` (add a project folder as a space), `consilium_start`, `consilium_wait` (call until the status is done), `consilium_status`, `consilium_note` (a note during the consilium: `to: "all"` for all participants before the next critique round, `to: "moderator"` only for the moderator, to weigh the answers in the report), `consilium_ask` (after the report: a question to one participant or the moderator; `to` takes an id, a letter or a role), `consilium_stop`. `consilium_start` can take `moderatorBrief` right away, instructions for the moderator only. The answer holds the report text, the path to `report.md` and a `consilium://session/<id>/report` link that opens the report in the app.

The app (or `consilium serve`) writes the port and a separate token into `~/.config/consilium/agent-api.json` (mode 0600). That token only opens `/api/agent/*`: an agent sees only sessions that agents started, and cannot turn access on for itself. If the app is open, the session shows up in the sidebar right away. If it is closed, the bridge starts `consilium serve --headless` in the background without a window: it writes into the app's sessions folder and exits by itself after 10 minutes idle (log: `~/.config/consilium/headless.log`).

A session belongs to the space of the project it was started from: by `context.project`, otherwise by the agent's working folder (the client's MCP roots or the folder where the client started the bridge; Claude Code starts it in the project folder) or by the files passed. The deepest space wins, symlinks are resolved. The librarian does not run in this case.

Project context: an agent that already works in a project passes `context` (`project`, `items` with paths, line ranges and reasons, `summary`), and the server builds the shared pack from it with no librarian and no review. Files that look like secrets (`.env`, keys, certificates) never get into the index. If the agent names a space (`space`) instead, the app's librarian picks the context and waits for your approval.

## Panels

| Panel | Participants | What for |
|---|---|---|
| `expert` (default) | analyst (Sonnet), skeptic (Opus), pragmatist (Haiku) | general research of a question |
| `mixed` | analyst (Claude), skeptic (GPT), pragmatist (Gemini), one round, Claude moderates | independent companies, small enough for free plans |
| `economy` | analyst and pragmatist (Haiku), skeptic (Sonnet) | saves the limits |
| `debate` | "for" against "against", both Sonnet, moderator as judge | yes-or-no decisions |
| `devils-advocate` | analyst (Sonnet), pragmatist (Haiku), devil's advocate (Opus) | stress-testing the majority's position |
| `expert-panel` | engineer (Opus), economist and risk analyst (Sonnet) | views from different professional angles |
| `smoke`, `smoke-trio` | 2 or 3 participants, one round | a quick check that everything works |

A participant has a `provider` (`claude` when left out, `gemini` or `gpt`) and a `model` (for Claude `opus`, `sonnet`, `haiku`, `fable` or a full id; for the others an id from the app's list, which depends on the plan). Without `model` the agent's default answers. `moderator.fallback` writes the report when the moderator cannot: it is either another model of the same provider or another provider. Claude's 5-hour limit is shared by all its models, so only another provider helps with an empty plan.

Put your own roles, panels and scenarios into `~/.config/consilium/{roles,panels,scenarios}/*.yaml`: they override the built-in ones from `presets/`. A scenario is YAML with extra instructions on top of the shared engine (independent positions → critique → moderator's check → synthesis): sides (`stances`), instructions for the opening, the critique and the moderator's decision, its own report sections. A participant gets a side through the `stance` field in the panel.

The working methods for the first round are in `presets/skills/*.yaml`: `phases` says when a method applies, `roles` for which built-in roles (without it, for everyone), `text` is the full version and `short` the one for `fast` depth. A participant gets at most two. These files come only with the app; there is no user folder for them.

Your own panels can also be created, changed and imported in the app, on the "Participant panels" page. These are the same files: the panel id (the file name) stays the same after a rename, so `--panel` keeps working, and comments in the file are kept. The `spaces` field lists the spaces where the panel is offered first. An import always creates a new panel, writes only the settings, without comments, and does not carry `spaces` or `transport` over: someone else's file does not decide how agents are started.

## Output

Each session is stored in its own folder, `<date>-<question>/`. The app keeps them in `~/Documents/Consilium` or in the folder chosen in the agent settings. `ask` writes there too, or to `./sessions` if there is no such folder yet. `serve` without `-o` writes to `./sessions`.

- `report.md`: the moderator's report, the participants' positions, metadata;
- `transcript.json`: all turns, and for a "what if" branch also the session, round and condition it started from;
- `checkpoint.json`: the state after the last finished round, from which an interrupted consilium continues (gone once the report is written);
- `followups.json`: clarifications after the report, if there were any;
- `research/`: Deep Research dossiers;
- `links.json`: the result of checking the report's links;
- `limits.json`: how much of the subscription limits the consilium used;
- `materials/`: copies of the materials given.

The same sessions are visible in the web UI. Next to the session folders the app keeps `.sessions-index.json`, short summaries that make the session list open quickly. The sessions do not depend on it: delete it, and the app builds it again.

## Security

- Agents can search the internet and read only their session's materials. Writing files and running commands is forbidden to them.
- The web server listens only on `127.0.0.1` and lets in only with a one-time token, which `npm start` hands to the browser itself.

## Development

```bash
npm run check      # typecheck + lint + tests
npm run build      # core + web UI (dist/)
npm run dev -- doctor --live --probe  # + reading a file, write ban, web access over ACP
```

Web UI (Preact + Vite, `web/`): `npm run dev -- serve --no-token` in one terminal and `npm run dev:web` (Vite with a proxy to 4317) in another. Server options: `serve [--port <n>|0] [--host <address>] [--open] [--demo] [--no-token] [--headless] [--idle-exit <minutes>] [-o <folder>]` (`--host` takes local addresses only), the token can also be set with `CONSILIUM_TOKEN`, the port with `CONSILIUM_PORT`.

Server API (`:id` is the name of the session folder, or the id of a series or a space):

| Address | What it does |
|---|---|
| `GET /api/meta` | panels, scenarios, roles, version |
| `GET /api/usage`, `GET /api/models?provider=` | subscription usage and limits, an agent's models |
| `GET\|POST /api/setup` | the state of the agents and the settings |
| `GET\|POST /api/sessions`, `GET\|PUT\|DELETE /api/sessions/:id` | the list, a new consilium, one session, its title and pin, deleting it |
| `GET /api/search?q=` | search in the questions and reports of all sessions |
| `GET /api/sessions/:id/events` | live events (SSE) |
| `POST /api/sessions/:id/context` | approve the context the librarian picked |
| `POST /api/sessions/:id/model` | another model for a participant or moderator whose own is unavailable, or going on without one |
| `POST /api/sessions/:id/notes`, `…/stop`, `…/resume` | a note between rounds, stop, continue an interrupted one |
| `POST /api/sessions/:id/ask`, `…/branch`, `…/check-links` | a question after the report, a "What if" branch, a link check |
| `GET /api/sessions/:id/report.md`, `…/archive.zip`, `…/research/:name` | the report, the whole session, a dossier |
| `GET\|POST /api/series`, `GET\|PUT /api/series/:id`, `POST /api/series/:id/run` | recurring consiliums |
| `GET\|POST /api/decisions`, `PUT\|DELETE /api/decisions/:id`, `POST /api/decisions/:id/postpone` | decisions after reports and postponing a check |
| `GET\|POST /api/spaces`, `PUT\|DELETE /api/spaces/:id` | spaces |
| `PUT\|DELETE /api/roles/:id` | your own roles |
| `POST /api/panels`, `POST /api/panels/import`, `PUT\|DELETE /api/panels/:id` | your own panels, import from YAML |
| `GET /api/context/peek`, `POST /api/context/prepare` | a look at a project and picking its context |
| `POST /api/uploads`, `PUT\|DELETE /api/uploads/:id?path=` | context files from the browser |
| `/api/agent/*` | the separate access for MCP |

Requests that change something need the `X-Consilium: 1` header.
