/**
 * Task areas (what to build) and workflows (how to work / deliver) are two
 * independent session settings. Areas carry domain checklists and default
 * materials; workflows carry delivery/discipline rules. Selection is explicit
 * and never inferred from keywords.
 */
export const TEMPLATE_NONE = 'none'
export const TEMPLATE_AUTO = 'auto'

/** Areas / domain presets. `template` remains the wire/state field for compatibility. */
export const TEMPLATES = Object.freeze({
  'lab-report': Object.freeze({
    id: 'lab-report',
    group: '实验',
    label: '实验 · 实验报告',
    summary: '基于真实数据完成实验报告 / 报告 PPT / PDF',
    cardLine: '核对数据可追溯、公式与单位、有效数字、误差分析、图表、结构与引用',
    defaultMaterials: [
      { id: 'rubric', label: '课程评分标准/报告要求', reason: '决定评分重点、章节和格式要求', status: 'missing' },
      { id: 'data', label: '实验原始数据/记录', reason: '报告中的计算与图表必须来自真实数据', status: 'missing' },
      { id: 'handbook', label: '实验讲义或参考教材', reason: '公式、误差传递和术语的依据', status: 'missing' },
      { id: 'file-template', label: '文件模板/格式样例（报告/PPT）', reason: '决定版式与章节外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'experiment-design': Object.freeze({
    id: 'experiment-design',
    group: '实验',
    label: '实验 · 实验设计',
    summary: '设计或审核生物/化学/物理实验方案',
    cardLine: '核对变量与控制、重复与对照、单位与器材、操作步骤、安全限制、数据记录与误差来源',
    defaultMaterials: [
      { id: 'handbook', label: '实验讲义或教材', reason: '实验原理、步骤和公式的依据', status: 'missing' },
      { id: 'safety', label: '安全规范或试剂规格', reason: '涉及危险品、仪器或生物材料时必须核对', status: 'missing' },
      { id: 'records', label: '已有实验记录/数据', reason: '用于判断可行性和对照设计', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（实验方案/记录表）', reason: '决定产出格式；没有就按通用格式', status: 'optional' },
    ],
  }),
  'experiment-both': Object.freeze({
    id: 'experiment-both',
    group: '实验',
    label: '实验 · 设计+报告',
    summary: '先完成实验设计，再基于真实数据完成报告',
    cardLine: '先核对变量/控制/重复与安全、数据记录；再核对数据可追溯、计算/单位、误差分析、结构/引用、文件模板',
    defaultMaterials: [
      { id: 'handbook', label: '实验讲义或教材', reason: '实验原理、步骤和公式的依据', status: 'missing' },
      { id: 'safety', label: '安全规范或试剂规格', reason: '涉及危险品、仪器或生物材料时必须核对', status: 'missing' },
      { id: 'data', label: '实验原始数据/记录', reason: '报告中的计算和图表必须来自真实数据', status: 'missing' },
      { id: 'rubric', label: '课程评分标准/报告要求', reason: '决定报告结构和评分重点', status: 'missing' },
      { id: 'file-template', label: '文件模板/格式样例（报告/PPT）', reason: '决定版式与章节外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'mips-design': Object.freeze({
    id: 'mips-design',
    group: 'Logisim 数字电路',
    label: 'Logisim 数字电路 · MIPS CPU',
    summary: '用 Logisim 设计 MIPS CPU（ISA、数据通路、控制与仿真）',
    cardLine: '核对指令子集、寄存器/内存、数据通路/控制、冒险处理、Logisim 元件限制、测试程序/仿真波形、报告',
    defaultMaterials: [
      { id: 'isa', label: '课程 ISA/接口/时序规范', reason: '指令编码、寄存器和接口不能凭记忆决定', status: 'missing' },
      { id: 'sim', label: '测试程序/仿真波形或参考模拟器', reason: '用可执行结果验证指令与冒险处理', status: 'missing' },
      { id: 'logisim', label: 'Logisim 版本与允许使用的元件/子电路限制', reason: '课程可能限制 RAM/ROM、隧道、子电路或内置元件', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/图纸）', reason: '决定报告或图纸版式；没有就按通用格式', status: 'optional' },
    ],
  }),
  'logisim-timer': Object.freeze({
    id: 'logisim-timer',
    group: 'Logisim 数字电路',
    label: 'Logisim 数字电路 · 码表/计时器',
    summary: '用 Logisim 设计计数、计时或码表等时序电路',
    cardLine: '核对功能规格、计数/计时逻辑、状态机、按键/显示接口、时钟/复位、Logisim 元件限制、仿真波形、报告',
    defaultMaterials: [
      { id: 'spec', label: '课程功能规格/要求', reason: '计时范围、显示方式、按键行为等以课程要求为准', status: 'missing' },
      { id: 'sim', label: '仿真测试/参考波形', reason: '用于验证计数、进位、复位和时序', status: 'optional' },
      { id: 'logisim', label: 'Logisim 版本与允许使用的元件/子电路限制', reason: '课程可能限制内置元件或子电路', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/图纸）', reason: '决定报告或图纸版式；没有就按通用格式', status: 'optional' },
    ],
  }),
  'logisim-memory': Object.freeze({
    id: 'logisim-memory',
    group: 'Logisim 数字电路',
    label: 'Logisim 数字电路 · 存储器',
    summary: '用 Logisim 设计 RAM/ROM、寄存器堆或存储接口电路',
    cardLine: '核对容量/地址、读写时序、端口/使能、初始化、Logisim RAM/ROM 元件、仿真波形、报告',
    defaultMaterials: [
      { id: 'spec', label: '课程功能规格/要求', reason: '容量、地址宽度、读写时序以课程要求为准', status: 'missing' },
      { id: 'sim', label: '仿真测试/参考波形', reason: '验证读写时序、使能和初始化', status: 'optional' },
      { id: 'logisim', label: 'Logisim 版本与允许使用的元件/子电路限制', reason: '课程可能限制 RAM/ROM 元件或子电路', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/图纸）', reason: '决定报告或图纸版式；没有就按通用格式', status: 'optional' },
    ],
  }),
  'logisim-general': Object.freeze({
    id: 'logisim-general',
    group: 'Logisim 数字电路',
    label: 'Logisim 数字电路 · 通用数字逻辑',
    summary: '用 Logisim 设计组合/时序逻辑或小型数字系统',
    cardLine: '核对功能规格、真值表/状态机、元件与连线、时钟/复位、仿真测试、Logisim 元件限制、报告',
    defaultMaterials: [
      { id: 'spec', label: '课程功能规格/要求', reason: '输入/输出、状态和功能以课程要求为准', status: 'missing' },
      { id: 'sim', label: '仿真测试/参考波形', reason: '验证逻辑功能和时序', status: 'optional' },
      { id: 'logisim', label: 'Logisim 版本与允许使用的元件/子电路限制', reason: '课程可能限制内置元件或子电路', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/图纸）', reason: '决定报告或图纸版式；没有就按通用格式', status: 'optional' },
    ],
  }),
  software: Object.freeze({
    id: 'software',
    label: '软件/插件/程序',
    summary: '修改或实现代码、插件、脚本和程序',
    cardLine: '核对需求、现有代码/测试、依赖与兼容性；不臆造运行结果；交付前验证',
    defaultMaterials: [
      { id: 'target', label: '目标源码/工程文件', reason: '明确要修改的对象和当前状态', status: 'missing' },
      { id: 'verify', label: '测试命令或验收样例', reason: '修改后的可执行验证', status: 'optional' },
      { id: 'docs', label: '现有 README/说明文件', reason: '最后一次性同步说明，避免中途反复改写', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（代码骨架/报告）', reason: '决定产出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  drawing: Object.freeze({
    id: 'drawing',
    label: '图纸/工程',
    summary: '机械、电气或工程图纸/模型的修改与交付',
    cardLine: '核对现有图纸/模型、规范/图框、版本兼容、修改范围、输出格式与检查要求',
    defaultMaterials: [
      { id: 'target', label: '现有图纸/模型文件', reason: '明确修改对象和版本', status: 'missing' },
      { id: 'standard', label: '规范/图框/行业标准', reason: '决定尺寸、符号、图层和输出要求', status: 'missing' },
      { id: 'verify', label: '检查/验收要求', reason: '用于确认输出格式和完整性', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
})

/** Independent work/delivery modes. */
export const WORKFLOWS = Object.freeze({
  standard: Object.freeze({
    id: 'standard',
    label: '默认（不启用工作方式）',
    summary: '不额外套用交付纪律；闲聊/询问直接回答，普通任务按默认方式执行',
    line: '按用户需求完成并验证；交付前按确认的验收标准自检。',
    reviewOnly: false,
  }),
  lean: Object.freeze({
    id: 'lean',
    label: '轻量修改（最后补文档）',
    summary: '先改并验证，说明最后统一更新',
    line: '先完成改动与验证；README/DETAIL/CHANGELOG/图纸说明最后一次性局部更新；交付前确认文档与代码/图纸一致。',
    reviewOnly: false,
  }),
  consolidate: Object.freeze({
    id: 'consolidate',
    label: '最终汇编（多轮修改合并）',
    summary: '多轮修改后合并成一份权威文档',
    line: '每轮只记录简短变更账本（改了什么、为什么、涉及文件/章节、是否已批准）；中间不改写最终文档；最后一轮合并全部已批准修改，清理重复/过期/矛盾版本，统一术语/编号/目录/引用，输出变更摘要和未解决项。',
    reviewOnly: false,
  }),
  single: Object.freeze({
    id: 'single',
    label: '单版交付（只留一个版本）',
    summary: '只保留一个权威版本，就地更新',
    line: '先确认需求再动手；始终就地修改同一交付文件，不创建 v1/v2/final 等副本（除非用户明确要求）；最终只交付一个权威版本，不重复重写文档。',
    reviewOnly: false,
  }),
  review: Object.freeze({
    id: 'review',
    label: '只评审（不改文件）',
    summary: '只读分析并给出问题与建议，不修改文件',
    line: '只读分析，输出带严重级别/证据/定位的问题清单和修改建议；除非用户明确要求，不修改文件、不执行修改命令。',
    reviewOnly: true,
  }),
})

const customTemplates = new Map()
const customWorkflows = new Map()

/** Replace the runtime custom-preset registry (called on plugin load / CRUD). */
export function setCustomTemplates(list) {
  customTemplates.clear()
  for (const tpl of Array.isArray(list) ? list : []) {
    if (!tpl || typeof tpl !== 'object' || typeof tpl.id !== 'string') continue
    customTemplates.set(tpl.id, Object.freeze({ ...tpl, custom: true }))
  }
}

export function setCustomWorkflows(list) {
  customWorkflows.clear()
  for (const wf of Array.isArray(list) ? list : []) {
    if (!wf || typeof wf !== 'object' || typeof wf.id !== 'string') continue
    customWorkflows.set(wf.id, Object.freeze({ ...wf, custom: true }))
  }
}

export function isBuiltinTemplate(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATES, id)
}

export function isBuiltinWorkflow(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(WORKFLOWS, id)
}

export function templateIds() {
  return [...Object.keys(TEMPLATES), ...customTemplates.keys()]
}

export function getTemplate(id) {
  if (typeof id !== 'string') return undefined
  if (Object.prototype.hasOwnProperty.call(TEMPLATES, id)) return TEMPLATES[id]
  return customTemplates.get(id)
}

export function workflowIds() {
  return [...Object.keys(WORKFLOWS), ...customWorkflows.keys()]
}

export function getWorkflow(id) {
  if (typeof id !== 'string') return undefined
  if (Object.prototype.hasOwnProperty.call(WORKFLOWS, id)) return WORKFLOWS[id]
  return customWorkflows.get(id)
}

/**
 * Old template IDs that are now workflows. `lean-change` used to be a
 * single-select template; the loader migrates it to workflow `lean` with no
 * area, and old API callers get the same mapping.
 */
export const LEGACY_TEMPLATE_ALIASES = Object.freeze({
  'lean-change': 'lean',
})
