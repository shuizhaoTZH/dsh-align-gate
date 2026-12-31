# dsh-preflight (Preflight — align, prepare, proceed)

[中文 README](README.md)

- Repository: <https://github.com/shuizhaoTZH/dsh-preflight>
- License: MIT (author `shuizhaoTZH`)
- Distribution: GitHub only — **not published to npm**
- Support scope: DSH `0.4.0-rc.2` only (verified on Windows x64); other DSH versions/platforms are unsupported for now

A DeepSeek Harness (DSH) Host plugin with an optional Web client UI. Before the agent starts a task, it restates the request on a native card and asks you to confirm it. When the material gate is off, confirming the restatement **auto-releases the task** (no second start-confirmation card). Structured question cards are used only for real decision points; when the material gate is on, materials are checked first. Directions/workflows (including hard read-only `review` and custom presets), scheduled-session exemption, `/align` controls and usage statistics are supported.

The plugin never calls a model itself. Everything is a deterministic state machine using DSH native cards and tools.

## Preview

| Direction menu (with grouped Logisim / experiment submenus) | Workflow menu |
| --- | --- |
| ![Direction menu](docs/images/direction-menu.png) | ![Workflow menu](docs/images/workflow-menu.png) |

## Install

Requirements: DSH **`0.4.0-rc.2`** only (verified on Windows x64) and Node.js `>=22`.

- Clone the repository: `git clone https://github.com/shuizhaoTZH/dsh-preflight.git`, run `pnpm install` in the directory, then add the directory in the DSH plugin manager (or use the local-bundle flow supported by your DSH version). `cordis.patch.yml` inserts the `preflight` row.
- Alternatively install this GitHub repository through the DSH plugin manager (there is no npm package).
- Alignment is on by default; the material gate is off by default. The Web client UI is optional; headless profiles still get the Host features.
- No custom icon file is provided; DSH uses its default plugin icon. This does not affect installation or behavior.

## Features

### Align before work

- `/align` provides a global/per-session alignment switch; “Start directly, no more questions” on the restatement card is a one-shot skip.
- `align_restate` restates the task as goal / deliverables / boundaries / acceptance for user confirmation.
- With the material gate off, confirming the restatement **auto-releases** the task (`started`) — no second start-confirmation card.
- With the material gate on, materials are checked first; ready/skip/assume also auto-releases the task.
- `align_questions` is called only when there are real decision points; with none, execute directly without `align_start`.

### Directions and workflows

- Directions and workflows are independent and freely combinable; set them via the composer menus or `/align area` and `/align workflow`.
- **Directions** (`template` field): experiments (report / design / design+report), Logisim digital circuits (MIPS CPU / timer / memory / general logic), software/plugins, drawings/engineering; plus “model suggests” and “no direction”. Each adds a short checklist and default material list.
- **Workflows**: `standard` (default, no extra delivery discipline), `lean` (docs updated once at the end), `consolidate` (final consolidation of multi-round changes), `single` (one authoritative version only), `review` (hard read-only). `standard` is the light default; `review` is the read-only heavy mode.
- **Custom presets**: “Manage custom…” in each menu opens a dialog to create/edit/delete custom directions and workflows; built-ins are read-only. Custom presets live in `$DSH_HOME/dsh-preflight/presets.json`, are shared across sessions, and survive restarts. See [Known limitations](#known-limitations) for fields and v1 limits.

### Gates and safety

- **Engine-level tool gate**: before release, only read-only tools and alignment tools are allowed; enforced by `ctx.tools.guard()`, not by prompt text alone.
- **`review` is hard read-only**: `review` uses an independent allowlist and blocks writes, modifying commands, subagents and other side-effecting tools even when alignment is released, `preAlignTools` includes write tools, or the session is a subagent.
- **Scheduled-session auto-exemption**: schedule deliveries mark the session `scheduleExempt` and skip the alignment gate; the next real user message or an explicit alignment toggle restores it. `review` still takes precedence. Disable with `exemptSchedule: false`.

### Materials and questions

- **Optional material gate (off by default)**: `align_materials` checks required/optional materials before or during a task; the list can come from the direction defaults or the model. Uploads go through the main composer/workspace, not inside cards.
- **Structured questions** (`align_questions`): default max 4 questions (configurable 1–6), default max 4 options each (configurable 2–6), with multi-select, custom input and a recommended option; the appended start question offers start/revise/cancel.
- When the material gate is on, final replies append a `## 成果验收单` acceptance checklist (✅/⚠️/❓ plus evidence/assumptions/unverified items); `/align standard` prints the current acceptance standard.

### UI and state

- **Composer controls**: the Web client renders Direction/Workflow menus and Align/Materials status in the `conversation.input.right` slot; draft, references and attachments are never read or rewritten. See [Input bar controls](#input-bar-controls) for details.
- **Persistent requirement card**: a compressed card is saved after restatement confirmation and injected while released; after restart the gate is fail-closed but the card and custom presets remain.
- **Native cards**: restatement, questions and material checks use DSH native cards; no card component is replaced.
- **Graphical config**: exported `Config` schema for the plugin detail/config editor (defaults, question/option counts, length limits, material gate, etc.).
- **Status feedback**: `/align status` shows mode, phase, material gate, direction/workflow; `/align stats` shows usage statistics.

### Token statistics

- **Provider-reported usage**: aggregates `assistant/message.usage` (requests, cache read/write, input/output, total) and shows the delta for the latest alignment/material-gate episode.
- **Plugin injection estimate**: character counts for restatement/questions/options/summary/materials/templates × `tokenEstimatePerChar`, showing waiting/released/off prompt estimates separately; it is not a tokenizer and does not use any billing API.
- The plugin never calls an auxiliary model; when alignment is off with no direction/non-standard workflow, no prompt section is injected; `/align off` hides all `align_*` tools.

## Commands

```text
/align                              toggle this session's alignment
/align on|off                       explicitly set this session
/align status                       show mode, phase, material gate, direction/workflow, stats
/align stats                        provider usage + plugin injection estimate
/align standard                     show the current acceptance standard
/align reset                        clear session override, use global default
/align default on|off               set runtime global default
/align materials [on|off|reset|status]
/align area [id|auto|none|delete <id>]
/align workflow [id|delete <id>]
/align template <id>                legacy alias (lean-change maps to workflow lean)
```

Flow when alignment is on:

1. **Confirm** → if the material gate is off, auto-release and execute; if on, check materials first, then auto-release.
2. **Request changes** → explain differences; the model merges feedback and re-states.
3. **Start directly, no more questions** → release immediately (skips material/question gates).
4. **Cancel** → stop.

Decision questions are asked only when there are real decision points. `align_start` is no longer required in the no-question path.

## Input bar controls

- Left to right in `conversation.input.right`: **Direction** menu, **Workflow** menu, segmented **Align** and **Materials** status.
- Menus are portaled to `document.body` (because the composer seat uses `will-change: transform`) and positioned above their trigger using fixed coordinates. Direction menu groups Logisim digital circuits and experiments into flyout submenus; “Manage custom…” opens the CRUD dialog.
- Menus/modals use DSH `--dsw-alias-*` theme tokens (background/text paired; primary button uses `--dsw-alias-button-primary-fill` and `--dsw-alias-label-primary-foreground`), support keyboard focus/↑↓/Esc and light/dark themes.
- Writes go through authenticated same-origin routes (`/dsh-preflight/toggle`, `/template`, `/workflow`, `/presets/save`, `/presets/delete`) and never touch the composer draft.

## Privacy and security

- **Local state**: `$DSH_HOME/dsh-preflight/state.json` stores session mode, direction/workflow, material results, statistics and the **compressed requirement card text** (goal, deliverables, boundaries, acceptance). `presets.json` stores custom presets. Legacy `$DSH_HOME/dsh-align-gate` files are copied once when missing; delete both current files to reset local state.
- **No telemetry/external calls**: the client only GETs the same-origin state route and POSTs the same-origin write routes; no API key is needed; POSTs do not carry the draft, references, attachments or conversation text.
- **Least privilege**: write routes require DSH Web auth, JSON content type, the `x-dsh-preflight: 1` header, an 8 KiB body limit and parameter/ID validation; `review` uses an independent read-only allowlist enforced by `ctx.tools.guard()`.

## Known limitations

- Files cannot be uploaded inside native cards; use the main composer or workspace.
- Custom presets support create/edit/delete through the dialog/HTTP routes; no import/export, standalone config editor, or ID rename on edit. Built-ins are immutable; invalid entries in `presets.json` are skipped on load.
- UI labels are currently Chinese only; locale files provide plugin metadata. Narrow sidebars with very large fonts may still crowd the toolbar; menus are fixed-position and close on scroll/resize.
- `lean` / `consolidate` / `single` delivery discipline is prompt/acceptance-level, not a hard tool gate; only `review` is hard read-only.
- The material gate relies on the model calling `align_materials`; the engine cannot judge material sufficiency or authenticity automatically.
- Alignment gates tool calls only; pure text Q&A/chat does not require the restatement flow.
- Subagents are exempt from the alignment gate (not from `review`); scheduled deliveries are exempt via `exemptSchedule`. Other automation sources must be listed in `exemptOrigins` or have alignment disabled.
- Client UI needs the Web client and `conversation.input.right` slot; supports and verified on DSH `0.4.0-rc.2` / Windows x64 only. Other DSH versions/platforms are untested and not supported.

## Development / test

```bash
pnpm install
node --check index.js
node --check client.js
node --check templates.js
node test/flow.test.mjs
```

`npm test` runs `node test/flow.test.mjs`. CI runs on Node 22 for Ubuntu and Windows, including syntax checks and `npm pack --dry-run`.

## Distribution and support

- License: MIT. Repository: <https://github.com/shuizhaoTZH/dsh-preflight>.
- GitHub distribution only; no npm package is published (`private: true` stays set).
- Only DSH `0.4.0-rc.2` is supported; no compatibility promise for other DSH versions or platforms.
- No custom icon; DSH default plugin artwork is used.
