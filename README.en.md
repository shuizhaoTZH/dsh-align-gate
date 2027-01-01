# dsh-align-gate (align before work)

[中文 README](README.md)

- Repository: <https://github.com/shuizhaoTZH/dsh-align-gate>
- License: MIT (author `shuizhaoTZH`)
- Distribution: GitHub repository and npm package `dsh-align-gate`
- Support scope: verified on DSH `0.4.0-rc.2` (Windows x64); `engines.dsh` allows `>=0.4.0-rc.2` to try installing other DSH versions, but they are not yet verified

A DeepSeek Harness (DSH) Host plugin with an optional Web client UI. Before the agent starts a task, it restates the request on a native card and asks you to confirm it. When the material gate is off, confirming the restatement **auto-releases the task** (no second start-confirmation card). Structured question cards are used only for real decision points; when the material gate is on, materials are checked first. Directions/workflows (including hard read-only `review` and custom presets), scheduled-session exemption, `/align` controls and usage statistics are supported.

The plugin never calls a model itself. Everything is a deterministic state machine using DSH native cards and tools.

## Features

### Align before work

- `/align` provides a global/per-session alignment switch; “Start directly, no more questions” on the restatement card is a one-shot skip.
- `align_restate` restates the task as goal / deliverables / boundaries / acceptance for user confirmation.
- With the material gate off, confirming the restatement **auto-releases** the task (`started`) — no second start-confirmation card.
- With the material gate on, materials are checked first; ready/skip/assume also auto-releases the task.
- `align_questions` is called only when there are real decision points; with none, execute directly without `align_start`.

### Directions and workflows

- Directions and workflows are independent and freely combinable; set them via the composer menus or `/align area` and `/align workflow`.
- **Directions** (`template` field): 28 built-ins — the original experiments (report / design / design+report), Logisim digital circuits (MIPS CPU / timer / memory / general logic), software/plugins, drawings/engineering; plus academic (paper/literature review, proposal/grant, thesis defense), data (analysis/report, math modeling), engineering (electronics/embedded, mechanical/CAD, civil/structural), business (market/business analysis, finance/audit, product/project), legal (contract review/drafting, compliance/privacy), teaching (lesson plan/slides, exam paper), content (translation/localization, copywriting/scripts), and other (patent/search & response, competition/proposal). The menu shows 16 by default (the original 9 plus paper, data analysis, electronics, mechanical, civil, business analysis, contract review); the other 12 can be enabled under “Manage presets…”. Plus “model suggests” and “no direction”. Each adds a short checklist and default material list.
- **Workflows**: `standard` (default, no extra delivery discipline), `lean` (docs updated once at the end; no automatic commit/push), `consolidate` (final consolidation of multi-round changes), `single` (one authoritative version only), `review` (hard read-only). `standard` is the light default; `review` is the read-only heavy mode. `standard`/`lean`/`consolidate`/`single` all default to local edits and verification only: no automatic `git commit`/`git push`, tag, GitHub Release or npm publish; those actions happen only when the user explicitly asks to “commit”, “push” or “publish”. This Git/remote rule is injected once as a global prompt rule (not duplicated in each workflow line) and also applies to custom workflows.
- **Preset management**: “Manage presets…” in each menu opens a dialog to create/edit/delete custom directions and workflows and to toggle which built-in or custom presets appear in the menu (with “Show all” / “Restore defaults”). Hidden presets can no longer be newly selected via `/align area`, `/align workflow`, POST routes or an explicit `template`; an existing session's current selection remains valid and active, and re-selecting requires enabling it in the dialog first. Hiding does not delete the preset. If everything is hidden, menus keep “none”/the current selection and prompts/lists show an explicit fallback hint. Custom presets and visibility live in `$DSH_HOME/dsh-align-gate/presets.json`, are shared across sessions, and survive restarts. See [Known limitations](#known-limitations) for fields and v1 limits.

| Direction menu (with professional groups) | Workflow menu |
| --- | --- |
| <img src="docs/images/direction-menu-groups.png" alt="Direction menu" width="280"> | <img src="docs/images/workflow-menu.png" alt="Workflow menu" width="213"> |

### Gates and safety

- **Engine-level tool gate**: before release, only read-only tools and alignment tools are allowed; enforced by `ctx.tools.guard()`, not by prompt text alone.
- **`review` is hard read-only**: `review` uses an independent allowlist and blocks writes, modifying commands, subagents and other side-effecting tools even when alignment is released, `preAlignTools` includes write tools, or the session is a subagent.
- **Optional remote hard gate (off by default)**: with `remoteGuard: true`, shell tools (`pwsh` / `bash`, etc.) are blocked when their command text contains `git push`, `npm publish`, `pnpm publish`, `yarn publish` or `gh release create`; authorize the current session with `/align remote allow`, revoke with `/align remote revoke`, and `/align reset` also clears it. Default off; does not change the prompt flow. It matches command text and does not cover non-shell execution paths.
- **Scheduled-session auto-exemption**: schedule deliveries mark the session `scheduleExempt` and skip the alignment gate; the next real user message or an explicit alignment toggle restores it. `review` still takes precedence. Disable with `exemptSchedule: false`.

### Materials and questions

- **Optional material gate (off by default)**: `align_materials` checks required/optional materials before or during a task; the list can come from the direction defaults or the model. Uploads go through the main composer/workspace, not inside cards.
- **Structured questions** (`align_questions`): default max 4 questions (configurable 1–6), default max 4 options each (configurable 2–6), with multi-select, custom input and a recommended option; the appended start question offers start/revise/cancel.
- When the material gate is on, final replies append a `## 成果验收单` acceptance checklist (✅/⚠️/❓ plus evidence/assumptions/unverified items); `/align standard` prints the current acceptance standard.

| Choice question card (recommended option + custom answer) |
| --- |
| <img src="docs/images/scope-question-card.png" alt="Choice question card" width="420"> |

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

## Install

### Requirements

- DSH **`0.4.0-rc.2`** (verified on Windows x64; `engines.dsh` allows `>=0.4.0-rc.2` so other versions may be installed, but they are not yet verified)
- Node.js `>=22`

### Install steps

1. Clone: `git clone https://github.com/shuizhaoTZH/dsh-align-gate.git`
2. Run `pnpm install` in the directory (local `link:` installs need `@deepseek-ai/schemastery` and its dependencies)
3. Add this directory in the DSH plugin manager, or use the local-bundle flow supported by your DSH version; `cordis.patch.yml` inserts the `align-gate` row
4. Alternatively install the npm package `dsh-align-gate` through the DSH plugin manager (once published), or install directly from this GitHub repository

### Defaults

- Alignment is on and the material gate is off by default
- The Web client UI is optional; headless profiles still get Host features
- No custom icon is provided; DSH uses its default plugin icon

## Usage

### Commands

**Alignment and status**

```text
/align                              toggle this session's alignment
/align on|off                       explicitly set this session
/align status                       show mode, phase, material gate, direction/workflow, stats
/align stats                        provider usage + plugin injection estimate
/align standard                     show the current acceptance standard
/align remote [allow|revoke|status] optional remote hard gate authorization/revoke/status
/align reset                        clear session override, use global default
/align default on|off               set runtime global default
```

**Material gate**

```text
/align materials                    toggle this session's material gate
/align materials on|off             explicitly enable/disable
/align materials reset              clear session override, use configured default
/align materials status             show material gate status
```

**Directions and workflows**

```text
/align area                         list directions (same as /align template list)
/align area <id>                    set session direction (e.g. mips-design / logisim-timer / experiment-both / software)
/align area auto                    “model suggests” (requires alignment on; ignored when off)
/align area none                    clear direction
/align area delete <id>             delete custom direction (built-ins rejected)
/align workflow                     list workflows
/align workflow <id>                set workflow (standard / lean / consolidate / single / review)
/align workflow delete <id>         delete custom workflow (built-ins rejected)
/align template <id>                legacy alias; lean-change maps to workflow lean
```

### After restatement confirmation

1. **Confirm**
   - Material gate off: auto-release immediately; ask decisions via `align_questions` only if needed
   - Material gate on: call `align_materials` (`stage=pre`) first; ready/skip/assume auto-releases
2. **Request changes**: describe differences in the composer; the model merges feedback and re-states
3. **Start directly, no more questions**: release immediately, skipping material/question gates
4. **Cancel**: stop

Short continuation messages (“continue”, “ok”) do not relock a released task; a new task message re-enters alignment. During a material pause, upload messages are treated as material follow-up rather than a new task.

| Restatement confirmation card | Confirmation options card |
| --- | --- |
| <img src="docs/images/restatement-card.png" alt="Restatement confirmation card" width="420"> | <img src="docs/images/options-card.png" alt="Confirmation options card" width="420"> |

### Using the material gate

1. Enable with `/align materials on` (or config `materialsMode: on`)
2. After restatement confirmation, the “materials” card lists existing/missing/optional items
3. Choices:
   - **Materials ready**: auto-release and execute
   - **Continue with generic version**: auto-release; mark unverified items in the acceptance sheet
   - **I will provide materials**: drag files into the main composer and send a message (or place them in the workspace and tell the model the path); the model re-checks
   - **Cancel**: stop the task
4. If materials are found missing/ambiguous mid-task, the model calls `align_materials` (`stage=mid`) to pause; choose complete / assume / cancel
5. Final replies include an acceptance checklist; `/align standard` prints the current standard and material gaps

> Note: the material gate is a **process gate**, not automatic verification of authenticity or sufficiency. Disable at any time with `/align materials off`.

### Input bar controls

#### Layout

From left to right:

1. **Direction [menu]**
2. **Workflow [menu]**
3. **● Align on/off**
4. **● Materials on/off/pending**

States:

- When alignment is off, Materials is disabled and shows `—`
- Pending materials show “待补” with an amber dot
- No direction displays “不指定”
- During schedule exemption the align segment displays “自动”

#### Menus and dialog behavior

- Both menus are portaled to `document.body` and positioned above their trigger with `position: fixed`
  - Reason: the composer `.composerSeat` uses `will-change: transform`, which would otherwise become the containing block
  - If `react-dom`/`createPortal` is unavailable, an absolutely positioned menu inside `.dag-picker-wrap` is used
- Outside click, Esc, scroll or resize closes menus; submenus open to the left/right based on available space
- Opening focuses the first item; ↑/↓ move between items; Esc closes a submenu first, then the menu
- At `<=720px` the trigger hides the “Direction/Workflow” label and keeps only the current value
- “Manage presets…” opens a dialog with Direction/Workflow tabs, a built-in visibility section (each group header is also a checkbox that shows/hides the whole group; “Show all” / “Restore defaults”; visible count), a custom list (visibility checkbox + edit/delete) and a form; delete asks for browser confirmation, errors show server validation text, and Esc/backdrop close is disabled while busy

| Manage presets: built-in visibility | Manage presets: more groups |
| --- | --- |
| <img src="docs/images/preset-manager-builtins.png" alt="Manage presets built-in visibility" width="420"> | <img src="docs/images/preset-manager-groups.png" alt="Manage presets more groups" width="420"> |

#### Write routes

| Action | Method and path | Body |
| --- | --- | --- |
| Toggle alignment/materials | `POST /dsh-align-gate/toggle` | `{sessionId, target: "align"\|"materials"}` |
| Select direction | `POST /dsh-align-gate/template` | `{sessionId, template: "<id>"\|"auto"\|"none"}` |
| Select workflow | `POST /dsh-align-gate/workflow` | `{sessionId, workflow: "standard"\|"lean"\|"consolidate"\|"single"\|"review"}` |
| Save/delete custom preset | `POST /dsh-align-gate/presets/save`, `POST /dsh-align-gate/presets/delete` | `{sessionId, kind, preset}` / `{sessionId, kind, id}` |
| Show/hide built-in presets | `POST /dsh-align-gate/presets/visibility` | `{sessionId, kind, visible: ["<builtin-id>", ...]}` or `{sessionId, kind, reset: true}` |

All write routes:

- Use DSH default Web auth (not anonymous)
- Require `content-type: application/json` and `x-dsh-align-gate: 1` (blocks cross-site form calls)
- Enforce an 8 KiB body limit, `sessionId` length, and parameter/ID validation
- Do not change state on failure; never read/write the composer draft, references or attachments

#### When settings take effect

| Setting | Timing |
| --- | --- |
| Direction | Next restatement only; does not modify the confirmed requirement card |
| Workflow | Immediate: `review` blocks the next tool call; switching away updates the released prompt immediately |

When alignment is off:

- A fixed direction is injected as a working checklist
- Non-standard workflows (`lean` / `consolidate` / `single` / `review`) are injected via `offTemplateText`
- `review` still enforces the read-only tool gate
- `auto` direction is inactive and shown as “（需开启对齐）”
- Material checks remain tied to alignment; direction default materials are only requested when alignment + material gate are on

#### State route

`GET /dsh-align-gate/state?sessionId=...` is read-only and polled about every 2.5 s. It returns non-sensitive fields:

- Mode/phase: `mode`, `materialsMode`, `phase` (`off|waiting|restated|open|materials|exempt`), `gateOpen`, `restated`, `pending` (`pre|mid|null`), `scheduleExempt`
- Selection: `template` (direction id / `auto` / null), `templates` (summary, `group`, `leaf`, `custom`, `visible`; custom entries also include `cardLine` and `defaultMaterials`)
- Workflow: `workflow`, `workflows` (summary, `custom`, `visible`; custom entries also include `line` and `reviewOnly`)
- Menu metadata: `templateGroupOrder`, `templateItemOrder` (host-provided group and item order)

No conversation, material or card text is returned. Controls are disabled without `sessionId`; failures show “上次操作失败，请重试” in the title.

#### Theme and accessibility

- Controls use DSH `--dsw-alias-*` tokens and follow light/dark/custom themes
- Menus/dialogs pair `--dsw-alias-bg-overlay` with `--dsw-alias-label-primary`
- Primary “Save” button pairs `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` with `--dsw-alias-label-primary-foreground`
- The review checkbox uses `--dsw-alias-button-info-fill` as `accent-color`
- Missing tokens fall back to neutral/system colors; font size follows DSH scaling; high-contrast mode increases disabled opacity
- `client.js` is a hand-written DSH `__ModuleLoader__` bundle with no build step

## Configuration

Edit the `align-gate` row config in `cordis.patch.yml` or use the plugin detail/config editor.

### Basics and storage

| Key | Default | Description |
|---|---|---|
| `defaultMode` | `on` | Global alignment default; config-editor changes win after reload; `/align default` is a runtime override until the config default changes again |
| `materialsMode` | `off` | Material gate default (session `/align materials` overrides) |
| `sectionOrder` | `10420` | Prompt section order |
| `storageDir` | `$DSH_HOME/dsh-align-gate` | State directory |
| `tokenEstimatePerChar` | `0.7` | Plugin injection estimate coefficient (tokens/char), not provider billing |

### Questions and length limits

| Key | Default | Description |
|---|---|---|
| `maxQuestions` | `4` | Max questions per `align_questions` (1–6) |
| `maxOptions` | `4` | Max options per question (2–6) |
| `maxRevisions` | `3` | Soft convergence hint for revision count per alignment cycle (1–20) |
| `maxQuestionChars` | `240` | Max question text length |
| `maxOptionChars` | `60` | Max option label length |
| `maxRestatementChars` | `600` | Max per-field restatement/summary length |
| `maxCardChars` | `640` | Max total persistent requirement card length (split across four sections) |
| `maxMaterialItems` | `5` | Max material items per check (1–8) |

### Tools and exemptions

| Key | Default | Description |
|---|---|---|
| `preAlignTools` | `read, glob, grep, web_search, web_fetch, todo_write, ask_user_question` | Extra read-only/safe tools allowed before release; align tools (including `align_materials`) are always allowed; does not widen the `review` allowlist |
| `exemptOrigins` | `["subagent"]` | Origins exempt from the alignment gate (subagents cannot show cards; not exempt from `review`) |
| `exemptSchedule` | `true` | Schedule deliveries (`source.kind=schedule`) auto-exempt from the alignment gate; `false` keeps normal alignment; does not affect `review` |
| `remoteGuard` | `false` | Optional remote hard gate: blocks shell tools whose command text contains `git push` / `npm publish` / `pnpm publish` / `yarn publish` / `gh release create`; authorize via `/align remote allow`; text matching only, off by default |

## Token usage and statistics

### Prompt injection and tool visibility

- During alignment, the full protocol is injected (~1000 chars plus ~300 chars of material-gate text when enabled)
- After release: short note + persistent requirement card + current workflow (when non-standard or different from the card snapshot)
- With `/align off`, the prompt section is empty when there is no fixed direction/non-standard workflow; otherwise the relevant guidance is still injected
- Subagent sessions get no prompt section from this plugin
- `/align off` hides all `align_*` tools; `/align on` with materials off hides only `align_materials`; with materials on all four tools are visible; synced per Agent via `ctx.tools.restrict()`
- No auxiliary model calls; questions/options/restatement/card/material sizes are capped or clipped; answers return only `{id, selected, custom?}`

### Statistical definitions

- **Provider usage** comes from `assistant/message.usage` (real upstream usage), not plugin estimates; retries/failures, cache rules, discounts and final billing follow the provider; if `snapshotEvents()` is unavailable, plugin-accumulated data is used
- **Plugin injection estimate** is chars × coefficient, not a tokenizer; excludes tool schemas, other system-prompt parts, reasoning/output; not a “net saving”
- `/align stats` does not integrate with any billing API

## Known limitations

### Interaction and materials

- Files cannot be uploaded inside native cards (cards return choices/custom text only); use the main composer or workspace
- The material gate relies on the model calling `align_materials`; the engine only locks tools after that call and cannot judge material sufficiency or authenticity
- Alignment gates tool calls only; plain text Q&A/chat does not require the restatement flow

### Modes and boundaries

- `lean` / `consolidate` / `single` discipline and the “no automatic commit/push” rule are prompt/acceptance-level, not a hard tool gate; the model may still write docs early, miss a change, or misread push intent, but the prompt requires commit/push/publish only after the user explicitly asks
- `review` is engine-level read-only (independent fixed allowlist) but still permits read/search/align/todo tools
- Subagents are exempt from alignment (not `review`); scheduled deliveries auto-exempt alignment when `exemptSchedule: true` and restore on the next real user message; other automation sources need `exemptOrigins` or alignment off
- Hiding a preset only blocks new selections; it does not clear an existing session's current direction/workflow; hidden presets remain in the registry and state
- Optional `remoteGuard` matches command text in shell-tool arguments only; it does not cover remote operations initiated inside non-shell tools/scripts and is not a complete security boundary; off by default
- The persistent requirement card is a compressed summary (~1/4 `maxCardChars` per section); the full restatement remains in the current turn history

### UI and compatibility

- UI labels are currently Chinese only and do not follow DSH locale
- Very narrow sidebars with large fonts may still crowd the toolbar; fixed menus close on short viewports/scroll
- Client controls need the Web client and `conversation.input.right` slot; verified on DSH `0.4.0-rc.2` (Windows x64); other DSH versions may be installed but are not yet verified
- Local `link:` installs need `pnpm install` in the plugin directory; installing from this repository via the plugin manager follows the plugin manager's dependency flow

### Custom presets and data

- v1 custom presets support create/edit/delete only through the dialog/HTTP routes; no import/export, standalone config editor, or ID rename on edit
- Built-ins are immutable and can only be shown/hidden via the dialog/route; custom items can also be shown/hidden; max 50 custom items per kind; invalid legacy entries in `presets.json` are skipped on load

## Development / test

```bash
pnpm install          # local link development needs @deepseek-ai/schemastery
node --check index.js
node --check client.js
node --check templates.js
node test/flow.test.mjs
```

- `npm test` also runs `node test/flow.test.mjs`
- GitHub Actions CI (Node 22, Ubuntu + Windows) runs install, syntax checks, tests and `npm pack --dry-run`
- If the local sandbox cannot spawn `node --test` children, run `node test/flow.test.mjs` directly

## Privacy, security and distribution

### Local state

- Session state: `$DSH_HOME/dsh-align-gate/state.json`
  - Stores session mode, direction/workflow, material results, statistics, last gate usage and `scheduleExempt`
  - Also stores the **compressed requirement card text** (goal, deliverables, boundaries, acceptance)
- Custom presets: `$DSH_HOME/dsh-align-gate/presets.json`
- Migration from `dsh-preflight`: when `$DSH_HOME/dsh-preflight/state.json` or `presets.json` is newer than the file under `$DSH_HOME/dsh-align-gate`, it is copied over (stale backups never overwrite newer state); the old directory is kept as a backup
- Delete both files to reset local state

### Network and permissions

- The client only GETs the same-origin state route and POSTs the same-origin toggle/template/workflow/presets routes; no external calls, telemetry or API keys
- POSTs do not carry drafts, references, attachments or conversation content; the composer is never read/written
- Write routes use DSH Web auth (not anonymous), JSON content type, `x-dsh-align-gate: 1`, an 8 KiB body limit and parameter/ID validation
- Session state keys use a null-prototype map; `__proto__`-style ids remain own keys
- Tool gating is enforced by Host `ctx.tools.guard()`; `review` uses an independent allowlist and client buttons are not an authorization boundary

### Dependencies and distribution

- Runtime dependency `@deepseek-ai/schemastery` is declared in `dependencies`; lockfile is provided; `node_modules` is not committed
- `client.js` is loadable module source, not bundled/minified output
- License: MIT (author `shuizhaoTZH`)
- Repository: <https://github.com/shuizhaoTZH/dsh-align-gate>
- Distribution: GitHub repository and npm package `dsh-align-gate`
- Support scope: verified on DSH `0.4.0-rc.2`; other versions may be installed but are not yet verified
- No custom icon; DSH default plugin artwork is used
