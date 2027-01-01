/**
 * Task areas (what to build) and workflows (how to work / deliver) are two
 * independent session settings. Areas carry domain checklists and default
 * materials; workflows carry delivery/discipline rules. Selection is explicit
 * and never inferred from keywords.
 */
export const TEMPLATE_NONE = 'none'
export const TEMPLATE_AUTO = 'auto'

/** Areas / domain presets. `label` is derived from `group` + `leaf` below. */
const RAW_TEMPLATES = {
  'lab-report': Object.freeze({
    id: 'lab-report',
    group: '实验',
    leaf: '实验报告',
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
    leaf: '实验设计',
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
    leaf: '设计+报告',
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
    leaf: 'MIPS CPU',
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
    leaf: '码表/计时器',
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
    leaf: '存储器',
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
    leaf: '通用数字逻辑',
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
    leaf: '软件/插件/程序',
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
    leaf: '图纸/工程',
    summary: '机械、电气或工程图纸/模型的修改与交付',
    cardLine: '核对现有图纸/模型、规范/图框、版本兼容、修改范围、输出格式与检查要求',
    defaultMaterials: [
      { id: 'target', label: '现有图纸/模型文件', reason: '明确修改对象和版本', status: 'missing' },
      { id: 'standard', label: '规范/图框/行业标准', reason: '决定尺寸、符号、图层和输出要求', status: 'missing' },
      { id: 'verify', label: '检查/验收要求', reason: '用于确认输出格式和完整性', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'paper-writing': Object.freeze({
    id: 'paper-writing',
    group: '学术',
    leaf: '论文/文献综述',
    summary: '撰写或修改论文、文献综述与研究报告',
    cardLine: '核对研究问题与范围、文献与引用、方法与数据、论证结构、术语与格式规范、原创性边界',
    defaultMaterials: [
      { id: 'format', label: '格式/引用规范（学校/期刊）', reason: '决定结构、引用格式和字数要求', status: 'missing' },
      { id: 'draft', label: '已有文献/草稿/数据', reason: '论文内容与引用必须基于真实材料', status: 'missing' },
      { id: 'feedback', label: '导师/评审意见', reason: '用于确认重点和已提出的修改要求', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（论文/报告）', reason: '决定版式；没有就按通用格式', status: 'optional' },
    ],
  }),
  'research-proposal': Object.freeze({
    id: 'research-proposal',
    group: '学术',
    leaf: '开题/项目申报',
    summary: '撰写开题报告、基金/课题/大创项目申报书',
    cardLine: '核对申报指南与截止时间、研究问题/创新点、方法与可行性、预算与团队、格式/字数/匿名要求',
    defaultMaterials: [
      { id: 'guide', label: '申报指南/模板/截止时间', reason: '决定选题范围、格式和评审要求', status: 'missing' },
      { id: 'basis', label: '研究基础/预实验/前期成果', reason: '用于说明可行性和创新点依据', status: 'optional' },
      { id: 'budget', label: '预算/团队/单位信息', reason: '申报书的预算与团队部分需要真实信息', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（申报书/开题报告）', reason: '决定版式和章节；没有就按通用格式', status: 'optional' },
    ],
  }),
  'thesis-defense': Object.freeze({
    id: 'thesis-defense',
    group: '学术',
    leaf: '答辩/汇报',
    summary: '准备答辩、汇报 PPT 与问答',
    cardLine: '核对评审要求与时长、核心贡献与证据、图表与引用、问答预案、页数与排版',
    defaultMaterials: [
      { id: 'thesis', label: '论文/报告定稿', reason: '答辩内容必须以定稿和真实结果为准', status: 'missing' },
      { id: 'requirements', label: '答辩要求/评分标准/时长', reason: '决定页数、重点和问答范围', status: 'missing' },
      { id: 'template', label: 'PPT 模板/学校标识', reason: '决定版式和视觉规范', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（PPT/讲稿）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'data-analysis': Object.freeze({
    id: 'data-analysis',
    group: '数据',
    leaf: '数据分析/报表',
    summary: '数据清洗、统计、可视化与经营分析报表',
    cardLine: '核对业务问题与指标口径、字段与数据质量、缺失/异常处理、方法与假设、图表与结论、复现脚本与隐私',
    defaultMaterials: [
      { id: 'data', label: '数据源/样例/字段说明', reason: '分析与图表必须来自真实数据', status: 'missing' },
      { id: 'metric', label: '业务问题与指标口径', reason: '决定字段选择、统计方法和结论表述', status: 'missing' },
      { id: 'report-template', label: '现有报表/模板', reason: '决定版式和指标展示方式', status: 'optional' },
      { id: 'env', label: '工具/运行环境限制', reason: '影响数据处理与复现方式', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/仪表盘）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'math-modeling': Object.freeze({
    id: 'math-modeling',
    group: '数据',
    leaf: '数学建模',
    summary: '数学建模、算法仿真与竞赛论文',
    cardLine: '核对赛题与数据、模型假设、求解与验证、敏感性与误差、论文结构与代码附件',
    defaultMaterials: [
      { id: 'problem', label: '赛题/数据/约束条件', reason: '模型与求解必须围绕明确的题目和数据', status: 'missing' },
      { id: 'format', label: '竞赛格式规范/提交要求', reason: '决定论文结构、页数和附件要求', status: 'missing' },
      { id: 'refs', label: '参考文献/已有模型', reason: '用于选择方法和说明来源', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（论文/代码附件）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  electronics: Object.freeze({
    id: 'electronics',
    group: '工程',
    leaf: '电子/嵌入式',
    summary: '电路、PCB、单片机、固件与传感器系统',
    cardLine: '核对指标与接口、器件封装与供电、原理图/PCB 规则、时序与驱动、仿真/测试、BOM 与版本',
    defaultMaterials: [
      { id: 'spec', label: '需求/指标/接口定义', reason: '决定电路、器件和固件行为', status: 'missing' },
      { id: 'files', label: '现有原理图/代码/器件库', reason: '明确修改对象与当前状态', status: 'missing' },
      { id: 'datasheet', label: '器件手册/封装/工艺规则', reason: '引脚、时序和 PCB 设计不能凭记忆决定', status: 'optional' },
      { id: 'eda', label: 'EDA 版本/测试设备限制', reason: '影响工程文件兼容性和验证方式', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（BOM/测试报告）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  mechanical: Object.freeze({
    id: 'mechanical',
    group: '工程',
    leaf: '机械/CAD',
    summary: '机械零件、装配、工程图与强度/运动仿真',
    cardLine: '核对尺寸与公差、材料与工艺、装配与干涉、载荷与强度、图框与标准、输出格式',
    defaultMaterials: [
      { id: 'spec', label: '需求/现有模型/图纸', reason: '明确修改对象、尺寸和功能要求', status: 'missing' },
      { id: 'material', label: '材料/标准件/工艺条件', reason: '决定强度、公差和可制造性', status: 'missing' },
      { id: 'standard', label: '图框/行业标准/输出格式', reason: '决定图纸规范与交付文件格式', status: 'optional' },
      { id: 'simulation', label: '载荷/工况/仿真条件', reason: '用于强度、运动或干涉校核', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（工程图/计算书）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  civil: Object.freeze({
    id: 'civil',
    group: '工程',
    leaf: '建筑/土木/结构',
    summary: '建筑方案、结构计算、施工图与施工组织',
    cardLine: '核对任务书与规范、方案与计算书、尺寸与荷载、图纸深度与图框、专业协同与版本',
    defaultMaterials: [
      { id: 'brief', label: '设计任务书/条件图/红线', reason: '决定设计条件、范围和边界', status: 'missing' },
      { id: 'code', label: '现行规范/地方要求', reason: '结构计算和图纸必须符合适用规范', status: 'missing' },
      { id: 'drawings', label: '现有图纸/模型/计算书', reason: '明确修改对象和专业协同基线', status: 'optional' },
      { id: 'template', label: '图框/输出模板/格式要求', reason: '决定图纸与计算书版式', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（图纸/计算书）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'business-analysis': Object.freeze({
    id: 'business-analysis',
    group: '商业',
    leaf: '市场/商业分析',
    summary: '市场调研、竞品分析、商业计划与咨询报告',
    cardLine: '核对问题与范围、数据来源与时间、客户与竞品证据、测算逻辑与假设、结论与风险、引用',
    defaultMaterials: [
      { id: 'context', label: '业务问题/目标/范围', reason: '决定分析框架和结论边界', status: 'missing' },
      { id: 'data', label: '市场数据/访谈/客户反馈', reason: '观点与测算必须有可追溯依据', status: 'missing' },
      { id: 'existing', label: '现有资料/财务模型/竞品清单', reason: '避免重复调研并核对已有假设', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/PPT）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'finance-audit': Object.freeze({
    id: 'finance-audit',
    group: '商业',
    leaf: '财务/审计',
    summary: '财务报表分析、预算、审计底稿与估值测算',
    cardLine: '核对主体/期间/准则、报表勾稽、口径与调整、计算与假设、证据与引用、合规与隐私',
    defaultMaterials: [
      { id: 'statements', label: '报表/账目/凭证/期间', reason: '财务计算必须基于真实、完整的账务数据', status: 'missing' },
      { id: 'standards', label: '会计准则/模板/口径要求', reason: '决定确认、计量和报表口径', status: 'missing' },
      { id: 'management', label: '审计/管理层要求/关注事项', reason: '用于确定重点和披露范围', status: 'optional' },
      { id: 'peer', label: '同行业数据/可比公司', reason: '用于对比、估值或合理性分析', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（报告/底稿）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'product-project': Object.freeze({
    id: 'product-project',
    group: '商业',
    leaf: '产品/项目',
    summary: '编写 PRD、原型说明、项目计划与风险管理',
    cardLine: '核对用户与场景、需求优先级、流程与交互、里程碑与依赖、资源与风险、验收与版本范围',
    defaultMaterials: [
      { id: 'requirement', label: '需求/用户反馈/背景', reason: '决定问题定义和优先级', status: 'missing' },
      { id: 'existing', label: '现有产品/计划/任务清单', reason: '明确改造对象和既有约束', status: 'optional' },
      { id: 'template', label: '规范/模板/协作格式', reason: '决定文档结构和交付形式', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（PRD/计划）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'contract-review': Object.freeze({
    id: 'contract-review',
    group: '法律',
    leaf: '合同审查/起草',
    summary: '审查或起草合同条款、风险提示与修改建议',
    cardLine: '核对主体与授权、交易结构、价款/交付/违约/解除/争议解决、适用法与管辖、缺失冲突条款、依据',
    defaultMaterials: [
      { id: 'contract', label: '合同文本/版本/附件', reason: '审查必须针对明确的文本版本', status: 'missing' },
      { id: 'background', label: '交易背景/对方立场/关注点', reason: '决定风险判断和修改重点', status: 'missing' },
      { id: 'law', label: '适用法规/司法辖区/模板', reason: '条款合法性与引用依据', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（合同/审查意见）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  compliance: Object.freeze({
    id: 'compliance',
    group: '法律',
    leaf: '合规/隐私',
    summary: '合规检查、数据隐私、审批备案与整改清单',
    cardLine: '核对适用法规与时间点、业务事实、许可与备案、数据与隐私、风险等级、整改清单',
    defaultMaterials: [
      { id: 'business', label: '业务/流程/数据事实说明', reason: '合规判断必须基于真实业务事实', status: 'missing' },
      { id: 'rules', label: '适用法规/监管要求/时间点', reason: '不同辖区和时间的规则可能不同', status: 'missing' },
      { id: 'existing', label: '现有制度/合同/流程文件', reason: '用于对照现状并给出整改建议', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（检查表/整改单）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'lesson-plan': Object.freeze({
    id: 'lesson-plan',
    group: '教学',
    leaf: '教案/课件',
    summary: '编写教案、课件、课程设计或公开课方案',
    cardLine: '核对学段与课标、目标与重难点、教学环节与时长、活动与评价、课件版式、素材与引用',
    defaultMaterials: [
      { id: 'standard', label: '课程标准/教材/学段', reason: '决定教学目标、内容和评价要求', status: 'missing' },
      { id: 'students', label: '学情/课时/教学条件', reason: '决定难度、活动设计和课堂节奏', status: 'optional' },
      { id: 'template', label: '课件模板/学校格式', reason: '决定版式和视觉规范', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（教案/PPT）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  'exam-paper': Object.freeze({
    id: 'exam-paper',
    group: '教学',
    leaf: '出题/试卷',
    summary: '出题、组卷、题库与评分标准',
    cardLine: '核对范围与题型、难度与分值、知识点覆盖、答案与评分、重复或错题、版式',
    defaultMaterials: [
      { id: 'syllabus', label: '课程大纲/考试范围', reason: '决定知识点覆盖和命题边界', status: 'missing' },
      { id: 'requirements', label: '考试要求/题型/难度/分值与模板', reason: '决定组卷结构和评分标准', status: 'missing' },
      { id: 'bank', label: '已有题库/往年试卷', reason: '用于避免重复和控制难度分布', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（试卷/答题卡）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  translation: Object.freeze({
    id: 'translation',
    group: '内容',
    leaf: '翻译/本地化',
    summary: '文档、字幕、界面与营销内容翻译和本地化',
    cardLine: '核对源文与目标语言、受众与风格、术语表、专名与格式、漏译与一致性、审校',
    defaultMaterials: [
      { id: 'source', label: '源文档/字幕/界面文本', reason: '翻译必须以确定的源文为准', status: 'missing' },
      { id: 'glossary', label: '术语表/风格指南', reason: '决定专名、术语和语气一致性', status: 'optional' },
      { id: 'reference', label: '参考译文/受众说明', reason: '用于统一风格和判断本地化深度', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（译文/字幕）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  copywriting: Object.freeze({
    id: 'copywriting',
    group: '内容',
    leaf: '文案/脚本',
    summary: '文案、短视频脚本、活动内容与栏目策划',
    cardLine: '核对受众与渠道、核心信息、长度与格式、事实与引用、禁用词、版本与 CTA',
    defaultMaterials: [
      { id: 'brief', label: '产品/活动信息/核心卖点', reason: '文案内容必须基于真实信息和卖点', status: 'missing' },
      { id: 'brand', label: '品牌规范/受众画像/渠道', reason: '决定语气、长度和禁用表达', status: 'optional' },
      { id: 'reference', label: '参考案例/竞品文案', reason: '用于对齐风格和结构', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（脚本/分镜）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  patent: Object.freeze({
    id: 'patent',
    group: '其他',
    leaf: '专利/检索答复',
    summary: '专利检索、交底书、权利要求与审查意见答复',
    cardLine: '核对技术方案与交底、权利要求范围、现有技术、说明书支持、附图、期限与答复要求',
    defaultMaterials: [
      { id: 'disclosure', label: '技术交底书/技术方案/附图', reason: '专利文本必须准确反映技术方案', status: 'missing' },
      { id: 'search', label: '检索报告/现有技术/对比文件', reason: '用于判断新颖性、创造性和保护范围', status: 'optional' },
      { id: 'office', label: '权利要求/审查意见/官方模板', reason: '决定答复对象、期限和格式', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（申请文件/答复）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
  competition: Object.freeze({
    id: 'competition',
    group: '其他',
    leaf: '竞赛/计划书',
    summary: '学科竞赛、创新创业与商业竞赛方案及答辩',
    cardLine: '核对赛道与评分、选题与创新、团队与分工、计划书与 PPT、预算与合规、评审问答',
    defaultMaterials: [
      { id: 'rules', label: '竞赛章程/赛道/评分标准/截止时间', reason: '决定选题方向、材料范围和评审重点', status: 'missing' },
      { id: 'material', label: '已有项目材料/数据/团队信息', reason: '计划书与答辩必须基于真实进展', status: 'optional' },
      { id: 'template', label: '计划书/PPT 模板', reason: '决定版式和章节', status: 'optional' },
      { id: 'file-template', label: '文件模板/格式样例（计划书/PPT）', reason: '决定输出外观；没有就按通用格式', status: 'optional' },
    ],
  }),
}

export const TEMPLATES = Object.freeze(Object.fromEntries(
  Object.entries(RAW_TEMPLATES).map(([id, tpl]) => [id, Object.freeze({
    ...tpl,
    label: tpl.group ? `${tpl.group} · ${tpl.leaf}` : tpl.leaf,
  })]),
))

/** Built-in areas shown in the direction menu by default; others stay available via "管理预设…". */
export const DEFAULT_VISIBLE_TEMPLATE_IDS = Object.freeze([
  'lab-report', 'experiment-design', 'experiment-both',
  'mips-design', 'logisim-timer', 'logisim-memory', 'logisim-general',
  'software', 'drawing',
  'paper-writing', 'data-analysis', 'electronics', 'mechanical', 'civil',
  'business-analysis', 'contract-review',
])

/** Built-in workflows shown by default (currently every built-in workflow). */
export const DEFAULT_VISIBLE_WORKFLOW_IDS = Object.freeze([
  'standard', 'lean', 'consolidate', 'single', 'review',
])

/** Presentation metadata for the direction menu; sent to the client via state. */
export const TEMPLATE_GROUP_ORDER = Object.freeze([
  'Logisim 数字电路', '实验', '学术', '数据', '工程', '商业', '法律', '教学', '内容', '其他',
])
export const TEMPLATE_ITEM_ORDER = Object.freeze({
  '实验': Object.freeze(['实验设计', '实验报告', '设计+报告']),
  'Logisim 数字电路': Object.freeze(['MIPS CPU', '码表/计时器', '存储器', '通用数字逻辑']),
})

/** Shared Git/remote-operation discipline injected once by prompt assembly. */
export const GIT_POLICY_LINE = 'Git/远程操作：默认只在本地修改和验证，不自动执行 git commit、git push、打 tag、创建 GitHub Release 或发布 npm。只有用户明确要求“提交/commit”时才提交；明确要求“推送/push”时才先验证再提交并推送；明确要求“发布/release/publish”时才执行发布。用户只说“做一版/修改/加上”等时保持本地改动，不提交、不推送，并在结果中说明改动文件与验证情况。'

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
    summary: '先改并验证，说明最后统一更新；默认不自动提交或推送',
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
