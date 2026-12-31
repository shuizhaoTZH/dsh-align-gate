# dsh-preflight (Preflight — align, prepare, proceed)

[中文 README](README.md)

- Repository: <https://github.com/shuizhaoTZH/dsh-preflight>
- License: MIT (author `shuizhaoTZH`)
- Distribution: GitHub only — **not published to npm**
- Support scope: DSH `0.4.0-rc.2` only (verified on Windows x64); other DSH versions/platforms are unsupported for now

A DeepSeek Harness (DSH) Host plugin with an optional Web client UI. Before the agent starts a task, it restates the request on a native card and asks you to confirm it. When the material gate is off, confirming the restatement **auto-releases the task** (no second start-confirmation card). Structured question cards are used only for real decision points; when the material gate is on, materials are checked first. Directions/workflows (including hard read-only `review` and custom presets), scheduled-session exemption, `/align` controls and usage statistics are supported.

The plugin never calls a model itself. Everything is a deterministic state machine using DSH native cards and tools.

## Install

Requirements: DSH **`0.4.0-rc.2`** only (verified on Windows x64) and Node.js `>=22`.

- Clone the repository: `git clone https://github.com/shuizhaoTZH/dsh-preflight.git`, run `pnpm install` in the directory, then add the directory in the DSH plugin manager (or use the local-bundle flow supported by your DSH version). `cordis.patch.yml` inserts the `preflight` row.
- Alternatively install this GitHub repository through the DSH plugin manager (there is no npm package).
- Alignment is on by default; the material gate is off by default. The Web client UI is optional; headless profiles still get the Host features.
- No custom icon file is provided; DSH uses its default plugin icon. This does not affect installation or behavior.

## Features

- **Alignment switch**: global and per-session `/align`, plus a one-shot “start directly” choice on the restatement card.
- **Composer controls/status**: an optional `conversation.input.right` slot shows compact menus for **Direction** and **Workflow**, plus segmented **Align** and **Materials** status buttons. No draft/reference/attachment is read or rewritten.
- **Request restatement** (`align_restate`): goal / deliverables / boundaries / acceptance on a native confirmation card. Confirming auto-releases when the material gate is off; with the material gate on, materials are checked first and then the task auto-releases.
- **Directions** (`template` remains the wire/state field): `lab-report`, `experiment-design`, `experiment-both`, `mips-design`, `logisim-timer`, `logisim-memory`, `logisim-general`, `software`, `drawing`. Each adds a short checklist and optional default materials.
- **Workflows** (independent from directions): `standard` “默认（不启用工作方式）” (default, no extra delivery discipline), `lean`, `consolidate`, `single`, `review` (hard read-only). `standard` is the lightest mode: with alignment off and no direction, no prompt is injected.
- **Custom directions/workflows (CRUD v1)**: “Manage custom…” in each menu opens a dialog to create/edit/delete custom presets. Built-ins are read-only and cannot be edited/deleted. Custom items are stored in `$DSH_HOME/dsh-preflight/presets.json`, shared across sessions and kept across restarts. IDs are `^[a-z][a-z0-9-]{1,31}$`, cannot collide with built-ins or reserved values (`auto`, `none`, `lean-change`), and are capped at 50 per kind.
- **`review` is hard read-only**: regardless of alignment, the engine blocks file writes, modifying commands, subagents and other side-effecting tools, using an independent allowlist that cannot be widened by `preAlignTools` or subagent exemption.
- **Scheduled-session auto-exemption**: DSH schedule deliveries use `source.kind = "schedule"` (for both new and reused sessions). While alignment is on, such a session is marked `scheduleExempt`: no cards, side-effecting tools allowed, `align_*` hidden, alignment protocol skipped while direction/workflow guidance still applies. The next real user message, `/align on|off|reset`, or the composer alignment toggle clears it. `review` still takes precedence. Disable with `exemptSchedule: false`.
- **Confirmation model**: materials off → restatement confirmation auto-releases; materials on → ready/skip/assume auto-releases; decision questions (`align_questions`) remain an explicit checkpoint with the appended “start” question; `align_start` is an optional recovery confirmation when the gate is closed (calling it on an already-open task returns `already_open` without a card).
- **Persistent requirement card**: compressed four-section card saved to state, injected while released, and kept across context compression/restart; after a restart the gate is fail-closed but the old card remains as a reference.
- **Optional material gate**: `align_materials` (`stage=pre`/`mid`); uploads happen through the main composer/workspace, not inside cards. When enabled, final replies should append a “成果验收单” (acceptance checklist) with ✅/⚠️/❓ and evidence/assumptions/unverified items.
- **Structured questions**: default max 4 questions (configurable 1–6), default max 4 options per question (configurable 2–6), single/multi-select, custom input, optional recommendation suffix; appended start question gives start/revise/cancel.
- **Engine-level gate**: `ctx.tools.guard()` denies side-effecting tools before release; material pauses use the same gate; `review` continuously enforces the independent read-only allowlist.
- **Graphical config**: exported `Config` schema for DSH's plugin detail/config editor.
- **Provider/plugin token statistics**: `/align stats` shows provider-reported `assistant/message.usage` and a separate character-based plugin injection estimate; no billing API integration.
- **State feedback / persistence**: `/align status`, `/align stats`, `/align standard`; state is stored under `$DSH_HOME/dsh-preflight/`. On first load after upgrading, missing `state.json` / `presets.json` are copied from the legacy `$DSH_HOME/dsh-align-gate` directory (old directory kept as backup, existing new files never overwritten).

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
