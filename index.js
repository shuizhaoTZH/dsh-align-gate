/**
 * dsh-align-gate — “先对齐再开工” (host-only).
 *
 * Flow for a task message in an enabled session:
 *   1. align_restate: structured restatement + native confirm card.
 *      The user can confirm / request changes / skip questions (direct start) / cancel.
 *   2. After a confirmed restatement:
 *      - align_questions: 1–N structured single/multi-select questions plus an
 *        automatically appended start gate; or
 *      - align_start: a short execution summary plus the start gate alone.
 *   3. A fail-closed tool guard denies side-effecting tools until the gate
 *      opens (confirm, direct start, or a confirmed gate in align_questions /
 *      align_start). Read-only tools stay available to build an informed
 *      restatement. Subagent / non-interactive sessions are exempt.
 *
 * The plugin performs no model calls of its own. It is deterministic and
 * uses the native `ctx.userQuestions.ask()` card for every interaction.
 *
 * @module dsh-align-gate
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import z from '@deepseek-ai/schemastery'
import {
  TEMPLATES, TEMPLATE_NONE, TEMPLATE_AUTO, templateIds, getTemplate,
  WORKFLOWS, workflowIds, getWorkflow, LEGACY_TEMPLATE_ALIASES,
  isBuiltinTemplate, isBuiltinWorkflow, setCustomTemplates, setCustomWorkflows,
  DEFAULT_VISIBLE_TEMPLATE_IDS, DEFAULT_VISIBLE_WORKFLOW_IDS,
  TEMPLATE_GROUP_ORDER, TEMPLATE_ITEM_ORDER,
  GIT_POLICY_LINE,
} from './templates.js'

/** Cordis plugin name. */
export const name = 'align-gate'

/** Required host services. */
export const inject = ['tools', 'systemPrompt', 'userQuestions', 'sessions', 'commands', 'agents']

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')

export const TOOL_RESTATE = 'align_restate'
export const TOOL_QUESTIONS = 'align_questions'
export const TOOL_START = 'align_start'
export const TOOL_MATERIALS = 'align_materials'
export const RESTATE_QUESTION_ID = 'align-restate'
export const GATE_QUESTION_ID = 'align-gate'
export const MATERIALS_QUESTION_ID = 'align-materials'
export const STATE_ROUTE = '/dsh-align-gate/state'
export const TOGGLE_ROUTE = '/dsh-align-gate/toggle'
export const TEMPLATE_ROUTE = '/dsh-align-gate/template'
export const WORKFLOW_ROUTE = '/dsh-align-gate/workflow'
export const PRESET_SAVE_ROUTE = '/dsh-align-gate/presets/save'
export const PRESET_DELETE_ROUTE = '/dsh-align-gate/presets/delete'
export const PRESET_VISIBILITY_ROUTE = '/dsh-align-gate/presets/visibility'

const PRESET_ID_RE = /^[a-z][a-z0-9-]{1,31}$/
const MAX_CUSTOM_PRESETS = 50

export const LABELS = Object.freeze({
  confirm: '确认无误，继续',
  revise: '需要修改',
  direct: '直接开始，不再提问',
  cancel: '取消本次',
  start: '确认开工',
})

export const MATERIALS_LABELS = Object.freeze({
  ready: '材料已齐，继续',
  readyAgain: '材料已补充，继续',
  upload: '我马上去补充材料',
  skip: '没有材料，按通用版本继续',
  assume: '按假设继续并标注',
  cancel: '取消本次',
})

const CORE_TOOLS = [TOOL_RESTATE, TOOL_QUESTIONS, TOOL_START]
const OWN_TOOLS = [...CORE_TOOLS, TOOL_MATERIALS]

/** Default read-only tools the model may use before alignment is confirmed. */
export const DEFAULT_PRE_ALIGN_TOOLS = [
  'read', 'glob', 'grep', 'web_search', 'web_fetch', 'todo_write', 'ask_user_question',
]

/**
 * Immutable read-only allowlist for the review workflow. It deliberately does
 * NOT include configured `preAlignTools`: adding a write/exec tool there must
 * never widen a "只评审（不改文件）" session or exempt subagents from it.
 */
export const REVIEW_ONLY_TOOLS = Object.freeze([
  ...DEFAULT_PRE_ALIGN_TOOLS,
  ...OWN_TOOLS,
])

/**
 * DSH plugin config schema. The detail page / config editor renders this form;
 * `resolveConfig()` below still clamps values from YAML or old configs.
 */
export const Config = z.object({
  defaultMode: z.union([z.const('on'), z.const('off')]).default('on')
    .description('全局默认是否开启对齐模式（会话级 /align on|off 可覆盖）。'),
  materialsMode: z.union([z.const('off'), z.const('on')]).default('off')
    .description('材料门禁默认开关：开工材料清单、途中补料与验收提示（默认关闭）。'),
  maxQuestions: z.number().step(1).min(1).max(6).default(4)
    .description('每次最多提几道结构化问题（1–6）。'),
  maxOptions: z.number().step(1).min(2).max(6).default(4)
    .description('每道问题最多几个选项（2–6，含自定义输入）。'),
  maxRevisions: z.number().step(1).min(1).max(20).default(3)
    .description('同一轮对齐最多修改几次（提示模型收敛用）。'),
  maxQuestionChars: z.number().step(1).min(40).max(600).default(240)
    .description('单道问题文字上限（字符）。'),
  maxOptionChars: z.number().step(1).min(12).max(120).default(60)
    .description('单个选项标签上限（字符）。'),
  maxRestatementChars: z.number().step(1).min(100).max(2000).default(600)
    .description('复述/摘要每段文字上限（字符）。'),
  maxCardChars: z.number().step(1).min(160).max(2400).default(640)
    .description('持久需求卡总字数上限（字符）。'),
  maxMaterialItems: z.number().step(1).min(1).max(8).default(5)
    .description('一次材料检查最多列出几项材料（1–8）。'),
  tokenEstimatePerChar: z.number().min(0.05).max(5).default(0.7)
    .description('插件注入内容的 token 估算系数（token/字符）；不是 provider 计费。'),
  preAlignTools: z.array(z.string()).default([...DEFAULT_PRE_ALIGN_TOOLS])
    .description('未放行时仍允许的只读工具名；不要加入写文件或执行命令工具。'),
  exemptOrigins: z.array(z.string()).default(['subagent'])
    .description('免门禁的会话来源（如 subagent）。'),
  exemptSchedule: z.boolean().default(true)
    .description('自动定时任务交付（source.kind=schedule）的会话自动豁免对齐门禁；不豁免 review 只读门禁。'),
  remoteGuard: z.boolean().default(false)
    .description('可选硬门禁（默认关闭）：开启后拦截 shell 工具中的 git push / npm publish / pnpm publish / yarn publish / gh release create；需在当前会话执行 /align remote allow 授权。'),
  sectionOrder: z.number().step(1).default(10420)
    .description('系统提示段的排序值。'),
  storageDir: z.string().default('')
    .description('状态文件目录；留空使用 $DSH_HOME/dsh-align-gate。'),
})

const RECOMMENDED_RE = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i
const RECOMMENDED_SUFFIX = '（推荐）'

function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

function stringArray(value, fallback) {
  if (!Array.isArray(value)) return fallback
  const list = value.filter((x) => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
  return list.length > 0 ? list : fallback
}

/** Resolve/validate the bundle row config (unknown keys are ignored). */
export function resolveConfig(config = {}) {
  const c = config && typeof config === 'object' ? config : {}
  const defaultMode = c.defaultMode === 'off' ? 'off' : 'on'
  return {
    defaultMode,
    sectionOrder: Number.isFinite(Number(c.sectionOrder)) ? Number(c.sectionOrder) : 10420,
    maxQuestions: clampInt(c.maxQuestions, 4, 1, 6),
    maxOptions: clampInt(c.maxOptions, 4, 2, 6),
    maxRevisions: clampInt(c.maxRevisions, 3, 1, 20),
    maxQuestionChars: clampInt(c.maxQuestionChars, 240, 40, 600),
    maxOptionChars: clampInt(c.maxOptionChars, 60, 12, 120),
    maxRestatementChars: clampInt(c.maxRestatementChars, 600, 100, 2000),
    maxCardChars: clampInt(c.maxCardChars, 640, 160, 2400),
    maxMaterialItems: clampInt(c.maxMaterialItems, 5, 1, 8),
    tokenEstimatePerChar: Number.isFinite(Number(c.tokenEstimatePerChar)) && Number(c.tokenEstimatePerChar) > 0
      ? Number(c.tokenEstimatePerChar)
      : 0.7,
    materialsMode: c.materialsMode === 'on' ? 'on' : 'off',
    preAlignTools: Array.from(new Set([...OWN_TOOLS, ...stringArray(c.preAlignTools, DEFAULT_PRE_ALIGN_TOOLS)])),
    exemptOrigins: stringArray(c.exemptOrigins, ['subagent']),
    exemptSchedule: c.exemptSchedule !== false,
    remoteGuard: c.remoteGuard === true,
    storageDir: typeof c.storageDir === 'string' && c.storageDir.trim().length > 0
      ? path.resolve(c.storageDir.trim())
      : path.join(DSH_HOME, 'dsh-align-gate'),
  }
}

/** Remove the UI recommendation suffix from an option label. */
export function cleanLabel(label) {
  return String(label == null ? '' : label).replace(RECOMMENDED_RE, '').trim()
}

/**
 * One-time/newer-wins copy from the temporary pre-rename default directory
 * (`$DSH_HOME/dsh-preflight`) to `$DSH_HOME/dsh-align-gate`. A destination
 * file is only replaced when the legacy file is newer, so a stale backup never
 * overwrites current state; both directories are otherwise left in place.
 */
export function copyLegacyStorage(legacyDir, targetDir) {
  const copied = []
  try {
    for (const name of ['state.json', 'presets.json']) {
      const src = path.join(legacyDir, name)
      const dst = path.join(targetDir, name)
      if (!fs.existsSync(src)) continue
      const srcStat = fs.statSync(src)
      if (fs.existsSync(dst)) {
        const dstStat = fs.statSync(dst)
        if (srcStat.mtimeMs <= dstStat.mtimeMs) continue
      }
      fs.mkdirSync(targetDir, { recursive: true })
      fs.copyFileSync(src, dst)
      try { fs.utimesSync(dst, srcStat.atime, srcStat.mtime) } catch { /* ignore */ }
      copied.push(name)
    }
  } catch (error) {
    try { console.warn('[align-gate] legacy storage migration failed:', error?.message || error) } catch { /* ignore */ }
  }
  return copied
}

function clipText(value, max) {
  const s = String(value == null ? '' : value).trim()
  if (s.length <= max) return s
  return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…'
}

function clipLabel(value, max) {
  const raw = String(value == null ? '' : value).trim()
  const m = raw.match(RECOMMENDED_RE)
  if (m) {
    const base = raw.slice(0, raw.length - m[0].length).trim()
    const suffix = m[0].trim()
    const room = Math.max(1, max - suffix.length)
    return clipText(base, room) + ' ' + suffix
  }
  return clipText(raw, max)
}

function strField(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** True for short continuation messages such as “继续” / “好的” / “ok”. */
export function isContinuationText(text) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
  if (!s || s.length > 24) return false
  const cont = /^(?:(?:好的?|可以|行|嗯+|ok(?:ay)?|yes)[，,、\s]*)?(?:继续(?:吧|做|执行|干|完成)?|开始(?:吧)?|执行(?:吧)?|go on|continue|next|同意|确认|没问题|就这样)[。.!！~～\s]*$/i
  const ack = /^(?:好的?|可以|行|嗯+|ok(?:ay)?|yes|同意|确认|没问题)[。.!！~～\s]*$/i
  return cont.test(s) || ack.test(s)
}

/** Full standing protocol text (rendered only while a session is waiting). */
export function buildProtocol(c = {}, opts = {}) {
  const maxQ = c.maxQuestions ?? 4
  const maxO = c.maxOptions ?? 4
  const listedTemplates = Array.isArray(opts.templates) ? opts.templates : templateIds()
  const templateList = listedTemplates.length
    ? listedTemplates.join(' / ')
    : '（当前没有可见方向；请先在“管理预设…”中启用，或传 "none"）'
  const lines = [
    '# 对齐模式（dsh-align-gate，用户已启用）',
    '',
    '目标：动手前先对齐需求与方向，避免做偏。闲聊与普通问答直接回答，不需要走流程。',
    '',
    '## 流程',
    `1. 对需要动手的新任务，先只读了解（可用 read/glob/grep/web_search/web_fetch），然后调用 ${TOOL_RESTATE} 提交结构化需求复述：goal（做什么）、deliverables（交付什么）、boundaries（范围与不做什么）、acceptance（怎样算完成）。卡片会请用户选择：确认无误继续 / 需要修改 / 直接开始不再提问 / 取消。`,
    `2. 用户选“需要修改”：不要做别的工作，把用户反馈与上一版复述合并成新版，再次调用 ${TOOL_RESTATE}。用户选“取消”：停止并简短回应。用户选“直接开始”：闸门已开，直接执行。同一轮对齐的修改次数提示上限为 ${c.maxRevisions ?? 3} 次；达到后应先向用户确认是否继续调整，不要无休止重述。`,
    `3. 用户确认复述后：材料门禁关闭时直接返回 started 并自动放行（不再弹开工确认卡）；材料门禁开启时先返回 confirmed，调用 ${TOOL_MATERIALS}（stage=pre）完成材料检查，材料就绪/跳过/按假设继续后自动放行（未检查会被 ${TOOL_QUESTIONS}/${TOOL_START} 拒绝）。放行之后：有会影响做法的决策点时，先调用 ${TOOL_QUESTIONS} 提交 1–${maxQ} 道题（每题 2–${maxO} 个选项；推荐项放第一位并在标签末尾加 “(推荐)”；需要多选时 multi_select=true；可带 detail；卡片会自动附加“开工确认”题）。没有真正的决策点则直接执行，不要调用 ${TOOL_START}，也不要再让用户确认一次。`,
    '4. 已放行（status=started 或 direct_start）后直接执行，不要重复提问；新任务、换交付物或重大变更需重新对齐。用户确认范围内的小步骤不必再问。',
    `5. 用户说“继续”等延续消息时不必重新复述，也不要调用 ${TOOL_START} 重复确认；任务已放行，直接继续执行即可。新的任务仍需重新对齐。`,
    `6. 方向与工作方式是独立的：方向（${TOOL_RESTATE} 的 template 字段）可选 ${templateList}，用户可用 /align area 或输入框旁“方向”下拉设置；工作方式由会话 workflow 独立控制（standard / lean / consolidate / single / review），用户可用 /align workflow 或“方式”下拉设置。若用户已选固定方向/方式，先沿用，不要静默覆盖；方向为 auto 时必须在 template 显式选择 id 或 none 并说明理由。方向只追加精简检查清单和默认材料清单，不替代用户需求。`,
    `7. ${GIT_POLICY_LINE}`,
    '## 门禁',
    `- 未放行前，除只读工具与对齐工具（${OWN_TOOLS.join('、')}、ask_user_question）外，其它工具会被引擎拒绝；被拒时不要重试同一调用，按提示先对齐。`,
    '- 不要重复问用户已经回答过的问题；卡片内容要简洁，不要把整段对话复述进去。',
    '- 用户关闭对齐模式（/align off）时不要调用对齐工具。',
    '- 工作方式为 review（只评审）时，即使对齐已放行，也只允许读取/搜索/对齐/待办类工具；不要尝试修改文件或执行修改命令。',
  ]
  if (opts.materialsOn) {
    lines.push(
      '## 材料门禁（已开启）',
      `- 复述确认后必须先调用 ${TOOL_MATERIALS}（stage=pre）：列出必需/可选材料，请用户确认已有、去补充或按通用版本继续。材料只能由用户上传到聊天输入框或放进工作区，卡片本身不能上传文件。`,
      `- 途中发现缺关键材料/歧义：调用 ${TOOL_MATERIALS}（stage=mid）暂停依赖该材料的工作；用户选择“按假设继续”时必须把假设写清楚。缺关键材料时不要编造数据、来源或规范。`,
      '- 交付前按已确认验收标准在回复末尾输出“## 成果验收单”：逐项 ✅/⚠️/❓，注明证据、假设和未验证项；不要用通用标准冒充课程官方标准。',
    )
  }
  if (opts.pendingMaterial) {
    lines.push(
      '## 材料门禁：等待用户补充',
      `当前任务已暂停（${opts.pendingMaterial.stage === 'mid' ? '任务中途' : '开工前'}），用户会在主输入框上传材料并发送消息。收到消息后不要重新复述整个任务，调用 ${TOOL_MATERIALS} 重新检查材料；确认足够后再继续。`,
    )
  }
  return lines.join('\n')
}

/** Short standing note once the current task has been aligned and released. */
export const SHORT_PROTOCOL = '# 对齐模式\n当前任务已确认并放行，直接执行，不要重复提问。只有用户提出新任务或重大变更时才需要重新对齐；其它消息按正常流程处理。\n' + GIT_POLICY_LINE

export const MATERIAL_FINISH_NOTE = '材料门禁已开启：交付前按已确认验收标准输出“## 成果验收单”（逐项 ✅/⚠️/❓，注明证据、假设与未验证项）；缺关键材料时调用 align_materials 请求，不要编造。'

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}

function readAnswer(result, id) {
  const list = result && Array.isArray(result.answers) ? result.answers : []
  const item = list.find((entry) => entry && entry.id === id)
  if (!item) return { selected: [], custom: '' }
  return {
    selected: Array.isArray(item.selected) ? item.selected.filter((x) => typeof x === 'string') : [],
    custom: typeof item.custom === 'string' ? item.custom.trim() : '',
  }
}

function selectedHas(answer, label) {
  return answer.selected.some((entry) => cleanLabel(entry) === label)
}

function verdictRestate(answer) {
  const custom = answer.custom.trim()
  if (custom) return { kind: 'revise', feedback: custom }
  if (selectedHas(answer, LABELS.cancel)) return { kind: 'cancel' }
  if (selectedHas(answer, LABELS.direct)) return { kind: 'direct' }
  if (selectedHas(answer, LABELS.revise)) return { kind: 'revise', feedback: '' }
  if (selectedHas(answer, LABELS.confirm)) return { kind: 'confirm' }
  return { kind: 'skipped' }
}

function verdictGate(answer) {
  const custom = answer.custom.trim()
  if (custom) return { kind: 'revise', feedback: custom }
  if (selectedHas(answer, LABELS.cancel)) return { kind: 'cancel' }
  if (selectedHas(answer, LABELS.start)) return { kind: 'start' }
  if (selectedHas(answer, LABELS.revise)) return { kind: 'revise', feedback: '' }
  return { kind: 'skipped' }
}

function mapAskError(error) {
  const code = error && typeof error === 'object' && typeof error.code === 'string' ? error.code : ''
  const detail = error instanceof Error ? error.message : String(error)
  if (code === 'DELEGATED_CALLER') {
    return { status: 'unavailable', message: '当前是子会话或非交互会话，不能向用户弹确认卡。不要反复调用；按主任务继续。' }
  }
  if (code === 'ASK_CANCELLED' || code === 'ASK_ABORTED') {
    return { status: 'cancelled', message: '用户关闭或取消了确认卡，尚未放行。不要开始工作；可以停下并询问用户。' }
  }
  if (code === 'ASK_TIMED_OUT') {
    return { status: 'ask_failed', message: '用户没有在时限内回答，尚未放行。不要开始工作；请告知用户并等待其确认。' }
  }
  return { status: 'ask_failed', message: `没能完成用户确认（${detail}）。不要开始工作；可告知用户或稍后再试。` }
}

function option(label, description) {
  return description ? { label, description } : { label }
}

function gateQuestion() {
  return {
    id: GATE_QUESTION_ID,
    header: '开工确认',
    question: '以上对齐内容无误，可以开始执行吗？',
    options: [
      option(`${LABELS.start}${RECOMMENDED_SUFFIX}`, '按已确认的需求和选项开始执行。'),
      option(LABELS.revise, '还有要调整的地方：请在下方输入框里说明。'),
      option(LABELS.cancel, '取消本次任务。'),
    ],
  }
}

function restateQuestion(detail) {
  return {
    id: RESTATE_QUESTION_ID,
    header: '需求确认',
    question: '我按自己的理解复述了你的需求，请确认是否一致：',
    detail,
    options: [
      option(`${LABELS.confirm}${RECOMMENDED_SUFFIX}`, '理解无误，继续确认方向或开始。'),
      option(LABELS.revise, '有差异：请在下方说明要改哪里，我会合并后重新复述。'),
      option(LABELS.direct, '不再提问，直接按这份理解开始执行。'),
      option(LABELS.cancel, '取消本次任务。'),
    ],
  }
}

/**
 * @param {object} ctx - Cordis context.
 * @param {object} [config] - Plugin row config.
 */
export function apply(ctx, config = {}) {
  const cfg = resolveConfig(config)
  const defaultStorageDir = path.join(DSH_HOME, 'dsh-align-gate')
  if (cfg.storageDir === defaultStorageDir) {
    copyLegacyStorage(path.join(DSH_HOME, 'dsh-preflight'), cfg.storageDir)
  }
  const stateFile = path.join(cfg.storageDir, 'state.json')
  const presetsFile = path.join(cfg.storageDir, 'presets.json')
  let customTemplates = []
  let customWorkflows = []
  let visibleBuiltinTemplates = [...DEFAULT_VISIBLE_TEMPLATE_IDS]
  let visibleBuiltinWorkflows = [...DEFAULT_VISIBLE_WORKFLOW_IDS]
  let hiddenCustomTemplates = []
  let hiddenCustomWorkflows = []
  let needsMigrationSave = false

  function freshState() {
    return { version: 2, defaultMode: cfg.defaultMode, configDefaultMode: cfg.defaultMode, sessions: Object.create(null) }
  }

  function loadState() {
    try {
      const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
      if (raw && typeof raw === 'object') {
        const version = Number(raw.version) || 1
        if (version < 2) needsMigrationSave = true
        let defaultMode = raw.defaultMode === 'off' ? 'off' : 'on'
        let configDefaultMode = version >= 2 && (raw.configDefaultMode === 'on' || raw.configDefaultMode === 'off')
          ? raw.configDefaultMode
          : cfg.defaultMode
        // Config-editor changes win over a stale runtime default; `/align default`
        // remains an explicit override while the configured default is unchanged.
        if (version >= 2 && cfg.defaultMode !== configDefaultMode) {
          defaultMode = cfg.defaultMode
          configDefaultMode = cfg.defaultMode
        }
        // Null-prototype map: session ids are keys, never inherited Object keys
        // such as "__proto__" / "constructor".
        const sessions = Object.create(null)
        if (raw.sessions && typeof raw.sessions === 'object') {
          for (const [key, value] of Object.entries(raw.sessions)) sessions[key] = value
        }
        for (const s of Object.values(sessions)) {
          if (!s || typeof s !== 'object') continue
          if (s.template === 'lean-change') {
            s.workflow = 'lean'
            delete s.template
            s.updatedAt = Date.now()
            needsMigrationSave = true
          }
          if (s.card && s.card.template === 'lean-change') {
            s.card.workflow = 'lean'
            delete s.card.template
            delete s.card.templateSummary
            delete s.card.templateLine
            if (!s.card.workflowLabel) s.card.workflowLabel = WORKFLOWS.lean.label
            s.updatedAt = Date.now()
            needsMigrationSave = true
          }
        }
        return {
          version: 2,
          defaultMode,
          configDefaultMode,
          sessions,
        }
      }
    } catch {
      /* missing or damaged state starts fresh */
    }
    return freshState()
  }

  let state = loadState()
  loadPresets()

  /** Own, null-prototype-backed session entry (never resolves Object.prototype keys). */
  function sessionState(sid) {
    if (!state.sessions || typeof state.sessions !== 'object') state.sessions = Object.create(null)
    if (!Object.prototype.hasOwnProperty.call(state.sessions, sid) || !state.sessions[sid] || typeof state.sessions[sid] !== 'object') {
      state.sessions[sid] = {}
    }
    return state.sessions[sid]
  }

  function saveState() {
    try {
      fs.mkdirSync(cfg.storageDir, { recursive: true })
      const tmp = stateFile + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(state), 'utf8')
      fs.renameSync(tmp, stateFile)
    } catch (error) {
      try { console.warn('[align-gate] state save failed:', error?.message || error) } catch { /* ignore */ }
    }
  }

  /**
   * A schedule delivery is a one-turn automation context, not an interactive
   * user task. DSH marks its user message with `source.kind === "schedule"`.
   * The flag is cleared by the next real user message (or an explicit /align
   * on/off/reset) so reusing the session interactively restores the gate.
   */
  function isScheduleExempt(sid) {
    return cfg.exemptSchedule && state.sessions?.[sid]?.scheduleExempt === true
  }

  function setScheduleExempt(sid, on) {
    const s = sessionState(sid)
    const current = s.scheduleExempt === true
    if (on === current) return false
    if (on) s.scheduleExempt = true
    else delete s.scheduleExempt
    s.updatedAt = Date.now()
    saveState()
    return true
  }

  // Persist the v2 shape (including configDefaultMode) immediately so later
  // Config changes can be distinguished from `/align default` overrides.
  if (needsMigrationSave) saveState()

  function presetIdError(kind, id) {
    if (!PRESET_ID_RE.test(id)) return 'ID 需为 2–32 位小写字母、数字或连字符，且以字母开头'
    if (kind === 'template') {
      if (isBuiltinTemplate(id)) return `内置方向 "${id}" 不可修改或删除`
      if (id === TEMPLATE_AUTO || id === TEMPLATE_NONE || Object.prototype.hasOwnProperty.call(LEGACY_TEMPLATE_ALIASES, id)) {
        return `"${id}" 是保留值，不能作为自定义方向 id`
      }
    } else {
      if (isBuiltinWorkflow(id)) return `内置工作方式 "${id}" 不可修改或删除`
      if (id === TEMPLATE_AUTO || id === TEMPLATE_NONE) return `"${id}" 是保留值，不能作为自定义工作方式 id`
    }
    return ''
  }

  function normalizeCustomTemplatePreset(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const id = strField(src.id).toLowerCase()
    const idErr = presetIdError('template', id)
    if (idErr) return { error: idErr }
    const label = clipText(strField(src.label), 60)
    const summary = clipText(strField(src.summary), 160)
    const cardLine = clipText(strField(src.cardLine), 400)
    if (!label) return { error: 'label（方向名称）不能为空' }
    if (!summary) return { error: 'summary（方向说明）不能为空' }
    if (!cardLine) return { error: 'cardLine（检查点）不能为空' }
    let group = clipText(strField(src.group), 40)
    if (!group) {
      const at = label.indexOf(' · ')
      if (at > 0) {
        const prefix = clipText(label.slice(0, at), 40)
        const rest = label.slice(at + 3).trim()
        if (prefix && rest) group = prefix
      }
    }
    const rawMaterials = Array.isArray(src.defaultMaterials) ? src.defaultMaterials : []
    if (rawMaterials.length > cfg.maxMaterialItems) return { error: `默认材料最多 ${cfg.maxMaterialItems} 项（这次 ${rawMaterials.length} 项）` }
    const defaultMaterials = []
    const ids = new Set()
    for (let i = 0; i < rawMaterials.length; i++) {
      const rawItem = rawMaterials[i]
      const item = typeof rawItem === 'string' ? { label: rawItem } : (rawItem && typeof rawItem === 'object' ? rawItem : {})
      const matLabel = clipText(strField(item.label ?? item.name), 120)
      if (!matLabel) return { error: `默认材料第 ${i + 1} 项缺少名称` }
      const reason = clipText(strField(item.reason ?? item.detail), 200)
      let status = item.status === 'have' || item.status === 'optional' ? item.status : 'missing'
      let mid = strField(item.id) || `m${i + 1}`
      if (!PRESET_ID_RE.test(mid)) mid = `m${i + 1}`
      if (ids.has(mid)) mid = `${mid}-${i + 1}`
      ids.add(mid)
      defaultMaterials.push({ id: mid, label: matLabel, ...(reason ? { reason } : {}), status })
    }
    return {
      value: { id, label, summary, cardLine, ...(group ? { group } : {}), defaultMaterials },
    }
  }

  function normalizeCustomWorkflowPreset(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const id = strField(src.id).toLowerCase()
    const idErr = presetIdError('workflow', id)
    if (idErr) return { error: idErr }
    const label = clipText(strField(src.label), 60)
    const summary = clipText(strField(src.summary), 160)
    const line = clipText(strField(src.line), 800)
    if (!label) return { error: 'label（工作方式名称）不能为空' }
    if (!summary) return { error: 'summary（工作方式说明）不能为空' }
    if (!line) return { error: 'line（方式要求）不能为空' }
    return { value: { id, label, summary, line, reviewOnly: src.reviewOnly === true } }
  }

  function syncPresetRegistry() {
    setCustomTemplates(customTemplates)
    setCustomWorkflows(customWorkflows)
  }

  function builtinIdsOfKind(kind) {
    return kind === 'template' ? Object.keys(TEMPLATES) : Object.keys(WORKFLOWS)
  }

  function defaultVisibleOfKind(kind) {
    return kind === 'template' ? [...DEFAULT_VISIBLE_TEMPLATE_IDS] : [...DEFAULT_VISIBLE_WORKFLOW_IDS]
  }

  function currentVisibleOfKind(kind) {
    return kind === 'template' ? visibleBuiltinTemplates : visibleBuiltinWorkflows
  }

  /** Lenient load normalization: keep known built-in ids in canonical order. */
  function sanitizeVisibleBuiltins(kind, rawList) {
    if (!Array.isArray(rawList)) return null
    const wanted = new Set(rawList.filter((id) => typeof id === 'string'))
    return builtinIdsOfKind(kind).filter((id) => wanted.has(id))
  }

  /** Lenient load normalization for custom-preset hide flags. */
  function sanitizeHiddenCustom(rawList, customList) {
    if (!Array.isArray(rawList)) return null
    const ids = (customList || []).map((item) => item.id)
    const wanted = new Set(rawList.filter((id) => typeof id === 'string'))
    return ids.filter((id) => wanted.has(id))
  }

  /** Strict API validation: any currently registered preset id is accepted. */
  function strictVisiblePresetIds(kind, list) {
    if (!Array.isArray(list)) return null
    const all = kind === 'template' ? templateIds() : workflowIds()
    const allowed = new Set(all)
    if (list.some((id) => typeof id !== 'string' || !allowed.has(id))) return null
    const wanted = new Set(list)
    return all.filter((id) => wanted.has(id))
  }

  function setVisiblePresets(kind, list, reset = false) {
    const all = kind === 'template' ? templateIds() : workflowIds()
    const normalized = reset ? defaultVisibleOfKind(kind) : strictVisiblePresetIds(kind, list)
    if (!normalized) return { ok: false, reason: 'invalid-visibility', detail: '可见性列表只能包含当前预设 id' }
    const builtinIds = builtinIdsOfKind(kind)
    const builtinSet = new Set(builtinIds)
    const customIds = all.filter((id) => !builtinSet.has(id))
    if (kind === 'template') {
      if (reset) {
        visibleBuiltinTemplates = normalized
        hiddenCustomTemplates = []
      } else {
        const wanted = new Set(normalized)
        visibleBuiltinTemplates = builtinIds.filter((id) => wanted.has(id))
        hiddenCustomTemplates = customIds.filter((id) => !wanted.has(id))
      }
    } else if (reset) {
      visibleBuiltinWorkflows = normalized
      hiddenCustomWorkflows = []
    } else {
      const wanted = new Set(normalized)
      visibleBuiltinWorkflows = builtinIds.filter((id) => wanted.has(id))
      hiddenCustomWorkflows = customIds.filter((id) => !wanted.has(id))
    }
    savePresetsFile()
    return { ok: true }
  }

  /** Visible built-in ids plus visible custom ids. Hidden means menu/prompt only, not invalid. */
  function visibleTemplateIds() {
    const visible = new Set(visibleBuiltinTemplates)
    const hidden = new Set(hiddenCustomTemplates)
    return templateIds().filter((id) => {
      const tpl = getTemplate(id)
      if (!tpl) return false
      return tpl.custom === true ? !hidden.has(id) : visible.has(id)
    })
  }

  function visibleWorkflowIds() {
    const visible = new Set(visibleBuiltinWorkflows)
    const hidden = new Set(hiddenCustomWorkflows)
    return workflowIds().filter((id) => {
      const wf = getWorkflow(id)
      if (!wf) return false
      return wf.custom === true ? !hidden.has(id) : visible.has(id)
    })
  }

  function visibleTemplateListText(sep = ' / ') {
    const ids = visibleTemplateIds()
    return ids.length ? ids.join(sep) : '（当前没有可见方向；请先在“管理预设…”中启用）'
  }

  function visibleWorkflowListText(sep = ' / ') {
    const ids = visibleWorkflowIds()
    return ids.length ? ids.join(sep) : '（当前没有可见工作方式；请先在“管理预设…”中启用）'
  }

  function templateIsHidden(id) {
    const tpl = getTemplate(id)
    if (!tpl) return false
    return tpl.custom === true ? hiddenCustomTemplates.includes(id) : !visibleBuiltinTemplates.includes(id)
  }

  function workflowIsHidden(id) {
    const wf = getWorkflow(id)
    if (!wf) return false
    return wf.custom === true ? hiddenCustomWorkflows.includes(id) : !visibleBuiltinWorkflows.includes(id)
  }

  /** Hidden presets cannot be newly selected; the current session selection stays valid. */
  function templateSelectable(id, sid) {
    return !!getTemplate(id) && (!templateIsHidden(id) || id === sessionTemplate(sid))
  }

  function workflowSelectable(id, sid) {
    return !!getWorkflow(id) && (!workflowIsHidden(id) || id === sessionWorkflow(sid))
  }

  function savePresetsFile() {
    try {
      fs.mkdirSync(cfg.storageDir, { recursive: true })
      const tmp = presetsFile + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify({
        version: 3,
        templates: customTemplates,
        workflows: customWorkflows,
        visibleBuiltins: {
          templates: visibleBuiltinTemplates,
          workflows: visibleBuiltinWorkflows,
        },
        hiddenCustom: {
          templates: hiddenCustomTemplates,
          workflows: hiddenCustomWorkflows,
        },
      }), 'utf8')
      fs.renameSync(tmp, presetsFile)
    } catch (error) {
      try { console.warn('[align-gate] presets save failed:', error?.message || error) } catch { /* ignore */ }
    }
  }

  function loadPresets() {
    let raw = null
    try { raw = JSON.parse(fs.readFileSync(presetsFile, 'utf8')) } catch { raw = null }
    const templates = []
    const workflows = []
    visibleBuiltinTemplates = [...DEFAULT_VISIBLE_TEMPLATE_IDS]
    visibleBuiltinWorkflows = [...DEFAULT_VISIBLE_WORKFLOW_IDS]
    hiddenCustomTemplates = []
    hiddenCustomWorkflows = []
    if (raw && typeof raw === 'object') {
      for (const item of Array.isArray(raw.templates) ? raw.templates : []) {
        if (templates.length >= MAX_CUSTOM_PRESETS) break
        const normalized = normalizeCustomTemplatePreset(item)
        if (normalized.value && !templates.some((tpl) => tpl.id === normalized.value.id)) templates.push(normalized.value)
      }
      for (const item of Array.isArray(raw.workflows) ? raw.workflows : []) {
        if (workflows.length >= MAX_CUSTOM_PRESETS) break
        const normalized = normalizeCustomWorkflowPreset(item)
        if (normalized.value && !workflows.some((wf) => wf.id === normalized.value.id)) workflows.push(normalized.value)
      }
      const savedVisibility = raw.visibleBuiltins && typeof raw.visibleBuiltins === 'object' ? raw.visibleBuiltins : null
      if (savedVisibility) {
        const savedTemplates = sanitizeVisibleBuiltins('template', savedVisibility.templates)
        const savedWorkflows = sanitizeVisibleBuiltins('workflow', savedVisibility.workflows)
        if (savedTemplates) visibleBuiltinTemplates = savedTemplates
        if (savedWorkflows) visibleBuiltinWorkflows = savedWorkflows
      }
      const savedHidden = raw.hiddenCustom && typeof raw.hiddenCustom === 'object' ? raw.hiddenCustom : null
      if (savedHidden) {
        const hiddenTemplates = sanitizeHiddenCustom(savedHidden.templates, templates)
        const hiddenWorkflows = sanitizeHiddenCustom(savedHidden.workflows, workflows)
        if (hiddenTemplates) hiddenCustomTemplates = hiddenTemplates
        if (hiddenWorkflows) hiddenCustomWorkflows = hiddenWorkflows
      }
    }
    customTemplates = templates
    customWorkflows = workflows
    syncPresetRegistry()
  }

  function saveCustomPreset(kind, preset) {
    const list = kind === 'template' ? customTemplates : customWorkflows
    const at = list.findIndex((item) => item.id === preset.id)
    if (at < 0 && list.length >= MAX_CUSTOM_PRESETS) {
      return { ok: false, reason: 'limit-reached', detail: `自定义项最多 ${MAX_CUSTOM_PRESETS} 个` }
    }
    if (at >= 0) list[at] = preset
    else list.push(preset)
    if (at < 0) {
      if (kind === 'template') hiddenCustomTemplates = hiddenCustomTemplates.filter((id) => id !== preset.id)
      else hiddenCustomWorkflows = hiddenCustomWorkflows.filter((id) => id !== preset.id)
    }
    if (kind === 'template') customTemplates = list
    else customWorkflows = list
    syncPresetRegistry()
    savePresetsFile()
    return { ok: true }
  }

  function clearPresetReferences(kind, id) {
    let changed = false
    for (const s of Object.values(state.sessions || {})) {
      if (!s || typeof s !== 'object') continue
      if (kind === 'template' && s.template === id) {
        delete s.template
        s.updatedAt = Date.now()
        changed = true
      }
      if (kind === 'workflow' && s.workflow === id) {
        delete s.workflow
        s.updatedAt = Date.now()
        changed = true
      }
    }
    for (const l of live.values()) {
      if (kind === 'template' && l.taskTemplate === id) l.taskTemplate = ''
      if (kind === 'workflow' && l.taskWorkflow === id) l.taskWorkflow = 'standard'
    }
    if (changed) saveState()
  }

  function removeCustomPreset(kind, rawId) {
    const id = strField(rawId).toLowerCase()
    if (kind === 'template') {
      if (isBuiltinTemplate(id)) return { ok: false, reason: 'builtin-readonly', detail: `内置方向 "${id}" 不可删除` }
      if (!customTemplates.some((tpl) => tpl.id === id)) return { ok: false, reason: 'not-found', detail: `未找到自定义方向 "${id}"` }
      customTemplates = customTemplates.filter((tpl) => tpl.id !== id)
      hiddenCustomTemplates = hiddenCustomTemplates.filter((hiddenId) => hiddenId !== id)
    } else {
      if (isBuiltinWorkflow(id)) return { ok: false, reason: 'builtin-readonly', detail: `内置工作方式 "${id}" 不可删除` }
      if (!customWorkflows.some((wf) => wf.id === id)) return { ok: false, reason: 'not-found', detail: `未找到自定义工作方式 "${id}"` }
      customWorkflows = customWorkflows.filter((wf) => wf.id !== id)
      hiddenCustomWorkflows = hiddenCustomWorkflows.filter((hiddenId) => hiddenId !== id)
    }
    syncPresetRegistry()
    savePresetsFile()
    clearPresetReferences(kind, id)
    return { ok: true }
  }

  /** Live gate state per session. Fail-closed: an unseen session starts locked. */
  const live = new Map()
  /** sessionId → { key, dispose } for the per-Agent align-tool restriction. */
  const hideDisposers = new Map()

  function sidOf(agent) {
    if (typeof agent?.session?.id === 'string' && agent.session.id) return agent.session.id
    if (typeof agent?.id === 'string' && agent.id) return agent.id
    return ''
  }

  function exempt(agent) {
    if (!agent) return true
    const origin = agent?.session?.header?.origin ?? agent?.origin
    return typeof origin === 'string' && cfg.exemptOrigins.includes(origin)
  }

  function exemptSession(session) {
    const origin = session?.header?.origin
    return typeof origin === 'string' && cfg.exemptOrigins.includes(origin)
  }

  function modeOf(sid) {
    const override = state.sessions?.[sid]?.mode
    return override === 'on' || override === 'off' ? override : state.defaultMode
  }

  function materialsModeOf(sid) {
    const override = state.sessions?.[sid]?.materialsMode
    return override === 'on' || override === 'off' ? override : cfg.materialsMode
  }

  function sessionTemplate(sid) {
    return getTemplate(state.sessions?.[sid]?.template)?.id ?? ''
  }

  function templatePreference(sid) {
    const raw = state.sessions?.[sid]?.template
    if (raw === TEMPLATE_AUTO) return TEMPLATE_AUTO
    return getTemplate(raw)?.id ?? ''
  }

  function templatePreferenceLabel(sid) {
    const pref = templatePreference(sid)
    if (pref === TEMPLATE_AUTO) return '由模型建议（auto）'
    const tpl = getTemplate(pref)
    return tpl ? `${tpl.label}（${tpl.id}）` : '无'
  }

  function sessionWorkflow(sid) {
    return getWorkflow(state.sessions?.[sid]?.workflow)?.id ?? 'standard'
  }

  function workflowLabel(sid) {
    const wf = getWorkflow(sessionWorkflow(sid)) ?? WORKFLOWS.standard
    return `${wf.label}（${wf.id}）`
  }

  function emptyUsage() {
    return {
      requests: 0,
      uncachedInputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    }
  }

  function finiteUsageNumber(value) {
    const n = Number(value)
    return Number.isFinite(n) && n > 0 ? n : 0
  }

  function usageBuckets(usage) {
    if (!usage || typeof usage !== 'object') return null
    const uncached = finiteUsageNumber(usage.inputTokens ?? usage.uncachedInputTokens)
    const cacheRead = finiteUsageNumber(usage.cacheReadTokens)
    const cacheWrite = finiteUsageNumber(usage.cacheWriteTokens)
    const output = finiteUsageNumber(usage.outputTokens)
    if (!(uncached || cacheRead || cacheWrite || output)) return null
    return { uncachedInputTokens: uncached, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite, outputTokens: output }
  }

  /** Provider-reported usage from durable assistant/message records (final settlement). */
  function usageFromEvents(events) {
    const totals = emptyUsage()
    for (const event of Array.isArray(events) ? events : []) {
      if (!event || event.type !== 'assistant/message') continue
      const buckets = usageBuckets(event.data?.usage)
      if (!buckets) continue
      totals.requests += 1
      totals.uncachedInputTokens += buckets.uncachedInputTokens
      totals.cacheReadTokens += buckets.cacheReadTokens
      totals.cacheWriteTokens += buckets.cacheWriteTokens
      totals.outputTokens += buckets.outputTokens
    }
    totals.totalTokens = totals.uncachedInputTokens + totals.cacheReadTokens + totals.cacheWriteTokens + totals.outputTokens
    return totals
  }

  function normalizeStoredUsage(raw) {
    const u = emptyUsage()
    if (!raw || typeof raw !== 'object') return u
    u.requests = clampInt(raw.requests, 0, 0, Number.MAX_SAFE_INTEGER)
    u.uncachedInputTokens = clampInt(raw.uncachedInputTokens, 0, 0, Number.MAX_SAFE_INTEGER)
    u.cacheReadTokens = clampInt(raw.cacheReadTokens, 0, 0, Number.MAX_SAFE_INTEGER)
    u.cacheWriteTokens = clampInt(raw.cacheWriteTokens, 0, 0, Number.MAX_SAFE_INTEGER)
    u.outputTokens = clampInt(raw.outputTokens, 0, 0, Number.MAX_SAFE_INTEGER)
    u.totalTokens = u.uncachedInputTokens + u.cacheReadTokens + u.cacheWriteTokens + u.outputTokens
    return u
  }

  /**
   * Prefer the provider-reported usage in the session log. When the session
   * object is unavailable (tests, older hosts) fall back to events accumulated
   * by this plugin. The result is always tagged with its source.
   */
  function usageForSession(session, sid) {
    try {
      if (session && typeof session.snapshotEvents === 'function') {
        const liveUsage = usageFromEvents(session.snapshotEvents())
        if (liveUsage.requests > 0) return { usage: liveUsage, source: 'session' }
      }
    } catch { /* fall through to plugin accumulation */ }
    return { usage: normalizeStoredUsage(state.sessions?.[sid]?.usage), source: 'plugin' }
  }

  function recordUsageEvent(sid, event) {
    const buckets = usageBuckets(event.data?.usage)
    if (!buckets) return
    const s = sessionState(sid)
    const u = normalizeStoredUsage(s.usage)
    u.requests += 1
    u.uncachedInputTokens += buckets.uncachedInputTokens
    u.cacheReadTokens += buckets.cacheReadTokens
    u.cacheWriteTokens += buckets.cacheWriteTokens
    u.outputTokens += buckets.outputTokens
    u.totalTokens = u.uncachedInputTokens + u.cacheReadTokens + u.cacheWriteTokens + u.outputTokens
    s.usage = u
    s.updatedAt = Date.now()
    saveState()
  }

  function usageSnapshot(session, sid) {
    return { ...usageForSession(session, sid).usage }
  }

  function finishGateUsage(sid, session) {
    const l = live.get(sid)
    if (!l || !l.usageStart) return
    const now = usageForSession(session, sid).usage
    const base = l.usageStart
    const delta = {
      requests: Math.max(0, now.requests - base.requests),
      uncachedInputTokens: Math.max(0, now.uncachedInputTokens - base.uncachedInputTokens),
      cacheReadTokens: Math.max(0, now.cacheReadTokens - base.cacheReadTokens),
      cacheWriteTokens: Math.max(0, now.cacheWriteTokens - base.cacheWriteTokens),
      outputTokens: Math.max(0, now.outputTokens - base.outputTokens),
      totalTokens: Math.max(0, now.totalTokens - base.totalTokens),
    }
    if (delta.requests > 0 || delta.totalTokens > 0) {
      const s = sessionState(sid)
      s.lastGateUsage = { ...delta, updatedAt: Date.now() }
      s.updatedAt = Date.now()
      const st = s.stats || (s.stats = {})
      st.gateEpisodes = (Number(st.gateEpisodes) || 0) + 1
      saveState()
    }
    l.usageStart = null
  }

  function getLive(sid) {
    let l = live.get(sid)
    if (!l) {
      l = {
        gateOpen: false, restated: false, revisions: 0, asking: false,
        materialsChecked: false, material: null, taskTemplate: '', taskWorkflow: 'standard', usageStart: null,
        allowQuestions: false,
      }
      live.set(sid, l)
    }
    return l
  }

  function lockSession(sid, session) {
    const l = getLive(sid)
    l.gateOpen = false
    l.restated = false
    l.revisions = 0
    l.asking = false
    l.materialsChecked = false
    l.material = null
    l.taskTemplate = ''
    l.taskWorkflow = 'standard'
    l.allowQuestions = false
    l.usageStart = session ? usageSnapshot(session, sid) : (l.usageStart || null)
    return l
  }

  function bump(sid, key, inc = 1) {
    const s = sessionState(sid)
    const st = s.stats || (s.stats = {})
    st[key] = (Number(st[key]) || 0) + inc
    s.updatedAt = Date.now()
    saveState()
  }

  function makeCard(src, templateId = '', workflowId = 'standard') {
    const per = Math.max(40, Math.floor(cfg.maxCardChars / 4) - 1)
    const card = {
      goal: clipText(src.goal, per),
      deliverables: clipText(src.deliverables, per),
      boundaries: clipText(src.boundaries, per),
      acceptance: clipText(src.acceptance, per),
      savedAt: Date.now(),
    }
    const tpl = getTemplate(templateId)
    if (tpl) {
      card.template = tpl.id
      card.templateSummary = clipText(tpl.summary, 140)
      card.templateLine = clipText(tpl.cardLine, 220)
    }
    const wf = getWorkflow(workflowId)
    if (wf) {
      card.workflow = wf.id
      card.workflowLabel = wf.label
      card.workflowLine = clipText(wf.line, 420)
    }
    return card
  }

  function setCard(sid, card) {
    const s = sessionState(sid)
    s.card = card
    s.updatedAt = Date.now()
    saveState()
  }

  function renderCardBlock(card, label) {
    if (!card) return ''
    const body = [
      `**目标**：${card.goal}`,
      `**交付物**：${card.deliverables}`,
      `**范围与边界**：${card.boundaries}`,
      `**验收标准**：${card.acceptance}`,
    ]
    if (card.template || card.templateLine || card.templateSummary) {
      const tpl = getTemplate(card.template)
      const name = tpl ? tpl.label : card.template
      const summary = card.templateSummary || (tpl ? tpl.summary : '')
      body.push(`**模板**：${name}${summary ? ` — ${summary}` : ''}${card.templateLine ? `；检查点：${card.templateLine}` : ''}`)
    }
    if (card.workflow) {
      const wf = getWorkflow(card.workflow)
      const label = card.workflowLabel || (wf ? wf.label : card.workflow)
      body.push(`**工作方式**：${label}${card.workflowLine ? ` —— ${card.workflowLine}` : ''}`)
    }
    return `## ${label}\n${body.join('\n\n')}`
  }

  /**
   * A fixed area and a workflow are working-style presets independent of the
   * alignment gate. With alignment off there is no restatement/material card,
   * but their checklist and delivery rhythm still apply. `auto` for the area is
   * deliberately ignored here: it is only meaningful when align_restate can
   * force an explicit pick. A non-standard workflow still applies on its own.
   */
  function offTemplateText(sid) {
    const tpl = getTemplate(sessionTemplate(sid))
    const wf = getWorkflow(sessionWorkflow(sid)) ?? WORKFLOWS.standard
    const pref = templatePreference(sid)
    if (!tpl && wf.id === 'standard') return ''
    const lines = ['# 工作方式（对齐已关闭）']
    if (tpl) {
      lines.push(`当前方向：${tpl.label}（${tpl.id}）。`)
      lines.push(`方向说明：${tpl.summary}`)
      lines.push(`检查点：${tpl.cardLine}`)
    }
    if (wf.id !== 'standard' || tpl) {
      lines.push(`工作方式：${wf.label} — ${wf.summary}`)
      lines.push(`方式要求：${wf.line}`)
    }
    if (pref === TEMPLATE_AUTO && !tpl) {
      lines.push('方向选择“由模型建议”需开启对齐后才生效；当前不套用方向模板。')
    }
    if (wf.reviewOnly) {
      lines.push('只评审模式：只读分析并给出问题/建议；不要修改文件或执行修改命令。引擎会拦截副作用工具。')
    }
    lines.push(GIT_POLICY_LINE)
    lines.push('当前对齐关闭：不会弹复述卡、问题卡或材料检查；以上规则作为工作方式和检查清单生效。')
    return lines.join('\n')
  }

  /** Current workflow prompt block. Also overrides a stale workflow frozen in the card. */
  function workflowPromptText(sid) {
    const card = state.sessions?.[sid]?.card
    const workflow = getWorkflow(sessionWorkflow(sid)) ?? WORKFLOWS.standard
    const stale = !!(card && card.workflow && card.workflow !== workflow.id)
    if (workflow.id === 'standard' && !stale) return ''
    const lines = [`## 当前工作方式\n${workflow.label}（${workflow.id}）：${workflow.summary}\n要求：${workflow.line}`]
    if (workflow.reviewOnly) {
      lines.push('只评审模式已开启：只做读取/分析，不修改文件、不执行修改命令；引擎会拦截副作用工具。若用户要求改为实际修改，需要先由用户切换工作方式。')
    }
    if (stale) {
      lines.push(`需求卡内记录的是较早的工作方式「${card.workflowLabel || card.workflow}」；以上为当前生效的工作方式。`)
    }
    return lines.join('\n')
  }

  function revisionHint(sid) {
    const l = live.get(sid)
    if (!l || l.revisions < cfg.maxRevisions) return ''
    return `已修改 ${l.revisions} 次（达到提示上限 ${cfg.maxRevisions}）。先向用户确认是否继续调整；如果没有新的明确差异，收敛到当前最可能的需求，不要反复弹复述。`
  }

  /** Prompt used while the current task is aligned and released (gate open). */
  function openPromptText(sid) {
    const card = state.sessions?.[sid]?.card
    const materialsOn = materialsModeOf(sid) === 'on'
    const head = materialsOn ? `${SHORT_PROTOCOL}\n\n${MATERIAL_FINISH_NOTE}` : SHORT_PROTOCOL
    const block = renderCardBlock(card, '已确认需求卡')
    return [head, workflowPromptText(sid), block].filter(Boolean).join('\n\n')
  }

  function sectionText(sid, forceClosed = false) {
    const l = live.get(sid)
    const card = state.sessions?.[sid]?.card
    const materialsOn = materialsModeOf(sid) === 'on'
    const pending = l && l.material && l.material.pending ? l.material : null
    const templateDefault = getTemplate(sessionTemplate(sid))
    const templatePref = templatePreference(sid)
    if (l && l.gateOpen && !forceClosed) return openPromptText(sid)
    const base = buildProtocol(cfg, { materialsOn, pendingMaterial: pending, templates: visibleTemplateIds() })
    const extras = []
    if (templateDefault) {
      extras.push(`## 当前会话默认模板\n${templateDefault.label}（${templateDefault.id}）：${templateDefault.summary}。\n检查点：${templateDefault.cardLine}。\n这是用户已选择的会话默认模板；除非用户明确要求改用其他模板或不用模板，否则 align_restate 应使用它。若认为明显不适用，先向用户说明并请求确认，不要静默覆盖。`)
    } else if (templatePref === TEMPLATE_AUTO) {
      extras.push(`## 当前会话模板：由模型建议\n用户选择“不确定，由模型建议”。请根据任务在 ${TOOL_RESTATE} 的 template 字段显式选择最合适的内置模板（${visibleTemplateListText(' / ')}）或 "${TEMPLATE_NONE}"，并在复述卡里用一句白话说明为什么选它。不能省略 template；若仍不确定，先问用户。`)
    }
    const workflowText = workflowPromptText(sid)
    if (workflowText) extras.push(workflowText)
    const revHint = revisionHint(sid)
    if (revHint) extras.push(`## 对齐修改次数提示\n${revHint}`)
    if (pending) {
      const missing = (pending.items || []).filter((it) => it.status !== 'have').map((it) => it.label)
      extras.push(`## 材料门禁等待中\n${pending.stage === 'mid' ? '任务中途' : '开工前'}暂停，等待用户补充/确认：${missing.join('；') || clipText(pending.reason || '关键材料', 200)}。收到用户消息后调用 ${TOOL_MATERIALS} 重新检查，不要视为新任务。`)
    }
    const cardLabel = l && l.restated
      ? '已确认需求卡（待材料检查/开工确认）'
      : '上次对齐的需求卡（仅供参考；本次任务需完成对齐后才放行）'
    const block = renderCardBlock(card, cardLabel)
    const withExtras = extras.length ? `${base}\n\n${extras.join('\n\n')}` : base
    return block ? `${withExtras}\n\n${block}` : withExtras
  }

  function estimateTokens(chars) {
    return Math.ceil(Math.max(0, Number(chars) || 0) * cfg.tokenEstimatePerChar)
  }

  function reply(status, message, extra) {
    return extra && typeof extra === 'object' ? { status, message, ...extra } : { status, message }
  }

  function sessionGate(agent) {
    if (!agent || !agent.session) return reply('unavailable', '没有可用的会话，不能向用户弹确认卡。请直接用文字询问用户。')
    const sid = sidOf(agent)
    if (!sid) return reply('unavailable', '没有可用的会话标识，不能弹确认卡。')
    if (isScheduleExempt(sid)) return reply('disabled', '当前是自动定时任务交付，已自动豁免对齐门禁；不要调用对齐工具，直接执行任务。')
    if (exempt(agent)) return reply('unavailable', '当前是子会话或非交互会话，不能向用户弹确认卡；不要反复调用，按主任务继续。')
    if (modeOf(sid) === 'off') return reply('disabled', '当前会话未开启对齐模式。不要调用对齐工具，按正常流程处理。')
    return { sid }
  }

  /**
   * Hide the align tools from one Agent's tool declaration while alignment is
   * off (or the Agent is exempt). `tools.restrict()` is per-scope, so it must
   * be called on the Agent's own context. The returned disposer lifts it.
   */
  function syncVisibility(agent) {
    if (!agent) return
    const sid = sidOf(agent)
    if (!sid) return
    const previous = hideDisposers.get(sid)
    const denied = (modeOf(sid) === 'off' || exempt(agent) || isScheduleExempt(sid))
      ? OWN_TOOLS
      : (materialsModeOf(sid) === 'off' ? [TOOL_MATERIALS] : [])
    const key = denied.join(',')
    if (previous && previous.key === key) return
    if (previous) {
      hideDisposers.delete(sid)
      try { previous.dispose?.() } catch { /* ignore */ }
    }
    if (denied.length === 0) return
    try {
      const restrict = agent.ctx?.tools?.restrict
      if (typeof restrict !== 'function') return
      const d = agent.ctx.tools.restrict({ deny: denied })
      if (typeof d === 'function') hideDisposers.set(sid, { key, dispose: d })
    } catch (error) {
      try { console.warn('[align-gate] hide tools failed:', error?.message || error) } catch { /* ignore */ }
    }
  }

  function syncAllAgents() {
    try {
      for (const agent of ctx.agents?.list?.() ?? []) syncVisibility(agent)
    } catch { /* best effort */ }
  }

  function askAgent(questions, agent, signal) {
    return ctx.userQuestions.ask({ questions, agent, ...(signal ? { signal } : {}) })
  }

  function normalizeMaterialItems(raw, tpl) {
    const source = Array.isArray(raw) && raw.length > 0 ? raw : (tpl?.defaultMaterials ?? [])
    if (!Array.isArray(source) || source.length === 0) {
      return { error: `items 必须是非空数组（1–${cfg.maxMaterialItems} 项）；当前模板没有默认材料清单。` }
    }
    if (source.length > cfg.maxMaterialItems) {
      return { error: `一次最多列出 ${cfg.maxMaterialItems} 项材料（这次 ${source.length} 项）；请合并或删减。` }
    }
    const out = []
    const ids = new Set()
    for (let i = 0; i < source.length; i++) {
      const rawItem = source[i]
      const item = typeof rawItem === 'string' ? { label: rawItem } : (rawItem && typeof rawItem === 'object' ? rawItem : {})
      const label = clipText(strField(item.label ?? item.name), 120)
      if (!label) return { error: `items[${i}] 缺少非空 label。` }
      const reason = clipText(strField(item.reason ?? item.detail), 200)
      const status = item.status === 'have' || item.status === 'optional' ? item.status : 'missing'
      let id = strField(item.id) || `m${i + 1}`
      if (ids.has(id)) id = `${id}-${i + 1}`
      ids.add(id)
      out.push({ id, label, ...(reason ? { reason } : {}), status })
    }
    return { items: out }
  }

  function materialDetail(stage, items, reason, pending) {
    const groups = [
      ['have', '已有/已确认'],
      ['missing', '必需，尚缺'],
      ['optional', '可选/建议'],
    ]
    const lines = [`**阶段**：${stage === 'mid' ? '任务中途补料' : '开工前材料检查'}`]
    if (reason) lines.push(`**原因**：${reason}`)
    for (const [status, title] of groups) {
      const group = items.filter((it) => it.status === status)
      if (group.length === 0) continue
      lines.push(`**${title}**`)
      for (const it of group) lines.push(`- ${it.label}${it.reason ? `：${it.reason}` : ''}`)
    }
    if (pending) lines.push('**当前**：正在等待你补充材料；上传文件后发送“已上传/补充完成”即可。')
    lines.push('> 上传请使用聊天主输入框或把文件放进工作区（卡片本身不接收文件）。没有材料时可如实选择“按通用版本继续”或“按假设继续并标注”。')
    return lines.join('\n')
  }

  function materialQuestion(stage, detail, pending) {
    const readyLabel = pending ? MATERIALS_LABELS.readyAgain : MATERIALS_LABELS.ready
    const options = [
      option(`${readyLabel}${RECOMMENDED_SUFFIX}`, stage === 'mid' ? '材料已足够，继续当前任务；缺项会写入成果验收单。' : '材料已提供或无需更多材料，进入下一步。'),
      option(MATERIALS_LABELS.upload, '保持暂停；在主输入框上传/指定文件后发消息，我会重新检查。'),
    ]
    if (stage === 'mid') {
      options.push(option(MATERIALS_LABELS.assume, '继续执行；未核实的假设会写入成果验收单。'))
    } else {
      options.push(option(MATERIALS_LABELS.skip, '不补充材料，按通用版本继续，交付时标注未验证项。'))
    }
    options.push(option(MATERIALS_LABELS.cancel, '取消本次任务。'))
    return {
      id: MATERIALS_QUESTION_ID,
      header: stage === 'mid' ? '补充材料' : '开工材料',
      question: stage === 'mid' ? '这些材料缺口如何处理？' : '材料是否已准备好？',
      detail,
      options,
    }
  }

  function verdictMaterial(answer) {
    const custom = answer.custom.trim()
    if (custom) return { kind: 'note', feedback: custom }
    if (selectedHas(answer, MATERIALS_LABELS.cancel)) return { kind: 'cancel' }
    if (selectedHas(answer, MATERIALS_LABELS.upload)) return { kind: 'upload' }
    if (selectedHas(answer, MATERIALS_LABELS.assume)) return { kind: 'assume' }
    if (selectedHas(answer, MATERIALS_LABELS.skip)) return { kind: 'skip' }
    if (selectedHas(answer, MATERIALS_LABELS.ready) || selectedHas(answer, MATERIALS_LABELS.readyAgain)) return { kind: 'ready' }
    return { kind: 'skipped' }
  }

  function bumpMaterialStats(sid, stage, items, reason, pending) {
    bump(sid, 'materialChecks')
    bump(sid, 'materialItems', items.length)
    bump(sid, 'materialHave', items.filter((it) => it.status === 'have').length)
    bump(sid, 'materialMissing', items.filter((it) => it.status === 'missing').length)
    bump(sid, 'materialOptional', items.filter((it) => it.status === 'optional').length)
    bump(sid, 'materialChars', items.reduce((sum, it) => sum + it.label.length + (it.reason?.length || 0), 0) + (reason?.length || 0))
    if (pending) bump(sid, 'materialRechecks')
    else bump(sid, stage === 'mid' ? 'materialMidChecks' : 'materialPreChecks')
  }

  function saveMaterialResult(sid, stage, status, items, extra = {}) {
    const s = sessionState(sid)
    s.material = {
      stage,
      status,
      items,
      gaps: items.filter((it) => it.status === 'missing').map((it) => it.label),
      ...(extra.assumptions ? { assumptions: extra.assumptions } : {}),
      updatedAt: Date.now(),
    }
    s.updatedAt = Date.now()
    saveState()
  }

  // ------------------------------------------------------------------
  // Tools
  // ------------------------------------------------------------------

  const restateTool = {
    name: TOOL_RESTATE,
    description: [
      '对齐模式第一步：向用户提交对当前任务的结构化需求复述并弹出确认卡。',
      '字段：goal（做什么）、deliverables（交付什么）、boundaries（范围与不做什么）、acceptance（怎样算完成）。',
      '可选 template（方向 id）：从当前系统提示列出的可用方向中选择（隐藏的预设不在提示中列出），用于附加精简检查清单与默认材料清单；省略则用会话默认方向；若方向为 "auto"（由模型建议），必须显式选择并在复述卡说明理由；传 "none" 表示本次不套用方向模板。工作方式由会话的 workflow 单独选择，不能用 template 覆盖。',
      '返回 status：started（用户确认复述且材料门禁关闭，已自动放行；有决策点可先 align_questions，否则直接执行）、confirmed（用户确认复述但材料门禁开启，需先 align_materials 检查，之后自动放行）、needs_revision（用户要修改；把 userReply 合并进新版复述后再次调用本工具）、direct_start（用户选择直接开始，已放行）、cancelled（用户取消，停止）、disabled / unavailable / bad_arguments / ask_failed（按 message 处理）。',
      '这是任何工作工具之前的第一步；未放行时不要调用其它工作工具。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['goal', 'deliverables', 'boundaries', 'acceptance'],
      properties: {
        goal: { type: 'string', description: '目标：用一两句话复述这次要达成的结果。' },
        deliverables: { type: 'string', description: '交付物：最终交给用户的文件、结果或答复形式。' },
        boundaries: { type: 'string', description: '范围与边界：要做什么、明确不做什么；不确定的也写在这里。' },
        acceptance: { type: 'string', description: '验收标准：满足什么条件就算完成。' },
        template: {
          type: 'string',
          description: '可选方向/领域 id（不是工作方式，内置或自定义均可；具体可见列表见当前系统提示/会话状态）；省略使用会话默认，传 none 表示本次不套用方向模板。',
        },
      },
    },
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      const gate = sessionGate(exec?.agent)
      if (gate.status) return gate
      const sid = gate.sid
      const l = getLive(sid)
      if (l.asking) return reply('busy', '上一次确认卡还在等待回答，不能重复弹卡；等用户回答或取消。')

      const goal = clipText(strField(args?.goal), cfg.maxRestatementChars)
      const deliverables = clipText(strField(args?.deliverables), cfg.maxRestatementChars)
      const boundaries = clipText(strField(args?.boundaries), cfg.maxRestatementChars)
      const acceptance = clipText(strField(args?.acceptance), cfg.maxRestatementChars)
      if (!goal || !deliverables || !boundaries || !acceptance) {
        return reply('bad_arguments', '四个字段都必须是非空文字：goal、deliverables、boundaries、acceptance。修正后再调用本工具。')
      }
      const requestedTemplate = strField(args?.template)
      let template = ''
      if (requestedTemplate === TEMPLATE_NONE) {
        template = ''
      } else if (requestedTemplate) {
        const requested = getTemplate(requestedTemplate)
        if (!requested) return reply('bad_arguments', `未知方向 "${requestedTemplate}"；可用：${visibleTemplateListText('、')}，或传 "${TEMPLATE_NONE}"。`)
        if (!templateSelectable(requested.id, sid)) {
          return reply('bad_arguments', `方向 "${requested.id}" 当前已隐藏，不能新选；请先在“管理预设…”中启用，或改用可见方向/"${TEMPLATE_NONE}"。`)
        }
        template = requested.id
      } else {
        const pref = templatePreference(sid)
        if (pref === TEMPLATE_AUTO) {
          return reply('bad_arguments', `当前会话模板设为“由模型建议”：请在本次 align_restate 的 template 字段显式选择 ${visibleTemplateListText('、')} 或 "${TEMPLATE_NONE}"，并在复述卡里说明理由；不能省略。`)
        }
        template = pref
      }
      const tpl = getTemplate(template)
      const workflow = sessionWorkflow(sid)
      const wf = getWorkflow(workflow) ?? WORKFLOWS.standard
      l.taskTemplate = template
      l.taskWorkflow = workflow

      l.asking = true
      // A new restatement supersedes any earlier confirmation: fail closed
      // while the card is unanswered and if the user cancels/closes it.
      l.restated = false
      l.gateOpen = false
      {
        const s = sessionState(sid)
        delete s.material
        s.updatedAt = Date.now()
      }
      bump(sid, 'restatements')
      bump(sid, 'restateChars', goal.length + deliverables.length + boundaries.length + acceptance.length)
      if (tpl) {
        bump(sid, 'templateUses')
        bump(sid, 'templateChars', tpl.cardLine.length)
      }
      const card = makeCard({ goal, deliverables, boundaries, acceptance }, template, workflow)
      try {
        const detailParts = [
          `**目标**：${goal}`,
          `**交付物**：${deliverables}`,
          `**范围与边界**：${boundaries}`,
          `**验收标准**：${acceptance}`,
        ]
        if (tpl) detailParts.push(`**模板**：${tpl.label}（${tpl.id}）\n**模板说明**：${tpl.summary}\n**模板检查点**：${tpl.cardLine}`)
        detailParts.push(`**工作方式**：${wf.label}（${wf.id}）—— ${wf.summary}\n要求：${wf.line}`)
        const detail = detailParts.join('\n\n')
        let result
        try {
          result = await askAgent([restateQuestion(detail)], exec.agent, exec.signal)
        } catch (error) {
          return mapAskError(error)
        }
        const verdict = verdictRestate(readAnswer(result, RESTATE_QUESTION_ID))
        if (verdict.kind === 'confirm') {
          l.restated = true
          l.allowQuestions = true
          setCard(sid, card)
          bump(sid, 'restateConfirmed')
          if (materialsModeOf(sid) !== 'on') {
            l.gateOpen = true
            l.materialsChecked = true
            bump(sid, 'autoStarts')
            finishGateUsage(sid, exec.agent.session)
            return reply('started', `用户确认了复述，材料门禁关闭，已自动放行（无需再点开工确认）。如果存在会影响做法的决策点，先调用 ${TOOL_QUESTIONS}；没有真正的决策点则直接执行，不要调用 ${TOOL_START}。`)
          }
          l.gateOpen = false
          l.materialsChecked = false
          return reply('confirmed', `用户确认了这份复述。请先调用 ${TOOL_MATERIALS}（stage=pre）完成开工前材料检查（列出已有/缺失材料，让用户确认或补充）；材料就绪/跳过/按假设继续后会自动放行。之后再视需要调用 ${TOOL_QUESTIONS}；没有决策点直接执行，无需 ${TOOL_START}。`)
        }
        if (verdict.kind === 'direct') {
          l.restated = true
          l.gateOpen = true
          l.materialsChecked = true
          l.allowQuestions = false
          setCard(sid, card)
          bump(sid, 'directStarts')
          finishGateUsage(sid, exec.agent.session)
          return reply('direct_start', '用户选择直接开始、不再提问：已放行，可以开始执行；按复述中的理解执行，并在过程中注明任何假设。不要重复提问。')
        }
        if (verdict.kind === 'revise') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          l.revisions += 1
          bump(sid, 'revisions')
          const feedback = clipText(verdict.feedback, 800)
          const revHint = revisionHint(sid)
          return reply(
            'needs_revision',
            feedback
              ? `用户要求修改：${feedback}\n把这条反馈与上一版复述合并，生成新版后再次调用 ${TOOL_RESTATE}；不要先做别的工作。${revHint ? `\n${revHint}` : ''}`
              : `用户选择了“${LABELS.revise}”但没有填写具体差异。先用 ask_user_question 追问要改哪里（或根据对话提出新版复述），再调用 ${TOOL_RESTATE}。${revHint ? `\n${revHint}` : ''}`,
            feedback ? { userReply: feedback } : undefined,
          )
        }
        if (verdict.kind === 'cancel') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          bump(sid, 'cancels')
          return reply('cancelled', '用户取消了本次任务。不要继续执行；简短回应用户即可。')
        }
        l.restated = false
        l.gateOpen = false
        l.allowQuestions = false
        bump(sid, 'skips')
        return reply('not_confirmed', '用户跳过了确认（或提交了无法识别的选择），尚未放行。不要开始工作；可以简化复述后再确认，或停下等待用户。')
      } finally {
        l.asking = false
      }
    },
  }

  function normalizeQuestions(raw) {
    if (!Array.isArray(raw) || raw.length === 0) {
      return { error: `questions 必须是非空数组（1–${cfg.maxQuestions} 道题）。` }
    }
    if (raw.length > cfg.maxQuestions) {
      return { error: `最多 ${cfg.maxQuestions} 道题（这次传了 ${raw.length} 道）；请合并或删减。` }
    }
    const out = []
    const ids = new Set()
    for (let i = 0; i < raw.length; i++) {
      const q = raw[i]
      if (!q || typeof q !== 'object') return { error: `questions[${i}] 必须是对象。` }
      const id = typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q${i + 1}`
      if (id === GATE_QUESTION_ID) return { error: `questions[${i}].id 不能使用保留值 ${GATE_QUESTION_ID}。` }
      if (ids.has(id)) return { error: `questions[${i}].id 重复：${id}。` }
      ids.add(id)
      const question = clipText(strField(q.question), cfg.maxQuestionChars)
      if (!question) return { error: `questions[${i}].question 不能为空。` }
      const rawOptions = Array.isArray(q.options) ? q.options : []
      if (rawOptions.length < 2 || rawOptions.length > cfg.maxOptions) {
        return { error: `questions[${i}].options 需要 2–${cfg.maxOptions} 个选项（现在 ${rawOptions.length} 个）。` }
      }
      const options = []
      for (const o of rawOptions) {
        const label = clipLabel(o && typeof o === 'object' ? o.label : '', cfg.maxOptionChars)
        if (!label) return { error: `questions[${i}] 有一个选项缺少 label。` }
        const item = { label }
        const description = o && typeof o.description === 'string' ? clipText(o.description, 160) : ''
        if (description) item.description = description
        options.push(item)
      }
      const item = { id, question, options }
      const header = clipText(strField(q.header), 28)
      if (header) item.header = header
      const detail = clipText(strField(q.detail), 800)
      if (detail) item.detail = detail
      if (q.multi_select === true || q.multiSelect === true) item.multiSelect = true
      out.push(item)
    }
    return { questions: out }
  }

  const questionsTool = {
    name: TOOL_QUESTIONS,
    description: [
      '对齐模式第二步（复述已确认之后）：向用户提交 1–' + cfg.maxQuestions + ' 道结构化确认题，每题 2–' + cfg.maxOptions + ' 个选项（单选；multi_select=true 可多选）。',
      '推荐项请放第一位并在标签末尾加 “(推荐)”；可带 header、detail。工具会自动附加最后一道“开工确认”题，只有用户选“确认开工”才放行。',
      '复述确认/材料检查后已自动放行，只有确实存在会影响做法的决策点时才调用本工具；没有决策点请直接执行，不要为了走流程而提问。',
      '返回 status：started（已放行）、needs_revision（用户要求调整；把 userReply 并入新版复述后重新 align_restate）、cancelled、restate_required（尚未确认复述，先调用 align_restate）、not_confirmed、disabled / unavailable / bad_arguments / ask_failed。',
      '带 answers（每题 {id, selected, custom?}；空 selected 表示用户跳过该题）。没有真正的决策点时改调 align_start。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['questions'],
      properties: {
        questions: {
          type: 'array',
          description: '要问用户的决策问题；每道题都会显示选项和自定义输入框。',
          items: {
            type: 'object',
            additionalProperties: true,
            required: ['question', 'options'],
            properties: {
              id: { type: 'string', description: '稳定的问题 id，会在答案里回传；省略时自动生成 q1、q2…；不能是 align-gate。' },
              header: { type: 'string', description: '短标题（如“方向”“交付物”）。' },
              question: { type: 'string', description: '具体问题；决策点要单一、明确。' },
              detail: { type: 'string', description: '可选的补充说明（Markdown），比如选项的背景资料。' },
              multi_select: { type: 'boolean', description: '是否可多选（默认单选）。' },
              options: {
                type: 'array',
                description: '2–' + cfg.maxOptions + ' 个具体选项；推荐项放第一位并在标签末尾加 “(推荐)”。',
                items: {
                  type: 'object',
                  additionalProperties: true,
                  required: ['label'],
                  properties: {
                    label: { type: 'string', description: '简短的选项文字。' },
                    description: { type: 'string', description: '一句话说明取舍或影响。' },
                  },
                },
              },
            },
          },
        },
      },
    },
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      const gate = sessionGate(exec?.agent)
      if (gate.status) return gate
      const sid = gate.sid
      const l = getLive(sid)
      if (l.asking) return reply('busy', '上一次确认卡还在等待回答，不能重复弹卡；等用户回答或取消。')
      if (l.gateOpen && !l.allowQuestions) return reply('already_open', '当前任务已放行，不需要再走开工确认；直接执行即可。')
      if (!l.restated) return reply('restate_required', `还没有完成需求复述确认。请先调用 ${TOOL_RESTATE} 提交复述并取得用户确认，再调用 ${TOOL_QUESTIONS}。`)
      if (materialsModeOf(sid) === 'on') {
        if (l.material?.pending) return reply('materials_pending', `材料门禁正在等待用户补充材料。先等待用户上传/回复，再调用 ${TOOL_MATERIALS} 重新检查；不要调用 ${TOOL_QUESTIONS}。`)
        if (!l.materialsChecked) return reply('materials_required', `材料门禁已开启：请先调用 ${TOOL_MATERIALS}（stage=pre）完成开工前材料检查，再调用 ${TOOL_QUESTIONS}。`)
      }

      const normalized = normalizeQuestions(args?.questions)
      if (normalized.error) return reply('bad_arguments', normalized.error)
      const qs = normalized.questions
      const all = [...qs, gateQuestion()]
      const questionChars = qs.reduce((sum, q) => sum + q.question.length + (q.header?.length || 0) + (q.detail?.length || 0), 0)
      const optionChars = qs.reduce((sum, q) => sum + q.options.reduce((n, o) => n + o.label.length + (o.description?.length || 0), 0), 0)
      const optionCount = qs.reduce((sum, q) => sum + q.options.length, 0)

      // Asking decision questions is an explicit checkpoint: hold the gate closed
      // until the user answers (and confirms on the appended gate question).
      l.gateOpen = false
      l.asking = true
      bump(sid, 'questionBatches')
      bump(sid, 'questionsAsked', qs.length)
      bump(sid, 'questionChars', questionChars)
      bump(sid, 'optionChars', optionChars)
      bump(sid, 'optionsAsked', optionCount)
      try {
        let result
        try {
          result = await askAgent(all, exec.agent, exec.signal)
        } catch (error) {
          l.gateOpen = false
          l.allowQuestions = false
          return mapAskError(error)
        }
        const answers = qs.map((q) => {
          const a = readAnswer(result, q.id)
          const item = { id: q.id, selected: a.selected }
          const custom = clipText(a.custom, 400)
          if (custom) item.custom = custom
          return item
        })
        const verdict = verdictGate(readAnswer(result, GATE_QUESTION_ID))
        if (verdict.kind === 'start') {
          l.restated = true
          l.gateOpen = true
          l.allowQuestions = false
          bump(sid, 'gateStarts')
          finishGateUsage(sid, exec.agent.session)
          return reply('started', `用户已确认开工。按已确认的需求与选项开始执行；按用户的“${LABELS.start}”理解执行，不要重复提问。`, { answers })
        }
        if (verdict.kind === 'revise') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          l.revisions += 1
          bump(sid, 'revisions')
          const feedback = clipText(verdict.feedback, 800)
          const revHint = revisionHint(sid)
          return reply(
            'needs_revision',
            feedback
              ? `用户要求继续修改：${feedback}\n把这条反馈并入新版复述，再次调用 ${TOOL_RESTATE}；不要先做别的工作。${revHint ? `\n${revHint}` : ''}`
              : `用户选择了“${LABELS.revise}”但没有填写具体内容。可以先用 ask_user_question 追问要改哪里，或直接按对话中的补充给出新版复述并再次调用 ${TOOL_RESTATE}。${revHint ? `\n${revHint}` : ''}`,
            feedback ? { answers, userReply: feedback } : { answers },
          )
        }
        if (verdict.kind === 'cancel') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          bump(sid, 'cancels')
          return reply('cancelled', '用户取消了本次任务。不要继续执行；简短回应用户即可。', { answers })
        }
        bump(sid, 'skips')
        l.gateOpen = false
        l.allowQuestions = false
        return reply('not_confirmed', '用户没有选择“开工确认”（跳过了最后一道题），尚未放行。不要开始工作；可以更简短地重新确认一次，或停下等待用户。', { answers })
      } finally {
        l.asking = false
      }
    },
  }

  const startTool = {
    name: TOOL_START,
    description: [
      '对齐模式第二步（无更多问题时）：提交简短执行摘要并请用户确认开工；自动使用原生开工确认卡。',
      '通常不再需要：复述确认（材料门禁关闭）或材料检查通过后已经自动放行。仅当你在复述后新增了需要用户确认的重大假设/变更，或处于复述已确认但尚未放行的恢复场景时调用；不要在没有新信息时重复请求开工确认。',
      '返回 status：started（已放行，可执行）、needs_revision（用户要调整；并入新版复述后重新 align_restate）、cancelled、restate_required（尚未确认复述）、not_confirmed / disabled / unavailable / bad_arguments / ask_failed。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['summary'],
      properties: {
        summary: { type: 'string', description: '执行摘要：一两句话说明接下来要做什么（含关键选择/假设）。' },
      },
    },
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      const gate = sessionGate(exec?.agent)
      if (gate.status) return gate
      const sid = gate.sid
      const l = getLive(sid)
      if (l.asking) return reply('busy', '上一次确认卡还在等待回答，不能重复弹卡；等用户回答或取消。')
      if (l.gateOpen) return reply('already_open', '当前任务已放行，不需要再走开工确认；直接执行即可。')
      if (!l.restated) return reply('restate_required', `还没有完成需求复述确认。请先调用 ${TOOL_RESTATE} 提交复述并取得用户确认，再调用 ${TOOL_START}。`)
      if (materialsModeOf(sid) === 'on') {
        if (l.material?.pending) return reply('materials_pending', `材料门禁正在等待用户补充材料。先等待用户上传/回复，再调用 ${TOOL_MATERIALS} 重新检查；不要调用 ${TOOL_START}。`)
        if (!l.materialsChecked) return reply('materials_required', `材料门禁已开启：请先调用 ${TOOL_MATERIALS}（stage=pre）完成开工前材料检查，再调用 ${TOOL_START}。`)
      }
      const summary = clipText(strField(args?.summary), cfg.maxRestatementChars)
      if (!summary) return reply('bad_arguments', 'summary 必须是非空文字：用一两句话说明接下来要做什么。')
      const question = { ...gateQuestion(), detail: `**执行摘要**：${summary}` }

      l.gateOpen = false
      l.asking = true
      bump(sid, 'startPanels')
      bump(sid, 'summaryChars', summary.length)
      try {
        let result
        try {
          result = await askAgent([question], exec.agent, exec.signal)
        } catch (error) {
          l.gateOpen = false
          l.allowQuestions = false
          return mapAskError(error)
        }
        const verdict = verdictGate(readAnswer(result, GATE_QUESTION_ID))
        if (verdict.kind === 'start') {
          l.restated = true
          l.gateOpen = true
          l.allowQuestions = false
          bump(sid, 'gateStarts')
          finishGateUsage(sid, exec.agent.session)
          return reply('started', '用户已确认开工。按已确认的需求与摘要开始执行，不要重复提问。')
        }
        if (verdict.kind === 'revise') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          l.revisions += 1
          bump(sid, 'revisions')
          const feedback = clipText(verdict.feedback, 800)
          const revHint = revisionHint(sid)
          return reply(
            'needs_revision',
            feedback
              ? `用户要求调整：${feedback}\n把这条反馈并入新版复述，再次调用 ${TOOL_RESTATE}；不要先做别的工作。${revHint ? `\n${revHint}` : ''}`
              : `用户选择了“${LABELS.revise}”但没有填写具体内容。可以先用 ask_user_question 追问要改哪里，或直接按对话中的补充给出新版复述并再次调用 ${TOOL_RESTATE}。${revHint ? `\n${revHint}` : ''}`,
            feedback ? { userReply: feedback } : undefined,
          )
        }
        if (verdict.kind === 'cancel') {
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          bump(sid, 'cancels')
          return reply('cancelled', '用户取消了本次任务。不要继续执行；简短回应用户即可。')
        }
        bump(sid, 'skips')
        l.gateOpen = false
        l.allowQuestions = false
        return reply('not_confirmed', '用户没有选择“开工确认”，尚未放行。不要开始工作；可以更简短地重新确认一次，或停下等待用户。')
      } finally {
        l.asking = false
      }
    },
  }

  const materialsTool = {
    name: TOOL_MATERIALS,
    description: [
      '材料门禁工具（仅当会话或配置开启 materialsMode 时可用）。',
      'stage=pre：复述确认后、开工前调用。用 items 列出必需/可选材料（省略则用模板默认清单）；让用户确认已有、去主输入框上传、或按通用版本继续。用户上传后再次调用（仍为 stage=pre）重新检查。用户选“材料已齐”或“按通用版本继续”后会自动放行（status=started），不再需要开工确认。',
      'stage=mid：任务中途发现缺关键材料/歧义时调用；会暂停执行类工具，直到用户补齐、按假设继续或取消。',
      '卡片本身不接收文件；用户在主输入框上传或把文件放进工作区。返回 status：started（pre 放行 / mid 继续）、awaiting_materials、cancelled、disabled、bad_arguments、ask_failed 等。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['stage'],
      properties: {
        stage: { type: 'string', enum: ['pre', 'mid'], description: 'pre=开工前材料检查；mid=任务中途补料' },
        items: {
          type: 'array',
          description: `材料项（1–${cfg.maxMaterialItems} 项）；省略时使用模板默认清单。`,
          items: {
            type: 'object',
            additionalProperties: true,
            required: ['label'],
            properties: {
              id: { type: 'string', description: '可选稳定 id。' },
              label: { type: 'string', description: '材料名称（简短）。' },
              reason: { type: 'string', description: '为什么需要；越具体越好。' },
              status: { type: 'string', enum: ['have', 'missing', 'optional'], description: '已有/缺失/可选；默认 missing。' },
            },
          },
        },
        reason: { type: 'string', description: 'stage=mid 时说明卡点与为什么需要材料；pre 时可省略。' },
      },
    },
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      const gate = sessionGate(exec?.agent)
      if (gate.status) return gate
      const sid = gate.sid
      if (materialsModeOf(sid) !== 'on') {
        return reply('disabled', `材料门禁未开启（当前会话 /align materials 或配置 materialsMode）。不要调用 ${TOOL_MATERIALS}；按普通对齐流程或直接执行。`)
      }
      const stage = args?.stage
      if (stage !== 'pre' && stage !== 'mid') return reply('bad_arguments', 'stage 必须是 "pre" 或 "mid"。')
      const l = getLive(sid)
      if (l.asking) return reply('busy', '上一次确认/材料卡还在等待回答，不能重复弹卡；等用户回答或取消。')
      const pending = !!(l.material && l.material.pending)
      if (pending && l.material.stage !== stage) {
        return reply('materials_pending', `当前正在等待${l.material.stage === 'mid' ? '任务中途' : '开工前'}材料补充；不要改用 stage=${stage}，请先用原阶段重新检查或等待用户。`)
      }
      if (stage === 'pre') {
        if (!l.restated) return reply('restate_required', `还没有完成需求复述确认。请先调用 ${TOOL_RESTATE} 提交复述并取得用户确认，再调用 ${TOOL_MATERIALS}（stage=pre）。`)
        if (l.gateOpen) return reply('already_open', '当前任务已放行；材料检查只在开工前或任务中途缺料时使用。')
        if (l.materialsChecked && !pending) return reply('materials_ready', `材料检查已完成。请继续调用 ${TOOL_QUESTIONS} 或 ${TOOL_START}；如需重新检查，先让用户说明缺什么。`)
      } else {
        if (!l.restated) return reply('restate_required', `还没有确认当前任务的需求；请先完成 ${TOOL_RESTATE}，再发起中途补料。`)
        if (!l.gateOpen && !pending) {
          return reply('not_running', '当前没有已放行的任务，也没有待处理的补料请求；不能发起 stage=mid。')
        }
      }

      const tpl = getTemplate(l.taskTemplate || sessionTemplate(sid))
      const normalized = normalizeMaterialItems(args?.items, tpl)
      if (normalized.error) return reply('bad_arguments', normalized.error)
      const items = normalized.items
      const reason = clipText(strField(args?.reason), 300) || (pending ? (l.material?.reason || '') : '')
      if (stage === 'mid' && !reason) {
        return reply('bad_arguments', 'stage=mid 需要 reason：说明当前卡点和为什么需要这些材料，用户才能判断是否补充。')
      }

      // Entering a mid-task material pause: remember the exact usage baseline.
      if (stage === 'mid' && !pending) {
        l.gateOpen = false
        l.usageStart = usageSnapshot(exec.agent.session, sid)
      }
      if (!l.usageStart) l.usageStart = usageSnapshot(exec.agent.session, sid)

      bumpMaterialStats(sid, stage, items, reason, pending)
      const detail = materialDetail(stage, items, reason, pending)
      l.asking = true
      l.material = { stage, pending: false, items, reason }
      try {
        let result
        try {
          result = await askAgent([materialQuestion(stage, detail, pending)], exec.agent, exec.signal)
        } catch (error) {
          // Fail closed. A pre-task gate is already closed; a mid-task pause
          // stays closed until the user resolves it via a new material card.
          l.material = { stage, pending: true, items, reason }
          l.gateOpen = false
          l.allowQuestions = false
          return mapAskError(error)
        }
        const verdict = verdictMaterial(readAnswer(result, MATERIALS_QUESTION_ID))
        if (verdict.kind === 'ready') {
          bump(sid, 'materialReady')
          saveMaterialResult(sid, stage, 'ready', items)
          l.material = null
          if (stage === 'pre') {
            l.materialsChecked = true
            l.gateOpen = true
            l.allowQuestions = true
            bump(sid, 'autoStarts')
            finishGateUsage(sid, exec.agent.session)
            return reply('started', `用户确认材料已就绪，已自动放行（无需再点开工确认）。如果存在会影响做法的决策点，先调用 ${TOOL_QUESTIONS}；没有真正的决策点则直接执行，不要调用 ${TOOL_START}。`, { items: items.map((it) => ({ id: it.id, status: it.status })) })
          }
          l.gateOpen = true
          l.allowQuestions = false
          finishGateUsage(sid, exec.agent.session)
          return reply('started', '用户确认材料已补齐，继续当前任务。按已有材料推进；仍缺的项在成果验收单中标注，不要编造。', { items: items.map((it) => ({ id: it.id, status: it.status })) })
        }
        if (verdict.kind === 'skip') {
          bump(sid, 'materialSkipped')
          saveMaterialResult(sid, stage, 'skipped', items)
          l.material = null
          l.materialsChecked = true
          l.gateOpen = true
          l.allowQuestions = stage === 'pre'
          bump(sid, 'autoStarts')
          finishGateUsage(sid, exec.agent.session)
          return reply('started', `用户确认没有材料，按通用版本继续并已自动放行。后续内容要标注“无来源/通用版本/需核实”；如果存在会影响做法的决策点，先调用 ${TOOL_QUESTIONS}，否则直接执行，不要调用 ${TOOL_START}。`)
        }
        if (verdict.kind === 'assume') {
          bump(sid, 'materialAssumed')
          const assumptions = reason || clipText(readAnswer(result, MATERIALS_QUESTION_ID).custom, 300) || '用户选择按假设继续'
          saveMaterialResult(sid, stage, 'assumed', items, { assumptions })
          l.material = null
          l.gateOpen = true
          l.allowQuestions = false
          finishGateUsage(sid, exec.agent.session)
          return reply('started', `用户选择按假设继续：${assumptions}。继续当前任务，但必须在最终成果验收单中标注这些假设、缺失项与未验证风险。`)
        }
        if (verdict.kind === 'upload' || verdict.kind === 'note') {
          const feedback = verdict.kind === 'note' ? clipText(verdict.feedback, 300) : ''
          l.material = { stage, pending: true, items, reason: feedback ? `${reason}${reason ? '；' : ''}用户补充：${feedback}` : reason }
          l.gateOpen = false
          bump(sid, verdict.kind === 'note' ? 'materialNotes' : 'materialRequests')
          if (stage === 'pre') l.materialsChecked = false
          const lead = verdict.kind === 'note'
            ? `用户补充了材料说明：${feedback}。先只读检查工作区/附件；若材料已足够，立即再次调用 ${TOOL_MATERIALS}（stage=${stage}）确认；若仍缺，保持暂停并告知缺项。`
            : `已保持暂停。请告知用户把文件上传到聊天主输入框或放进工作区，然后发送“已上传/补充完成”；收到用户消息后用 ${TOOL_MATERIALS}（stage=${stage}）重新检查。不要视为新任务，也不要继续执行依赖这些材料的工作。`
          return reply('awaiting_materials', lead)
        }
        if (verdict.kind === 'cancel') {
          bump(sid, 'materialCancelled')
          saveMaterialResult(sid, stage, 'cancelled', items)
          l.material = null
          l.restated = false
          l.gateOpen = false
          l.allowQuestions = false
          l.materialsChecked = false
          return reply('cancelled', '用户取消了本次任务（材料门禁）。不要继续执行；简短回应用户即可。')
        }
        // Closed/skipped card: keep the gate closed and leave the request pending
        // so the user can upload/answer, or explicitly cancel.
        l.material = { stage, pending: true, items, reason }
        l.gateOpen = false
        l.allowQuestions = false
        return reply('not_confirmed', '用户没有选择如何处理材料，任务仍处于暂停/未放行状态。不要开始依赖材料的执行；等待用户补充或再次确认。')
      } finally {
        l.asking = false
      }
    },
  }

  // ------------------------------------------------------------------
  // Prompt section, guard, events, command
  // ------------------------------------------------------------------

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'align-gate:protocol',
    order: cfg.sectionOrder,
    interpolate: false,
    text: (context) => {
      const session = context?.session ?? context?.agent?.session
      if (!session) return ''
      if (exemptSession(session)) return ''
      const sid = typeof session.id === 'string' ? session.id : ''
      if (!sid) return ''
      if (modeOf(sid) === 'off' || isScheduleExempt(sid)) return offTemplateText(sid)
      return sectionText(sid)
    },
  }), 'align-gate: prompt section')

  ctx.effect(() => {
    const offSession = ctx.on('session/event', (session, event) => {
      try {
        if (!session || !event) return
        const sid = typeof session.id === 'string' ? session.id : ''
        if (!sid) return
        if (event.type === 'assistant/message') {
          // Real hosts expose snapshotEvents(); keep a local fallback for
          // environments where the log is not readable.
          if (typeof session.snapshotEvents !== 'function') recordUsageEvent(sid, event)
          return
        }
        if (event.type !== 'user/message') return
        const sourceKind = event.data?.source?.kind
        if (sourceKind === 'schedule') {
          // DSH's schedule runtime delivers user messages with source.kind="schedule"
          // (both new and reused target Sessions). Exempt this automated turn only;
          // the next real user message or explicit /align on/off/reset clears it.
          if (modeOf(sid) !== 'off' && cfg.exemptSchedule) {
            if (setScheduleExempt(sid, true)) syncAllAgents()
          }
          return
        }
        if (sourceKind !== 'user') return
        // Interactive user message: leave schedule-exemption and evaluate the gate normally.
        if (isScheduleExempt(sid)) {
          setScheduleExempt(sid, false)
          syncAllAgents()
        }
        if (modeOf(sid) === 'off') return
        const text = textOfContent(event.data?.content)
        const l = live.get(sid)
        // A user message while a material request is pending is the follow-up
        // upload/clarification, not a new task: keep the restatement and pause
        // state intact so the model can re-check the materials.
        if (l && l.material?.pending) return
        if (l && l.gateOpen && isContinuationText(text)) return
        lockSession(sid, session)
      } catch { /* event observers must not throw */ }
    })
    const offDisposed = ctx.on('agent/disposed', (payload) => {
      try {
        const sid = payload?.agent?.id
        if (typeof sid === 'string' && sid) {
          const entry = hideDisposers.get(sid)
          hideDisposers.delete(sid)
          if (entry) { try { entry.dispose?.() } catch { /* ignore */ } }
          live.delete(sid)
        }
      } catch { /* ignore */ }
    })
    const offCreated = ctx.on('agent/created', (payload) => {
      try { syncVisibility(payload?.agent) } catch { /* ignore */ }
    })
    // Existing live Agents when this plugin loads/reloads.
    syncAllAgents()
    return () => {
      try { offSession?.() } catch { /* ignore */ }
      try { offDisposed?.() } catch { /* ignore */ }
      try { offCreated?.() } catch { /* ignore */ }
      for (const entry of hideDisposers.values()) {
        try { entry.dispose?.() } catch { /* ignore */ }
      }
      hideDisposers.clear()
    }
  }, 'align-gate: session events')

  function remoteGuardDenial(exec, sid) {
    if (!cfg.remoteGuard) return ''
    if (sid && state.sessions?.[sid]?.remoteAllowed === true) return ''
    const name = String(exec?.name || '').toLowerCase()
    if (!['pwsh', 'powershell', 'bash', 'shell', 'terminal', 'cmd', 'zsh', 'sh'].includes(name)) return ''
    const args = exec?.arguments
    let command = ''
    if (typeof args === 'string') command = args
    else if (args && typeof args === 'object') {
      for (const key of ['command', 'cmd', 'script']) {
        if (typeof args[key] === 'string') command += '\n' + args[key]
      }
    }
    if (!command) return ''
    const checks = [
      [/\bgit\b[^\n;&|]*\bpush\b/i, 'git push'],
      [/\bnpm(?:\.cmd)?\s+publish\b/i, 'npm publish'],
      [/\bpnpm\s+publish\b/i, 'pnpm publish'],
      [/\byarn\s+publish\b/i, 'yarn publish'],
      [/\bgh\s+release\s+create\b/i, 'gh release create'],
    ]
    const hit = checks.find(([re]) => re.test(command))
    if (!hit) return ''
    return `远程操作硬门禁（remoteGuard）已启用：当前会话未授权执行 ${hit[1]}，命令已被拦截。请让用户在当前会话执行 "/align remote allow" 授权后再执行；或由用户在插件配置中关闭 remoteGuard。这是门禁策略，不是工具故障，不要重试同一命令。`
  }

  ctx.effect(() => {
    const allowed = new Set(cfg.preAlignTools)
    for (const own of OWN_TOOLS) allowed.add(own)
    const denyText = (execName) => [
      `对齐模式尚未放行（align-gate）：不能调用 "${execName}"。`,
      `请先调用 ${TOOL_RESTATE} 提交需求复述并让用户确认；确认后若材料门禁开启先调用 ${TOOL_MATERIALS}，再调用 ${TOOL_QUESTIONS} 或 ${TOOL_START} 请用户点“${LABELS.start}”。`,
      `当前只允许只读与对齐工具：${Array.from(allowed).join('、')}。`,
      '这是门禁策略，不是工具故障；不要重试同一调用。',
    ].join('')
    return ctx.tools.guard((exec) => {
      const agent = exec?.agent
      if (!agent) return undefined
      const sid = sidOf(agent)
      const remoteDenied = remoteGuardDenial(exec, sid)
      if (remoteDenied) return remoteDenied
      if (!sid) return undefined
      const workflow = getWorkflow(sessionWorkflow(sid))
      if (workflow?.reviewOnly) {
        // Review-only is an independent hard allowlist: configured
        // preAlignTools cannot widen it, and subagent exemption does not apply.
        if (REVIEW_ONLY_TOOLS.includes(exec.name)) return undefined
        return `当前工作方式为“只评审（不改文件）”：不能调用 "${exec.name}"。只允许读取、搜索、对齐与待办类工具；如果用户要求实际修改，请先让用户切换工作方式（/align workflow <id> 或输入框旁下拉）。这是门禁策略，不是工具故障。`
      }
      if (isScheduleExempt(sid)) return undefined
      if (exempt(agent)) return undefined
      if (modeOf(sid) === 'off') return undefined
      const l = live.get(sid)
      if (l && l.gateOpen) return undefined
      if (allowed.has(exec.name)) return undefined
      return denyText(exec.name)
    })
  }, 'align-gate: tool guard')

  ctx.effect(() => {
    const disposeTools = [restateTool, questionsTool, startTool, materialsTool].map((tool) => ctx.tools.register(tool))
    return () => {
      for (const dispose of disposeTools) {
        try { dispose?.() } catch { /* ignore */ }
      }
    }
  }, 'align-gate: tools')

  function modeLabel(sid) {
    const override = state.sessions?.[sid]?.mode
    const source = override === 'on' || override === 'off' ? '会话覆盖' : '全局默认'
    return `${modeOf(sid) === 'on' ? '开' : '关'}（${source}）`
  }

  function materialsLabel(sid) {
    const override = state.sessions?.[sid]?.materialsMode
    const source = override === 'on' || override === 'off' ? '会话覆盖' : '配置默认'
    return `${materialsModeOf(sid) === 'on' ? '开' : '关'}（${source}）`
  }

  function fmtNumber(value) {
    return Number(value || 0).toLocaleString('en-US')
  }

  function statusText(sid) {
    const mode = modeOf(sid)
    const l = live.get(sid)
    const pending = l && l.material && l.material.pending ? l.material : null
    const workflow = getWorkflow(sessionWorkflow(sid)) ?? WORKFLOWS.standard
    const scheduleExempt = mode === 'on' && isScheduleExempt(sid)
    const phase = mode === 'off'
      ? (workflow.reviewOnly ? '只评审（只读拦截；写工具仍被拦截）' : '不拦截')
      : scheduleExempt
        ? (workflow.reviewOnly ? '自动定时任务豁免对齐，但只评审仍只读（写工具被拦截）' : '自动定时任务豁免（不拦截）')
        : pending
          ? `等待补充材料（${pending.stage === 'mid' ? '任务中途' : '开工前'}暂停）`
          : (l && l.gateOpen
            ? (workflow.reviewOnly ? '已放行，但只评审仍只读（写工具被拦截）' : '已放行（可执行）')
            : (l && l.restated ? '复述已确认，待方向/开工确认' : '待对齐（执行类工具会被拦截）'))
    const st = (state.sessions?.[sid]?.stats) || {}
    const n = (key) => Number(st[key]) || 0
    const card = state.sessions?.[sid]?.card
    const remoteAllowed = state.sessions?.[sid]?.remoteAllowed === true
    const lines = [
      `对齐模式：${modeLabel(sid)}；当前：${phase}`,
      `材料门禁：${materialsLabel(sid)}；方向：${templatePreferenceLabel(sid)}；方式：${workflowLabel(sid)}`,
      `远程硬门禁：${cfg.remoteGuard ? `开（本会话${remoteAllowed ? '已授权' : '未授权，/align remote allow 授权'}）` : '关（默认）'}`,
      `需求卡：${card ? `已保存（约 ${renderCardBlock(card, '').length} 字）` : '无'}`,
      `本会话统计：复述 ${n('restatements')} 次（确认 ${n('restateConfirmed')}）· 问题批次 ${n('questionBatches')}（${n('questionsAsked')} 题）· 开工确认 ${n('gateStarts')} 次 · 修改 ${n('revisions')} 次 · 直接开始 ${n('directStarts')} 次 · 取消 ${n('cancels')} 次 · 材料检查 ${n('materialChecks')} 次（请求补充 ${n('materialRequests')} 次）`,
      '更多：/align stats 查看双口径 token 统计；/align standard 查看成果验收标准',
    ]
    return lines.join('\n')
  }

  function standardText(sid) {
    const s = state.sessions?.[sid]
    const card = s?.card
    if (!card) return '当前没有已确认的需求卡。先完成对齐（/align on 后让模型调用 align_restate），再用 /align standard。'
    const tpl = getTemplate(card.template)
    const material = s.material
    const lines = [
      '# 成果验收标准（本任务）',
      `**目标**：${card.goal}`,
      `**交付物**：${card.deliverables}`,
      `**范围与边界**：${card.boundaries}`,
      `**验收标准**：${card.acceptance}`,
    ]
    if (tpl) lines.push(`**模板**：${tpl.label}（${tpl.id}）\n**模板说明**：${tpl.summary}\n**模板检查点**：${tpl.cardLine}`)
    if (card.workflow) {
      const wf = getWorkflow(card.workflow)
      lines.push(`**工作方式**：${card.workflowLabel || (wf ? wf.label : card.workflow)}（${card.workflow}）${card.workflowLine ? ` —— ${card.workflowLine}` : ''}`)
    }
    if (material) {
      lines.push(`**材料门禁结果**：${material.status}（${material.stage === 'mid' ? '任务中途' : '开工前'}）`)
      if (material.items?.length) {
        for (const it of material.items) lines.push(`- ${it.status === 'have' ? '✅' : it.status === 'optional' ? '◻️' : '⬜'} ${it.label}`)
      }
      if (material.gaps?.length) lines.push(`**仍缺/未核实材料**：${material.gaps.join('；')}`)
      if (material.assumptions) lines.push(`**已接受的假设（用户选择按假设继续）**：${material.assumptions}`)
    }
    lines.push(
      '## 交付自检格式',
      '最终回复末尾附上 `## 成果验收单`，按上面的验收标准和模板检查点逐项标记：',
      '- ✅ 已满足（写出证据：文件/页码/数据/计算/仿真/测试结果）',
      '- ⚠️ 部分满足或基于假设（写明假设和影响）',
      '- ❓ 未验证或材料缺失（不要隐瞒）',
      '标准来源要标明：课程/项目官方材料、用户提供，还是模型给出的通用参考；通用参考不能冒充官方评分表。',
    )
    return lines.join('\n')
  }

  function templatesText(sid) {
    const current = templatePreferenceLabel(sid)
    const shown = visibleTemplateIds()
    const hiddenCount = templateIds().length - shown.length
    const lines = ['方向/阶段（显式选择；不按关键词猜测）：']
    if (!shown.length) {
      lines.push('- （当前没有可见方向；请先在“管理预设…”中勾选至少一个，或使用 auto / none。）')
    } else {
      for (const id of shown) {
        const tpl = getTemplate(id)
        if (!tpl) continue
        lines.push(`- ${tpl.id} — ${tpl.label}${tpl.custom ? '（自定义）' : ''}：${tpl.summary}`)
        lines.push(`  检查点：${tpl.cardLine}`)
      }
    }
    if (hiddenCount > 0) lines.push(`（另有 ${hiddenCount} 个预设已隐藏，可在输入框旁“方向”菜单的“管理预设…”中勾选显示；仍可用 /align area <id> 显式选择。）`)
    lines.push(`当前方向：${current}`)
    lines.push('用法：/align area <id>（或兼容的 /align template <id>）设为会话默认；/align area delete <id> 删除自定义方向；auto 表示“由模型建议”；none 清除。新增/编辑/显示设置在输入框旁“方向”菜单的“管理预设…”。模型可在 align_restate 的 template 中显式指定（仅方向，不改变工作方式）。')
    return lines.join('\n')
  }

  function workflowsText(sid) {
    const shown = visibleWorkflowIds()
    const hiddenCount = workflowIds().length - shown.length
    const lines = ['工作方式（显式选择；与方向独立）：']
    if (!shown.length) {
      lines.push('- （当前没有可见工作方式；请先在“管理预设…”中勾选至少一个，或使用 /align workflow <id> 显式选择。）')
    } else {
      for (const id of shown) {
        const wf = getWorkflow(id)
        if (!wf) continue
        lines.push(`- ${wf.id} — ${wf.label}${wf.custom ? '（自定义）' : ''}：${wf.summary}`)
        lines.push(`  要求：${wf.line}`)
      }
    }
    if (hiddenCount > 0) lines.push(`（另有 ${hiddenCount} 个工作方式已隐藏，可在输入框旁“方式”菜单的“管理预设…”中勾选显示；仍可用 /align workflow <id> 显式选择。）`)
    lines.push(`当前工作方式：${workflowLabel(sid)}`)
    lines.push('用法：/align workflow <id> 设置；/align workflow delete <id> 删除自定义工作方式；新增/编辑/显示设置在输入框旁“方式”菜单的“管理预设…”。关闭对齐时，非标准方式仍会注入系统提示（只评审会触发只读工具门禁）。')
    return lines.join('\n')
  }

  function statsText(sid, session) {
    const s = state.sessions?.[sid] || {}
    const st = s.stats || {}
    const n = (key) => Number(st[key]) || 0
    const rChars = n('restateChars')
    const qChars = n('questionChars')
    const oChars = n('optionChars')
    const sChars = n('summaryChars')
    const mChars = n('materialChars')
    const tChars = n('templateChars')
    const total = rChars + qChars + oChars + sChars + mChars + tChars
    const card = s.card
    const openCardChars = card ? renderCardBlock(card, '已确认需求卡').length : 0
    const waitingChars = sectionText(sid, true).length
    const openChars = openPromptText(sid).length
    const offChars = offTemplateText(sid).length
    const usageInfo = usageForSession(session, sid)
    const u = usageInfo.usage
    const usageSource = usageInfo.source === 'session'
      ? '本会话完整日志（assistant/message.usage，provider 上报）'
      : '本插件开始记录后（assistant/message.usage，provider 上报）'
    const usageLine = u.requests > 0
      ? `请求 ${fmtNumber(u.requests)} 次 · 未命中输入 ${fmtNumber(u.uncachedInputTokens)} · 缓存读 ${fmtNumber(u.cacheReadTokens)} · 缓存写 ${fmtNumber(u.cacheWriteTokens)} · 输出 ${fmtNumber(u.outputTokens)} · 合计 ${fmtNumber(u.totalTokens)} tokens`
      : '尚无 provider usage 记录（provider 未上报，或本会话还没有带 usage 的 assistant/message）'
    const lines = [
      '对齐统计（本会话）',
      '【Provider 真实用量】',
      `来源：${usageSource}`,
      `· ${usageLine}`,
    ]
    if (s.lastGateUsage) {
      const g = s.lastGateUsage
      lines.push(`· 最近一次对齐/材料门禁期间：请求 ${fmtNumber(g.requests)} 次，合计 ${fmtNumber(g.totalTokens)} tokens（未命中输入 ${fmtNumber(g.uncachedInputTokens)} / 缓存读 ${fmtNumber(g.cacheReadTokens)} / 缓存写 ${fmtNumber(g.cacheWriteTokens)} / 输出 ${fmtNumber(g.outputTokens)}）`)
    } else {
      lines.push('· 尚未完成一次对齐门禁周期')
    }
    lines.push(
      `【插件注入估算】字数按字符计，token 粗估 ≈ ${cfg.tokenEstimatePerChar} token/字（不含工具 schema 与思考 token）`,
      `· 复述 ${n('restatements')} 次，${rChars} 字 ≈ ${estimateTokens(rChars)} token`,
      `· 问题 ${n('questionsAsked')} 题，${qChars} 字 ≈ ${estimateTokens(qChars)} token`,
      `· 选项 ${n('optionsAsked')} 个，${oChars} 字 ≈ ${estimateTokens(oChars)} token`,
      `· 执行摘要 ${n('startPanels')} 次，${sChars} 字 ≈ ${estimateTokens(sChars)} token`,
      `· 材料清单 ${n('materialChecks')} 次（请求补充 ${n('materialRequests')} 次、按假设继续 ${n('materialAssumed')} 次、跳过 ${n('materialSkipped')} 次），${mChars} 字 ≈ ${estimateTokens(mChars)} token`,
      `· 模板 ${n('templateUses')} 次，${tChars} 字 ≈ ${estimateTokens(tChars)} token`,
      `· 对齐交互内容合计：${total} 字 ≈ ${estimateTokens(total)} token`,
      `提示词参考（每步；不含工具 schema）：等待对齐${card ? '（含需求卡）' : ''} ≈ ${estimateTokens(waitingChars)} token；已放行${card ? '（含需求卡）' : ''} ≈ ${estimateTokens(openChars)} token；关闭 ≈ ${estimateTokens(offChars)} token（${offChars > 0 ? '含方向/工作方式说明，对齐工具已隐藏' : '提示段为空且对齐工具已隐藏'}）。`,
      `当前需求卡：${card ? `已保存（${openCardChars} 字）` : '无'}`,
      '口径说明：Provider 用量是 assistant/message.usage 上报值，重试/失败请求、缓存规则和账单折扣以 provider 为准；插件注入是字数估算，不能当作账单。是否划算取决于它避免了多少返工。',
    )
    return lines.join('\n')
  }

  /** Minimal, non-sensitive snapshot for the composer badge (no user text/card data). */
  function setSessionMode(sid, next, session) {
    const s = sessionState(sid)
    if (s.scheduleExempt) delete s.scheduleExempt
    s.mode = next
    s.updatedAt = Date.now()
    if (next === 'on') lockSession(sid, session)
    else live.delete(sid)
    saveState()
    syncAllAgents()
  }

  function setMaterialsMode(sid, arg, session) {
    const s = sessionState(sid)
    if (arg === '') s.materialsMode = materialsModeOf(sid) === 'on' ? 'off' : 'on'
    else if (arg === 'reset') delete s.materialsMode
    else s.materialsMode = arg
    const effective = materialsModeOf(sid)
    const l = live.get(sid)
    if (l) {
      if (effective === 'off') {
        l.material = null
        if (l.restated) l.materialsChecked = true
        // Disabling a material gate (pre or mid) releases a confirmed task
        // immediately; no separate start confirmation is needed.
        if (l.restated && !l.gateOpen) {
          l.gateOpen = true
          finishGateUsage(sid, session)
        }
      } else if (l.restated && !l.gateOpen && !l.material?.pending) {
        // Turning the feature on between restatement and start must not
        // bypass the pre-task material check.
        l.materialsChecked = false
      }
    }
    s.updatedAt = Date.now()
    saveState()
    syncAllAgents()
    return effective
  }

  /** Minimal, non-sensitive snapshot for the composer badge (no user text/card data). */
  function statePayload(sid) {
    const l = live.get(sid)
    const pending = l && l.material && l.material.pending ? l.material : null
    const align = modeOf(sid)
    const scheduleExempt = align === 'on' && isScheduleExempt(sid)
    const visibleTemplates = new Set(currentVisibleOfKind('template'))
    const visibleWorkflows = new Set(currentVisibleOfKind('workflow'))
    const hiddenTemplates = new Set(hiddenCustomTemplates)
    const hiddenWorkflows = new Set(hiddenCustomWorkflows)
    const templateLeaf = (tpl) => {
      if (typeof tpl?.leaf === 'string' && tpl.leaf) return tpl.leaf
      if (tpl?.group && typeof tpl?.label === 'string' && tpl.label.startsWith(tpl.group + ' · ')) {
        return tpl.label.slice(tpl.group.length + 3)
      }
      return typeof tpl?.label === 'string' ? tpl.label : ''
    }
    let phase = 'off'
    if (align === 'on') {
      phase = scheduleExempt
        ? 'exempt'
        : (pending ? 'materials' : (l && l.gateOpen ? 'open' : (l && l.restated ? 'restated' : 'waiting')))
    }
    return {
      ok: true,
      mode: align,
      materialsMode: materialsModeOf(sid),
      gateOpen: !!(l && l.gateOpen),
      restated: !!(l && l.restated),
      pending: pending ? pending.stage : null,
      scheduleExempt,
      phase,
      template: templatePreference(sid) || null,
      workflow: sessionWorkflow(sid),
      templateGroupOrder: TEMPLATE_GROUP_ORDER,
      templateItemOrder: TEMPLATE_ITEM_ORDER,
      workflows: workflowIds().map((id) => {
        const wf = getWorkflow(id)
        return {
          id: wf.id, label: wf.label, summary: wf.summary, custom: wf.custom === true,
          visible: wf.custom === true ? !hiddenWorkflows.has(wf.id) : visibleWorkflows.has(wf.id),
          ...(wf.custom ? { line: wf.line, reviewOnly: wf.reviewOnly === true } : {}),
        }
      }),
      templates: templateIds().map((id) => {
        const tpl = getTemplate(id)
        return {
          id: tpl.id, label: tpl.label, summary: tpl.summary, group: tpl.group || null, custom: tpl.custom === true,
          leaf: templateLeaf(tpl),
          visible: tpl.custom === true ? !hiddenTemplates.has(tpl.id) : visibleTemplates.has(tpl.id),
          ...(tpl.custom ? { cardLine: tpl.cardLine, defaultMaterials: tpl.defaultMaterials } : {}),
        }
      }),
    }
  }

  function stateHandler(req, res) {
    const respond = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if ((req.method ?? 'GET') !== 'GET') {
        respond(405, { ok: false, reason: 'method-not-allowed' })
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      if (!sessionId || sessionId.length > 200) {
        respond(400, { ok: false, reason: 'missing-sessionId' })
        return
      }
      respond(200, statePayload(sessionId))
    } catch (error) {
      respond(500, { ok: false, reason: 'state-unavailable' })
    }
  }

  async function readJsonBody(req, maxBytes = 8192) {
    const contentLength = Number(req.headers?.['content-length'])
    if (Number.isFinite(contentLength) && contentLength > maxBytes) return { tooLarge: true }
    const chunks = []
    let total = 0
    try {
      for await (const chunk of req) {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk)
        total += buf.length
        if (total > maxBytes) return { tooLarge: true }
        chunks.push(buf)
      }
    } catch {
      return { error: 'bad-body' }
    }
    // Decode once after concatenation so a multi-byte character split across
    // two stream chunks is not corrupted into replacement characters.
    const raw = Buffer.concat(chunks).toString('utf8')
    if (!raw.trim()) return { error: 'empty-body' }
    try {
      return { value: JSON.parse(raw) }
    } catch {
      return { error: 'bad-json' }
    }
  }

  /**
   * Same-origin, authenticated toggle used only by the composer badge. It never
   * touches the editor/draft. The custom header makes a cross-site form POST
   * fail the CORS align-gate; DSH's default route auth remains in force.
   */
  async function toggleHandler(req, res) {
    const respond = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if ((req.method ?? 'GET') !== 'POST') {
        respond(405, { ok: false, reason: 'method-not-allowed' })
        return
      }
      if (String(req.headers?.['x-dsh-align-gate'] ?? '') !== '1') {
        respond(403, { ok: false, reason: 'missing-client-header' })
        return
      }
      const contentType = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/json') {
        respond(415, { ok: false, reason: 'json-required' })
        return
      }
      const body = await readJsonBody(req)
      if (body.tooLarge) return respond(413, { ok: false, reason: 'body-too-large' })
      if (body.error) return respond(400, { ok: false, reason: body.error })
      const payload = body.value && typeof body.value === 'object' ? body.value : {}
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : ''
      const target = typeof payload.target === 'string' ? payload.target : ''
      if (!sessionId || sessionId.length > 200) {
        respond(400, { ok: false, reason: 'missing-sessionId' })
        return
      }
      if (target !== 'align' && target !== 'materials') {
        respond(400, { ok: false, reason: 'invalid-target' })
        return
      }
      let agent
      try { agent = ctx.agents?.get?.(sessionId) } catch { agent = undefined }
      if (!agent || !agent.session) {
        respond(404, { ok: false, reason: 'no-live-session' })
        return
      }
      if (target === 'align') {
        setSessionMode(sessionId, modeOf(sessionId) === 'on' ? 'off' : 'on', agent.session)
      } else {
        setMaterialsMode(sessionId, '', agent.session)
      }
      respond(200, { ok: true, state: statePayload(sessionId) })
    } catch {
      respond(500, { ok: false, reason: 'toggle-failed' })
    }
  }

  /**
   * Same-origin, authenticated session-default template setter. `template: "none"`
   * clears it. It only changes what the next align_restate uses; an already
   * confirmed requirement card is intentionally untouched.
   */
  async function templateHandler(req, res) {
    const respond = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if ((req.method ?? 'GET') !== 'POST') {
        respond(405, { ok: false, reason: 'method-not-allowed' })
        return
      }
      if (String(req.headers?.['x-dsh-align-gate'] ?? '') !== '1') {
        respond(403, { ok: false, reason: 'missing-client-header' })
        return
      }
      const contentType = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/json') {
        respond(415, { ok: false, reason: 'json-required' })
        return
      }
      const body = await readJsonBody(req)
      if (body.tooLarge) return respond(413, { ok: false, reason: 'body-too-large' })
      if (body.error) return respond(400, { ok: false, reason: body.error })
      const payload = body.value && typeof body.value === 'object' ? body.value : {}
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : ''
      const requested = typeof payload.template === 'string' ? payload.template.trim().toLowerCase() : ''
      if (!sessionId || sessionId.length > 200) {
        respond(400, { ok: false, reason: 'missing-sessionId' })
        return
      }
      if (requested !== 'none' && requested !== TEMPLATE_AUTO && !getTemplate(requested) && !LEGACY_TEMPLATE_ALIASES[requested]) {
        respond(400, { ok: false, reason: 'invalid-template' })
        return
      }
      const requestedTpl = (requested !== 'none' && requested !== TEMPLATE_AUTO && !LEGACY_TEMPLATE_ALIASES[requested])
        ? getTemplate(requested) : null
      if (requestedTpl && !templateSelectable(requestedTpl.id, sessionId)) {
        respond(400, { ok: false, reason: 'hidden-template' })
        return
      }
      let agent
      try { agent = ctx.agents?.get?.(sessionId) } catch { agent = undefined }
      if (!agent || !agent.session) {
        respond(404, { ok: false, reason: 'no-live-session' })
        return
      }
      const s = sessionState(sessionId)
      if (requested === 'none') delete s.template
      else if (requested === TEMPLATE_AUTO) s.template = TEMPLATE_AUTO
      else if (LEGACY_TEMPLATE_ALIASES[requested]) {
        delete s.template
        s.workflow = LEGACY_TEMPLATE_ALIASES[requested]
      }
      else s.template = getTemplate(requested).id
      s.updatedAt = Date.now()
      saveState()
      respond(200, { ok: true, state: statePayload(sessionId) })
    } catch {
      respond(500, { ok: false, reason: 'template-failed' })
    }
  }

  /** Authenticated setter for the independent workflow (work/delivery mode). */
  async function workflowHandler(req, res) {
    const respond = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if ((req.method ?? 'GET') !== 'POST') {
        respond(405, { ok: false, reason: 'method-not-allowed' })
        return
      }
      if (String(req.headers?.['x-dsh-align-gate'] ?? '') !== '1') {
        respond(403, { ok: false, reason: 'missing-client-header' })
        return
      }
      const contentType = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/json') {
        respond(415, { ok: false, reason: 'json-required' })
        return
      }
      const body = await readJsonBody(req)
      if (body.tooLarge) return respond(413, { ok: false, reason: 'body-too-large' })
      if (body.error) return respond(400, { ok: false, reason: body.error })
      const payload = body.value && typeof body.value === 'object' ? body.value : {}
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : ''
      const requested = typeof payload.workflow === 'string' ? payload.workflow.trim().toLowerCase() : ''
      if (!sessionId || sessionId.length > 200) {
        respond(400, { ok: false, reason: 'missing-sessionId' })
        return
      }
      const requestedWf = getWorkflow(requested)
      if (!requestedWf) {
        respond(400, { ok: false, reason: 'invalid-workflow' })
        return
      }
      if (!workflowSelectable(requestedWf.id, sessionId)) {
        respond(400, { ok: false, reason: 'hidden-workflow' })
        return
      }
      let agent
      try { agent = ctx.agents?.get?.(sessionId) } catch { agent = undefined }
      if (!agent || !agent.session) {
        respond(404, { ok: false, reason: 'no-live-session' })
        return
      }
      const s = sessionState(sessionId)
      s.workflow = getWorkflow(requested).id
      s.updatedAt = Date.now()
      saveState()
      respond(200, { ok: true, state: statePayload(sessionId) })
    } catch {
      respond(500, { ok: false, reason: 'workflow-failed' })
    }
  }

  function jsonResponder(res) {
    return (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
  }

  /** Shared JSON POST guard for the custom-preset routes. Returns null after responding. */
  async function readPresetPost(req, res) {
    const respond = jsonResponder(res)
    if ((req.method ?? 'GET') !== 'POST') {
      respond(405, { ok: false, reason: 'method-not-allowed' })
      return null
    }
    if (String(req.headers?.['x-dsh-align-gate'] ?? '') !== '1') {
      respond(403, { ok: false, reason: 'missing-client-header' })
      return null
    }
    const contentType = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    if (contentType !== 'application/json') {
      respond(415, { ok: false, reason: 'json-required' })
      return null
    }
    const body = await readJsonBody(req)
    if (body.tooLarge) { respond(413, { ok: false, reason: 'body-too-large' }); return null }
    if (body.error) { respond(400, { ok: false, reason: body.error }); return null }
    const payload = body.value && typeof body.value === 'object' ? body.value : {}
    const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : ''
    if (!sessionId || sessionId.length > 200) {
      respond(400, { ok: false, reason: 'missing-sessionId' })
      return null
    }
    let agent
    try { agent = ctx.agents?.get?.(sessionId) } catch { agent = undefined }
    if (!agent || !agent.session) {
      respond(404, { ok: false, reason: 'no-live-session' })
      return null
    }
    const kind = payload.kind === 'workflow' ? 'workflow' : (payload.kind === 'template' ? 'template' : '')
    if (!kind) {
      respond(400, { ok: false, reason: 'invalid-kind' })
      return null
    }
    return { payload, sessionId, kind, respond }
  }

  async function presetSaveHandler(req, res) {
    try {
      const data = await readPresetPost(req, res)
      if (!data) return
      const normalized = data.kind === 'template'
        ? normalizeCustomTemplatePreset(data.payload.preset)
        : normalizeCustomWorkflowPreset(data.payload.preset)
      if (normalized.error) {
        data.respond(400, { ok: false, reason: 'invalid-preset', detail: normalized.error })
        return
      }
      const saved = saveCustomPreset(data.kind, normalized.value)
      if (!saved.ok) {
        data.respond(400, { ok: false, reason: saved.reason, detail: saved.detail || '' })
        return
      }
      data.respond(200, { ok: true, state: statePayload(data.sessionId) })
    } catch {
      jsonResponder(res)(500, { ok: false, reason: 'preset-save-failed' })
    }
  }

  async function presetDeleteHandler(req, res) {
    try {
      const data = await readPresetPost(req, res)
      if (!data) return
      const removed = removeCustomPreset(data.kind, data.payload.id)
      if (!removed.ok) {
        data.respond(removed.reason === 'not-found' ? 404 : 400, {
          ok: false, reason: removed.reason, detail: removed.detail || '',
        })
        return
      }
      data.respond(200, { ok: true, state: statePayload(data.sessionId) })
    } catch {
      jsonResponder(res)(500, { ok: false, reason: 'preset-delete-failed' })
    }
  }

  async function presetVisibilityHandler(req, res) {
    try {
      const data = await readPresetPost(req, res)
      if (!data) return
      const reset = data.payload.reset === true
      const saved = setVisiblePresets(data.kind, data.payload.visible, reset)
      if (!saved.ok) {
        data.respond(400, { ok: false, reason: saved.reason, detail: saved.detail || '' })
        return
      }
      data.respond(200, { ok: true, state: statePayload(data.sessionId) })
    } catch {
      jsonResponder(res)(500, { ok: false, reason: 'preset-visibility-failed' })
    }
  }

  function registerStateRoute() {
    if (typeof ctx.inject !== 'function') return
    try {
      ctx.inject(['webServer'], (webCtx) => {
        webCtx.effect(() => {
          const registered = []
          try {
            registered.push(webCtx.webServer.register({ kind: 'exact', path: STATE_ROUTE, handler: stateHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: TOGGLE_ROUTE, handler: toggleHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: TEMPLATE_ROUTE, handler: templateHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: WORKFLOW_ROUTE, handler: workflowHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: PRESET_SAVE_ROUTE, handler: presetSaveHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: PRESET_DELETE_ROUTE, handler: presetDeleteHandler }))
            registered.push(webCtx.webServer.register({ kind: 'exact', path: PRESET_VISIBILITY_ROUTE, handler: presetVisibilityHandler }))
            return () => {
              for (const dispose of registered) {
                try { if (typeof dispose === 'function') dispose() } catch { /* ignore */ }
              }
            }
          } catch (error) {
            for (const dispose of registered) {
              try { if (typeof dispose === 'function') dispose() } catch { /* ignore */ }
            }
            try { console.warn('[align-gate] state route registration failed:', error?.message || error) } catch { /* ignore */ }
            return undefined
          }
        }, 'align-gate: state routes')
      })
    } catch (error) {
      try { console.warn('[align-gate] state route unavailable:', error?.message || error) } catch { /* ignore */ }
    }
  }

  ctx.effect(() => {
    const dispose = ctx.commands.register({
      name: 'align',
      description: '对齐模式：先复述需求并确认，再问清方向，最后放行执行。用法：/align [on|off|status|stats|standard|reset|default on|off|materials on|off|reset|status|remote [allow|revoke|status]|area [id|auto|none|delete <id>]|template [id|auto|none]|workflow [id|delete <id>]]',
      input: { hint: '[on|off|status|stats|standard|reset|default on|off|materials on|off|reset|status|remote [allow|revoke|status]|area [id|auto|none|delete <id>]|template [id|auto|none]|workflow [id|delete <id>]]' },
      handler: async ({ agent, rawInput }) => {
        try {
          const sid = typeof agent?.session?.id === 'string' ? agent.session.id : ''
          if (!sid) return { kind: 'error', text: '没有会话，无法切换对齐模式。' }
          const raw = String(rawInput == null ? '' : rawInput).trim().toLowerCase()
          const parts = raw ? raw.split(/\s+/) : []
          const cmd = parts[0] || ''
          const ensureSession = () => sessionState(sid)
          if (cmd === '' || cmd === 'on' || cmd === 'off') {
            const next = cmd === '' ? (modeOf(sid) === 'on' ? 'off' : 'on') : cmd
            setSessionMode(sid, next, agent.session)
            return { kind: 'success', text: `对齐模式已${next === 'on' ? '开启' : '关闭'}（会话覆盖）。\n${statusText(sid)}` }
          }
          if (cmd === 'status') return { kind: 'success', text: statusText(sid) }
          if (cmd === 'stats') return { kind: 'success', text: statsText(sid, agent.session) }
          if (cmd === 'standard') {
            if (!state.sessions?.[sid]?.card) return { kind: 'error', text: '当前没有已确认的需求卡；先完成对齐，再用 /align standard。' }
            return { kind: 'success', text: standardText(sid) }
          }
          if (cmd === 'template' || cmd === 'area') {
            const arg = String(parts[1] || '').toLowerCase()
            if (!arg || arg === 'list') return { kind: 'success', text: templatesText(sid) }
            if (arg === 'delete' || arg === 'remove') {
              const id = String(parts[2] || '').toLowerCase()
              if (!id) return { kind: 'error', text: '用法：/align area delete <自定义方向 id>' }
              const removed = removeCustomPreset('template', id)
              if (!removed.ok) return { kind: 'error', text: removed.detail || removed.reason }
              return { kind: 'success', text: `已删除自定义方向 "${id}"，相关会话默认引用已清理。\n${statusText(sid)}` }
            }
            const s = ensureSession()
            if (arg === 'none' || arg === 'off' || arg === 'clear' || arg === 'reset') {
              delete s.template
              s.updatedAt = Date.now()
              saveState()
              return { kind: 'success', text: `会话默认模板已清除。\n${statusText(sid)}` }
            }
            if (arg === TEMPLATE_AUTO) {
              s.template = TEMPLATE_AUTO
              s.updatedAt = Date.now()
              saveState()
              return { kind: 'success', text: `会话默认模板已设为“由模型建议”：模型会在下一次 align_restate 中显式选择模板并说明理由。\n${statusText(sid)}` }
            }
            const legacyWorkflow = LEGACY_TEMPLATE_ALIASES[arg]
            if (legacyWorkflow) {
              delete s.template
              s.workflow = legacyWorkflow
              s.updatedAt = Date.now()
              saveState()
              return { kind: 'success', text: `“${arg}”是旧模板名，已迁移为工作方式 ${workflowLabel(sid)}（方向未指定）。\n${statusText(sid)}` }
            }
            const tpl = getTemplate(arg)
            if (!tpl) return { kind: 'error', text: `未知方向 "${arg}"。可用：${visibleTemplateListText('、')}；查看全部用 /align area` }
            if (!templateSelectable(tpl.id, sid)) {
              return { kind: 'error', text: `方向 "${tpl.id}" 当前已隐藏，不能新选；请先在“管理预设…”中勾选启用，或用 /align area 查看可见方向。` }
            }
            s.template = tpl.id
            s.updatedAt = Date.now()
            saveState()
            return { kind: 'success', text: `会话默认方向已设为 ${tpl.label}（${tpl.id}）。对下一次复述生效；模型不应静默覆盖用户选择；/align area none 清除。\n${statusText(sid)}` }
          }
          if (cmd === 'workflow') {
            const arg = String(parts[1] || '').toLowerCase()
            if (!arg || arg === 'list' || arg === 'status') return { kind: 'success', text: workflowsText(sid) }
            if (arg === 'delete' || arg === 'remove') {
              const id = String(parts[2] || '').toLowerCase()
              if (!id) return { kind: 'error', text: '用法：/align workflow delete <自定义工作方式 id>' }
              const removed = removeCustomPreset('workflow', id)
              if (!removed.ok) return { kind: 'error', text: removed.detail || removed.reason }
              return { kind: 'success', text: `已删除自定义工作方式 "${id}"，相关会话默认引用已清理。\n${statusText(sid)}` }
            }
            const wf = getWorkflow(arg)
              if (!wf) return { kind: 'error', text: `未知工作方式 "${arg}"。可用：${visibleWorkflowListText('、')}` }
            if (!workflowSelectable(wf.id, sid)) {
              return { kind: 'error', text: `工作方式 "${wf.id}" 当前已隐藏，不能新选；请先在“管理预设…”中勾选启用，或用 /align workflow 查看可见方式。` }
            }
            const s = ensureSession()
            s.workflow = wf.id
            s.updatedAt = Date.now()
            saveState()
            return { kind: 'success', text: `工作方式已设为 ${wf.label}（${wf.id}）。与方向独立；关闭对齐时非标准方式仍生效${wf.reviewOnly ? '（只评审会拦截副作用工具）' : ''}。\n${statusText(sid)}` }
          }
          if (cmd === 'materials') {
            const arg = String(parts[1] || '').toLowerCase()
            if (arg === 'status') return { kind: 'success', text: `材料门禁：${materialsLabel(sid)}\n${statusText(sid)}` }
            if (!['', 'on', 'off', 'reset'].includes(arg)) {
              return { kind: 'error', text: '用法：/align materials [on|off|reset|status]（不带参数＝切换本会话材料门禁）' }
            }
            const effective = setMaterialsMode(sid, arg, agent.session)
            return { kind: 'success', text: `材料门禁已${effective === 'on' ? '开启' : '关闭'}${arg === 'reset' ? '（回到配置默认）' : '（会话覆盖）'}。\n${statusText(sid)}` }
          }
          if (cmd === 'remote') {
            const arg = String(parts[1] || '').toLowerCase()
            const s = ensureSession()
            if (arg === 'allow') {
              s.remoteAllowed = true
              s.updatedAt = Date.now()
              saveState()
              return { kind: 'success', text: '已授权本会话执行远程操作（git push / npm publish / pnpm publish / yarn publish / gh release create）。使用 /align remote revoke 撤销；/align reset 也会清除。' }
            }
            if (arg === 'revoke') {
              delete s.remoteAllowed
              s.updatedAt = Date.now()
              saveState()
              return { kind: 'success', text: '已撤销本会话的远程操作授权。' }
            }
            if (arg === '' || arg === 'status') {
              return {
                kind: 'success',
                text: `远程硬门禁：${cfg.remoteGuard ? '开' : '关'}；本会话授权：${s.remoteAllowed === true ? '已授权' : '未授权'}。` +
                  (cfg.remoteGuard ? '开启时 shell 工具中的 git push / npm publish / pnpm publish / yarn publish / gh release create 会被拦截，需 /align remote allow 授权。' : '配置关闭时不拦截（默认）。'),
              }
            }
            return { kind: 'error', text: '用法：/align remote [allow|revoke|status]' }
          }
          if (cmd === 'reset') {
            const s = ensureSession()
            delete s.mode
            delete s.scheduleExempt
            delete s.remoteAllowed
            s.updatedAt = Date.now()
            if (modeOf(sid) === 'on') lockSession(sid, agent.session)
            else live.delete(sid)
            saveState()
            syncAllAgents()
            return { kind: 'success', text: `已清除会话覆盖，回到全局默认。\n${statusText(sid)}` }
          }
          if (cmd === 'default' && (parts[1] === 'on' || parts[1] === 'off')) {
            state.defaultMode = parts[1]
            live.clear()
            saveState()
            syncAllAgents()
            return { kind: 'success', text: `全局默认已设为${state.defaultMode === 'on' ? '开启' : '关闭'}（未设置会话覆盖的会话生效）。\n${statusText(sid)}` }
          }
          return { kind: 'error', text: '用法：/align [on|off|status|stats|standard|reset|default on|off|materials on|off|reset|status|remote [allow|revoke|status]|area [id|auto|none|delete <id>]|template [id|auto|none]|workflow [id|delete <id>]]（不带参数＝切换本会话开关）' }
        } catch (error) {
          return { kind: 'error', text: `对齐模式操作失败：${error?.message || error}` }
        }
      },
    })
    return () => {
      try { dispose?.() } catch { /* ignore */ }
    }
  }, 'align-gate: command')

  registerStateRoute()
}
