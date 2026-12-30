# Running and building

**English** · [Українська](../uk/BUILD.md)

Everything else (agent isolation, MCP, panels, the server API) is in the [reference guide](GUIDE.md).

## Requirements

- Node.js 22+
- At least one agent, signed in: Claude Code (`claude auth login`), Codex (`codex login`) or Antigravity CLI (`agy login`)

The commands are the same on macOS, Windows and Linux.

## Web UI

```
npm start              # installs dependencies, builds and opens the browser
npm start -- --demo    # try the UI without spending any limits
```

You can double-click `Consilium.cmd` on Windows or `Consilium.command` on macOS (the first time there: right-click → Open). Stop it with Ctrl+C in the terminal window.

## Desktop packages

```
npm run desktop:dist      # packages for this system, into release/
npm run desktop:dist:dev  # "Consilium Dev", into release-dev/, installs next to the release
npm run desktop           # run without packaging, for development
```

- **Windows**: an installer. The NSIS tool cannot open paths longer than 260 characters: build in a folder with a short path, such as `C:\code\consilium`.
- **macOS**: a `.dmg` and a `.zip` for Apple Silicon. For dictation run `npm run build:voice` first (Xcode 26 or later). [Signing](signing.md) is optional.
- **Linux**: a `.deb` and a `.tar.gz`.

Each system builds its own packages. The agents are not inside them: the app starts the ones you have installed.

## Command line

```
npm run dev -- doctor                                         # is everything ready
npm run dev -- doctor --live                                  # minimal real calls
npm run dev -- ask "Should we move to GraphQL?"               # a consilium in the terminal
npm run dev -- ask "..." --panel debate --project ~/code/app  # a debate with project context
npm run dev -- panels                                         # panels, roles and scenarios
```

All `ask` options are listed in the [reference guide](GUIDE.md#command-line).

## Development

```
npm run check   # typecheck + lint + tests
npm run build   # core + web UI into dist/
```

Web UI (Preact + Vite, `web/`) with hot reload: `npm run dev -- serve --no-token` in one terminal and `npm run dev:web` in another.
