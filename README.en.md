<div align="center">

**English** · [Українська](README.md)

# Consilium

![systems](https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-1f2937)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-3c873a?logo=node.js&logoColor=white)

[Features](#features) · [Start](#start) · [What is different](#what-is-different-in-this-version) · [Documentation](docs/en/README.md)

</div>

Several AI agents research your question in different roles and critique each other, while a moderator checks the arguments and writes a short summary. You get an answer, a confidence level and an honest list of disagreements.

It runs on macOS, Windows and Linux, through the programs you already have and your own sign-ins: Claude Code, and if you like, ChatGPT (Codex) and Google Antigravity, free plans included. There are no API keys.

## Features

<table>
<tr>
<td width="33%" valign="top">

**`01` Roles, not a chat**<br>
Analyst, skeptic, pragmatist, experts or debate sides. 2 to 6 participants at the table, and any role can go to any Claude, Gemini or GPT model.

</td>
<td width="33%" valign="top">

**`02` Honest critique**<br>
Participants see each other's positions and change their minds only when convinced. Critique can be anonymous.

</td>
<td width="33%" valign="top">

**`03` Deep Research**<br>
Before the discussion, participants research the question on their own and write dossiers with sources.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**`04` Knows your project**<br>
Mention a space with `@`, and the librarian builds the same context pack for everyone. You review the list before the start.

</td>
<td width="33%" valign="top">

**`05` Called by other agents (MCP)**<br>
Claude Code or another agent calls a consilium itself, pass context and notes, and get the report back.

</td>
<td width="33%" valign="top">

**`06` Answer first**<br>
Short, with a confidence level, then agreements, disagreements, tables, charts and a position map. Export to Markdown, PDF and .zip.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**`07` Questions after the report**<br>
Ask one participant or the moderator to clarify something: they remember the whole discussion, and the report stays the same.

</td>
<td width="33%" valign="top">

**`08` "What if" branch**<br>
Go back to any round, add a new condition, and the participants carry on from there. The original session does not change.

</td>
<td width="33%" valign="top">

**`09` Recurring consilium**<br>
The same question daily, weekly or monthly, with a list of what changed since the previous report.

</td>
</tr>
</table>

## How it works

1. You ask a question and add files, links or a project if you like.
2. Every participant takes a position on its own.
3. They read each other's positions, critique them and change their minds only when convinced.
4. The moderator, who does not vote, weighs the arguments and writes the report.

## When it helps

| Situation | What you ask | Scenario |
|---|---|---|
| Architecture decision | "Should we move to GraphQL?" | `debate` |
| Finding risks | A release plan or design doc | `devils-advocate` |
| Research | A question with several professional angles | `expert-panel` |
| Reviewing code or docs | `@my-project` plus a question | `standard` |

### One chat vs. a consilium

| | One chat | Consilium |
|---|:---:|:---:|
| Points of view | 1 | **2–6 + moderator** |
| Someone hunts for weak spots | — | ✓ |
| Disagreements and confidence are visible | — | ✓ |
| Cost | a plan | the plans you already have |

## Start

1. Install and sign in to at least one agent. Claude does most of the work in the built-in panels; the other two are optional, and their free plans are enough for a seat.

   | Agent | What to install | Sign-in |
   |---|---|---|
   | Claude | [Claude Code](https://code.claude.com), with a Claude plan | `claude auth login` |
   | GPT | the ChatGPT app for Windows, or `npm install -g @openai/codex` | `codex login` |
   | Gemini | [Antigravity CLI](https://antigravity.google/docs/cli/install) (`agy`); the Antigravity app does not bring it | `agy login` |

2. Install Node.js 22 or newer.
3. In this folder:

```
npm start              # installs what is needed, builds and opens the browser
npm start -- --demo    # the same with scripted agents, no limits spent
```

On Windows you can double-click `Consilium.cmd`, on macOS `Consilium.command`.

To build a desktop app for the system you are on (an installer on Windows, a `.dmg` on macOS, a `.deb` and a `.tar.gz` on Linux): `npm run desktop:dist`. See [Running and building](docs/en/BUILD.md).

## What is different in this version

This is a rework of [Nuclominus/consilium-app](https://github.com/Nuclominus/consilium-app) 0.9.1 by Roman Kosko, which runs on macOS with Claude, Gemini and GPT.

| | Original | This version |
|---|---|---|
| Systems | macOS (Apple Silicon) | macOS, Windows, Linux |
| Agents | Claude, Gemini, GPT | Claude; Gemini and GPT as optional seats |
| Access | subscriptions or API keys | your own sign-ins only, free plans included |
| Built-in panels | three companies at one table | Claude models, and one "Mixed panel" of three companies |
| Dictation, automatic updates | macOS | dictation on macOS when its helpers are built; no automatic updates |

Models of one family share training, so they are likelier to share a blind spot than models of three companies. The **Mixed panel** is there for that: agreement between Claude, GPT and Gemini says more.

**Free plans are small.** The free ChatGPT plan has one limit for 30 days, and Antigravity's free plan one for a week. So the Mixed panel gives each of them one seat and one critique round, and Claude moderates. Settings › Limits shows what is left. When a plan runs out in the middle, Consilium does not keep asking it: you choose who takes the seat, and without an answer the discussion goes on without that participant.

**The sign-ins are yours alone.** Consilium starts your own, unmodified Claude Code, Codex and Antigravity CLI, and does not send your passwords or tokens anywhere. Anthropic's [terms](https://code.claude.com/docs/en/legal-and-compliance) keep subscription sign-in for a person's own, ordinary use; a product offered to other people needs API keys or an agreement with Anthropic. Google's [terms](https://antigravity.google/terms) allow other programs to drive the unmodified Antigravity CLI, and forbid using its sign-in without it.

## Security

- Agents can search the web and read only their own session's materials. They cannot write files or run commands.
- The agents start without your global instructions, memory, hooks and connectors: they know only what Consilium gives them.
- API keys and cloud settings in your environment are removed before an agent starts, so nothing is billed per token.
- The web server listens only on `127.0.0.1` and requires a one-time token.
- Agents that call Consilium over MCP use a separate token: only with your permission and only for their own runs.

## Learn more

- [Running and building](docs/en/BUILD.md): web UI, desktop packages, command line, development.
- [User guide](docs/en/user/README.md): how each part of the app works.
- [Full guide](docs/en/GUIDE.md): panels and scenarios, the command line, project context, starting a consilium from other agents over MCP, the server API.
- [Original plan (archived)](docs/en/PLAN.md) · [Context pack design](docs/en/design/context-pack.md) · [Signing and notarization](docs/en/signing.md)
- [All documentation](docs/en/README.md)

## License

MIT, see [LICENSE](LICENSE).
