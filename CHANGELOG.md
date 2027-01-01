# Changelog

## 0.17.0

- Make the Git/remote-operation rule a single global prompt injection (`buildProtocol`, `SHORT_PROTOCOL`, and `offTemplateText` when non-empty); remove it from the `standard`/`lean`/`consolidate`/`single` workflow lines so it is not duplicated and custom workflows inherit it.
- Add visibility controls for custom presets as well as built-ins: `presets.json` v3 stores `hiddenCustom`; the manager shows a visibility checkbox for each custom item, and `POST /presets/visibility` accepts all current preset ids (built-in + custom). Hidden still means omitted from menus/prompts, not deleted or disabled; reset restores built-in defaults and shows all custom presets.
- Move direction grouping/order out of client text parsing: built-in templates carry explicit `leaf` values, state includes `templateGroupOrder`/`templateItemOrder`, and the client no longer splits labels or hard-codes group/item order. Custom labels with `" · "` and no group are normalized on the host.
- Built-in direction labels are now derived from `group` + `leaf` in `TEMPLATES` (no duplicated group prefix stored); client interaction helpers and tests cover menu filtering, hidden current selections, group half-state and visibility toggles. Empty visible preset lists now produce explicit fallback text in prompts, command listings and manager hints instead of blank lists.
- Hidden presets can no longer be newly selected via `/align area`, `/align workflow`, POST routes or an explicit `align_restate.template`; an existing session's current selection remains valid. API routes return `hidden-template` / `hidden-workflow` with 400.
- Add optional `remoteGuard` config (default `false`): a tool guard that blocks shell-tool command text containing `git push`, `npm publish`, `pnpm publish`, `yarn publish` or `gh release create` until the session runs `/align remote allow`; `/align remote revoke` and `/align reset` clear the authorization. It matches command text only and does not cover non-shell execution paths.
- Add a choice-question-card preview image (`docs/images/scope-question-card.png`) and move all preview images out of a single section into their matching feature sections (restatement flow, directions/workflows, questions, preset dialog) in both READMEs.
- Release notes prepared in `docs/RELEASE-0.17.0.md`; npm 0.17.0 published. Tests/docs updated; 39 tests passing. Version bumped to 0.17.0.

## 0.16.0

- Add a shared Git/remote-operation rule to `standard`, `lean`, `consolidate` and `single`, and to both the waiting and released prompt protocols: changes are local-only by default. The agent must not `git commit`, `git push`, tag, create a GitHub Release or publish to npm unless the user explicitly asks to commit, push or publish; a plain “make a version / modify / add” leaves changes uncommitted and unpushed.
- This is a prompt-level soft rule, not a hard tool gate; `review` remains the hard read-only guard. README and DETAIL documents state the limitation clearly.
- Release notes prepared in `docs/RELEASE-0.16.0.md` for a future GitHub Release; npm publication and tagging are pending explicit confirmation.

## 0.15.3

- Remove the superseded direction-menu preview (`docs/images/direction-menu.png`) and re-flow the README preview tables so the new professional-group direction menu is paired with the workflow menu and the two preset-manager screenshots share one row.

## 0.15.2

- Add preview screenshots for the new professional direction groups and the “Manage presets…” dialog (built-in visibility checkboxes and group toggles) to both READMEs.

## 0.15.1

- Manager dialog: built-in preset group headers (experiments, Logisim circuits, academic, data, engineering, business, legal, teaching, content, other) are now checkboxes that show/hide the whole group at once, with an indeterminate state when only part of the group is visible.

## 0.15.0

- Add 19 professional direction presets: academic (paper/literature review, proposal/grant, thesis defense), data (analysis/report, math modeling), engineering (electronics/embedded, mechanical/CAD, civil/structural), business (market/business analysis, finance/audit, product/project), legal (contract review/drafting, compliance/privacy), teaching (lesson plan/slides, exam paper), content (translation/localization, copywriting/scripts), and other (patent, competition).
- Add per-profile built-in preset visibility: `presets.json` v2 stores `visibleBuiltins`; the menu lists 16 directions by default (the original 9 plus paper, data analysis, electronics, mechanical, civil, business analysis, contract review) and all workflows, while the other 12 directions stay hidden until enabled. Hidden presets are omitted from menus, `/align area` listings and model prompt lists, but remain valid ids for existing sessions and explicit selection.
- Client: rename the manager to “管理预设…” and add a built-in preset checkbox section (“全部显示” / “恢复默认”, visible count), while keeping custom CRUD. New route `POST /dsh-align-gate/presets/visibility`; state now includes `visible` per preset.
- Tests/docs: add visibility/default tests (35 passing), update both READMEs and DETAIL documents, and bump the version to 0.15.0.

## 0.14.3

- Prepare for npm distribution: remove `private: true`, keep package name `dsh-align-gate`, and update Chinese/English README distribution and installation sections to list both the GitHub repository and the npm package.

## 0.14.2

- Broaden `engines.dsh` from `0.4.0-rc.2` to `>=0.4.0-rc.2` so other/newer DSH versions may attempt installation; docs state only DSH `0.4.0-rc.2` (Windows x64) is verified and other versions/platforms are not yet verified.

## 0.14.1

- Adjust DSH version/platform wording from “not supported/unsupported” to “not yet verified” in both READMEs and the English detail document; the only verified target remains DSH `0.4.0-rc.2` on Windows x64.

## 0.14.0

- Revert the public name to `dsh-align-gate` / `align-gate`: package name, Cordis row id/name (`align-gate` / `dsh-align-gate`), exported plugin name, client module id, slot id, routes (`/dsh-align-gate/*`), auth header (`x-dsh-align-gate`), question id (`align-gate`), style/log/effect labels, docs and tests. The command remains `/align`; repository URLs point to `https://github.com/shuizhaoTZH/dsh-align-gate`.
- Default state directory returns to `$DSH_HOME/dsh-align-gate`. Migration from the temporary `dsh-preflight` directory is newer-wins: a newer `state.json`/`presets.json` replaces an older file; stale backups never overwrite newer state, and the old directory is kept as a backup.
- English/Chinese titles revert to “先对齐再开工” / “Align gate”; tests updated (34/34 passing).

## 0.13.5

- Add README previews for the restatement confirmation card and the options card, and replace the direction-menu screenshot with the tighter crop showing just the menu and trigger area.

## 0.13.4

- Restructure the rest of both READMEs for readability: split commands by topic (alignment/status, material gate, directions/workflows), convert the flow and material-gate usage into short numbered steps, break “Input bar controls” into layout / menus & dialog / write routes table / timing / state / theme subsections, split the config table by category, and group token stats, known limitations and privacy/security into scannable subsections. All commands, route paths, config defaults, state fields, version limits and screenshots are preserved; English README now mirrors the Chinese structure.

## 0.13.3

- Add screenshot previews of the Direction menu (with grouped submenus) and Workflow menu to both READMEs under `docs/images/`.

## 0.13.2

- Restructure the README “Features / 功能” section into scannable subsections: align-before-work, directions and workflows, gates and safety, materials and questions, UI and state, token statistics. Shorten dense bullets and link to detailed sections instead of duplicating field/UI details. Update the English README the same way.

## 0.13.1

- Public-release metadata: add MIT `LICENSE` (copyright `shuizhaoTZH`), `package.json` `license`/`author`/`repository`/`homepage`/`bugs` pointing to `https://github.com/shuizhaoTZH/dsh-preflight`; GitHub-only distribution, no npm publish (`private: true` kept).
- Support scope narrowed to the single verified DSH version: `engines.dsh: "0.4.0-rc.2"` (Windows x64); README/DETAIL no longer promise other DSH versions or platforms.
- Remove optional `icon.svg` and all references (`exports["./icon"]`, `files`, docs); DSH falls back to its default plugin icon, so installation and interface behavior are unaffected.
- Sync Chinese/English READMEs and detail docs: install via GitHub, no npm package, no custom icon, accurate question-count configuration defaults, license/author/repository/support-scope statements.

## 0.13.0

- Rename the plugin from `dsh-align-gate` / `align-gate` to **`dsh-preflight` / `preflight`**: package name, Cordis row id/name (`preflight` / `dsh-preflight`), exported plugin name, client module id (`dsh-preflight`), slot id (`dsh-preflight-switch`), routes (`/dsh-preflight/*`), auth header (`x-dsh-preflight`), question id (`preflight-gate`), style attribute/log/effect labels, docs and tests. The user-facing command remains `/align`.
- Default state directory moves to `$DSH_HOME/dsh-preflight`. On first load of the new default (when new files are absent), `state.json` and `presets.json` are copied from the legacy `$DSH_HOME/dsh-align-gate` directory without overwriting new files; the old directory is kept as a backup. Custom storageDir overrides are untouched.
- Update English/Chinese titles and documentation for the new Preflight display name (`Preflight（开工前对齐与门禁）` / `Preflight`), including install/description references.
- Tests updated for the new ids/routes; 33/33 passing.

## 0.12.2

- Release-readiness cleanup: update package description/keywords, tighten `engines.dsh` to the currently verified range (`>=0.4.0-rc.2 <0.5.0`), include `README.en.md` and `LICENSE` in `files`, and make `npm test` run `node test/flow.test.mjs`.
- Refresh locale metadata (zh/en) and README intro/stale lines (status wording, billing wording, DSH version note, sandbox test note); add an installation section, English README (`README.en.md`), and English detail document (`docs/DETAIL.en.md`).
- Expand privacy disclosure: `state.json` stores the compressed requirement card text; `presets.json` stores custom presets; deleting both resets local state.
- Add `.github/workflows/ci.yml` (Node 22, Ubuntu + Windows): install, syntax checks, tests and `npm pack --dry-run`.
- Expand `.gitignore` for local presets/temp files/OS files/coverage.

## 0.12.1

- Rename the `standard` workflow's display label from “标准交付” to “默认（不启用工作方式）” and update its summary to “不额外套用交付纪律；闲聊/询问直接回答，普通任务按默认方式执行”. The ID (`standard`), behavior, and empty prompt when alignment is off with no direction remain unchanged; this is a naming fix so pure chat/Q&A is not mistaken for a delivery task or for the heavier `review` mode.
- Update the client fallback label, README/DETAIL wording, and the workflow prompt test.

## 0.12.0

- Remove the redundant second “开工确认” card when there is nothing new to decide. With the material gate off, confirming `align_restate` now auto-releases the task (`status: "started"`, gate open) instead of waiting for `align_start`.
- Material gate path: choosing “材料已齐，继续” or “没有材料，按通用版本继续” at `stage=pre` now auto-releases (`status: "started"`); `/align materials off` also releases a confirmed-but-locked task immediately.
- Decision questions remain an explicit checkpoint: `align_questions` can still be called after auto-release (`allowQuestions`), holds the gate closed while the card is open, and keeps the appended “开工确认” question for continue/revise/cancel; closing or cancelling the card leaves/relocks the gate. After a closed card, `align_start` remains available as a recovery confirmation; calling it on an already-open task returns `already_open` and shows no card.
- Prompt and tool descriptions now tell the model not to call `align_start` when there is no decision point; continuation messages keep the gate open and no longer request `align_start`.
- Tests updated/added (33/33 passing) for auto-release on restate confirm, material ready/skip auto-release, `align_start` refusal on open tasks, question card checkpoint/cancel, and recovery via `align_start`. README/DETAIL updated.

## 0.11.0

- Add automatic exemption for scheduled/automation deliveries. DSH's schedule runtime delivers user messages with `source.kind === "schedule"` (for both newly created and reused target sessions); the host now marks that session `scheduleExempt` while alignment is on.
- During a schedule-exempt turn: the alignment gate lets tools through, `align_*` tools are hidden and refused with a “自动定时任务” message, the system prompt skips the alignment protocol and injects only `offTemplateText()` (so selected direction/workflow checklists still apply), and `/align status` / the composer badge show “自动定时任务豁免”.
- The exemption ends on the next real `source.kind === "user"` message (which relocks the gate as before), on `/align on|off|reset`, or on the composer alignment toggle. `review` remains a hard read-only mode and is checked before schedule exemption.
- Add config `exemptSchedule` (default `true`; set `false` to keep the alignment gate for schedule-driven sessions). `GET /dsh-align-gate/state` now returns `scheduleExempt` and `phase: "exempt"` for that state.
- Tests 31/31 passing, including scheduled delivery exemption, persisted flag, align-tool hiding, normal user-message restoration, review precedence and the config switch.

## 0.10.1

- Fix the custom manager dialog's primary “保存” button turning white-on-white in dark appearance: DSH's dark `--dsw-alias-brand-primary` is a near-white fill, so it must be paired with DSH's button tokens instead of a nonexistent `--dsw-alias-label-on-brand`. The button now uses `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` with `--dsw-alias-label-primary-foreground` (fallbacks: brand-primary + label-primary-inverted).
- Audit the rest of the plugin's custom CSS: menus/modals/inputs/errors/danger buttons already use paired `bg-overlay` + `label-primary`, `bg-layer-1` + `label-primary` and state-color tokens; add an explicit `accent-color` for the “只评审” checkbox so it stays visible in dark appearance.
- Tests assert the theme-aware button token pair and checkbox accent; docs updated.

## 0.10.0

- Add first-version custom direction/workflow CRUD. `templates.js` now keeps a runtime custom registry merged into `templateIds`/`getTemplate`/`workflowIds`/`getWorkflow`; custom entries carry `custom: true`.
- Persist custom presets in `$DSH_HOME/dsh-align-gate/presets.json` (atomic `.tmp` + rename), loaded and normalized at plugin start; invalid/conflicting entries are skipped.
- Direction fields: id, label, summary, cardLine, optional group, defaultMaterials (label/reason/status; max `maxMaterialItems`). Workflow fields: id, label, summary, line, optional `reviewOnly`. IDs are 2–32 lowercase slug chars starting with a letter; built-ins, `auto`/`none`/`lean-change` are reserved; up to 50 custom items per kind.
- New authenticated routes `POST /dsh-align-gate/presets/save` and `POST /dsh-align-gate/presets/delete` (same auth/JSON/custom-header/8 KiB/live-session checks). Deleting a custom item clears session defaults and live task references but leaves historical requirement cards.
- `GET /dsh-align-gate/state` now marks `custom` and includes editable fields (`cardLine`/`defaultMaterials` or `line`/`reviewOnly`) for custom entries. `align_restate`'s `template` parameter validates against the live registry instead of a static enum, so newly created directions work immediately.
- `/align area` and `/align workflow` list custom entries and support `delete <id>`; create/edit is done through the new client manager dialog opened from each menu's “管理自定义…” item. The dialog supports tabs, custom list, edit/delete with confirm, form validation errors, Esc/overlay close, and theme-aware styling.
- Docs updated (README/DETAIL/CHANGELOG); tests 30/30 passing including custom direction/workflow create-edit-delete, built-in protection, reserved/invalid ids, persistence across reload, and session-reference cleanup.

## 0.9.3

- Review-only hardening: `review` now uses an immutable `REVIEW_ONLY_TOOLS` allowlist (default read-only tools + align tools) and is checked before `exempt(agent)`. Adding `write`/`pwsh`/`subagent` to `preAlignTools` or using a subagent-origin agent on a reviewed session can no longer widen or bypass the read-only gate.
- Workflow semantics made consistent: workflow changes take effect immediately for both the guard and the open-task prompt (`workflowPromptText()`), while direction changes remain next-restatement only. Switching to `standard` or another workflow while a card is open now injects the current workflow and notes that the card holds an earlier snapshot. `/align status` reports “只评审（只读拦截）” instead of “不拦截” when alignment is off but review is active.
- `/align stats` prompt estimates now measure the actual current waiting/open/off prompt text (including direction, workflow, pending-material and revision-hint sections); the off state is no longer hardcoded to “0 token”.
- `maxRevisions` is now used: it appears in the align protocol and, once reached, adds a convergence hint to the system prompt and to `needs_revision` responses.
- Client: delayed refresh/busy timers are cleared and async responses are ignored when `sessionId` changes, preventing stale state from the previous session. Menus now move focus into the menu on open, support ↑/↓ navigation, and return focus to the group/trigger on Escape.
- Robustness: POST bodies are collected as Buffers and decoded once (multi-byte UTF-8 split across chunks is safe). Session state uses a null-prototype map and an own-key helper, so `__proto__`-like session ids cannot pollute `Object.prototype`.
- Tests: 29 passing, adding coverage for the review allowlist/subagent path, immediate workflow prompt/status/stats, `maxRevisions`, split UTF-8 bodies and `__proto__` session ids.

## 0.9.2

- Fix both pickers' popup menus being horizontally offset on screen: the composer seat uses `will-change: transform`, which makes `position: fixed` descendants anchor to that container instead of the viewport. Menus are now rendered through `createPortal(menu, document.body)` using the root-relative `react-dom` module, with the existing viewport clamping now working as intended.
- Outside-click detection accepts clicks inside the portaled menu (checked via the menu ref) as well as the trigger wrapper. If `createPortal` is unavailable, the menu falls back to an inline absolutely-positioned popup anchored above its trigger.
- Tests updated (24/24 passing) to mock `react-dom` and assert the portal path. README/DETAIL updated.

## 0.9.1

- Replace both native `<select>` controls (which widened to their longest option and pushed other composer controls onto another row) with custom compact pickers that show only the current short value (`方向 不指定`, `方式 轻量修改`).
- Direction picker is now a grouped menu: `Logisim 数字电路` (MIPS CPU / 码表·计时器 / 存储器 / 通用数字逻辑) and `实验` (实验设计 / 实验报告 / 设计+报告) open a side flyout submenu on hover, focus or click; side flips left/right to stay inside the viewport. Top level keeps 不指定方向、不确定（由模型建议）、软件/插件/程序、图纸/工程.
- Menus are fixed-position popups anchored above the trigger, close on outside click / Esc / scroll / resize, and expose `role="menu"`, `menuitemradio`, `aria-expanded/checked`. Narrow viewports (≤720px) hide the picker label text to save more room.
- `GET /dsh-align-gate/state` templates now include `group` (null when ungrouped). README/DETAIL updated; tests updated and 24/24 pass.

## 0.9.0

- Split the single template list into two independent session settings: **direction/stage** (`template` field, kept for compatibility) and **workflow** (`workflow` field). `/align area` and `/align workflow` set them; the composer toolbar now shows two native selects (方向 + 方式). Both remain effective with `/align off`; only `auto` direction waits for alignment.
- Direction taxonomy: experiments get `lab-report` / `experiment-design` / `experiment-both`; Logisim digital circuits become a family with `mips-design`, `logisim-timer`, `logisim-memory`, `logisim-general`; plus `software` and `drawing`. Every direction keeps an optional “文件模板/格式样例” material.
- Workflows: `standard` (标准交付), `lean` (轻量修改·最后补文档), `consolidate` (最终汇编·多轮合并最后统一成权威文档), `single` (单版交付·始终就地修改同一文件), `review` (只评审·硬只读，引擎拦截写文件/修改命令/子代理等非只读工具).
- `align_restate` only picks a direction; workflow comes from session state and is shown on the card with its requirements. The requirement card and acceptance standard persist both.
- Legacy compatibility: old `lean-change` template state migrates to `workflow: lean` (with no direction); `POST /dsh-align-gate/template` and `/align template lean-change` map to that workflow.
- New `POST /dsh-align-gate/workflow` route (same auth/JSON/custom-header/8 KiB/validation rules as toggle/template); `GET /dsh-align-gate/state` now also returns `workflow` and `workflows` with summaries.
- Tests: 24 passing, covering workflow route, review-only hard read-only guard, taxonomy (Logisim subtypes, experiment stages), off-state both-settings prompt, and legacy alias migration.

## 0.8.0

- Decouple fixed templates from the alignment gate: with `/align off`, a selected fixed template (e.g. `lean-change`) now injects a short working-template block (summary + checklist) into the system prompt, so its working style still applies without restatement/material cards.
- `auto` (“由模型建议”) remains alignment-only: while alignment is off it is ignored (no template block); enabling alignment restores it for the next restatement.
- Material checks remain tied to alignment; off-template mode explicitly tells the model there will be no restatement, question or material cards.
- Client titles explain the off state and mark “auto” as needing alignment. Add tests for fixed-template-off and auto-off behavior.

## 0.7.0

- Rename `lean-change` to 「轻量修改（最后补文档）」 with a plain-language summary; the restatement card, acceptance standard and template dropdown title now show the summary.
- Make material labels concrete: every built-in template now has an optional “文件模板/格式样例”; rubric labels distinguish “课程评分标准/报告要求” from template files. File upload still goes through the main composer.
- Add 「不确定，由模型建议」 (`auto`) to the template dropdown/state/route/command. With `auto`, `align_restate` must explicitly pick a template id or `none` and explain why; omitting `template` returns `bad_arguments`.
- Extend state template entries with `summary`; tests cover auto behavior, summaries and optional file-template materials.

## 0.6.0

- Add the `lean-change` (“轻量迭代（文档后置）”) built-in template: implement and verify first, update README/DETAIL/CHANGELOG/drawing notes once at the end, use targeted edits, and check docs against the final code/drawings.
- Make the user's selected session default template authoritative: the prompt now tells the model not to silently override it; ask the user first if the template appears unsuitable.
- Move the template `<select>` to the left of the alignment/material status pill in the composer toolbar.
- Add tests for the docs-last template content and the “不要静默覆盖” prompt rule.

## 0.5.1

- Fix the dark-theme template dropdown: native `<option>` elements now get explicit DSH theme colors (`--dsw-alias-label-primary` text / `--dsw-alias-bg-overlay` background) instead of inheriting white text onto a white native popup.
- Replace hardcoded status/pending/dot colors with DSH theme tokens, so light/dark/custom themes keep readable contrast.
- Make control font sizes respect larger DSH UI fonts (`max(11px, 0.78em)`) and improve high-contrast/disabled states.
- Add client source assertions for the theme-aware option styling.

## 0.5.0

- Add an independent session-default template `<select>` next to the alignment/material status pill. It lists the built-in templates and “不使用模板”.
- `GET /dsh-align-gate/state` now returns the available built-in template list; `POST /dsh-align-gate/template` sets or clears the session default using the same auth/JSON/custom-header/size validation as the toggle route.
- Selection only affects the next `align_restate`; an already confirmed requirement card is unchanged. Template content remains built-in; CRUD for custom templates is not part of this release.
- Add template-route tests and client bundle assertions.

## 0.4.1

- Fix composer draft loss when clicking the alignment/material switch: the client no longer submits `/align` via the composer; it calls a dedicated authenticated `POST /dsh-align-gate/toggle` route.
- The toggle route reuses the command mode-switch logic and validates method, client header, JSON content type, body size, sessionId length and target enum. It never reads or writes the composer draft, references or attachments.
- State and toggle routes are registered together only when `webServer` is available; GET state polling is unchanged.
- Add tests for the toggle route and draft-safety invariants.

## 0.4.0

- Add optional Web client half (`./client`, `dsh.client`): a two-segment status/toggle pill in `conversation.input.right` for alignment and the material gate.
- Add host read-only `GET /dsh-align-gate/state` route (registered only when `webServer` is available) for the composer badge; exposes no conversation/card/material text and adds no model calls.
- Toggle clicks reuse `/align` and `/align materials`; material toggle is disabled while alignment is off.
- Add state-route and client-bundle tests; document privacy, security and open-source release checklist.

## 0.3.0

- Add `Config` schema for the plugin detail page.
- Add explicit task templates (`lab-report`, `experiment-design`, `mips-design`).
- Add material gate v1: pre-task checklist, mid-task pause/recheck, `/align materials`, `/align standard`, and stats.
- Upgrade `/align stats` to two layers: provider-reported usage and plugin-injected estimate.
- State file migrates to version 2.

## 0.2.0

- Persist the confirmed requirement card in the system prompt across compaction/restart.
- Hide alignment tools when the session mode is off.
- Add `/align stats` with character-based estimates.

## 0.1.0

- Initial alignment gate: restatement, structured questions, start gate, tool guard, `/align` commands, native cards.
