import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  apply, resolveConfig, cleanLabel, isContinuationText, buildProtocol, SHORT_PROTOCOL, Config, copyLegacyStorage,
  LABELS, MATERIALS_LABELS, TOOL_RESTATE, TOOL_QUESTIONS, TOOL_START, TOOL_MATERIALS,
  GATE_QUESTION_ID, RESTATE_QUESTION_ID, MATERIALS_QUESTION_ID, STATE_ROUTE, TOGGLE_ROUTE, TEMPLATE_ROUTE, WORKFLOW_ROUTE,
  PRESET_SAVE_ROUTE, PRESET_DELETE_ROUTE, PRESET_VISIBILITY_ROUTE,
} from '../index.js'
import { getTemplate, templateIds, getWorkflow, GIT_POLICY_LINE } from '../templates.js'

function makeHarness(options = {}) {
  const dir = options.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-'))
  const tools = new Map()
  const guards = []
  const asks = []
  const commands = new Map()
  const handlers = new Map()
  const routes = []
  let section = null
  let answerFn = options.answer || (() => ({ answers: [] }))
  const restrictState = { filters: [], active: 0 }
  const sid = options.sessionId || 's1'
  const session = { id: sid, header: {} }
  const agent = { id: sid, session }
  agent.ctx = {
    tools: {
      restrict(filter) {
        restrictState.filters.push(filter)
        restrictState.active += 1
        return () => { restrictState.active = Math.max(0, restrictState.active - 1) }
      },
    },
  }
  const agents = [agent]
  const ctx = {
    effect(fn) { fn(); return () => {} },
    on(event, fn) {
      const list = handlers.get(event) || []
      list.push(fn)
      handlers.set(event, list)
      return () => {
        const cur = handlers.get(event) || []
        const i = cur.indexOf(fn)
        if (i >= 0) cur.splice(i, 1)
      }
    },
    systemPrompt: { section(sec) { section = sec; return () => {} } },
    tools: {
      register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) },
      guard(fn) { guards.push(fn); return () => { const i = guards.indexOf(fn); if (i >= 0) guards.splice(i, 1) } },
    },
    userQuestions: { async ask(request) { asks.push(request); return answerFn(request) } },
    commands: { register(command) { commands.set(command.name, command); return () => commands.delete(command.name) } },
    agents: {
      list() { return agents.slice() },
      get(id) { return agents.find((entry) => entry.id === id) },
    },
    inject(names, callback) {
      if (names.includes('webServer')) {
        callback({
          effect(fn) { fn(); return () => {} },
          webServer: {
            register(route) {
              routes.push(route)
              return () => {}
            },
          },
        })
      }
      return () => {}
    },
  }
  apply(ctx, { storageDir: dir, ...(options.config || {}) })
  const exec = (extra = {}) => ({ agent, signal: new AbortController().signal, ...extra })
  const guard = (name) => {
    for (const fn of guards) {
      const result = fn({ agent, name })
      if (typeof result === 'string') return result
    }
    return undefined
  }
  const emit = (event, payload) => {
    for (const fn of handlers.get(event) || []) fn(payload.session || session, payload.event)
  }
  const fireRaw = (event, payload) => {
    for (const fn of handlers.get(event) || []) fn(payload)
  }
  const setAnswer = (fn) => { answerFn = fn }
  return { dir, tools, guards, asks, commands, handlers, routes, section, ctx, session, agent, agents, restrictState, exec, guard, emit, fireRaw, setAnswer }
}

const restateArgs = {
  goal: '修复 OCR 引号缺字问题',
  deliverables: '更新后的技能脚本和一份修改说明',
  boundaries: '只改技能脚本，不动原书',
  acceptance: '重跑样例后引号不再缺字',
}

test('config, labels, continuation helper', () => {
  const c = resolveConfig({})
  assert.equal(c.defaultMode, 'on')
  assert.equal(c.maxQuestions, 4)
  assert.equal(c.maxOptions, 4)
  assert.ok(c.preAlignTools.includes('read'))
  assert.ok(c.preAlignTools.includes(TOOL_RESTATE))
  assert.equal(c.exemptSchedule, true)
  assert.equal(resolveConfig({ exemptSchedule: false }).exemptSchedule, false)
  assert.equal(cleanLabel('确认开工（推荐）'), '确认开工')
  assert.equal(cleanLabel('Confirm (Recommended)'), 'Confirm')
  assert.equal(isContinuationText('继续'), true)
  assert.equal(isContinuationText('好的，继续。'), true)
  assert.equal(isContinuationText('继续处理另一个文件'), false)
  assert.equal(isContinuationText('帮我写个脚本'), false)
  assert.ok(buildProtocol(c).includes(TOOL_RESTATE))
})

test('workflows and standing prompts default to no automatic git commit/push', async () => {
  const c = resolveConfig({})
  const protocol = buildProtocol(c)
  assert.ok(protocol.includes(GIT_POLICY_LINE))
  assert.ok(SHORT_PROTOCOL.includes(GIT_POLICY_LINE))
  for (const id of ['standard', 'lean', 'consolidate', 'single']) {
    assert.equal(getWorkflow(id).line.includes(GIT_POLICY_LINE), false, `${id} does not duplicate the git/remote policy in its line`)
    assert.equal(getWorkflow(id).line.includes('Git/远程操作'), false)
  }
  assert.equal(getWorkflow('review').reviewOnly, true)

  // The policy also follows a non-standard workflow while alignment is off.
  const h = makeHarness()
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'workflow lean' })
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  const offText = h.section.text({ session: h.session })
  assert.match(offText, /默认只在本地修改和验证/)
  assert.match(offText, /不自动执行 git commit、git push/)
  assert.equal(offText.split(GIT_POLICY_LINE).length - 1, 1, 'global git policy appears exactly once')
})

test('optional remoteGuard blocks remote shell commands until /align remote allow', async () => {
  const h = makeHarness({ config: { remoteGuard: true } })
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  const check = (name, command) => {
    for (const fn of h.guards) {
      const result = fn({ agent: h.agent, name, arguments: { command } })
      if (typeof result === 'string') return result
    }
    return undefined
  }
  assert.match(check('pwsh', 'git push origin main'), /远程操作硬门禁/)
  assert.match(check('pwsh', 'git -C repo push origin main'), /远程操作硬门禁/)
  assert.match(check('pwsh', 'npm publish --otp=123456'), /远程操作硬门禁/)
  assert.match(check('bash', 'gh release create v0.17.0'), /远程操作硬门禁/)
  assert.equal(check('pwsh', 'git status'), undefined)
  assert.equal(check('read', 'git push'), undefined)

  let r = await cmd.handler({ agent: h.agent, rawInput: 'remote status' })
  assert.equal(r.kind, 'success')
  assert.match(r.text, /远程硬门禁：开/)
  r = await cmd.handler({ agent: h.agent, rawInput: 'remote allow' })
  assert.equal(r.kind, 'success')
  assert.equal(check('pwsh', 'git push origin main'), undefined)
  r = await cmd.handler({ agent: h.agent, rawInput: 'remote revoke' })
  assert.equal(r.kind, 'success')
  assert.match(check('pwsh', 'git push origin main'), /远程操作硬门禁/)
  await cmd.handler({ agent: h.agent, rawInput: 'remote allow' })
  await cmd.handler({ agent: h.agent, rawInput: 'reset' })
  assert.match(check('pwsh', 'git push origin main'), /远程操作硬门禁/, 'reset clears remote authorization')

  const defaultHarness = makeHarness()
  const defaultCmd = defaultHarness.commands.get('align')
  await defaultCmd.handler({ agent: defaultHarness.agent, rawInput: 'off' })
  let defaultDenial = ''
  for (const fn of defaultHarness.guards) {
    const result = fn({ agent: defaultHarness.agent, name: 'pwsh', arguments: { command: 'git push origin main' } })
    if (typeof result === 'string') defaultDenial = result
  }
  assert.equal(defaultDenial, '', 'remoteGuard is off by default')
})

test('gate: locked until restate + gate confirmed; new message relocks; continuation keeps it open', async () => {
  const h = makeHarness({
    answer: (req) => {
      const last = req.questions[req.questions.length - 1]
      if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm], custom: '' }] }
      if (last.id === GATE_QUESTION_ID) {
        return {
          answers: [
            { id: 'direction', selected: ['稳妥方案'], custom: '' },
            { id: GATE_QUESTION_ID, selected: [LABELS.start], custom: '' },
          ],
        }
      }
      return { answers: [] }
    },
  })
  assert.match(h.guard('edit'), /对齐模式尚未放行/)
  assert.equal(h.guard('read'), undefined)
  assert.equal(h.guard(TOOL_RESTATE), undefined)

  // prompt is the full protocol while waiting
  assert.ok(h.section.text({ session: h.session }).startsWith('# 对齐模式（dsh-align-gate'))
  const restate = h.tools.get(TOOL_RESTATE)
  const r1 = await restate.execute(restateArgs, h.exec())
  assert.equal(r1.status, 'started', 'confirmation auto-releases when there are no materials or questions to decide')
  assert.equal(h.guard('edit'), undefined)
  assert.ok(h.section.text({ session: h.session }).includes('已确认并放行'))

  const q = h.tools.get(TOOL_QUESTIONS)
  const r2 = await q.execute({
    questions: [
      { id: 'direction', header: '方向', question: '选哪种方案？', options: [{ label: '稳妥方案(推荐)', description: '风险小' }, { label: '激进方案' }] },
    ],
  }, h.exec())
  assert.equal(r2.status, 'started')
  assert.deepEqual(r2.answers, [{ id: 'direction', selected: ['稳妥方案'] }])
  assert.equal(h.guard('edit'), undefined)
  assert.ok(h.section.text({ session: h.session }).includes('已确认并放行'))
  const gateReq = h.asks[h.asks.length - 1]
  assert.equal(gateReq.questions.at(-1).id, GATE_QUESTION_ID)

  // a genuine new message relocks
  h.emit('session/event', { event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '再帮我写一个新脚本' }] } } })
  assert.match(h.guard('edit'), /对齐模式尚未放行/)

  // unlock again, then a short continuation keeps the gate open
  h.setAnswer((req) => ({ answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }))
  // for a continuation test we first need a gate open, so go through the direct-start path
  h.setAnswer((req) => ({ answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.direct] }] }))
  const r3 = await restate.execute(restateArgs, h.exec())
  assert.equal(r3.status, 'direct_start')
  assert.equal(h.guard('edit'), undefined)
  h.emit('session/event', { event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '继续' }] } } })
  assert.equal(h.guard('edit'), undefined, 'continuation must not relock')
  h.emit('session/event', { event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '把目录改为另一个项目' }] } } })
  assert.match(h.guard('edit'), /对齐模式尚未放行/)
})

test('restate revision merges feedback and re-confirms; questions require a confirmed restatement', async () => {
  let mode = 'revise'
  const h = makeHarness({
    answer: (req) => {
      if (mode === 'revise') return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.revise], custom: '交付物里再加一份测试记录' }] }
      { const last = req.questions.at(-1); if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] } }
      return { answers: [] }
    },
  })
  const restate = h.tools.get(TOOL_RESTATE)
  const q = h.tools.get(TOOL_QUESTIONS)
  const before = await q.execute({ questions: [{ question: 'Q?', options: [{ label: 'A' }, { label: 'B' }] }] }, h.exec())
  assert.equal(before.status, 'restate_required')
  const r1 = await restate.execute(restateArgs, h.exec())
  assert.equal(r1.status, 'needs_revision')
  assert.match(r1.userReply, /测试记录/)
  assert.match(r1.message, /测试记录/)
  assert.match(h.guard('write'), /尚未放行/)
  mode = 'confirm'
  const r2 = await restate.execute(restateArgs, h.exec())
  assert.equal(r2.status, 'started')
  assert.equal(h.guard('write'), undefined)
})

test('cancel and skip stay locked', async () => {
  let kind = 'cancel'
  const h = makeHarness({ answer: () => kind === 'cancel'
    ? { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.cancel] }] }
    : { answers: [] } })
  const restate = h.tools.get(TOOL_RESTATE)
  const r1 = await restate.execute(restateArgs, h.exec())
  assert.equal(r1.status, 'cancelled')
  assert.match(h.guard('edit'), /尚未放行/)
  kind = 'skip'
  const r2 = await restate.execute(restateArgs, h.exec())
  assert.equal(r2.status, 'not_confirmed')
  assert.match(h.guard('edit'), /尚未放行/)
})

test('bad question list is rejected without asking; align_start refuses redundant confirmation after auto release', async () => {
  const h = makeHarness({ answer: (req) => req.questions.length === 1 && req.questions[0].id === GATE_QUESTION_ID
    ? { answers: [{ id: GATE_QUESTION_ID, selected: [LABELS.start] }] }
    : { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] } })
  const restate = h.tools.get(TOOL_RESTATE)
  const q = h.tools.get(TOOL_QUESTIONS)
  const s = h.tools.get(TOOL_START)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  assert.equal(h.guard('write'), undefined)
  const bad = await q.execute({ questions: [{ question: 'Q?', options: [{ label: 'Only one' }] }] }, h.exec())
  assert.equal(bad.status, 'bad_arguments')
  const start = await s.execute({ summary: '直接修改技能脚本并重跑样例' }, h.exec())
  assert.equal(start.status, 'already_open')
  assert.equal(h.guard('write'), undefined)
})

test('/align command: off lets everything through, status is informative, on relocks', async () => {
  const h = makeHarness()
  assert.match(h.guard('edit'), /尚未放行/)
  const cmd = h.commands.get('align')
  assert.ok(cmd)
  const off = await cmd.handler({ agent: h.agent, rawInput: 'off' })
  assert.equal(off.kind, 'success')
  assert.equal(h.guard('edit'), undefined)
  assert.equal(h.section.text({ session: h.session }), '')
  const st = await cmd.handler({ agent: h.agent, rawInput: 'status' })
  assert.match(st.text, /对齐模式：关/)
  const on = await cmd.handler({ agent: h.agent, rawInput: 'on' })
  assert.equal(on.kind, 'success')
  assert.match(h.guard('edit'), /尚未放行/)
  const bad = await cmd.handler({ agent: h.agent, rawInput: 'nonsense' })
  assert.equal(bad.kind, 'error')
})

test('state file persists session mode overrides', async () => {
  const h = makeHarness()
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(saved.sessions.s1.mode, 'off')
})

test('confirmed requirement card persists in the prompt after release and across a restart', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm], custom: '' }] }
    if (last.id === GATE_QUESTION_ID) {
      return {
        answers: [
          { id: 'q1', selected: ['A'] },
          { id: GATE_QUESTION_ID, selected: [LABELS.start], custom: '' },
        ],
      }
    }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  const restate = h.tools.get(TOOL_RESTATE)
  const questions = h.tools.get(TOOL_QUESTIONS)
  await restate.execute(restateArgs, h.exec())
  const releasedText = h.section.text({ session: h.session })
  assert.match(releasedText, /已确认需求卡/)
  assert.match(releasedText, /修复 OCR 引号缺字问题/)
  await questions.execute({
    questions: [{ id: 'q1', question: '方向？', options: [{ label: 'A(推荐)' }, { label: 'B' }] }],
  }, h.exec())
  const openText = h.section.text({ session: h.session })
  assert.match(openText, /已确认需求卡/)
  assert.match(openText, /重跑样例后引号不再缺字/)
  assert.ok(openText.length < 1500, 'card prompt must stay compact: ' + openText.length)
  const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.match(saved.sessions.s1.card.goal, /OCR/)
  // Simulated restart: a fresh instance with the same state file is locked but the card is still present.
  const h2 = makeHarness({ dir: h.dir })
  const afterRestart = h2.section.text({ session: h2.session })
  assert.match(afterRestart, /上次对齐的需求卡/)
  assert.match(afterRestart, /修复 OCR 引号缺字问题/)
  assert.match(h2.guard('write'), /尚未放行/)
})

test('align tools are hidden from live Agents while the mode is off (tools.restrict)', async () => {
  const h = makeHarness()
  // With materials off, only align_materials is hidden to save schema tokens.
  assert.equal(h.restrictState.active, 1)
  assert.deepEqual(h.restrictState.filters.at(-1).deny, [TOOL_MATERIALS])
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  assert.equal(h.restrictState.active, 1)
  assert.ok(h.restrictState.filters.at(-1).deny.includes(TOOL_RESTATE))
  assert.ok(h.restrictState.filters.at(-1).deny.includes(TOOL_MATERIALS))
  assert.equal(h.section.text({ session: h.session }), '')
  await cmd.handler({ agent: h.agent, rawInput: 'on' })
  assert.equal(h.restrictState.active, 1)
  assert.deepEqual(h.restrictState.filters.at(-1).deny, [TOOL_MATERIALS])
  await cmd.handler({ agent: h.agent, rawInput: 'materials on' })
  assert.equal(h.restrictState.active, 0)
  await cmd.handler({ agent: h.agent, rawInput: 'materials off' })
  assert.equal(h.restrictState.active, 1)
  assert.deepEqual(h.restrictState.filters.at(-1).deny, [TOOL_MATERIALS])
  // Global default off: existing + newly created Agents get the restriction.
  await cmd.handler({ agent: h.agent, rawInput: 'reset' })
  await cmd.handler({ agent: h.agent, rawInput: 'default off' })
  assert.equal(h.restrictState.active, 1)
  let active2 = 0
  const agent2 = { id: 's2', session: { id: 's2', header: {} } }
  agent2.ctx = { tools: { restrict() { active2 += 1; return () => { active2 -= 1 } } } }
  h.fireRaw('agent/created', { agent: agent2 })
  assert.equal(active2, 1)
})

test('/align stats reports text-based token estimates and prompt reference sizes', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm], custom: '' }] }
    if (last.id === GATE_QUESTION_ID) {
      return { answers: [{ id: 'q1', selected: ['A'] }, { id: GATE_QUESTION_ID, selected: [LABELS.start], custom: '' }] }
    }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  const restate = h.tools.get(TOOL_RESTATE)
  const questions = h.tools.get(TOOL_QUESTIONS)
  await restate.execute(restateArgs, h.exec())
  await questions.execute({
    questions: [{ id: 'q1', header: '方向', question: '选哪种方案？', options: [{ label: 'A（推荐）', description: '稳妥' }, { label: 'B' }] }],
  }, h.exec())
  const stats = await h.commands.get('align').handler({ agent: h.agent, rawInput: 'stats' })
  assert.equal(stats.kind, 'success')
  assert.match(stats.text, /复述 1 次/)
  assert.match(stats.text, /问题 1 题/)
  assert.match(stats.text, /选项 2 个/)
  assert.match(stats.text, /token/)
  assert.match(stats.text, /当前需求卡：已保存/)
  const status = await h.commands.get('align').handler({ agent: h.agent, rawInput: 'status' })
  assert.match(status.text, /需求卡：已保存/)
})

test('Config schema exposes validated settings with defaults', () => {
  const c = Config({ maxQuestions: 2, materialsMode: 'on' })
  assert.equal(c.defaultMode, 'on')
  assert.equal(c.materialsMode, 'on')
  assert.equal(c.maxQuestions, 2)
  assert.equal(c.maxMaterialItems, 5)
  assert.equal(c.tokenEstimatePerChar, 0.7)
  assert.ok(Array.isArray(c.preAlignTools))
  assert.throws(() => Config({ defaultMode: 'bad' }), /defaultMode/)
  assert.throws(() => Config({ maxQuestions: 0 }), /maxQuestions/)
})

test('explicit task templates enrich the restatement and can be set or cleared by command', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  const cmd = h.commands.get('align')
  const restate = h.tools.get(TOOL_RESTATE)
  const set = await cmd.handler({ agent: h.agent, rawInput: 'template mips-design' })
  assert.equal(set.kind, 'success')
  assert.match(set.text, /Logisim 数字电路 · MIPS CPU/)
  assert.match(h.section.text({ session: h.session }), /模板/)
  assert.match(h.section.text({ session: h.session }), /不要静默覆盖/)
  const r1 = await restate.execute(restateArgs, h.exec())
  assert.equal(r1.status, 'started')
  const firstDetail = h.asks.at(-1).questions[0].detail
  assert.match(firstDetail, /MIPS CPU/)
  assert.match(firstDetail, /模板检查点/)
  const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(saved.sessions.s1.card.template, 'mips-design')
  assert.match(saved.sessions.s1.card.templateLine, /指令子集/)
  assert.equal(saved.sessions.s1.card.workflow, 'standard')
  assert.match(h.section.text({ session: h.session }), /模板/)

  const r2 = await restate.execute({ ...restateArgs, template: 'lab-report' }, h.exec())
  assert.equal(r2.status, 'started')
  assert.match(h.asks.at(-1).questions[0].detail, /实验报告/)
  const bad = await restate.execute({ ...restateArgs, template: 'nope' }, h.exec())
  assert.equal(bad.status, 'bad_arguments')
  assert.match(bad.message, /未知方向/)

  const list = await cmd.handler({ agent: h.agent, rawInput: 'template' })
  assert.match(list.text, /lab-report/)
  assert.match(list.text, /mips-design/)
  assert.match(list.text, /logisim-timer/)
  assert.match(list.text, /experiment-both/)
  const clear = await cmd.handler({ agent: h.agent, rawInput: 'template none' })
  assert.match(clear.text, /已清除/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1.template, undefined)
})

test('material gate: pre checklist, upload pause/recheck, release, mid-task assumption, stats and standard', async () => {
  let materialReply = 'upload'
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    if (last.id === MATERIALS_QUESTION_ID) {
      const label = materialReply === 'upload'
        ? MATERIALS_LABELS.upload
        : materialReply === 'ready'
          ? (last.detail.includes('等待你补充') ? MATERIALS_LABELS.readyAgain : MATERIALS_LABELS.ready)
          : MATERIALS_LABELS.assume
      return { answers: [{ id: MATERIALS_QUESTION_ID, selected: [label] }] }
    }
    if (last.id === GATE_QUESTION_ID) return { answers: [{ id: GATE_QUESTION_ID, selected: [LABELS.start] }] }
    return { answers: [] }
  }
  const h = makeHarness({ answer, config: { materialsMode: 'on' } })
  const cmd = h.commands.get('align')
  const restate = h.tools.get(TOOL_RESTATE)
  const questions = h.tools.get(TOOL_QUESTIONS)
  const start = h.tools.get(TOOL_START)
  const materials = h.tools.get(TOOL_MATERIALS)

  // New task message starts the usage baseline; a provider usage sample arrives while locked.
  h.emit('session/event', { event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我写实验报告' }] } } })
  h.emit('session/event', { event: { type: 'assistant/message', data: { usage: { inputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 0, outputTokens: 50 } } } })

  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'confirmed')
  const blocked = await questions.execute({ questions: [{ question: 'Q?', options: [{ label: 'A' }, { label: 'B' }] }] }, h.exec())
  assert.equal(blocked.status, 'materials_required')
  const items = [
    { label: '课程模板', reason: '决定结构和评分重点', status: 'missing' },
    { label: '原始数据', status: 'have' },
  ]
  materialReply = 'upload'
  const m1 = await materials.execute({ stage: 'pre', items }, h.exec())
  assert.equal(m1.status, 'awaiting_materials')
  assert.match(m1.message, /主输入框/)
  assert.match(h.guard('write'), /尚未放行/)
  assert.match(h.section.text({ session: h.session }), /材料门禁等待中/)

  // Upload follow-up while pending must not reset the confirmed restatement.
  materialReply = 'ready'
  h.emit('session/event', { event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '已上传' }] } } })
  const m2 = await materials.execute({ stage: 'pre', items: [{ ...items[0], status: 'have' }, items[1]] }, h.exec())
  assert.equal(m2.status, 'started', 'material confirmation auto-releases the task')
  assert.equal(h.guard('write'), undefined)
  assert.equal((await start.execute({ summary: '按模板写实验报告' }, h.exec())).status, 'already_open')

  const stats1 = await cmd.handler({ agent: h.agent, rawInput: 'stats' })
  assert.match(stats1.text, /Provider 真实用量/)
  assert.match(stats1.text, /未命中输入 100/)
  assert.match(stats1.text, /缓存读 200/)
  assert.match(stats1.text, /输出 50/)
  assert.match(stats1.text, /合计 350 tokens/)
  assert.match(stats1.text, /最近一次对齐\/材料门禁期间：请求 1 次，合计 350 tokens/)
  assert.match(stats1.text, /材料清单 2 次/)
  assert.match(stats1.text, /请求补充 1 次/)

  materialReply = 'assume'
  const mid = await materials.execute({
    stage: 'mid',
    reason: '缺少误差传递公式（实验手册 p.3-5）',
    items: [{ label: '实验手册误差公式', reason: '误差分析需要', status: 'missing' }],
  }, h.exec())
  assert.equal(mid.status, 'started')
  assert.match(mid.message, /按假设继续/)
  assert.equal(h.guard('write'), undefined)
  const stats2 = await cmd.handler({ agent: h.agent, rawInput: 'stats' })
  assert.match(stats2.text, /材料清单 3 次/)
  assert.match(stats2.text, /按假设继续 1 次/)
  assert.match(stats2.text, /最近一次对齐\/材料门禁期间：请求 1 次，合计 350 tokens/)
  const standard = await cmd.handler({ agent: h.agent, rawInput: 'standard' })
  assert.equal(standard.kind, 'success')
  assert.match(standard.text, /成果验收标准/)
  assert.match(standard.text, /仍缺\/未核实材料/)
  assert.match(standard.text, /按假设继续/)
  assert.match(standard.text, /成果验收单/)

  const off = await cmd.handler({ agent: h.agent, rawInput: 'materials off' })
  assert.equal(off.kind, 'success')
  assert.equal(h.restrictState.active, 1)
  assert.deepEqual(h.restrictState.filters.at(-1).deny, [TOOL_MATERIALS])
})

test('/align stats prefers provider usage from Session.snapshotEvents', async () => {
  const h = makeHarness()
  h.session.snapshotEvents = () => [
    { type: 'assistant/message', data: { usage: { inputTokens: 5, cacheReadTokens: 7, cacheWriteTokens: 1, outputTokens: 3 } } },
  ]
  const stats = await h.commands.get('align').handler({ agent: h.agent, rawInput: 'stats' })
  assert.match(stats.text, /本会话完整日志/)
  assert.match(stats.text, /请求 1 次 · 未命中输入 5 · 缓存读 7 · 缓存写 1 · 输出 3 · 合计 16 tokens/)
})

test('state migration keeps a runtime default; a changed Config default wins on reload', async () => {
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-'))
  fs.writeFileSync(path.join(dir1, 'state.json'), JSON.stringify({ version: 1, defaultMode: 'off', sessions: {} }))
  const h1 = makeHarness({ dir: dir1, config: { defaultMode: 'on' } })
  const st1 = await h1.commands.get('align').handler({ agent: h1.agent, rawInput: 'status' })
  assert.match(st1.text, /对齐模式：关（全局默认）/)

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-'))
  fs.writeFileSync(path.join(dir2, 'state.json'), JSON.stringify({ version: 2, defaultMode: 'on', configDefaultMode: 'on', sessions: {} }))
  const h2 = makeHarness({ dir: dir2, config: { defaultMode: 'off' } })
  const st2 = await h2.commands.get('align').handler({ agent: h2.agent, rawInput: 'status' })
  assert.match(st2.text, /对齐模式：关（全局默认）/)

  // Legacy lean-change session template and card migrate to the lean workflow.
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-'))
  fs.writeFileSync(path.join(dir3, 'state.json'), JSON.stringify({
    version: 2,
    defaultMode: 'on',
    configDefaultMode: 'on',
    sessions: {
      old: {
        template: 'lean-change',
        card: {
          goal: 'g', deliverables: 'd', boundaries: 'b', acceptance: 'a',
          template: 'lean-change', templateSummary: 's', templateLine: 'l',
        },
      },
    },
  }))
  const h3 = makeHarness({ dir: dir3 })
  const saved3 = JSON.parse(fs.readFileSync(path.join(dir3, 'state.json'), 'utf8')).sessions.old
  assert.equal(saved3.workflow, 'lean')
  assert.equal(saved3.template, undefined)
  assert.equal(saved3.card.workflow, 'lean')
  assert.equal(saved3.card.template, undefined)
  assert.equal(saved3.card.workflowLabel, '轻量修改（最后补文档）')
  assert.match(h3.section.text({ session: { id: 'old' } }), /\*\*工作方式\*\*：轻量修改（最后补文档）/)
})

test('GET /dsh-align-gate/state returns a minimal switch snapshot and rejects bad requests', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.direct] }] }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  assert.equal(h.routes.length, 7)
  const route = h.routes.find((entry) => entry.path === STATE_ROUTE)
  assert.ok(route)
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, STATE_ROUTE)
  const call = async (method, url) => {
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, headers) { this.code = code; this.headers = headers || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    await route.handler({ method, url }, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  let r = await call('GET', STATE_ROUTE + '?sessionId=s1')
  assert.equal(r.code, 200)
  assert.equal(r.headers['cache-control'], 'no-store')
  assert.equal(r.json.ok, true)
  assert.equal(r.json.mode, 'on')
  assert.equal(r.json.materialsMode, 'off')
  assert.equal(r.json.gateOpen, false)
  assert.equal(r.json.restated, false)
  assert.equal(r.json.pending, null)
  assert.equal(r.json.phase, 'waiting')
  assert.equal(r.json.template, null)
  assert.equal(r.json.workflow, 'standard')
  assert.deepEqual(r.json.workflows.map((wf) => wf.id), ['standard', 'lean', 'consolidate', 'single', 'review'])
  assert.deepEqual(r.json.templates.map((tpl) => tpl.id), templateIds())
  assert.equal(r.json.templates.find((tpl) => tpl.id === 'mips-design').group, 'Logisim 数字电路')
  assert.equal(r.json.templates.find((tpl) => tpl.id === 'experiment-both').group, '实验')
  assert.equal(r.json.templates.find((tpl) => tpl.id === 'software').group, null)

  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'materials on' })
  await cmd.handler({ agent: h.agent, rawInput: 'template mips-design' })
  const restate = h.tools.get(TOOL_RESTATE)
  assert.equal((await restate.execute({ ...restateArgs, template: 'none' }, h.exec())).status, 'direct_start')
  r = await call('GET', STATE_ROUTE + '?sessionId=s1')
  assert.equal(r.json.mode, 'on')
  assert.equal(r.json.materialsMode, 'on')
  assert.equal(r.json.gateOpen, true)
  assert.equal(r.json.restated, true)
  assert.equal(r.json.phase, 'open')
  assert.equal(r.json.template, 'mips-design')
  assert.equal(Object.hasOwn(r.json, 'card'), false)

  assert.equal((await call('POST', STATE_ROUTE + '?sessionId=s1')).code, 405)
  assert.equal((await call('GET', STATE_ROUTE)).code, 400)
  assert.equal((await call('GET', STATE_ROUTE + '?sessionId=' + 'x'.repeat(201))).code, 400)
})

test('client bundle registers the composer status/switch slot', () => {
  let registration
  const fakeWindow = {
    __ModuleLoader__: {
      load(def) { registration = def },
    },
  }
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(source, /\/dsh-align-gate\/toggle/)
  assert.match(source, /\/dsh-align-gate\/template/)
  assert.match(source, /\/dsh-align-gate\/workflow/)
  assert.match(source, /\/dsh-align-gate\/presets\/save/)
  assert.match(source, /\/dsh-align-gate\/presets\/delete/)
  assert.match(source, /\/dsh-align-gate\/presets\/visibility/)
  assert.match(source, /管理预设/)
  assert.match(source, /dag-picker/)
  assert.match(source, /dag-submenu/)
  assert.match(source, /state\.templateGroupOrder/)
  assert.match(source, /state\.templateItemOrder/)
  assert.equal(source.includes('splitTemplateLabel'), false)
  assert.match(source, /visible !== false/)
  assert.match(source, /dag-builtin-item/)
  assert.match(source, /dag-builtin-group-toggle/)
  assert.match(source, /dag-manage-check/)
  assert.match(source, /indeterminate/)
  assert.match(source, /createPortal/)
  assert.match(source, /createPortal\(menuNode, document\.body\)/)
  assert.equal(/setDraft|inputActions|runCommand/.test(source), false)
  assert.ok(source.includes('.dag-menu{position:fixed;z-index:2147483000'))
  assert.ok(source.includes("background-color:var(--dsw-alias-bg-overlay,Canvas)"))
  assert.ok(source.includes('--dsw-alias-state-warn-primary'))
  // Primary button must follow DSH's theme-aware button pair (light/dark inverted fill + matching foreground).
  assert.ok(source.includes('background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#3b82f6))'))
  assert.ok(source.includes('color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-label-primary-inverted,#fff))'))
  assert.ok(source.includes('accent-color:var(--dsw-alias-button-info-fill,#3b82f6)'))
  assert.equal(source.includes('--dsw-alias-label-on-brand'), false)
  new Function('window', source)(fakeWindow)
  assert.ok(registration)
  assert.equal(registration.id, 'dsh-align-gate')
  const fakeReact = {
    createElement() {},
    useState() {},
    useEffect() {},
    useRef() {},
    useCallback() {},
  }
  const mod = registration.factory((name) => {
    if (name === 'react') return { default: fakeReact }
    if (name === 'react-dom') return { createPortal(node) { return node } }
    throw new Error('unexpected client dependency: ' + name)
  })
  assert.deepEqual(mod.inject, ['slots'])
  assert.equal(typeof mod.apply, 'function')
  const slots = []
  const ctx = {
    effect(fn) { return fn() },
    slots: {
      inject(name, generator) { return generator().next().value },
      register(def, render) {
        slots.push({ def, render })
        return () => {}
      },
    },
  }
  mod.apply(ctx)
  assert.equal(slots.length, 1)
  assert.equal(slots[0].def.name, 'conversation.input.right')
  assert.equal(slots[0].def.id, 'dsh-align-gate-switch')
  assert.equal(typeof slots[0].render, 'function')
  assert.equal(slots[0].render({ sessionId: 's1' }) === undefined, true)
})

test('client interaction helpers: menu filtering, hidden current, group half-state and visibility toggles', () => {
  let registration
  const fakeWindow = {
    __ModuleLoader__: {
      load(def) { registration = def },
    },
  }
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  new Function('window', source)(fakeWindow)
  const fakeReact = {
    createElement() {},
    useState() {},
    useEffect() {},
    useRef() {},
    useCallback() {},
  }
  const mod = registration.factory((name) => {
    if (name === 'react') return { default: fakeReact }
    if (name === 'react-dom') return { createPortal(node) { return node } }
    throw new Error('unexpected client dependency: ' + name)
  })
  const api = mod.__test
  assert.ok(api)

  const templates = [
    { id: 'a1', label: '组A · A1', leaf: 'A1', group: '组A', summary: 'a1', visible: true },
    { id: 'a2', label: '组A · A2', leaf: 'A2', group: '组A', summary: 'a2', visible: false },
    { id: 'b1', label: '组B · B1', leaf: 'B1', group: '组B', summary: 'b1', visible: true },
    { id: 'c', label: 'C', leaf: 'C', group: null, summary: 'c', visible: true },
    { id: 'hidden-current', label: '组C · HC', leaf: 'HC', group: '组C', summary: 'hc', visible: false },
  ]
  const state = {
    mode: 'on', template: 'hidden-current',
    templateGroupOrder: ['组B', '组A'],
    templateItemOrder: { '组A': ['A2', 'A1'] },
  }
  const rows = api.buildDirectionRows(templates, state)
  const groupRows = rows.filter((row) => row.kind === 'group')
  assert.deepEqual(groupRows.map((row) => row.label), ['组B', '组A'])
  assert.deepEqual(groupRows.find((row) => row.label === '组A').items.map((item) => item.id), ['a1'])
  assert.equal(groupRows.find((row) => row.label === '组A').items[0].label, 'A1')
  const hiddenCurrent = rows.find((row) => row.kind === 'item' && row.id === 'hidden-current')
  assert.ok(hiddenCurrent)
  assert.equal(hiddenCurrent.label, 'HC')
  const emptyRows = api.buildDirectionRows(templates.map((tpl) => ({ ...tpl, visible: false })), { mode: 'on', template: null })
  assert.equal(emptyRows.some((row) => row.kind === 'group'), false)
  assert.deepEqual(emptyRows.filter((row) => row.kind === 'item').map((row) => row.id), ['none', 'auto'])

  const workflowOptions = api.buildWorkflowOptions([
    { id: 'standard', visible: false, label: '默认' },
    { id: 'lean', visible: true, label: '轻量' },
  ], { workflow: 'standard' })
  assert.deepEqual(workflowOptions.map((wf) => wf.id), ['lean', 'standard'])
  assert.equal(workflowOptions[1].label, '默认')

  const groups = api.buildPresetGroups('template', [
    { id: 'ga1', group: '组A', visible: true },
    { id: 'ga2', group: '组A', visible: false },
    { id: 'gb1', group: '组B', visible: false },
    { id: 'gb2', group: '组B', visible: false },
  ])
  const groupA = groups.find((group) => group.group === '组A')
  const groupB = groups.find((group) => group.group === '组B')
  assert.equal(groupA.allVisible, false)
  assert.equal(groupA.someVisible, true)
  assert.equal(groupA.indeterminate, true)
  assert.equal(groupB.allVisible, false)
  assert.equal(groupB.someVisible, false)
  assert.equal(groupB.indeterminate, false)

  const items = [
    { id: 'b1', visible: true },
    { id: 'b2', visible: false },
    { id: 'c1', visible: true },
    { id: 'c2', visible: false },
  ]
  assert.deepEqual(api.nextVisibleIds(items, [items[0]], false), ['c1'])
  assert.deepEqual(api.nextVisibleIds(items, [items[1], items[3]], true), ['b1', 'c1', 'b2', 'c2'])
})

test('POST /dsh-align-gate/toggle switches modes without touching drafts and rejects unsafe requests', async () => {
  const h = makeHarness()
  const route = h.routes.find((entry) => entry.path === TOGGLE_ROUTE)
  assert.ok(route)
  const call = async ({ method = 'POST', headers = {}, body } = {}) => {
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, responseHeaders) { this.code = code; this.headers = responseHeaders || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method,
      url: TOGGLE_ROUTE,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1', ...headers },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  const readSession = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1

  // Alignment: on -> off. The route must not call input actions or clear any draft.
  let r = await call({ body: { sessionId: 's1', target: 'align' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.state.mode, 'off')
  assert.equal(readSession().mode, 'off')
  assert.equal(h.guard('write'), undefined)

  // Invalid requests leave the persisted state unchanged.
  const before = readSession()
  r = await call({ body: { sessionId: 's1', target: 'bogus' } })
  assert.equal(r.code, 400)
  r = await call({ headers: { 'x-dsh-align-gate': '' }, body: { sessionId: 's1', target: 'align' } })
  assert.equal(r.code, 403)
  r = await call({ headers: { 'content-type': 'text/plain' }, body: { sessionId: 's1', target: 'align' } })
  assert.equal(r.code, 415)
  r = await call({ method: 'GET' })
  assert.equal(r.code, 405)
  r = await call({ body: { sessionId: 'missing', target: 'align' } })
  assert.equal(r.code, 404)
  r = await call({ body: { sessionId: 's1', target: 'align', pad: 'x'.repeat(9000) } })
  assert.equal(r.code, 413)
  assert.deepEqual(readSession().mode, before.mode)

  // Alignment on again -> locked; material toggle on/off works and persists.
  r = await call({ body: { sessionId: 's1', target: 'align' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.mode, 'on')
  assert.match(h.guard('write'), /尚未放行/)
  r = await call({ body: { sessionId: 's1', target: 'materials' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.materialsMode, 'on')
  r = await call({ body: { sessionId: 's1', target: 'materials' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.materialsMode, 'off')
  assert.equal(readSession().materialsMode, 'off')
})

test('POST /dsh-align-gate/template selects or clears the session default and rejects invalid input', async () => {
  const h = makeHarness()
  const route = h.routes.find((entry) => entry.path === TEMPLATE_ROUTE)
  assert.ok(route)
  const call = async ({ method = 'POST', headers = {}, body } = {}) => {
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, responseHeaders) { this.code = code; this.headers = responseHeaders || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method,
      url: TEMPLATE_ROUTE,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1', ...headers },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  const readSession = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1

  let r = await call({ body: { sessionId: 's1', template: 'lab-report' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.template, 'lab-report')
  assert.deepEqual(r.json.state.templates.map((tpl) => tpl.id), templateIds())
  assert.equal(readSession().template, 'lab-report')

  // The next restatement without an explicit template uses the selected default.
  h.setAnswer((req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [] }
  })
  const restate = h.tools.get(TOOL_RESTATE)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  assert.match(h.asks.at(-1).questions[0].detail, /实验报告/)
  assert.equal(readSession().card.template, 'lab-report')

  const before = readSession()
  r = await call({ body: { sessionId: 's1', template: 'not-a-template' } })
  assert.equal(r.code, 400)
  r = await call({ headers: { 'x-dsh-align-gate': '' }, body: { sessionId: 's1', template: 'none' } })
  assert.equal(r.code, 403)
  r = await call({ headers: { 'content-type': 'text/plain' }, body: { sessionId: 's1', template: 'none' } })
  assert.equal(r.code, 415)
  r = await call({ method: 'GET' })
  assert.equal(r.code, 405)
  r = await call({ body: { sessionId: 'missing', template: 'none' } })
  assert.equal(r.code, 404)
  r = await call({ body: { sessionId: 's1', template: 'none', pad: 'x'.repeat(9000) } })
  assert.equal(r.code, 413)
  assert.equal(readSession().template, before.template)

  r = await call({ body: { sessionId: 's1', template: 'none' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.template, null)
  assert.equal(readSession().template, undefined)

  r = await call({ body: { sessionId: 's1', template: 'auto' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.template, 'auto')
  assert.equal(readSession().template, 'auto')
})

test('lean workflow makes docs-last explicit; legacy lean-change alias migrates to it', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  const cmd = h.commands.get('align')
  const set = await cmd.handler({ agent: h.agent, rawInput: 'template lean-change' })
  assert.equal(set.kind, 'success')
  assert.match(set.text, /旧模板名/)
  assert.match(set.text, /轻量修改（最后补文档）/)
  let saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(saved.sessions.s1.workflow, 'lean')
  assert.equal(saved.sessions.s1.template, undefined)
  const restate = h.tools.get(TOOL_RESTATE)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  const detail = h.asks.at(-1).questions[0].detail
  assert.match(detail, /文档/)
  assert.match(detail, /最后一次性/)
  saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(saved.sessions.s1.card.workflow, 'lean')
  assert.equal(saved.sessions.s1.card.template, undefined)
  const standard = await cmd.handler({ agent: h.agent, rawInput: 'standard' })
  assert.match(standard.text, /最后一次性局部更新/)
  const wf = await cmd.handler({ agent: h.agent, rawInput: 'workflow consolidate' })
  assert.equal(wf.kind, 'success')
  assert.match(wf.text, /最终汇编/)
  saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(saved.sessions.s1.workflow, 'consolidate')
})

test('auto template asks the model to suggest one explicitly; file-template materials are optional on every preset', async () => {
  const answer = (req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [] }
  }
  const h = makeHarness({ answer })
  const cmd = h.commands.get('align')
  const set = await cmd.handler({ agent: h.agent, rawInput: 'template auto' })
  assert.equal(set.kind, 'success')
  assert.match(set.text, /由模型建议/)
  assert.match(h.section.text({ session: h.session }), /由模型建议/)
  const restate = h.tools.get(TOOL_RESTATE)
  const missing = await restate.execute(restateArgs, h.exec())
  assert.equal(missing.status, 'bad_arguments')
  assert.match(missing.message, /显式选择/)
  const chosen = await restate.execute({ ...restateArgs, template: 'mips-design' }, h.exec())
  assert.equal(chosen.status, 'started')
  const detail = h.asks.at(-1).questions[0].detail
  assert.match(detail, /模板说明/)
  assert.match(detail, /MIPS CPU/)
  for (const id of templateIds()) {
    const tpl = getTemplate(id)
    assert.ok(tpl, `template ${id} exists`)
    const fileTemplate = tpl.defaultMaterials.find((item) => item.id === 'file-template')
    assert.ok(fileTemplate, `${id} has an optional file-template material`)
    assert.equal(fileTemplate.status, 'optional')
  }
})

test('fixed templates apply as a working style while alignment is off; auto waits for alignment', async () => {
  const h = makeHarness()
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  assert.equal(h.section.text({ session: h.session }), '')
  await cmd.handler({ agent: h.agent, rawInput: 'template lean-change' })
  const offText = h.section.text({ session: h.session })
  assert.match(offText, /工作方式（对齐已关闭）/)
  assert.match(offText, /轻量修改（最后补文档）/)
  assert.match(offText, /先改并验证，说明最后统一更新/)
  assert.match(offText, /最后一次性局部更新/)
  assert.match(offText, /不会弹复述卡、问题卡或材料检查/)
  // Alignment tools stay hidden and the tool guard is off while alignment is off.
  assert.equal(h.guard('write'), undefined)
  assert.equal(h.restrictState.filters.at(-1).deny.includes(TOOL_RESTATE), true)

  await cmd.handler({ agent: h.agent, rawInput: 'area mips-design' })
  const areaText = h.section.text({ session: h.session })
  assert.match(areaText, /Logisim 数字电路 · MIPS CPU/)
  assert.match(areaText, /工作方式：轻量修改（最后补文档）/)
  await cmd.handler({ agent: h.agent, rawInput: 'workflow standard' })
  await cmd.handler({ agent: h.agent, rawInput: 'template auto' })
  assert.equal(h.section.text({ session: h.session }), '')
  await cmd.handler({ agent: h.agent, rawInput: 'on' })
  assert.match(h.section.text({ session: h.session }), /由模型建议/)
})

test('POST /dsh-align-gate/workflow sets an independent workflow; review-only is a hard read-only guard', async () => {
  const h = makeHarness()
  const route = h.routes.find((entry) => entry.path === WORKFLOW_ROUTE)
  assert.ok(route)
  const call = async ({ method = 'POST', headers = {}, body } = {}) => {
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, responseHeaders) { this.code = code; this.headers = responseHeaders || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method,
      url: WORKFLOW_ROUTE,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1', ...headers },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  const readSession = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1

  let r = await call({ body: { sessionId: 's1', workflow: 'consolidate' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflow, 'consolidate')
  assert.equal(readSession().workflow, 'consolidate')

  r = await call({ body: { sessionId: 's1', workflow: 'not-a-workflow' } })
  assert.equal(r.code, 400)
  assert.equal(readSession().workflow, 'consolidate')

  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  r = await call({ body: { sessionId: 's1', workflow: 'review' } })
  assert.equal(r.code, 200)
  assert.match(h.guard('write'), /只评审/)
  assert.match(h.guard('pwsh'), /只评审/)
  assert.equal(h.guard('read'), undefined)
  await cmd.handler({ agent: h.agent, rawInput: 'on' })
  assert.match(h.guard('write'), /只评审/, 'review-only must stay blocked after alignment release too')
  await cmd.handler({ agent: h.agent, rawInput: 'workflow standard' })
  assert.match(h.guard('write'), /尚未放行/)
  assert.match(h.section.text({ session: h.session }), /由模型建议|待对齐|对齐模式/)
})

test('taxonomy exposes Logisim subtypes and the experiment design/report/both stages', () => {
  for (const id of ['lab-report', 'experiment-design', 'experiment-both', 'mips-design', 'logisim-timer', 'logisim-memory', 'logisim-general', 'software', 'drawing']) {
    const tpl = getTemplate(id)
    assert.ok(tpl, `${id} exists as an area`)
    assert.ok(tpl.label && tpl.summary && tpl.cardLine)
    assert.ok(Array.isArray(tpl.defaultMaterials))
  }
  assert.equal(getTemplate('lean-change'), undefined, 'lean-change is now a workflow, not an area')
  assert.deepEqual(
    ['mips-design', 'logisim-timer', 'logisim-memory', 'logisim-general'].map((id) => getTemplate(id).group),
    ['Logisim 数字电路', 'Logisim 数字电路', 'Logisim 数字电路', 'Logisim 数字电路'],
  )
  assert.deepEqual(
    ['experiment-design', 'lab-report', 'experiment-both'].map((id) => getTemplate(id).group),
    ['实验', '实验', '实验'],
  )
})

test('review-only uses an immutable read-only allowlist and is not bypassed by preAlignTools or subagent exemption', async () => {
  const h = makeHarness({ config: { preAlignTools: ['read', 'write', 'pwsh', 'subagent'] } })
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'workflow review' })
  assert.match(h.guard('write'), /只评审/)
  assert.match(h.guard('pwsh'), /只评审/)
  assert.match(h.guard('subagent'), /只评审/)
  assert.equal(h.guard('read'), undefined)
  assert.equal(h.guard(TOOL_RESTATE), undefined)
  const subAgent = { id: 's1', session: { id: 's1', header: { origin: 'subagent' } }, ctx: h.agent.ctx }
  assert.match(h.guards[0]({ agent: subAgent, name: 'write' }), /只评审/)
})

test('workflow changes apply immediately to the open prompt/status; stats counts off-state and workflow text', async () => {
  const h = makeHarness({
    answer: () => ({ answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.direct] }] }),
  })
  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'workflow lean' })
  const restate = h.tools.get(TOOL_RESTATE)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'direct_start')
  assert.match(h.section.text({ session: h.session }), /轻量修改/)

  await cmd.handler({ agent: h.agent, rawInput: 'workflow consolidate' })
  let text = h.section.text({ session: h.session })
  assert.match(text, /当前工作方式/)
  assert.match(text, /最终汇编/)
  assert.match(text, /较早的工作方式/)

  await cmd.handler({ agent: h.agent, rawInput: 'workflow standard' })
  text = h.section.text({ session: h.session })
  assert.match(text, /当前工作方式/)
  assert.match(text, /默认（不启用工作方式）/)

  await cmd.handler({ agent: h.agent, rawInput: 'off' })
  await cmd.handler({ agent: h.agent, rawInput: 'area software' })
  await cmd.handler({ agent: h.agent, rawInput: 'workflow review' })
  const status = await cmd.handler({ agent: h.agent, rawInput: 'status' })
  assert.match(status.text, /只评审（只读拦截/)
  const stats = await cmd.handler({ agent: h.agent, rawInput: 'stats' })
  assert.doesNotMatch(stats.text, /关闭 ≈ 0 token/)
  assert.match(stats.text, /含方向\/工作方式说明/)
})

test('maxRevisions reaches the convergence hint and is documented in the protocol', async () => {
  const h = makeHarness({
    config: { maxRevisions: 1 },
    answer: () => ({ answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.revise], custom: '再改一下' }] }),
  })
  const restate = h.tools.get(TOOL_RESTATE)
  const r = await restate.execute(restateArgs, h.exec())
  assert.equal(r.status, 'needs_revision')
  assert.match(r.message, /达到提示上限 1/)
  assert.ok(buildProtocol(resolveConfig({ maxRevisions: 3 })).includes('3 次'))
})

test('POST body reading handles a multi-byte UTF-8 character split across stream chunks', async () => {
  const h = makeHarness({ sessionId: '会话一' })
  const route = h.routes.find((entry) => entry.path === TEMPLATE_ROUTE)
  assert.ok(route)
  const buf = Buffer.from(JSON.stringify({ sessionId: '会话一', template: 'lab-report' }), 'utf8')
  const at = buf.indexOf(Buffer.from('会', 'utf8')) + 1
  const res = {
    code: 0,
    headers: {},
    body: '',
    writeHead(code, responseHeaders) { this.code = code; this.headers = responseHeaders || {} },
    end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
  }
  const req = {
    method: 'POST',
    url: TEMPLATE_ROUTE,
    headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1', 'content-length': String(buf.length) },
    async *[Symbol.asyncIterator]() {
      yield buf.subarray(0, at)
      yield buf.subarray(at)
    },
  }
  await route.handler(req, res)
  assert.equal(res.code, 200)
  assert.equal(JSON.parse(res.body).state.template, 'lab-report')
})

test('session ids such as __proto__ are stored as own keys without prototype pollution', async () => {
  const h = makeHarness({ sessionId: '__proto__' })
  const r = await h.commands.get('align').handler({ agent: h.agent, rawInput: 'area software' })
  assert.equal(r.kind, 'success')
  const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  assert.equal(Object.prototype.hasOwnProperty.call(saved.sessions, '__proto__'), true)
  assert.equal(saved.sessions['__proto__'].template, 'software')
  assert.equal(Object.prototype.template, undefined)
})

test('custom preset CRUD: create/edit/delete areas and workflows, built-ins protected, persistence and reference cleanup', async () => {
  const h = makeHarness()
  const call = async (routePath, body) => {
    const route = h.routes.find((entry) => entry.path === routePath)
    assert.ok(route, `route ${routePath} registered`)
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, headers) { this.code = code; this.headers = headers || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method: 'POST',
      url: routePath,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1' },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  const readStateFile = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8'))
  const readPresetsFile = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'presets.json'), 'utf8'))

  let r = await call(PRESET_SAVE_ROUTE, {
    sessionId: 's1',
    kind: 'template',
    preset: {
      id: 'my-lab',
      label: '我的实验流程',
      summary: '自定义流程说明',
      cardLine: '核对步骤与数据',
      group: '我的流程',
      defaultMaterials: [
        { label: '课程规范', reason: '评分依据', status: 'missing' },
        { label: '格式样例', status: 'optional' },
      ],
    },
  })
  assert.equal(r.code, 200)
  const created = r.json.state.templates.find((tpl) => tpl.id === 'my-lab')
  assert.ok(created)
  assert.equal(created.custom, true)
  assert.equal(created.group, '我的流程')
  assert.equal(created.cardLine, '核对步骤与数据')
  assert.equal(created.defaultMaterials.length, 2)
  assert.equal(getTemplate('my-lab').custom, true)
  assert.equal(readPresetsFile().templates.length, 1)

  const cmd = h.commands.get('align')
  let rr = await cmd.handler({ agent: h.agent, rawInput: 'area my-lab' })
  assert.equal(rr.kind, 'success')
  assert.match(h.section.text({ session: h.session }), /我的实验流程/)
  const list = await cmd.handler({ agent: h.agent, rawInput: 'area' })
  assert.match(list.text, /my-lab.*自定义/)
  h.setAnswer((req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [] }
  })
  const restate = h.tools.get(TOOL_RESTATE)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  assert.match(h.asks.at(-1).questions[0].detail, /我的实验流程/)

  r = await call(PRESET_SAVE_ROUTE, {
    sessionId: 's1',
    kind: 'template',
    preset: {
      id: 'my-lab', label: '我的实验流程 v2', summary: '更新后的说明',
      cardLine: '新的检查点', group: '我的流程',
      defaultMaterials: [{ label: '新规范', status: 'have' }],
    },
  })
  assert.equal(r.code, 200)
  assert.equal(getTemplate('my-lab').label, '我的实验流程 v2')
  assert.equal(getTemplate('my-lab').defaultMaterials[0].status, 'have')
  assert.equal(readPresetsFile().templates.length, 1, 'edit replaces instead of duplicating')

  r = await call(PRESET_SAVE_ROUTE, {
    sessionId: 's1',
    kind: 'workflow',
    preset: { id: 'audit-only', label: '审计只读', summary: '只读审计', line: '只读检查并输出报告', reviewOnly: true },
  })
  assert.equal(r.code, 200)
  assert.equal(getWorkflow('audit-only').reviewOnly, true)
  rr = await cmd.handler({ agent: h.agent, rawInput: 'workflow audit-only' })
  assert.equal(rr.kind, 'success')
  assert.match(h.guard('write'), /只评审/)

  // Invalid ids, built-in ids and reserved ids are rejected without changes.
  for (const preset of [
    { id: 'lab-report', label: 'x', summary: 'y', cardLine: 'z' },
    { id: 'auto', label: 'x', summary: 'y', cardLine: 'z' },
    { id: 'Bad ID', label: 'x', summary: 'y', cardLine: 'z' },
    { id: 'ok-id', label: '', summary: 'y', cardLine: 'z' },
  ]) {
    r = await call(PRESET_SAVE_ROUTE, { sessionId: 's1', kind: 'template', preset })
    assert.equal(r.code, 400)
    assert.equal(r.json.reason, 'invalid-preset')
  }
  r = await call(PRESET_DELETE_ROUTE, { sessionId: 's1', kind: 'template', id: 'mips-design' })
  assert.equal(r.code, 400)
  assert.equal(r.json.reason, 'builtin-readonly')
  assert.ok(getTemplate('mips-design'))
  assert.equal(readPresetsFile().templates.length, 1)
  assert.equal(readPresetsFile().workflows.length, 1)

  // Persistence across a plugin reload (new apply on the same storage dir).
  const h2 = makeHarness({ dir: h.dir })
  assert.equal(getTemplate('my-lab').label, '我的实验流程 v2')
  assert.equal(getWorkflow('audit-only').reviewOnly, true)
  assert.equal(h2.routes.length, 7)

  // Delete custom template: removed from registry/state and session default reference cleared.
  r = await call(PRESET_DELETE_ROUTE, { sessionId: 's1', kind: 'template', id: 'my-lab' })
  assert.equal(r.code, 200)
  assert.equal(getTemplate('my-lab'), undefined)
  assert.equal(r.json.state.templates.some((tpl) => tpl.id === 'my-lab'), false)
  assert.equal(readStateFile().sessions.s1.template, undefined)
  assert.equal(readPresetsFile().templates.length, 0)

  // Delete custom workflow: removed and session default reference cleared.
  r = await call(PRESET_DELETE_ROUTE, { sessionId: 's1', kind: 'workflow', id: 'audit-only' })
  assert.equal(r.code, 200)
  assert.equal(getWorkflow('audit-only'), undefined)
  assert.equal(readStateFile().sessions.s1.workflow, undefined)
  assert.equal(readPresetsFile().workflows.length, 0)
  r = await call(PRESET_DELETE_ROUTE, { sessionId: 's1', kind: 'workflow', id: 'audit-only' })
  assert.equal(r.code, 404)
})

test('preset visibility hides entries from menus/prompts, rejects new hidden selections, and keeps existing selections', async () => {
  const h = makeHarness()
  const callPost = async (routePath, body) => {
    const route = h.routes.find((entry) => entry.path === routePath)
    assert.ok(route, `route ${routePath} registered`)
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, headers) { this.code = code; this.headers = headers || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method: 'POST',
      url: routePath,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1' },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  const getStateFor = async (harness) => {
    const route = harness.routes.find((entry) => entry.path === STATE_ROUTE)
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, headers) { this.code = code; this.headers = headers || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    await route.handler({ method: 'GET', url: STATE_ROUTE + '?sessionId=s1' }, res)
    return JSON.parse(res.body)
  }
  const readPresetsFile = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'presets.json'), 'utf8'))
  const byId = (state, id) => state.templates.find((tpl) => tpl.id === id)

  let state = await getStateFor(h)
  assert.deepEqual(state.templates.map((tpl) => tpl.id), templateIds())
  assert.equal(byId(state, 'lab-report').visible, true)
  assert.equal(byId(state, 'paper-writing').visible, true)
  assert.equal(byId(state, 'research-proposal').visible, false)
  assert.equal(byId(state, 'thesis-defense').visible, false)
  assert.equal(byId(state, 'paper-writing').leaf, '论文/文献综述')
  assert.equal(state.templateGroupOrder[0], 'Logisim 数字电路')
  assert.deepEqual(state.templateItemOrder['实验'], ['实验设计', '实验报告', '设计+报告'])
  for (const id of templateIds()) {
    const tpl = getTemplate(id)
    if (!tpl || tpl.custom === true) continue
    assert.equal(tpl.label, tpl.group ? `${tpl.group} · ${tpl.leaf}` : tpl.leaf, `${id} label matches group + leaf`)
  }
  assert.equal(state.templates.filter((tpl) => tpl.visible).length, 16)
  assert.equal(state.templates.filter((tpl) => !tpl.visible).length, 12)
  assert.equal(state.workflows.every((wf) => wf.visible === true), true)

  // Default prompt lists only the visible built-ins; hidden presets are omitted.
  assert.match(h.section.text({ session: h.session }), /paper-writing/)
  assert.doesNotMatch(h.section.text({ session: h.session }), /research-proposal/)

  const visibleIds = state.templates.filter((tpl) => tpl.visible).map((tpl) => tpl.id)
  let r = await callPost(PRESET_VISIBILITY_ROUTE, {
    sessionId: 's1', kind: 'template', visible: [...visibleIds, 'research-proposal'],
  })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'research-proposal').visible, true)
  const presetsFile = readPresetsFile()
  assert.equal(presetsFile.version, 3)
  assert.ok(presetsFile.visibleBuiltins.templates.includes('research-proposal'))
  assert.match(h.section.text({ session: h.session }), /research-proposal/, 'newly enabled preset appears without reload')

  // Hide a default-visible preset: it disappears from the visible prompt list.
  const withoutPaper = r.json.state.templates.filter((tpl) => tpl.visible).map((tpl) => tpl.id).filter((id) => id !== 'paper-writing')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', visible: withoutPaper })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'paper-writing').visible, false)
  assert.doesNotMatch(h.section.text({ session: h.session }), /paper-writing/)

  // Hidden built-ins cannot be newly selected via command or API.
  const cmd = h.commands.get('align')
  const selected = await cmd.handler({ agent: h.agent, rawInput: 'area paper-writing' })
  assert.equal(selected.kind, 'error')
  assert.match(selected.text, /当前已隐藏/)
  r = await callPost(TEMPLATE_ROUTE, { sessionId: 's1', template: 'paper-writing' })
  assert.equal(r.code, 400)
  assert.equal(r.json.reason, 'hidden-template')
  const restate = h.tools.get(TOOL_RESTATE)
  const hiddenRestate = await restate.execute({ ...restateArgs, template: 'paper-writing' }, h.exec())
  assert.equal(hiddenRestate.status, 'bad_arguments')
  assert.match(hiddenRestate.message, /当前已隐藏/)

  // Persisted across plugin reload (new apply on the same storage dir).
  const h2 = makeHarness({ dir: h.dir })
  const reloaded = await getStateFor(h2)
  assert.equal(byId(reloaded, 'paper-writing').visible, false)
  assert.equal(byId(reloaded, 'research-proposal').visible, true)

  // Invalid visibility input is rejected without changing saved state.
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', visible: ['not-a-preset'] })
  assert.equal(r.code, 400)
  assert.equal(r.json.reason, 'invalid-visibility')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'workflow', visible: ['standard'] })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.find((wf) => wf.id === 'lean').visible, false)

  // Reset restores both kinds to their defaults.
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', reset: true })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'paper-writing').visible, true)
  assert.equal(byId(r.json.state, 'research-proposal').visible, false)
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'workflow', reset: true })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.every((wf) => wf.visible === true), true)

  // Custom presets can be hidden too; an already-selected hidden custom id stays valid.
  r = await callPost(PRESET_SAVE_ROUTE, {
    sessionId: 's1', kind: 'template',
    preset: {
      id: 'my-area', label: '我的方向', summary: '自定义方向说明', cardLine: '核对自定义检查点',
      defaultMaterials: [{ label: '自定义规范', status: 'missing' }],
    },
  })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'my-area').visible, true)
  const presetArea = await cmd.handler({ agent: h.agent, rawInput: 'area my-area' })
  assert.equal(presetArea.kind, 'success')
  const visibleTemplatesWithoutCustom = r.json.state.templates
    .filter((tpl) => tpl.visible).map((tpl) => tpl.id).filter((id) => id !== 'my-area')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', visible: visibleTemplatesWithoutCustom })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'my-area').visible, false)
  assert.ok(readPresetsFile().hiddenCustom.templates.includes('my-area'))
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1.template, 'my-area')
  const sameHiddenArea = await cmd.handler({ agent: h.agent, rawInput: 'area my-area' })
  assert.equal(sameHiddenArea.kind, 'success', 'current hidden custom selection remains usable')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', reset: true })
  assert.equal(r.code, 200)
  assert.equal(byId(r.json.state, 'my-area').visible, true)
  assert.deepEqual(readPresetsFile().hiddenCustom.templates, [])

  r = await callPost(PRESET_SAVE_ROUTE, {
    sessionId: 's1', kind: 'workflow',
    preset: { id: 'my-flow', label: '我的方式', summary: '自定义方式', line: '只做描述' },
  })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.find((wf) => wf.id === 'my-flow').visible, true)
  const presetWorkflow = await cmd.handler({ agent: h.agent, rawInput: 'workflow my-flow' })
  assert.equal(presetWorkflow.kind, 'success')
  const visibleWorkflowsWithoutCustom = r.json.state.workflows
    .filter((wf) => wf.visible).map((wf) => wf.id).filter((id) => id !== 'my-flow')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'workflow', visible: visibleWorkflowsWithoutCustom })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.find((wf) => wf.id === 'my-flow').visible, false)
  assert.ok(readPresetsFile().hiddenCustom.workflows.includes('my-flow'))
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1.workflow, 'my-flow')
  const sameHiddenFlow = await cmd.handler({ agent: h.agent, rawInput: 'workflow my-flow' })
  assert.equal(sameHiddenFlow.kind, 'success', 'current hidden workflow selection remains usable')
  r = await callPost(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'workflow', reset: true })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.find((wf) => wf.id === 'my-flow').visible, true)
})

test('empty visible preset lists produce explicit fallbacks in prompts and command lists', async () => {
  const h = makeHarness()
  const call = async (routePath, body) => {
    const route = h.routes.find((entry) => entry.path === routePath)
    assert.ok(route, `route ${routePath} registered`)
    const res = {
      code: 0,
      headers: {},
      body: '',
      writeHead(code, headers) { this.code = code; this.headers = headers || {} },
      end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
    }
    const req = {
      method: 'POST',
      url: routePath,
      headers: { 'content-type': 'application/json', 'x-dsh-align-gate': '1' },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(JSON.stringify(body))
      },
    }
    await route.handler(req, res)
    return { ...res, json: res.body ? JSON.parse(res.body) : null }
  }
  let r = await call(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'template', visible: [] })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.templates.every((tpl) => tpl.visible === false), true)
  assert.match(buildProtocol(resolveConfig({}), { templates: [] }), /当前没有可见方向/)
  assert.match(h.section.text({ session: h.session }), /当前没有可见方向/)

  const cmd = h.commands.get('align')
  await cmd.handler({ agent: h.agent, rawInput: 'area auto' })
  assert.match(h.section.text({ session: h.session }), /当前没有可见方向/)
  const areaList = await cmd.handler({ agent: h.agent, rawInput: 'area' })
  assert.equal(areaList.kind, 'success')
  assert.match(areaList.text, /当前没有可见方向/)
  assert.match(areaList.text, /个预设已隐藏/)
  const unknownArea = await cmd.handler({ agent: h.agent, rawInput: 'area not-visible' })
  assert.equal(unknownArea.kind, 'error')
  assert.match(unknownArea.text, /当前没有可见方向/)

  r = await call(PRESET_VISIBILITY_ROUTE, { sessionId: 's1', kind: 'workflow', visible: [] })
  assert.equal(r.code, 200)
  assert.equal(r.json.state.workflows.every((wf) => wf.visible === false), true)
  const workflowList = await cmd.handler({ agent: h.agent, rawInput: 'workflow' })
  assert.equal(workflowList.kind, 'success')
  assert.match(workflowList.text, /当前没有可见工作方式/)
  assert.match(workflowList.text, /个工作方式已隐藏/)
  const hiddenWorkflow = await cmd.handler({ agent: h.agent, rawInput: 'workflow lean' })
  assert.equal(hiddenWorkflow.kind, 'error')
  assert.match(hiddenWorkflow.text, /当前已隐藏/)
  const currentWorkflow = await cmd.handler({ agent: h.agent, rawInput: 'workflow standard' })
  assert.equal(currentWorkflow.kind, 'success', 'current hidden workflow remains selected')
})

test('scheduled deliveries auto-exempt alignment; real user message restores the gate; review stays read-only', async () => {
  const h = makeHarness()
  assert.match(h.guard('write'), /尚未放行/)
  assert.ok(h.section.text({ session: h.session }).startsWith('# 对齐模式'))

  // DSH schedule runtime sends user messages with source.kind === "schedule".
  h.emit('session/event', {
    event: { type: 'user/message', data: { source: { kind: 'schedule' }, content: [{ type: 'text', text: '定时任务：总结今天的进展' }] } },
  })
  assert.equal(h.guard('write'), undefined)
  assert.equal(h.section.text({ session: h.session }), '')
  assert.equal(h.restrictState.filters.at(-1).deny.includes(TOOL_RESTATE), true)
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1.scheduleExempt, true)

  const restate = h.tools.get(TOOL_RESTATE)
  const disabled = await restate.execute(restateArgs, h.exec())
  assert.equal(disabled.status, 'disabled')
  assert.match(disabled.message, /自动定时任务/)

  const cmd = h.commands.get('align')
  let status = await cmd.handler({ agent: h.agent, rawInput: 'status' })
  assert.match(status.text, /自动定时任务豁免/)

  const stateRoute = h.routes.find((entry) => entry.path === STATE_ROUTE)
  const res = {
    code: 0,
    headers: {},
    body: '',
    writeHead(code, headers) { this.code = code; this.headers = headers || {} },
    end(chunk) { this.body = chunk === undefined ? '' : String(chunk) },
  }
  await stateRoute.handler({ method: 'GET', url: STATE_ROUTE + '?sessionId=s1' }, res)
  assert.equal(JSON.parse(res.body).scheduleExempt, true)
  assert.equal(JSON.parse(res.body).phase, 'exempt')

  // review remains hard read-only even during a scheduled delivery.
  await cmd.handler({ agent: h.agent, rawInput: 'workflow review' })
  assert.match(h.guard('write'), /只评审/)
  await cmd.handler({ agent: h.agent, rawInput: 'workflow standard' })
  assert.equal(h.guard('write'), undefined)

  // A real user message ends schedule exemption and relocks the gate.
  h.emit('session/event', {
    event: { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我写一份新报告' }] } },
  })
  assert.match(h.guard('write'), /尚未放行/)
  assert.ok(h.section.text({ session: h.session }).startsWith('# 对齐模式'))
  assert.equal(h.restrictState.filters.at(-1).deny.includes(TOOL_RESTATE), false)
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'state.json'), 'utf8')).sessions.s1.scheduleExempt, undefined)

  // The config switch can disable the automatic exemption.
  const h2 = makeHarness({ config: { exemptSchedule: false } })
  h2.emit('session/event', {
    event: { type: 'user/message', data: { source: { kind: 'schedule' }, content: [{ type: 'text', text: 'timed' }] } },
  })
  assert.match(h2.guard('write'), /尚未放行/)
  assert.ok(h2.section.text({ session: h2.session }).startsWith('# 对齐模式'))
})

test('decision questions after auto-release are an explicit checkpoint; closed card keeps gate shut and align_start recovers', async () => {
  const h = makeHarness({
    answer: (req) => {
      const last = req.questions.at(-1)
      if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
      if (last.id === GATE_QUESTION_ID) return { answers: [{ id: GATE_QUESTION_ID, selected: [LABELS.start] }] }
      return { answers: [{ id: 'q1', selected: ['A'] }] }
    },
  })
  const restate = h.tools.get(TOOL_RESTATE)
  const questions = h.tools.get(TOOL_QUESTIONS)
  const start = h.tools.get(TOOL_START)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  assert.equal(h.guard('write'), undefined)

  // The model can still ask decision questions after auto release; asking holds the gate closed.
  h.setAnswer(() => {
    const error = new Error('card closed')
    error.code = 'ASK_CANCELLED'
    throw error
  })
  const closed = await questions.execute({
    questions: [{ id: 'q1', question: '选哪个？', options: [{ label: 'A' }, { label: 'B' }] }],
  }, h.exec())
  assert.equal(closed.status, 'cancelled')
  assert.match(h.guard('write'), /尚未放行/)

  // align_start remains available as a recovery/confirmation path when the gate is closed.
  h.setAnswer((req) => {
    const last = req.questions.at(-1)
    if (last.id === GATE_QUESTION_ID) return { answers: [{ id: GATE_QUESTION_ID, selected: [LABELS.start] }] }
    return { answers: [] }
  })
  const recovered = await start.execute({ summary: '按恢复后的确认继续' }, h.exec())
  assert.equal(recovered.status, 'started')
  assert.equal(h.guard('write'), undefined)
  assert.equal((await questions.execute({
    questions: [{ id: 'q1', question: '还要问吗？', options: [{ label: 'A' }, { label: 'B' }] }],
  }, h.exec())).status, 'already_open')

  // A second restatement auto-releases again; cancelling its decision card relocks.
  h.setAnswer((req) => {
    const last = req.questions.at(-1)
    if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
    return { answers: [{ id: GATE_QUESTION_ID, selected: [LABELS.cancel] }] }
  })
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'started')
  const cancelled = await questions.execute({
    questions: [{ id: 'q1', question: '选哪个？', options: [{ label: 'A' }, { label: 'B' }] }],
  }, h.exec())
  assert.equal(cancelled.status, 'cancelled')
  assert.match(h.guard('write'), /尚未放行/)
})

test('material skip auto-releases without an extra start confirmation', async () => {
  const h = makeHarness({
    config: { materialsMode: 'on' },
    answer: (req) => {
      const last = req.questions.at(-1)
      if (last.id === RESTATE_QUESTION_ID) return { answers: [{ id: RESTATE_QUESTION_ID, selected: [LABELS.confirm] }] }
      if (last.id === MATERIALS_QUESTION_ID) return { answers: [{ id: MATERIALS_QUESTION_ID, selected: [MATERIALS_LABELS.skip] }] }
      return { answers: [] }
    },
  })
  const restate = h.tools.get(TOOL_RESTATE)
  const materials = h.tools.get(TOOL_MATERIALS)
  const start = h.tools.get(TOOL_START)
  assert.equal((await restate.execute(restateArgs, h.exec())).status, 'confirmed')
  assert.match(h.guard('write'), /尚未放行/)
  const skipped = await materials.execute({ stage: 'pre', items: [{ label: '课程规范', status: 'missing' }] }, h.exec())
  assert.equal(skipped.status, 'started')
  assert.match(skipped.message, /自动放行/)
  assert.equal(h.guard('write'), undefined)
  assert.equal((await start.execute({ summary: '再确认一次' }, h.exec())).status, 'already_open')
})

test('legacy state directory migration prefers the newer file and never overwrites newer state', () => {
  const legacy = fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-legacy-'))
  const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'align-gate-new-')), 'nested')
  fs.writeFileSync(path.join(legacy, 'state.json'), '{"old":true}')
  fs.writeFileSync(path.join(legacy, 'presets.json'), '{"templates":[]}')
  const oldTime = new Date('2025-01-01T00:00:00Z')
  fs.utimesSync(path.join(legacy, 'state.json'), oldTime, oldTime)
  fs.utimesSync(path.join(legacy, 'presets.json'), oldTime, oldTime)
  let copied = copyLegacyStorage(legacy, target)
  assert.deepEqual(copied.sort(), ['presets.json', 'state.json'])
  assert.equal(fs.readFileSync(path.join(target, 'state.json'), 'utf8'), '{"old":true}')
  fs.writeFileSync(path.join(target, 'state.json'), '{"new":true}')
  copied = copyLegacyStorage(legacy, target)
  assert.deepEqual(copied, [])
  assert.equal(fs.readFileSync(path.join(target, 'state.json'), 'utf8'), '{"new":true}')
  // A newer legacy file (e.g. written by the pre-rename plugin) replaces the older target.
  fs.writeFileSync(path.join(legacy, 'state.json'), '{"newer-legacy":true}')
  const newerTime = new Date(Date.now() + 60_000)
  fs.utimesSync(path.join(legacy, 'state.json'), newerTime, newerTime)
  copied = copyLegacyStorage(legacy, target)
  assert.deepEqual(copied, ['state.json'])
  assert.equal(fs.readFileSync(path.join(target, 'state.json'), 'utf8'), '{"newer-legacy":true}')
})
