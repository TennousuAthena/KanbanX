# KanbanX Technical Reference

[Back to README](../README.md) · [简体中文版](reference.zh-CN.md)

- [Installation & CLI](#installation--cli)
- [Demo Data](#demo-data)
- [MCP Tools](#mcp-tools)
- [Message Delivery & Hooks](#message-delivery--hooks)
- [Content Guardrails](#content-guardrails)
- [Storage & Security](#storage--security)
- [Architecture](#architecture)
- [Development](#development)
- [Limitations](#limitations)
- [Third-Party Notices](#third-party-notices)

## Installation & CLI

Requires **Node 26+** (tested on Node 26). Running the board server requires zero third-party runtime dependencies.

```sh
git clone https://github.com/TennousuAthena/KanbanX.git
cd KanbanX
```

Optional: run `npm link` to register `kanbanx` globally so `node server/board.mjs` can be shortened to `kanbanx`. If you develop KanbanX itself while using it daily, keep a separate stable checkout (for example `git worktree add --detach ~/.local/share/kanbanx main` or a dedicated clone) so branch switches and edits do not affect your active boards.

### Option 1: Unified Setup via magpie

When managing multiple agents through `magpie`, one command configures everything:

```sh
# Auto-detect installed clients (Claude Code, Codex, OpenCode, Cursor)
node server/board.mjs install magpie

# Or explicitly select target agents
node server/board.mjs install magpie claude,codex,opencode
```

This command sets `--local` (machine-local, excluded from cross-device sync), `router board direct` (each agent spawns its own process so it detects its own working directory), and `call-timeout=120`. It also attaches `board_peek` execution hooks for Claude Code and Codex when in scope (pass `--no-hooks` to skip hooks). Replace `install` with `uninstall` to remove both MCP config and hooks.

### Option 2: Standalone Clients

| Target | Command |
|---|---|
| Claude Code | `node server/board.mjs install claude` |
| Codex | `node server/board.mjs install codex` (on first launch, run `/hooks` and confirm) |
| OpenCode | `node server/board.mjs install opencode` |
| Cursor | `node server/board.mjs install cursor` |
| Hooks only | `node server/board.mjs install hooks [claude \| codex]` (when configuring MCP manually) |
| Other MCP clients | Add a local stdio MCP server running `node <repo-dir>/server/board.mjs` |

All client configurations point directly to the local repository directory (no copied files, so `git pull` updates take effect immediately). Existing config files are backed up in place before editing, and only KanbanX entries are added or removed. Replace `install` with `uninstall` to remove.

### Usage & Maintenance

No OS autostart service is required: the first agent tool call launches the background daemon automatically, and code updates roll over smoothly on the next session while preserving all data on disk.

```sh
node server/board.mjs open     # Ensure daemon is running and open the web UI
node server/board.mjs status   # Show running status, PID, and data directory
node server/board.mjs restart  # Restart the background daemon
node server/board.mjs stop     # Stop the background daemon
```

To override the data directory or port (default `4517`), set `BOARD_HOME` and `BOARD_PORT` before running `install`; custom values are propagated into the generated client configs.

## Demo Data

Opening `demo.html` offline showcases six real agent runs reconstructed from [demo/real.json](../demo/real.json) (tasks, input datasets, and user feedback were driven by test scripts; progress, decisions, and deliverables are recorded verbatim). Use the intro screen to inspect the homepage redesign report or replay two-agent collaboration on the market registration task. Simulated multi-board projects remain available under the top-left menu.

## MCP Tools

| Tool | Purpose |
|---|---|
| `board_open` | Call when starting, resuming, or taking over a board. Returns goal, constraints, decisions, and recent changes |
| `board_plan` | Break work into 3–7 user-understandable tasks |
| `board_update` | Report progress: start, current step, metric, completion, or failure |
| `board_result` | Submit deliverables: takeaway, key metrics, files, **verification method, and caveats** |
| `board_ask` | Ask for a decision with options, trade-offs, and a recommended choice |
| `board_wait` | Wait for user input when no other work can proceed; resumes immediately on reply |
| `board_decide` | Record decisions made autonomously by the agent or confirmed by the user in chat |
| `board_tell` | Notify of plan shifts, delays, cost overruns, anomalies, or side discoveries |
| `board_reply` | Reply to user comments or coordinate with other agents on the same board |
| `board_read` | Inspect full card details (and inline note images) |

## Message Delivery & Hooks

Because agents do not poll for user replies while executing, KanbanX uses three layers:

1. **Piggybacked on tool responses.** Every board tool response includes unread replies and user edits.
2. **In-flight hooks.** Claude Code and Codex support `board_peek` hooks that check after tool batches, inject new messages immediately, and nudge silent agents.
3. **Pre-action hold.** If an agent ignores an attached message, if you pause it, or if a deliverable already meets criteria without being submitted, the next action is held once until handled.

Before an agent stops, a final check verifies there are no unanswered comments, tasks left in `doing`, or completed work missing a `board_result`. Clients without hook support rely on layer 1 and are instructed to update at least every five minutes.

Sticky notes follow the same delivery path. Agents see attachment counts and local paths; calling `board_read` returns images inline (up to 4 images per call, ≤ 1.5 MB each, paths provided for the rest). New notes wake waiting agents immediately.

## Content Guardrails

Agent submissions are validated before appearing on the board:

- Overlong titles, vague completions ("done"), raw filenames, and unexplained jargon prompt immediate revision (at most two hints per call; terms already used by the user are allowed).
- Tone must be formal, objective, and factual — no blaming or commenting on how long the user was away. Blaming phrases are automatically rewritten or rejected.
- Numeric results without a verification method require one; metrics differing by ≥ 30% trigger a sanity check for duplicates or test data.
- Objective checks are computed by the server: word-count limits, threshold completion nudges, partial-month vs. full-month daily-average checks, and claiming completion while downstream tasks remain pending.
- Prohibitions placed in criteria are moved to constraints; duplicate submissions update existing cards unless embedded numbers differ.
- User-authored cards cannot be overwritten by agents (suggestions only).
- Switching agents or models preserves all decisions and pending threads on the board.

## Storage & Security

- **Data directory:** defaults to standard OS locations — `~/Library/Application Support/KanbanX` on macOS, `${XDG_DATA_HOME:-~/.local/share}/kanbanx` on Linux, and `%LOCALAPPDATA%\KanbanX` on Windows (if legacy `~/.agent-board` exists and the standard directory does not, it is kept automatically). Override with `BOARD_HOME` and `BOARD_PORT` (default `4517`).
- **Append-only logs:** one JSONL file per board; index/user state written atomically. Runtime log (`service.log`) rotates automatically at 2 MB.
- **Local-only access:** listens strictly on `127.0.0.1`, makes no external network calls, checks `Host`/`Origin`, and requires a per-instance random token. Other local OS users on the same machine can access the URL if they hold the token.
- **Media & file sandboxing:** note attachments live in `<data-dir>/media/<board>/` (≤ 200 MB per file, SHA-256 content-addressed deduplication, auto-swept 30 days after board deletion). SVG and HTML previews are sandboxed with strict CSP. The web UI can only read project files explicitly submitted by an agent inside its repository root.

## Architecture

```text
Agent ⇄ (MCP over stdio) server/board.mjs [one per session]
      ⇄ (local HTTP)      server/daemon.mjs [singleton background server]
      ⇄ (SSE)             Web UI (demo.html)
```

- **Single shared core:** `core/` derives state, layout, folding, dependency graphs, inbox items, and summaries with zero DOM access; both web UI and server import the same code.
- **Zero-dependency server:** implements both MCP protocol generations (`2026-07-28` stateless and legacy `initialize` handshake).
- **Same-connection hooks:** `board_peek` runs over the agent's existing MCP stdio connection (< 1 ms in benchmarks), requiring no separate session lookup.
- **Auto-launch & rollover:** starts on first use and swaps to newer code cleanly on the next session without dropping active sessions.
- **Known gateway behavior:** some API gateways drop mid-conversation system messages used by Claude Code hooks; KanbanX falls back to a pre-tool hold if an attached hook message goes unacknowledged.

## Development

The frontend uses TypeScript, Svelte 5, and Vite, bundling into a single offline `demo.html`.

```sh
npm install      # Only needed for frontend development / testing
npm run dev      # Live dev server
npm run build    # Rebuild demo.html (commit alongside UI changes)
npm test         # Typecheck, 133 integration checks, property tests, invariants, layer check (~30s)
npm start        # Start server and open browser
```

### Repository Layout

| Path | Contents |
|---|---|
| `core/` | Shared engine: event replay, layout, folding, dependency graph, inbox, summaries, Markdown, rule-based chat (`answers/`), types (`types.ts`) |
| `web/` | Frontend organized by UI area (`canvas/`, `cards/`, `notes/`, `edit/`, `panels/`, `wall/`, `lens/`, `views/`, `sidebar/`, `drawer/`, `chat/`, `popover/`, `mates/`, `ui/`, `main/`, `store/`, `live/`) |
| `demo/` | Sample boards, simulated agents, scenarios, and recorded real runs (`real.json`) |
| `server/` | `board.mjs` (MCP & CLI), `daemon.mjs` (HTTP/SSE daemon & hooks), `host.ts` (tool handlers & guardrails), `media.mjs` (attachments), `tools.mjs` (tool schemas/instructions), `install.mjs` (magpie & client installer) |
| `server/test/` | `check.mjs` (133 integration checks), `properties.mjs`, `invariants.mjs`; `run.mjs` & `judge.mjs` (live model benchmarks, consumes API quota) |
| `scripts/` | `icons.mjs`, `bloub.mjs`, `real.mjs`, `layers.mjs`, `bench.mjs` |
| `.claude-plugin/` | Optional Claude Code plugin manifest |
| `docs/` | Guides, benchmarks, design notes, invariants, and preview assets |

### Key Conventions

- **View-only components:** compute plain data in `xxxView()`, render via `show(el, Component, data)` so unchanged data skips DOM updates completely (no flicker during frequent agent updates). Use `clear()` / `drop()` when removing mounted containers.
- **Three zoom tiers:** fixed typography per tier with thresholds at 45% and 70% (`detail()` in `web/wall/wall.ts`); `--z` changes only across tiers to prevent text jitter during smooth zoom.
- **Direct canvas transforms:** camera pan/zoom, dragging, and edges bypass components and write directly per frame.
- **Strict layering:** `core/` never imports `web/` or accesses DOM APIs (`npm run test:layers` enforces this).
- **CSS order:** defined in `web/styles/index.css` (shared primitives first, feature areas after).
- **Icons & demo versioning:** increment `DEMO_NOW` in `web/main/boot.ts` when changing demo data. Keep `CARD_ICONS` (`core/icons.ts`) and `ICONS` (`server/tools.mjs`) in sync (`npm run check` verifies this). Add new Reicon symbols in `scripts/icons.mjs` and run `npm run icons`.

## Limitations

- No OS notifications when the browser tab is closed; updates appear on next visit.
- Messages to offline agents are queued until the next agent session opens the project; launching agents from the web UI is not supported.
- Tested on macOS with Node 26 and Chromium-based browsers. Windows, Linux, older Node versions, and Safari are untested; touch interactions are tested via emulation only.
- Offline `demo.html` stores attachments in browser storage (≤ 100 MB each; cleared if site data is cleared) and does not preview HEIC images (the live macOS server generates previews automatically).
- Cursor integration is implemented but has not been end-to-end tested live.
- In local live mode, the chat panel answers from board state via built-in rules and relays unknown questions to the working agent; LLM-backed board Q&A is currently enabled only when hosted inside magpie artifacts.

## Third-Party Notices

KanbanX uses the [Apache License, Version 2.0](../LICENSE). The [third-party notices](../THIRD_PARTY_NOTICES.md) cover the MIT-licensed Reicon icons, bloub avatars, and Svelte runtime. The build embeds these licenses in `demo.html`.
