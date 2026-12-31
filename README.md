<h1 align="center">
  <img src="docs/brand/KanbanX.png" width="112" height="112" alt=""><br>
  KanbanX
</h1>

<p align="center">English · <a href="README.zh-CN.md">简体中文</a></p>

A local-first infinite canvas and MCP server for managing multiple coding agents in parallel. Agents report progress, submit deliverables, and ask questions over MCP; you review, reply, and steer them live from the browser.

When multiple agents run across projects, execution is rarely the bottleneck — context switching, forgetting details after days away, and losing track of decisions are. KanbanX keeps state, changes, and pending decisions in one place.

![KanbanX overview](docs/preview.png)

- **Live project state.** Goals, constraints, decisions, each agent's current step, and root causes of blockers on one canvas.
- **Resume without re-reading logs.** Returning shows where you left off, what changed since then, and which boards need attention first.
- **Centralized decisions & reviews.** Answer questions, supply inputs, and audit decisions agents made on your behalf — replies reach running agents immediately.
- **In-place Q&A.** Ask about any card with cited sources; unanswered questions are relayed to the responsible agent.
- **Freeform notes & panels.** Drop images, video, files, and Markdown anywhere; organize boards across themed panels with archiving.

> Want to try it first? Open [`demo.html`](demo.html) directly in a browser — works completely offline with six real agent runs.

## Quick Start with an AI Agent

Paste this prompt into Claude Code, Codex, OpenCode, Cursor, or any coding agent (requires **Node 26+**, zero runtime dependencies):

```text
Set up KanbanX on this machine from https://github.com/TennousuAthena/KanbanX.git.
1. Check Node version (requires 26+; no runtime npm install needed).
2. Clone to a stable directory such as ~/.local/share/kanbanx (or reuse my existing clone if I already have one).
3. If `magpie` is installed, run `node server/board.mjs install magpie` (or specify my active agents). Otherwise run `node server/board.mjs install <claude|codex|opencode|cursor>` for the client I use.
4. Optionally link the `kanbanx` CLI (`npm link` or symlink `server/board.mjs` into `~/.local/bin/kanbanx`), then run `node server/board.mjs open` to launch and verify the board.
Do not configure OS autostart services; KanbanX starts on demand when agents connect.
```

## Manual Setup

```sh
git clone https://github.com/TennousuAthena/KanbanX.git
cd KanbanX

# With magpie (unified MCP manager):
node server/board.mjs install magpie

# Or standalone client (claude | codex | opencode | cursor):
node server/board.mjs install claude

# Open the web UI (or start working in any project — agents launch it automatically):
node server/board.mjs open
```

Run `npm link` to use `kanbanx` instead of `node server/board.mjs`. Replace `install` with `uninstall` to remove.

## Documentation

| Document | Contents |
|---|---|
| [Full Reference](docs/reference.md) | Detailed installation, CLI & magpie setup, MCP tools, hooks & delivery, content checks, storage & security, architecture, development, limitations |
| [详细文档（中文）](docs/reference.zh-CN.md) | Complete Simplified Chinese technical & development reference |
| [User Guide（中文）](docs/guide.md) | Workflows, views, chat, notes, panels, zooming, and keyboard shortcuts |
| [Agent Benchmarks（中文）](docs/testing.md) | Real-world evaluations on Claude Sonnet, GLM, DeepSeek, and other models |
| [Design Notes（中文）](docs/design.md) | Design principles and research references |
| [Invariants & Verification（中文）](docs/invariants.md) | Formal invariants, counterexamples, and automated property/model checks |

## License

KanbanX is licensed under the [Apache License, Version 2.0](LICENSE).

The [Reicon](https://reicon.dev) interface icons, [bloub](https://github.com/meowsora/bloub) avatars, and [Svelte](https://svelte.dev) runtime retain their MIT licenses. See [third-party notices](THIRD_PARTY_NOTICES.md). The standalone `demo.html` includes all license texts.
