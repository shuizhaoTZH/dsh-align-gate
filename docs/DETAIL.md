# 先对齐再开工（dsh-align-gate）

[English version](DETAIL.en.md)

动手前先对齐，避免做偏。

开启对齐模式的会话中，agent 在处理需要动手的任务前会：

1. **复述需求**（`align_restate`）：目标、交付物、范围与边界、验收标准；弹出原生确认卡。可以选“确认无误，继续”“需要修改”（在输入框写差异，自动并入下一版复述）、“直接开始，不再提问”或“取消本次”。可选 `template`（方向/阶段 id）或 `none`；省略时用会话默认方向；方向为 `auto` 时必须在本次调用显式选择方向 id 或 `none` 并说明理由。工作方式由会话 `workflow` 独立决定，不能用 `template` 覆盖。**材料门禁关闭时，用户确认复述即自动放行（`status=started`、`gateOpen=true`），不再弹第二次开工确认卡**；材料门禁开启时先返回 `confirmed` 待材料检查。
   确认后的复述会压缩成一张**持久需求卡**（含方向检查点与工作方式要求），并在后续步骤作为系统提示的一部分持续注入；上下文压缩或 DSH 重启后仍在（重启后门禁仍会要求重新对齐，此时卡片标为“上次对齐的需求卡，仅供参考”）。
2. **材料门禁**（可选，默认关闭）：复述确认后若 `materialsMode` 生效，必须先调用 `align_materials`（`stage=pre`）。卡片列出已有/缺失/可选材料，标签区分为**文件模板/格式样例**（可选）、**课程规范/评分标准**、**原始数据/源码/实验记录/testbench**、**实验讲义/参考教材**、**Logisim 元件/子电路限制**等；所有内置方向都带可选“文件模板/格式样例”。用户可“材料已齐，继续”“我马上去补充材料”“没有材料，按通用版本继续”或“取消”。用户在主输入框上传/放进工作区后重新检查。未检查时 `align_questions` / `align_start` 返回 `materials_required`。用户选“材料已齐，继续”或“没有材料，按通用版本继续”后**自动放行**（`status=started`、`gateOpen=true`），不再追加开工确认；阶段中途按假设/补齐继续仍返回 `started`。关闭材料门禁（`/align materials off`）时，若任务已确认尚未放行也会立即放行。
3. **结构化澄清**（`align_questions` / `align_start`）：复述确认（并完成材料检查）后，如有会影响做法的决策点，用默认最多 4 道（可配置 1–6 道）单选/多选题确认；最后仍自动接一道“开工确认”题（提供确认开工/需要修改/取消）。`align_questions` 开始弹卡时会把门禁临时关闭（`allowQuestions` 仅允许这种已放行的任务再问一次决策题），用户确认后重新放行；取消、跳过或关闭卡片会保持/恢复锁定。**没有决策点时不调用 `align_start`，直接执行即可**；`align_start` 仅作恢复/可选确认：当复述已确认但门禁未放行（如问题卡被关闭）时弹出确认卡，已自动放行的任务调用它返回 `already_open`，不弹卡。材料门禁关闭、用户确认复述时也会自动放行（不用先问问题再确认）。
4. **放行执行**：门禁在以下任一情况解除：材料门禁关闭时确认复述；材料卡选就绪/跳过/按假设继续；问题卡确认开工；`align_start` 恢复确认；用户选择“直接开始，不再提问”。未放行时只读工具与对齐工具可用。`review` 工作方式是例外：始终只读，放行后也拦截写文件/修改命令/子代理等非只读工具；它使用独立固定白名单（默认只读工具 + 对齐工具），不读取 `preAlignTools`，也不受子会话豁免影响。
5. **途中补料**：模型发现缺关键材料/歧义时调用 `align_materials`（`stage=mid`），当前任务重新上锁并弹卡；可补齐、按假设继续或取消。用户上传消息不会被当成新任务重置复述。
6. **成果验收**：材料门禁开启时，交付前最终回复应附“## 成果验收单”，按已确认验收标准逐项标记 ✅/⚠️/❓，并注明证据、假设与未验证项；`/align standard` 可打印验收标准与材料缺口。

## 方向、工作方式与旧兼容

- **方向/阶段**（`template` 字段仍为兼容名）：
  - 实验：`lab-report`（实验报告）、`experiment-design`（实验设计）、`experiment-both`（设计+报告）
  - Logisim 数字电路：`mips-design`（MIPS CPU）、`logisim-timer`（码表/计时器）、`logisim-memory`（存储器）、`logisim-general`（通用数字逻辑）
  - 其他：`software`（软件/插件/程序）、`drawing`（图纸/工程）
  - 学术：`paper-writing`（论文/文献综述）、`research-proposal`（开题/项目申报）、`thesis-defense`（答辩/汇报）
  - 数据：`data-analysis`（数据分析/报表）、`math-modeling`（数学建模）
  - 工程：`electronics`（电子/嵌入式）、`mechanical`（机械/CAD）、`civil`（建筑/土木/结构）
  - 商业：`business-analysis`（市场/商业分析）、`finance-audit`（财务/审计）、`product-project`（产品/项目）
  - 法律：`contract-review`（合同审查/起草）、`compliance`（合规/隐私）
  - 教学：`lesson-plan`（教案/课件）、`exam-paper`（出题/试卷）
  - 内容：`translation`（翻译/本地化）、`copywriting`（文案/脚本）
  - 其他：`patent`（专利/检索答复）、`competition`（竞赛/计划书）
  - 特殊值：`auto`（由模型建议；需开启对齐）、`none`（不指定方向）
  - 旧 `lean-change` 模板不再作为方向；加载时迁移为 `workflow: lean`、方向清空。`/align template lean-change` 仍作为兼容别名。
- **工作方式**（独立、可选）：
  - `standard` 默认（不启用工作方式）：不额外套用交付纪律；闲聊/询问直接回答，普通任务按默认方式执行；对齐关闭且无方向时不注入提示词
  - `lean` 轻量修改（最后补文档）
  - `consolidate` 最终汇编（多轮修改合并）
  - `single` 单版交付（只留一个版本）
  - `review` 只评审（不改文件，硬只读门禁）
- **Git/远程操作纪律**（`GIT_POLICY_LINE`）：不写进各工作方式的 `line`，由提示词组装统一追加一次：`buildProtocol()`（对齐等待）、`SHORT_PROTOCOL`（已放行），以及 `offTemplateText()`（对齐关闭且已生成说明时）。因此自定义工作方式也会继承，且不会在 `lean`/`consolidate`/`single` 中重复。默认只在本地修改和验证，不自动执行 `git commit`、`git push`、打 tag、创建 GitHub Release 或发布 npm；用户明确说“提交/commit”才提交，明确说“推送/push”才先验证再提交并推送，明确说“发布/release/publish”才发布；只说“做一版/修改/加上”时保持本地改动并在结果中说明文件与验证情况。该规则仍是提示词软约束；另有默认关闭的可选 `remoteGuard` 硬门禁（见下）。
- **可选远程硬门禁（`remoteGuard`，默认 `false`）**：开启后，工具 guard 对 shell 工具（`pwsh`/`powershell`/`bash`/`shell`/`terminal`/`cmd`/`zsh`/`sh`）参数 `command`/`cmd`/`script` 做文本匹配；命中 `git push`、`npm publish`、`pnpm publish`、`yarn publish`、`gh release create` 且当前会话没有 `remoteAllowed` 时拒绝。`/align remote allow` 设置会话授权，`/align remote revoke` 撤销，`/align reset` 也会清除；授权随 `state.json` 持久化。默认关闭，不改变提示词流程；只做命令文本匹配，不覆盖非 shell 执行路径，也不是完整的安全边界。
- 用户已选固定方向/方式时，模型应沿用；只有用户明确要求或确认后才改变。方向摘要、检查点和工作方式要求会出现在复述卡、`/align standard` 和系统提示中。
- **预设显示设置**：默认菜单显示 `DEFAULT_VISIBLE_TEMPLATE_IDS`（原有 9 个 + `paper-writing`、`data-analysis`、`electronics`、`mechanical`、`civil`、`business-analysis`、`contract-review`）和全部内置工作方式；其余内置方向默认隐藏；自定义预设默认可见。隐藏后从菜单、`/align area`/`/align workflow` 列表和系统提示/工具说明的可选清单中省略，并且不能通过 `/align area <id>`、`/align workflow <id>`、POST 路由或新的显式 `align_restate.template` 新选；已有会话的当前选择仍保留并继续生效（选择当前已隐藏 id 视为保留，不算新选）。重新选择需先在“管理预设…”中勾选启用；“恢复默认”会恢复内置默认显示并让所有自定义预设重新显示。全部隐藏时，菜单保留“不指定”/当前已选项；`buildProtocol()`、`auto` 提示、`templatesText()`、`workflowsText()` 和未知 id 的错误提示都会输出“当前没有可见方向/工作方式”的兜底文案，管理弹窗也显示对应警告。
- 对齐关闭时：固定方向仍通过 `offTemplateText()` 注入“工作方式（对齐已关闭）”说明+检查点；非标准工作方式（`lean`/`consolidate`/`single`/`review`）也会注入并生效，只是不会弹复述卡/问题卡/材料卡；`review` 仍触发只读工具门禁。`auto` 方向在关闭对齐时忽略（选项标“需开启对齐”）。材料门禁仍依附对齐，方向默认材料不会在关闭对齐时被索要。状态文本在关闭对齐 + review 时显示“只评审（只读拦截；写工具仍被拦截）”，不显示“不拦截”。
- **定时/自动化会话自动豁免**：DSH Schedule 运行时通过 `createUserMessage({source:{kind:'schedule'}})` 投递提醒（`dsh-schedule/src/runtime.ts` 的 `send()`），新会话和复用现有会话都使用同一消息来源。宿主监听 `session/event` 的 `user/message`：`source.kind === 'schedule'` 且对齐开启、`cfg.exemptSchedule` 为真时把会话状态写成 `scheduleExempt: true` 并 `syncAllAgents()`；不调用 `lockSession`，不弹卡。豁免期间：`ctx.tools.guard()` 放行执行类工具（`review` 判断仍在最前）；`syncVisibility()` 隐藏全部 `align_*` 工具；`sessionGate()` 返回 `disabled`（“自动定时任务交付，已自动豁免对齐门禁”）；提示词段返回 `offTemplateText(sid)`（没有方向/非标准方式时为空，有则保留检查点/方式要求，不注入对齐协议）；`/align status` 与 state 的 `phase` 显示豁免（`phase: 'exempt'`、`scheduleExempt: true`）。下一条 `source.kind === 'user'` 消息会先清除标记并 `syncAllAgents()`，再按原逻辑 `lockSession`（材料待补/延续消息等分支保持不变）；`/align on|off|reset` 和输入框对齐开关（`setSessionMode`）也会清除标记。`source.kind === 'schedule'` 的消息不会被当作新用户任务锁门。标记随状态文件持久化，重载后仍生效直到普通用户消息/显式切换；配置 `exemptSchedule:false` 时不设置且不识别该豁免。
- **自定义方向/工作方式与显示设置**：`templates.js` 持有一个运行时自定义注册表（`setCustomTemplates`/`setCustomWorkflows`），`templateIds`/`getTemplate`/`workflowIds`/`getWorkflow` 会合并内置项与自定义项；自定义项带 `custom: true`。内置方向只保存 `group` 与 `leaf`，`label` 由宿主在构造 `TEMPLATES` 时派生（`group ? group + ' · ' + leaf : leaf`）；自定义方向仍保存 `label`（可带 `group`；无 `group` 但 label 含 `' · '` 时加载时拆出分组）。宿主在 `apply` 时从 `$DSH_HOME/dsh-align-gate/presets.json`（`{version:3, templates, workflows, visibleBuiltins:{templates,workflows}, hiddenCustom:{templates,workflows}}`）加载并规范化条目；旧版无 `visibleBuiltins` 时使用默认可见列表，无 `hiddenCustom` 时自定义预设全部可见；保存时先写 `.tmp` 再 rename。`presets.json` 不合法/冲突的旧条目加载时会被跳过。校验：ID `^[a-z][a-z0-9-]{1,31}$`，不能是内置项或保留值 `auto`/`none`/`lean-change`；方向必须有 `label`（≤60）、`summary`（≤160）、`cardLine`（≤400），可选 `group`（≤40），`defaultMaterials` 最多 `maxMaterialItems` 项（每项名称≤120、原因≤200、status 为 `have`/`missing`/`optional`，缺省 `missing`）；工作方式必须有 `label`/`summary`（≤160）/`line`（≤800），`reviewOnly` 可选布尔。每类最多 50 个。`align_restate` 的 `template` 参数不再使用静态 JSON enum，执行时按当前注册表动态校验，所以运行中新增的自定义方向可立即被复述使用；被隐藏且不是当前会话选择的 id 会被拒绝。删除自定义项会清理所有会话的 `template`/`workflow` 默认引用、live 任务的 `taskTemplate`/`taskWorkflow` 以及隐藏列表，不改历史需求卡。内置预设只读，内置和自定义预设都可切换显示；仍不支持导入导出文件、独立配置页或编辑时改 ID。

## 开关与反馈

- `/align` 切换本会话开关；`/align on|off` 明确开关；`/align status` 查看模式、门禁阶段、材料门禁、方向、工作方式与统计；`/align reset` 回到全局默认；`/align default on|off` 修改运行时全局默认。
- `/align materials [on|off|reset|status]`：材料门禁会话开关；默认由配置 `materialsMode`（默认 `off`）决定。关闭时清理等待中的材料请求；中途补料暂停时恢复执行。
- `/align remote [allow|revoke|status]`：查看/授权/撤销本会话的可选远程硬门禁（`remoteGuard`）；`allow` 设置 `remoteAllowed`，`revoke` 与 `/align reset` 清除。
- `/align area [id|auto|none|delete <id>]`：列出/设置方向；`delete` 删除自定义方向（内置项拒绝）。被隐藏且不是当前会话选择的 id 会报错，需先在“管理预设…”中启用。（`/align template` 仍为兼容别名，按旧模板名映射；新增/编辑/显示设置用输入框旁“管理预设…”。）
- `/align workflow [id|delete <id>]`：列出/设置工作方式；`delete` 删除自定义工作方式（内置项拒绝）。被隐藏且不是当前会话选择的方式同样会报错。
- `/align standard`：打印本任务验收标准（含方向检查点、工作方式要求、材料结果、假设与缺口）。
- `/align stats`：
  - **Provider 真实用量**：从 `Session.snapshotEvents()` 的 `assistant/message.usage` 汇总请求数、未命中输入、缓存读/写、输出、合计；另记“最近一次对齐/材料门禁周期”的用量增量。没有 `snapshotEvents()` 时用本插件累加的 usage。
  - **插件注入估算**：按复述/问题/选项/摘要/材料清单/方向字数粗估 token，并给出等待/放行/关闭三种状态的每步提示词参考量。等待/放行/关闭三档直接按当前状态调用 `sectionText(..., true)`、`openPromptText()`、`offTemplateText()` 取实际字符数（含方向/工作方式、待补料与修改次数提示），因此关闭对齐但选了固定方向或非标准方式时显示的是非零值。
- “继续”“好的”“ok”等短延续消息不会重新锁定已放行任务；新任务消息会重新进入对齐；材料暂停期间的消息按“材料跟进”处理。
- 复述卡片采用原生问题卡；一次最多 6 题（默认 4）、每题最多 6 个选项（默认 4）。

## 客户端开关/徽标

- 客户端入口 `client.js` 以 DSH `__ModuleLoader__.load` 格式手写，无需构建；注册 `conversation.input.right` 插槽（id `dsh-align-gate-switch`，order 88），位于提交按钮前。
- 输入框右侧顺序：两个自定义紧凑菜单「方向」和「方式」在左，两段式状态「对齐 开/关」「材料 开/关/待补」在右；对齐关闭时材料段禁用并显示 `—`。颜色圆点：绿=开，灰=关/未知，琥珀=待补。触发器只显示当前简短值（如“方向 不指定”“方式 轻量修改”，方式去掉括号说明），不再使用会按最长选项撑宽的原生 `<select>`；`max-width:136px` 超出省略，窄屏（≤720px）隐藏触发器小标签只留当前值。方向菜单只列出 `visible !== false` 的项，分组来自 state 的 `templates[].group`，叶子文案来自 `templates[].leaf`，分组顺序和组内顺序来自 `templateGroupOrder`/`templateItemOrder`（客户端不再解析 label 文本，也不硬编码顺序）：**Logisim 数字电路**、**实验**、**学术**、**数据**、**工程**、**商业**、**法律**、**教学**、**内容**、**其他**为一级分组；悬停、聚焦或点击分组时在侧边弹出子菜单（视口右侧不够时自动改到左侧），子项按宿主下发的顺序展示；当前会话已选但被隐藏的方向仍以完整标签追加在菜单中，避免触发器显示空白。工作方式菜单同样只列可见项，当前隐藏方式仍保留。其余为不指定方向、不确定（由模型建议，关闭对齐时标注“需开启对齐”）、软件和图纸。方向/方式选项带 `summary`，复述卡/验收标准也展示摘要与检查点；菜单项 title 显示摘要。
- 菜单通过 `require("react-dom").createPortal(menuNode, document.body)` 挂到页面根节点，再用 `position: fixed`（`z-index:2147483000`）向上弹出：DSH 的 `.composerSeat` 有 `will-change: transform`，会让其内部的 `fixed` 元素相对该容器定位而不是视口，实测会导致菜单整体右移；portal 到 body 后按触发器 `getBoundingClientRect()` 计算的 `left/bottom` 才能正确对齐并夹在视口内（宽度按 236px 预留）。若 `react-dom`/`createPortal` 不可用，则菜单内联渲染并加 `dag-menu-inline` 类，改为相对 `.dag-picker-wrap` 的 `position: absolute; bottom: calc(100% + 6px)`。点击外部（原生 mousedown 捕获阶段同时检查触发器 wrap 与菜单 ref）、Esc、resize、scroll 关闭。菜单 `role="menu"`，项 `role="menuitemradio"` + `aria-checked`；触发器 `aria-haspopup="menu"`/`aria-expanded`；分组 `aria-haspopup="menu"`。打开菜单时焦点进入第一项，↑/↓ 在菜单内按钮间循环（聚焦分组会展开子菜单，移出分组焦点会收起子菜单），Esc 先收起子菜单并把焦点还给分组按钮，再按一次关闭整个菜单并把焦点还给触发器；Tab/Enter/Space 也可操作。
- 预设管理弹窗 `PresetManager`：两个菜单底部都有“管理预设…”项，点击后关闭菜单并打开弹窗（同样 portal 到 `document.body`，`z-index:2147483100`）。弹窗含“方向 / 工作方式”页签、内置预设勾选区（按分组/顺序列出全部内置项，每项复选框控制是否显示在菜单；实验、Logisim 数字电路、学术等分组标题本身也是复选框，一键显示/隐藏整组，部分可见时显示半选状态；支持“全部显示/恢复默认”，并显示“内置 n / m、自定义 x / y”及隐藏语义说明）、自定义项列表（显示复选框 + 编辑/删除）与表单：方向表单字段为 ID（编辑时禁用）、名称、说明、检查点、分组（可选）、默认材料文本区（每行 `名称 | 原因 | status`，客户端解析为 `defaultMaterials` 数组）；工作方式表单为 ID（编辑时禁用）、名称、说明、方式要求、只评审复选框。删除前 `window.confirm`；保存/删除/切换显示调用 `postPreset()` 并直接用返回的 `state` 更新菜单和勾选状态。弹窗打开时 Esc/遮罩可关闭（操作中禁用），表单内按键通过 `stopPropagation` 避免触发输入框快捷键。
- 点击对齐/材料调用 `POST /dsh-align-gate/toggle`（body `{sessionId, target: "align"|"materials"}`）；方向菜单选择调用 `POST /dsh-align-gate/template`（body `{sessionId, template: "<id>"|"auto"|"none"}`，兼容 `lean-change`）；方式菜单选择调用 `POST /dsh-align-gate/workflow`（body `{sessionId, workflow: "<id>"}`）。都复用宿主同一套状态切换逻辑，不经过 composer，不读写草稿、引用 chip 或附件，不调用模型，不产生命令反馈。修复了旧版通过 `setDraft('/align')+submit()` 切换导致草稿被命令结算清空的问题。
- 生效时机：**方向**只设置会话默认值，对下一次 `align_restate` 生效，当前已确认需求卡不变；**工作方式**立即生效——`review` 在下一次工具调用就被只读门禁拦截，其它方式/标准模式在已放行任务中通过 `workflowPromptText()` 立即追加“当前工作方式”，若需求卡里记录了较早的方式还会注明覆盖关系。用户已选默认时模型应沿用；`auto` 方向要求模型显式选择并说明理由；只有用户确认后才改变。
- 写入路由（toggle/template/workflow/presets/save/presets/delete/presets/visibility）沿用 DSH 默认 Web 鉴权；要求 `content-type: application/json` 与 `x-dsh-align-gate: 1`，限制正文 8 KiB、`sessionId` ≤ 200 字符、参数枚举/ID 校验和每类 50 个上限。preset 路由额外校验 live session；save 返回 `{ok:true,state}`，delete 对内置项返回 400 `builtin-readonly`、不存在返回 404 `not-found`、校验失败返回 400 `invalid-preset` + `detail`；template/workflow 选到隐藏且不是当前会话选择的 id 返回 400 `hidden-template` / `hidden-workflow`；visibility 接受 `{kind, visible:[内置或自定义 id...]}` 或 `{kind, reset:true}`，非法/未知 id 返回 400 `invalid-visibility`。非法请求（405/403/415/400/404/413）不改变状态。
- 状态来自宿主只读路由 `GET /dsh-align-gate/state?sessionId=<id>`：返回 `{ok, mode, materialsMode, gateOpen, restated, pending, scheduleExempt, phase, template, templateGroupOrder, templateItemOrder, templates, workflow, workflows}`；`phase` 为 `off|waiting|restated|open|materials|exempt`；`pending` 为 `pre|mid|null`；`templates` 为 `{id,label,leaf,summary,group,custom,visible}` 列表（`group` 无分组时为 `null`；自定义项额外含 `cardLine`/`defaultMaterials`），`workflows` 为 `{id,label,summary,custom,visible}` 列表（自定义项额外含 `line`/`reviewOnly`）。`visible` 为 `false` 的项仍会返回，供管理弹窗展示，但菜单和提示词默认不列出。不返回对话、卡片或材料内容；默认 Web 鉴权；`cache-control: no-store`。
- 宿主通过 `ctx.inject(['webServer'], ...)` 可选注册 GET state 与 POST toggle/template/workflow/presets/save/presets/delete/presets/visibility 七条路由；没有 webServer/无 Web 的 profile 不影响宿主功能。客户端轮询约 2.5 秒，操作后额外在 250/800/1600ms 刷新；切换 `sessionId` 时清理旧会话的延迟刷新/忙碌定时器，并在异步返回时校验当前会话，避免旧会话状态覆盖新会话。无 session 时控件禁用；状态未知时控件禁用；失败时标题显示“上次操作失败，请重试”，不触碰草稿。
- 主题：控件使用 DSH `--dsw-alias-*` 令牌；自定义菜单/弹窗用 `--dsw-alias-bg-overlay` 背景和 `--dsw-alias-label-primary` 文字，输入框用 `--dsw-alias-bg-layer-1` + `label-primary`；主按钮必须用 DSH 的成对按钮 token：背景 `--dsw-alias-button-primary-fill`（hover 用 `--dsw-alias-button-primary-hover`），文字 `--dsw-alias-label-primary-foreground`（fallback `--dsw-alias-label-primary-inverted`）——深色主题下 `--dsw-alias-brand-primary` 本身是近白色，不能单独拿来当按钮底色，也不存在 `--dsw-alias-label-on-brand`。复选框 accent 使用 `--dsw-alias-button-info-fill`。没有令牌时回退到中性色/Canvas/CanvasText。字号 `max(11px,.78em)`；`prefers-contrast: more` 下降低禁用透明度并给未知状态圆点加轮廓。文案目前仅中文，不跟随 DSH locale。

## Config 与详情页

- 插件导出 `Config`（`@deepseek-ai/schemastery`）：`defaultMode`、`materialsMode`、题数/选项/长度上限、`maxMaterialItems`、`tokenEstimatePerChar`、`preAlignTools`、`exemptOrigins`、`exemptSchedule`、`remoteGuard` 等；DSH 配置编辑器可据此渲染。`maxRevisions` 写入对齐协议作为修改次数提示上限；达到后系统提示和 `needs_revision` 返回都会附加“先与用户确认是否继续调整”的收敛提示（软约束）。`exemptSchedule` 默认 `true`，设为 `false` 时定时交付仍按普通未放行会话走对齐门禁。`remoteGuard` 默认 `false`，开启后按上文的 shell 命令文本规则拦截远程操作。
- `defaultMode` 优先级：配置默认 > 旧状态迁移值；`/align default` 是运行时覆盖，配置默认再次改变时配置优先。设置 `materialsMode` 后，未设置会话覆盖的会话使用新默认。
- 本地 `link:` 安装需要插件目录有 `node_modules`（`pnpm install`），否则 `@deepseek-ai/schemastery` 无法解析。

## 省 token

- 插件自身不调用额外模型；全部是对齐状态机 + 原生问题卡。
- 客户端控件只轮询同源只读状态路由并调用同源 toggle/template/workflow 路由，不构造模型请求、不提交命令，也不读写 composer 草稿。
- 未在等待确认时不注入完整提示段：放行后是短指引 + 持久需求卡（材料门禁开启时加一行验收提示）+ 当前工作方式（非标准或与卡内记录不同时）；关闭且没有方向/非标准方式时不注入，否则注入 `offTemplateText()`。
- 工具可见性：`/align off` 时隐藏全部 `align_*`；对齐开启且材料门禁关闭时只隐藏 `align_materials`；材料门禁开启时四个对齐工具可见。由 `ctx.tools.restrict()` 在 Agent 级按需隐藏/恢复。
- 题目数、选项数、复述/问题/需求卡/材料项长度均有上限并自动截断；工具只回传紧凑 JSON。
- Provider 用量是 `assistant/message.usage` 上报值；重试/失败请求、缓存规则、折扣与账单以 provider 为准。插件注入是字数估算，不含工具 schema、系统提示其它部分、模型思考/输出，不能当作“净节省”。不接账单 API。

## 限制

- 纯文字回答/闲聊不走流程（只拦截工具调用）。
- 输入框旁控件需要 Web 客户端；卡片内仍不能上传文件（走主输入框/工作区）。
- 材料门禁是流程门禁：引擎在模型调用 `align_materials` 后锁工具，不能自动检测材料是否足够或真伪。
- `review` 为硬只读；`lean`/`consolidate`/`single` 的交付纪律是提示词/验收标准层面的软约束，模型仍可能提前写文档或漏记变更。
- 子会话（subagent）免对齐门禁、不能向用户弹卡，但**不免 `review` 只读门禁**（只读白名单在豁免判断前执行）。定时任务交付（`source.kind = "schedule"`）在对齐开启时自动豁免对齐门禁（可由 `exemptSchedule` 关闭），不免 `review`；如果某个自动化来源不使用 `source.kind = "schedule"`，仍需把它的 origin 加入 `exemptOrigins`。`review` 独立白名单不读取 `preAlignTools`，因此不会因为配置里加入写工具而放宽。
- DSH 版本：已验证 DSH `0.4.0-rc.2`（Windows x64）；`engines.dsh` 允许 `>=0.4.0-rc.2` 尝试安装，其它版本/平台暂未验证。
- 状态（版本 2：会话模式、方向、方式、材料覆盖、统计、usage 回退、持久需求卡、最近一次门禁用量、`scheduleExempt`、`remoteAllowed` 运行时标记）保存在 `$DSH_HOME/dsh-align-gate/state.json`，自定义方向/工作方式与显示设置保存在同目录 `presets.json`（v3：`visibleBuiltins` + `hiddenCustom`）；会话键使用 null 原型映射，`__proto__` 等 id 只作为自有键存储。从 `dsh-preflight` 版本迁回时，若 `$DSH_HOME/dsh-preflight` 中的 `state.json` / `presets.json` 比当前目录文件更新，会复制覆盖旧文件（旧备份不会覆盖新状态；旧目录留作备份）；显式配置了其它 `storageDir` 的不迁移。重启后已放行状态失效，需要重新确认（fail-closed），但需求卡、自定义预设、显示设置和未结束的定时豁免标记仍在。旧版本状态会迁移，旧 `defaultMode` 与配置默认不一致时保留旧值作为覆盖。读取 POST 正文时先收集 Buffer 再统一按 UTF-8 解码，避免多字节字符跨 chunk 被截断。
