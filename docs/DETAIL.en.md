# Align gate (dsh-align-gate)

[中文版](DETAIL.md)

Align before acting. The plugin is a DSH Host plugin; its optional Web client UI lives in `client.js`.

## Task flow (alignment on)

1. **Restate** (`align_restate`): goal / deliverables / boundaries / acceptance on a native confirmation card. Options: confirm, request changes (feedback merges into the next restatement), start directly without more questions, or cancel. Optional `template` selects a direction id or `none`; omitted uses the session default; `auto` requires an explicit choice and explanation. Workflow is a separate session setting and cannot be overridden by `template`. **With the material gate off, confirmation auto-releases the task** (`status=started`, gate open) — no second start-confirmation card. With the material gate on it returns `confirmed` and waits for material checks.
2. **Material gate** (optional, default off): after restatement confirmation, if `materialsMode` is on, call `align_materials` (`stage=pre`) first. The card lists required/optional materials (labels include file template/format sample, rubric/spec, raw data/source/testbench, handbook/reference, Logisim limits, etc.; every built-in direction has an optional “file template/format sample”). Users choose ready / upload / continue with generic version / cancel. After a form is uploaded to the composer or workspace, the model re-checks. Unchecked calls to `align_questions` / `align_start` return `materials_required`. Choosing “materials ready” or “continue with generic version” **auto-releases** (`status=started`); `/align materials off` releases a confirmed-but-locked task immediately.
3. **Decision questions** (`align_questions` / `align_start`): after confirmation (and material checks), if there are real decision points, ask up to 4 single/multi-choice questions by default (configurable 1–6; options default max 4, configurable 2–6). The card still appends a final “start” question (start / revise / cancel). `align_questions` temporarily closes the gate while the card is open (`allowQuestions` permits decision questions on an auto-released task); confirming re-opens it, while cancel/skip/closed card keeps or restores the lock. **No decision points → do not call `align_start`; execute directly.** `align_start` is for recovery/optional confirmation when the task is confirmed but still locked (e.g. after a closed question card); on an already-open task it returns `already_open` and shows no card. Continuation messages such as “continue” keep the gate open and do not call `align_start`.
4. **Release and execute**: the gate opens after confirmation with materials off, material ready/skip/assume, question-card confirmation, `align_start` recovery, or the explicit “start directly” choice. Before release, only read-only tools and align tools are allowed. `review` is an exception: always read-only via an independent fixed allowlist (default read tools + align tools), unaffected by `preAlignTools` or subagent exemption.
5. **Mid-task materials**: `align_materials` (`stage=mid`) pauses execution; continue after materials are completed, accepted as assumptions, or cancelled. A user upload message is treated as material follow-up, not a new task.
6. **Acceptance**: when the material gate is on, the final reply should end with `## 成果验收单`, marking each acceptance criterion ✅/⚠️/❓ with evidence, assumptions and unverified items; `/align standard` prints the current standard and material gaps.

## Directions, workflows and custom presets

- **Directions** (`template` field for wire compatibility):
  - Experiments: `lab-report` (report), `experiment-design` (design), `experiment-both` (design + report)
  - Logisim digital circuits: `mips-design` (MIPS CPU), `logisim-timer` (timer), `logisim-memory` (memory), `logisim-general` (general logic)
  - Others: `software`, `drawing`
  - Academic: `paper-writing` (paper/literature review), `research-proposal` (proposal/grant), `thesis-defense` (defense/report)
  - Data: `data-analysis` (analysis/report), `math-modeling` (math modeling)
  - Engineering: `electronics` (electronics/embedded), `mechanical` (mechanical/CAD), `civil` (civil/structural)
  - Business: `business-analysis` (market/business analysis), `finance-audit` (finance/audit), `product-project` (product/project)
  - Legal: `contract-review` (contract review/drafting), `compliance` (compliance/privacy)
  - Teaching: `lesson-plan` (lesson plan/slides), `exam-paper` (exam paper)
  - Content: `translation` (translation/localization), `copywriting` (copywriting/scripts)
  - Other: `patent` (patent/search & response), `competition` (competition/proposal)
  - Special values: `auto` (model suggests; requires alignment on), `none`
  - Legacy `lean-change` is migrated to `workflow: lean` with no direction; `/align template lean-change` remains an alias.
- **Workflows** (independent): `standard` (default, no extra delivery discipline; lightest mode), `lean` (implement/verify first, docs updated once at the end), `consolidate` (change ledger per round, final consolidated authoritative document), `single` (one authoritative file, edited in place), `review` (hard read-only).
- **Git/remote-operation discipline** (`GIT_POLICY_LINE`): `standard`/`lean`/`consolidate`/`single` lines include it, and both `buildProtocol()` (waiting) and `SHORT_PROTOCOL` (released) include it. Default is local edits and verification only: no automatic `git commit`, `git push`, tag, GitHub Release or npm publish. Commit only when the user explicitly says “commit”; verify, commit and push only when they explicitly say “push”; publish only when they explicitly say “release/publish”. Phrases such as “make a version / modify / add” leave local changes uncommitted and unpushed, with files and verification reported. This is a prompt-level soft rule, not a hard tool gate; `review` remains the hard read-only gate.
- **Built-in visibility**: the menu shows `DEFAULT_VISIBLE_TEMPLATE_IDS` (the original 9 plus `paper-writing`, `data-analysis`, `electronics`, `mechanical`, `civil`, `business-analysis`, `contract-review`) and all built-in workflows by default; the other built-in directions are hidden. Hidden means omitted from the direction menu, `/align area` listing and the model's selectable-direction lists in prompts/tool descriptions; the registry keeps them, existing sessions/cards are unaffected, and `/align area <id>` or an explicit `align_restate.template` still accepts a hidden built-in id.
- **Custom CRUD v1 and visibility**: `templates.js` keeps a runtime custom registry merged into `templateIds`/`getTemplate`/`workflowIds`/`getWorkflow`; custom entries carry `custom: true`. Host loads/normalizes `$DSH_HOME/dsh-align-gate/presets.json` (`{version:2, templates, workflows, visibleBuiltins:{templates,workflows}}`) at startup and writes atomically (`.tmp` + rename); old files without `visibleBuiltins` fall back to defaults, and invalid/conflicting custom entries are skipped. Direction fields: id, label, summary, cardLine, optional group, defaultMaterials (`label`/`reason`/status, max `maxMaterialItems`). Workflow fields: id, label, summary, line, optional `reviewOnly`. IDs are 2–32 lowercase slug chars starting with a letter; built-ins plus `auto`/`none`/`lean-change` are reserved; max 50 per kind. `align_restate` validates its template against the live registry, so new directions work immediately. Deleting a custom item clears session defaults and live task references but leaves historical cards. Built-ins are read-only and can only be shown/hidden. No import/export, standalone editor page, or rename on edit yet.
- When alignment is off: fixed directions and non-standard workflows are injected via `offTemplateText()` (summary + checklist / delivery line), without cards. `auto` is ignored while alignment is off. `review` still enforces the read-only gate.
- Status text with alignment off + `review` shows the read-only interception instead of “not intercepted”.

## Client UI

- `client.js` is a hand-written `__ModuleLoader__` bundle, no build step. It registers `conversation.input.right` (id `dsh-align-gate-switch`, order 88).
- Left to right: custom compact **Direction** and **Workflow** pickers, then the segmented **Align** and **Materials** status/toggle. Menus show only the current short value and only entries with `visible !== false`; the direction menu groups Logisim, experiments, academic, data, engineering, business, legal, teaching, content and other areas as flyout submenus. A currently selected hidden entry is still appended so the trigger never goes blank.
- Menus and the custom-manager dialog are portaled to `document.body` (the composer seat's `will-change: transform` would otherwise make fixed overlays anchor to the seat instead of the viewport) and use fixed coordinates from the trigger's `getBoundingClientRect()`. Outside click / Esc / resize / scroll dismiss menus. Opening a menu focuses its first item; ↑/↓ move between items; Esc closes a submenu first, then the menu, returning focus.
- “Manage presets…” in either menu opens the manager dialog (portal, `z-index` above menus): tabs for Direction/Workflow, a built-in visibility section (grouped/ordered checkboxes that control whether an entry appears in the menu; group headers such as experiments, Logisim circuits and academic are also checkboxes that toggle the whole group, showing an indeterminate state when partially visible; “Show all” / “Restore defaults”; an “n / m shown” counter; and a note that hiding affects only menus and the model's selectable list, not existing sessions), custom list with edit/delete (delete asks for browser confirmation), and form fields. Errors from server validation are shown inline; Esc/backdrop closes when not busy; key events stop propagation so composer shortcuts do not fire. Menus show only entries with `visible !== false`; a currently selected hidden direction/workflow is still appended so the trigger never goes blank.
- Writes call authenticated same-origin routes: `POST /dsh-align-gate/toggle` (`{sessionId,target}`), `/template` (`{sessionId,template}`), `/workflow` (`{sessionId,workflow}`), `/presets/save`, `/presets/delete` and `/presets/visibility` (`{sessionId,kind,visible}` or `{sessionId,kind,reset:true}`). Draft, reference chips and attachments are never read or rewritten.
- Read-only state route: `GET /dsh-align-gate/state?sessionId=...` (`cache-control: no-store`), polled about every 2.5 s; after clicks it also refreshes at 250/800/1600 ms. Switching `sessionId` clears delayed timers and validates async responses.

## Scheduled-session auto-exemption

DSH's schedule runtime delivers reminders as `createUserMessage({source:{kind:'schedule'}})` (`dsh-schedule/src/runtime.ts` `send()`), for both new and reused sessions. The Host listens to `session/event` `user/message`: when `source.kind === 'schedule'`, alignment is on and `cfg.exemptSchedule` is true, it sets the session's `scheduleExempt: true` and calls `syncAllAgents()` — it does not lock the session or show cards. During exemption:

- `ctx.tools.guard()` allows side-effecting tools (`review` is checked first);
- `syncVisibility()` hides all `align_*` tools;
- `sessionGate()` returns `disabled` (“scheduled delivery already exempt”);
- prompt section returns `offTemplateText()` (empty without direction/non-standard workflow; otherwise checklist/workflow guidance, no alignment protocol);
- `/align status` and state expose `scheduleExempt: true`, `phase: 'exempt'`.

The next real `source.kind === 'user'` message clears the flag and re-evaluates/re-locks as usual (pending material/continuation branches unchanged). `/align on|off|reset` and the composer alignment toggle (`setSessionMode`) also clear it. The flag is persisted until cleared; `exemptSchedule: false` disables setting/recognizing it. Source messages aren't treated as new user tasks.

## Engine gate and prompt section

- `ctx.tools.guard()` denies side-effecting tools while locked; allowed tools are configured `preAlignTools` + align tools. `review` uses immutable `REVIEW_ONLY_TOOLS` (default read-only tools + align tools), checked before `exempt(agent)`, so configured write tools or subagent origin cannot widen it.
- Prompt section (`align-gate:protocol`, order configurable): returns empty for exempt subagent sessions, `offTemplateText()` for alignment off or schedule-exempt, otherwise `sectionText()`/short released prompt + persistent requirement card. Released prompt includes current workflow when non-standard or when it differs from the card snapshot.
- Tool visibility uses per-Agent `agent.ctx.tools.restrict({deny})`: alignment off/exempt/schedule-exempt denies all `align_*`; alignment on + materials off hides only `align_materials`.

## Command / config / state

- `/align [on|off|status|stats|standard|reset|default on|off|materials on|off|reset|status|area ...|workflow ...|template ...]`; `/align area` and `/align workflow` list visible entries (and note how many built-ins are hidden) and support `delete <id>` (built-ins rejected). New/edit custom items and built-in visibility use the client manager.
- Config schema: `defaultMode`, `materialsMode`, `maxQuestions`, `maxOptions`, `maxRevisions` (soft convergence hint), char limits, `maxMaterialItems`, `tokenEstimatePerChar`, `preAlignTools`, `exemptOrigins`, `exemptSchedule`, `sectionOrder`, `storageDir`.
- State (version 2) is stored in `$DSH_HOME/dsh-align-gate/state.json`: session mode, direction/workflow, material overrides/results, stats, usage fallback, persistent requirement card, last gate usage and `scheduleExempt`. Custom presets and built-in visibility (`visibleBuiltins`) are in `presets.json`. When migrating back from `dsh-preflight`, a newer `$DSH_HOME/dsh-preflight/state.json` or `presets.json` replaces the older file under `$DSH_HOME/dsh-align-gate` (stale backups never overwrite newer state; old directory kept as backup); explicit `storageDir` overrides are not migrated. Session keys use a null-prototype map; `__proto__` ids remain own keys. After restart, released state is lost (fail-closed) but cards/presets/visibility and unfinished schedule exemption remain. Old states migrate; if the stored config default disagrees with current config, config wins. POST bodies are collected as Buffers and decoded once for safe multi-byte UTF-8.

## Known limitations

- Text-only Q&A/chat is not forced through restatement (only tool calls are gated).
- Material gate is a process gate: the engine locks tools after `align_materials` is called; it cannot automatically verify sufficiency/authenticity.
- `lean` / `consolidate` / `single` discipline is prompt-level; only `review` is hard read-only.
- Card upload is unavailable (native cards only return choices/custom text).
- Client labels are Chinese only; very narrow toolbars/large fonts may still be crowded; fixed menus close on scroll/resize.
- DSH client UI is verified on `0.4.0-rc.2` / Windows x64; `engines.dsh` allows `>=0.4.0-rc.2` so other versions may be installed, but other DSH versions/platforms are not yet verified.
