# dsh-preflight（Preflight：开工前对齐与门禁）

[English README](README.en.md)

- 仓库：<https://github.com/shuizhaoTZH/dsh-preflight>
- 许可：MIT（作者 `shuizhaoTZH`）
- 分发：仅通过 GitHub 安装，**暂不发布 npm**
- 支持范围：仅 DSH `0.4.0-rc.2`（Windows x64 已验证）；其它 DSH 版本或平台暂不支持

DSH 的 Host 插件（带可选的 Web 客户端 UI）：在动手之前，先让 agent 用原生卡片**复述需求**并请你确认；材料门禁关闭时确认即**自动放行**，不再重复弹开工确认；只有真正存在决策点时才弹选择题；材料门禁开启时先检查开工材料。支持方向/工作方式（含“只评审”硬只读与自定义预设）、定时会话自动豁免、以及 `/align` 状态与用量统计。适合希望“目标明确、少返工”的场景，同时尽量节省 token。

插件自身**不调用任何模型**；所有交互都是状态机 + DSH 原生卡片。

## 功能

- **可选的开关**：全局/会话级对齐开关（`/align`）；卡片内还有“直接开始，不再提问”的单次放行。
- **输入框旁常驻开关/状态徽标**：通过 `conversation.input.right` 插槽显示两个独立选择器——**方向/阶段**与**工作方式**（在左）——以及两段式「对齐 / 材料」状态条（在右）。两个选择器都是自定义紧凑菜单，触发器只显示当前简短值（如“方向 不指定”“方式 轻量修改”），不再按最长选项撑宽原生下拉。方向菜单把 **Logisim 数字电路**（MIPS CPU/码表/存储器/通用逻辑）和**实验**（设计/报告/设计+报告）作为一级分组，鼠标悬停或键盘聚焦/点击分组时在侧边弹出子菜单；另有「不确定，由模型建议」「不指定方向」、软件和图纸。方式包括“默认（不启用工作方式）”、轻量修改、最终汇编、单版交付、只评审。方向/方式选择分别调用宿主 `POST /dsh-preflight/template`、`POST /dsh-preflight/workflow`，都**不经过输入框、不改写草稿/引用/附件**，也不调用模型。状态由只读本地路由 `GET /dsh-preflight/state` 提供，只返回模式、阶段、方向/方式 id 与选项说明（方向含 `group` 分组），不暴露对话/卡片/材料内容。材料门禁在对齐关闭时禁用；轮询约 2.5 秒一次。
- **需求复述确认**（`align_restate`）：goal / deliverables / boundaries / acceptance 四段式复述；用户可确认、要求修改（反馈自动并入下一次复述）、直接开始或取消。材料门禁关闭时，用户确认复述即**自动放行**（返回 `started`），不再弹第二次开工确认；材料门禁开启时先走材料检查，检查通过/跳过/按假设继续后同样自动放行。
- **方向/阶段**（显式选择，不猜；`template` 字段仍为兼容的 wire/state 名）：`lab-report`（实验 · 实验报告）、`experiment-design`（实验 · 实验设计）、`experiment-both`（实验 · 设计+报告）、`mips-design`（Logisim 数字电路 · MIPS CPU）、`logisim-timer`（码表/计时器）、`logisim-memory`（存储器）、`logisim-general`（通用数字逻辑）、`software`（软件/插件/程序）、`drawing`（图纸/工程）。模型可在 `align_restate` 传 `template`，用户可用 `/align area <id>`（兼容 `/align template <id>`）或下拉设置；用户已选固定方向时模型不得静默覆盖。复述卡会显示方向名称、summary 和检查点；方向只追加检查点与默认材料清单，不替代用户需求。
- **工作方式**（与方向独立，可自由组合）：`standard` 默认（不启用工作方式）、`lean` 轻量修改（最后补文档）、`consolidate` 最终汇编（多轮修改合并）、`single` 单版交付（只留一个版本）、`review` 只评审（不改文件）。`standard` 不额外套用交付纪律，闲聊/询问直接回答，普通任务按默认方式执行；对齐关闭且没有方向时不会注入任何提示词，`review` 才是只读重模式。`lean` 先改并验证、文档最后一次性局部更新；`consolidate` 每轮只记简短变更账本，最后合并为一份权威文档并清理过期/矛盾版本；`single` 始终就地修改同一交付文件；`review` 只读分析并给出问题/建议。用户可用 `/align workflow <id>` 或“方式”下拉设置。
- **自定义方向/工作方式（CRUD，第一版）**：方向/方式菜单底部有“管理自定义…”，打开弹窗可新增、编辑、删除自定义方向与工作方式；内置项只读。自定义方向字段：ID、名称、说明、检查点、分组（可选）、默认材料（每行 `名称 | 原因 | have/missing/optional`，缺少 status 按 `missing`，最多 `maxMaterialItems` 项）；自定义工作方式字段：ID、名称、说明、方式要求、是否“只评审（不改文件）”（勾选后复用现有硬只读门禁）。ID 需为 2–32 位小写字母/数字/连字符、字母开头，不能与内置或保留值（`auto` / `none` / `lean-change`）冲突；每类最多 50 个。自定义项保存在 `$DSH_HOME/dsh-preflight/presets.json`（所有会话共享、重启保留）；保存/删除分别调用 `POST /dsh-preflight/presets/save` 与 `POST /dsh-preflight/presets/delete`。删除自定义项会清理使用它的会话默认引用，不改历史需求卡。编辑时 ID 不可改；不支持导入导出文件或独立配置页。
- **`review` 是硬只读**：无论对齐是否放行，引擎都会拦截写文件、修改命令、子代理等非只读工具，只允许读取/搜索/对齐/待办类工具；要实际修改必须由用户切换方式。它使用**独立的只读白名单**，不会因为 `preAlignTools` 里加入了写工具或会话来源是子会话而放宽。
- **定时/自动化会话自动豁免**：DSH 定时任务投递的消息带 `source.kind = "schedule"`（新会话和复用会话都一样）。对齐开启时，该会话自动标记为 `scheduleExempt`：不弹复述/材料/开工卡、放行执行类工具、隐藏 `align_*` 工具，系统提示跳过对齐协议但仍注入当前方向/工作方式的工作清单（`offTemplateText`）。下一条普通用户消息、`/align on|off|reset` 或输入框旁对齐开关会清除豁免并恢复门禁。豁免只针对对齐门禁，`review` 只读门禁仍优先拦截。可用配置 `exemptSchedule: false` 关闭该行为。
- **「不确定，由模型建议」方向**：选择后，模型必须在 `align_restate` 中显式选择方向 id 或 `none`，在复述卡中说明理由；省略 `template` 会被工具拒绝。它只在对齐开启时生效；对齐关闭时忽略。工作方式仍由“方式”独立决定。
- **已确认需求卡持久注入**：复述确认后，把四段内容压缩成精简卡（默认总计约 640 字）写入状态文件；放行后作为系统提示的一部分持续注入，**上下文压缩或 DSH 重启后仍在**（重启后门禁仍 fail-closed，需求卡标为“上次对齐的需求卡，仅供参考”）。
- **材料门禁 v1**（默认关闭，`/align materials on` 或配置 `materialsMode: on` 开启）：
  - `align_materials`（`stage=pre`）：复述确认后、开工前检查必需/可选材料；材料清单卡可按所选方向预设的默认清单生成，也可由模型按任务填写。
  - 途中补料（`stage=mid`）：模型发现缺关键材料/歧义时调用；当前任务暂停，执行类工具重新上锁，用户补充、按假设继续或取消后才恢复。
  - 材料分类写得更具体：**文件模板/格式样例**（PPT/Word/图纸/代码骨架等，可选）、**课程规范/评分标准**、**原始数据/源码/实验记录/testbench**、**实验讲义/参考教材**、**Logisim 元件/子电路限制**等；所有内置方向都默认带一个可选的“文件模板/格式样例”。
  - 文件上传走**主输入框**或工作区，卡片本身不接收文件；用户上传后模型再次调用 `align_materials` 重新检查。
  - 开启材料门禁后，最终回复要按验收标准输出“## 成果验收单”（✅/⚠️/❓ + 证据/假设/未验证项）；`/align standard` 可随时打印本任务的验收标准。
- **结构化问题**（`align_questions`）：默认最多 4 道题（可配置 1–6 道），每题默认最多 4 个选项（可配置 2–6 个），支持多选、自定义输入、`(推荐)` 预选。确认复述/材料后已自动放行；**只有确实存在会影响做法的决策点时才调用**；问题卡仍会自动附加“开工确认”题（提供继续/修改/取消），选了“确认开工”才保持放行。没有决策点请直接执行，**不要调用 `align_start` 重复确认**。
- **`align_start` 仅作恢复/可选确认**：当复述已确认但门禁尚未放行（例如问题卡被关闭后）时，可再次用简短执行摘要请求确认并放行；已自动放行的任务调用它会返回 `already_open`，不会弹多余的确认卡。用户说“继续”等延续消息也直接继续执行，不再调用 `align_start`。
- **引擎级门禁**：未放行前，`ctx.tools.guard()` 会拒绝所有有副作用的工具调用（只读工具与对齐工具除外），不是只靠提示词让模型自觉。中途材料暂停同样走这把门禁；`review` 工作方式会持续只读拦截，且只读允许清单固定，不受 `preAlignTools` 或子会话豁免影响。
- **原生卡片交互**：所有确认与提问仍走 DSH 自带的 `ask_user_question` 卡片（多题分页、选项、多选、自定义输入、推荐项、跳过）；只额外注册一个输入框旁客户端插槽，不替换卡片。
- **图形化配置**：插件导出 `Config` schema，DSH 插件详情页/配置编辑器可直接修改默认开关、题数、选项数、长度上限、材料门禁开关等。
- **双口径 token 统计**（`/align stats`）：
  - **Provider 真实用量**：读取 `assistant/message.usage`（未命中输入/缓存读/缓存写/输出/合计/请求数）；有 `Session.snapshotEvents()` 时统计本会话完整日志，否则统计本插件开始记录后的数据。另给“最近一次对齐/材料门禁周期”的 provider 用量增量。
  - **插件注入估算**：按复述/问题/选项/摘要/材料清单/模板字数 × `tokenEstimatePerChar` 粗估，并给出等待/放行/关闭三种状态的每步提示词参考量。
  - 两者分开显示，明确标注“真实上报”与“字数估算”；不接账单、不报货币费用。
- **省 token 设计**：插件不调用辅助模型；对齐完成后系统提示段缩短为短句 + 需求卡；关闭状态若没有方向/非标准方式则不注入提示词段，并隐藏对齐工具；材料门禁关闭时仅隐藏 `align_materials`；关闭时隐藏全部 `align_*` 工具（用 `ctx.tools.restrict()`，Agent 级）。问题数、选项数、复述/卡片/材料长度都有上限。
- **状态反馈**：`/align status` 显示当前模式、门禁阶段、材料门禁、方向、方式与统计；`/align stats` 显示 provider 用量与插件估算。
- **持久化**：会话模式、方向、方式、材料结果、统计与需求卡写入 `$DSH_HOME/dsh-preflight/state.json`；重启后门禁 fail-closed（需要重新确认一次），但已确认需求卡仍在。旧 `lean-change` 模板状态会在加载时迁移为 `workflow: lean`、方向为空。旧版默认目录 `$DSH_HOME/dsh-align-gate` 的 `state.json` / `presets.json` 会在新目录文件缺失时一次性复制到新目录（不覆盖已有文件，旧目录留作备份）。

## 安装

要求：DSH **`0.4.0-rc.2`**（仅支持该版本；在 Windows x64 上验证）和 Node.js `>=22`。

- 克隆仓库：`git clone https://github.com/shuizhaoTZH/dsh-preflight.git`，在目录内执行 `pnpm install`，再在 DSH 插件管理器中添加本目录（或按当前 DSH 版本支持的本地 bundle 安装方式接入）。`cordis.patch.yml` 会插入 `preflight` 行。
- 或通过 DSH 插件管理器直接安装本 GitHub 仓库（暂不提供 npm 包）。
- 安装后默认开启对齐、默认关闭材料门禁；Web 客户端 UI 是可选的，headless profile 仍可使用 Host 功能。
- 本项目未提供自定义图标文件，DSH 会使用默认插件图标；这不影响安装或功能。

## 使用

安装后默认开启对齐、默认关闭材料门禁。`/align` 命令：

```
/align                              切换本会话对齐开关
/align on|off                       本会话开启/关闭
/align status                       查看模式、门禁、材料门禁、方向/方式、本会话统计
/align stats                        双口径 token 统计
/align standard                     查看本任务的成果验收标准
/align reset                        清除会话模式覆盖，回到全局默认
/align default on|off               设置全局对齐默认（未覆盖的会话生效）
/align materials                    切换本会话材料门禁
/align materials on|off             明确开启/关闭材料门禁
/align materials reset              清除材料门禁会话覆盖，回到配置默认
/align materials status             查看材料门禁状态
/align area                         列出方向/阶段（同 /align template list）
/align area <id>                    设置会话方向（如 mips-design / logisim-timer / experiment-both / software）
/align area auto                    方向设为“由模型建议”（需开启对齐；关闭时忽略）
/align area none                    清除方向
/align area delete <id>             删除自定义方向（内置项拒绝）
/align workflow                     列出工作方式
/align workflow <id>                设置工作方式（standard / lean / consolidate / single / review）
/align workflow delete <id>         删除自定义工作方式（内置项拒绝）
/align template <id>                旧命令/旧模板名兼容别名；lean-change 会迁移为 workflow lean
```

在开启状态的会话中，处理新任务时模型会先调用 `align_restate` 弹复述确认卡：

1. **确认无误，继续** → 材料门禁关闭时直接自动放行，可以直接执行；有决策点再调用 `align_questions`（问题卡仍带“开工确认”题）。材料门禁开启时先调用 `align_materials`（stage=pre），材料确认/跳过/按假设继续后自动放行。
2. **需要修改** → 在输入框里写清楚差异；模型会把反馈并入新版复述后再次确认，不会先动手。
3. **直接开始，不再提问** → 立即放行（跳过材料/问题门禁）。
4. **取消本次** → 停止。

“继续/好的/ok”等短延续消息不会重新锁定已经放行的任务；新的任务消息会重新进入对齐。材料暂停期间用户发来的“已上传”等消息不会重置复述，而是留给模型重新检查材料。

### 材料门禁怎么用

1. `/align materials on`（或插件配置里 `materialsMode: on`）。
2. 模型复述并确认后，会弹“开工材料”卡：列出已有/缺失/可选材料，选项为“材料已齐，继续”“我马上去补充材料”“没有材料，按通用版本继续”“取消本次”。选“材料已齐，继续”或“没有材料，按通用版本继续”后自动放行直接执行（无需再点开工确认）；有决策点再走 `align_questions`。
3. 选“我马上去补充材料”后，**把文件拖进聊天主输入框并发送消息**（或把文件放进工作区并告诉模型路径）；模型重新检查，材料齐了才能继续。
4. 任务中途模型发现缺材料/歧义，会调用 `align_materials`（stage=mid）暂停；可选择补齐、按假设继续（假设写入验收单）或取消。
5. 完成后最终回复会带“成果验收单”；也可以随时 `/align standard` 查看验收标准和材料缺口。

注意：材料门禁是**流程门禁**，不自动验证材料真伪；模型自行判断材料是否足够并重查。图省事可随时 `/align materials off`。

### 输入框旁的开关/徽标

- 位置：`conversation.input.right` 插槽，紧邻提交按钮；从左到右是独立的「方向 [菜单]」、「方式 [菜单]」、「● 对齐 开/关」、「● 材料 开/关/待补」。对齐关闭时材料段禁用并显示 `—`；材料等待补充时显示「待补」和琥珀色圆点；没有方向时触发器显示“不指定”。
- 两个菜单都通过 `createPortal(menu, document.body)` 挂到页面根节点，再按触发器 `getBoundingClientRect()` 用 `position: fixed` 弹在上方：DSH 的输入区 `.composerSeat` 带 `will-change: transform`，会劫持 `fixed` 的定位基准，必须 portal 才能与触发器对齐。若 `react-dom`/`createPortal` 不可用，则回退为相对 `.dag-picker-wrap` 的 `position: absolute` 内联菜单。点击外部（触发器或菜单内都算内部）、按 Esc、滚动或调整窗口大小会自动关闭；子菜单根据视口右侧剩余空间自动向左或向右展开。打开菜单时焦点进入第一项，↑/↓ 在菜单项间移动（分组会随聚焦展开子菜单），Esc 先收起子菜单再关闭菜单。`@media (max-width:720px)` 时隐藏触发器里的“方向/方式”小标签，只保留当前值以继续省空间。
- 点击对齐/材料调用 `POST /dsh-preflight/toggle`（body `{sessionId, target: "align"|"materials"}`）；方向菜单选择调用 `POST /dsh-preflight/template`（body `{sessionId, template: "<id>"|"auto"|"none"}`）；方式菜单选择调用 `POST /dsh-preflight/workflow`（body `{sessionId, workflow: "standard"|"lean"|"consolidate"|"single"|"review"}`）。三者复用与 `/align` 相同的内存/状态切换逻辑，不读写 composer，因此不会清空草稿或丢引用/附件。`/align area`、`/align template`（旧别名）、`/align workflow` 命令仍可手动使用。
- 关闭对齐时：固定方向会作为工作清单注入系统提示；非标准工作方式（lean / consolidate / single / review）也会通过 `offTemplateText` 注入并生效，只是不会弹复述卡、问题卡或材料检查；`review` 会持续触发只读工具门禁。方向 `auto` 此时不生效，菜单项显示“（需开启对齐）”；重新开启对齐后恢复。材料门禁仍依附于对齐流程，方向预设里的默认材料只在对齐 + 材料门禁开启时才会弹卡索要。
- 生效时机：**方向**只对下一次复述生效，不改已确认需求卡；**工作方式**立即生效——切到 `review` 后下一次工具调用就会被只读门禁拦截，切到其它方式或 `standard` 后已放行任务的系统提示会立刻追加“当前工作方式”并说明需求卡里保存的是较早方式（若不同）。对齐开启且已放行的提示词也会随当前方式更新。
- 全部写入接口（toggle/template/workflow/presets/save/presets/delete）沿用 DSH 默认 Web 鉴权（非 anonymous），要求 `content-type: application/json` 和 `x-dsh-preflight: 1` 自定义头（跨站表单会触发 CORS 预检而无法直接调用），并限制正文 8 KiB、`sessionId` 长度、参数枚举/ID 规则；失败时不改变状态。GET 状态路由仍为只读。
- 状态由宿主只读路由 `GET /dsh-preflight/state?sessionId=...` 提供，约 2.5 秒轮询；返回 `mode`、`materialsMode`、`gateOpen`、`restated`、`pending`（`pre`/`mid`/null）、`scheduleExempt`、`phase`（`off|waiting|restated|open|materials|exempt`）、`template`（当前方向 id / `auto` / null）、`templates`（方向列表，含 summary、`group` 分组和 `custom` 标记；自定义项额外含 `cardLine` 与 `defaultMaterials` 供编辑）、`workflow`（当前工作方式）、`workflows`（工作方式列表，含 summary、`custom`；自定义项额外含 `line` 与 `reviewOnly`）等非敏感字段，不返回对话、材料或卡片正文。对齐段在 `scheduleExempt` 时显示“自动”。
- 手写客户端 bundle（`client.js`，DSH `__ModuleLoader__` 格式），不需要构建链；在无 Web 客户端或 headless 的 profile 中宿主照常工作，只是没有这个 UI。没有 `sessionId` 时控件禁用；操作失败时按钮/菜单标题提示“上次操作失败，请重试”，草稿不受影响。
- 主题与可访问性：边框、背景、文字、圆点状态和警告文字使用 DSH Theme 的 `--dsw-alias-*` 令牌（浅色/深色/自定义主题自动跟随）；自定义菜单用 `--dsw-alias-bg-overlay` 背景和 `--dsw-alias-label-primary` 文字，菜单项有 `role="menu"`/`menuitemradio`、`aria-expanded`、`aria-checked`，可用 Tab/Enter/Space 操作，Esc 关闭子菜单或整个菜单，方向子菜单支持左右方向键。弹窗的“保存”主按钮使用成对的 `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` 与 `--dsw-alias-label-primary-foreground`（深色下是浅底深字、浅色下是深底浅字），不再单独拿 `--dsw-alias-brand-primary` 当背景而配一个不存在的文字 token；“只评审”复选框使用 `--dsw-alias-button-info-fill` 作为 `accent-color`。令牌不存在时使用中性/系统色回退。字号使用 `max(11px, 0.78em)` 跟随 DSH 字体缩放；高对比模式提高禁用项透明度。
- 自定义管理弹窗：通过 portal 挂到 `document.body`，包含“方向 / 工作方式”两个页签、自定义项列表（编辑/删除）与表单；删除前会浏览器确认，保存/删除后直接用返回的 state 刷新菜单。弹窗支持 Esc、点击遮罩关闭（操作中禁用）；表单错误直接显示服务端返回的校验说明。内置项不出现在可编辑列表，只显示说明。

## 配置（`cordis.patch.yml` 的 `preflight` 行 config，或插件详情页）

| 键 | 默认 | 说明 |
|---|---|---|
| `defaultMode` | `on` | 全局对齐默认。配置编辑器改动在重载后优先生效；`/align default` 是运行时覆盖，直到配置默认再次改变 |
| `materialsMode` | `off` | 材料门禁默认开关（会话可用 `/align materials` 覆盖） |
| `maxQuestions` | `4` | 每次 `align_questions` 最多题数（1–6） |
| `maxOptions` | `4` | 每题最多选项数（2–6） |
| `maxRevisions` | `3` | 同一轮对齐修改次数提示上限（1–20）；写入协议，达到后提示模型先与用户确认收敛（软约束，不阻止用户继续修改） |
| `maxQuestionChars` | `240` | 单题文字上限 |
| `maxOptionChars` | `60` | 单个选项 label 上限 |
| `maxRestatementChars` | `600` | 复述/摘要每个字段上限 |
| `maxCardChars` | `640` | 持久需求卡总长度上限（平均分到四段；不改变完整复述） |
| `maxMaterialItems` | `5` | 一次材料检查最多列几项（1–8） |
| `tokenEstimatePerChar` | `0.7` | 插件注入估算系数（token/字）；不是 provider 计费 |
| `preAlignTools` | `read, glob, grep, web_search, web_fetch, todo_write, ask_user_question` | 放行前额外允许的只读/安全工具；对齐工具（含 `align_materials`）始终允许 |
| `exemptOrigins` | `["subagent"]` | 免门禁的会话 origin（子会话不能弹卡） |
| `exemptSchedule` | `true` | 自动定时任务交付（`source.kind=schedule`）的会话自动豁免对齐门禁；`false` 时仍按普通会话走对齐；不影响 `review` 只读门禁 |
| `sectionOrder` | `10420` | 提示词段顺序 |
| `storageDir` | `$DSH_HOME/dsh-preflight` | 状态文件目录 |

## 省 token 与统计口径

- 对齐期间注入完整协议段（约 1000 字 + 材料门禁说明约 300 字，若开启）；放行后换成短句 + 持久需求卡 + 当前工作方式（非标准或与卡内记录不同时）；`/align off` 时若没有固定方向/非标准工作方式则提示段为空，否则仍注入对应说明；子会话不注入本插件的提示段。
- `/align off` 时隐藏全部 `align_*` 工具；`/align on` 且材料门禁关闭时隐藏 `align_materials`，材料门禁开启时四个工具均可见。由 `ctx.tools.restrict()` 在 Agent 级生效，`/align` 命令或配置切换后自动同步。
- 插件不发起辅助模型请求。
- 问题数与选项数有上限；复述、选项、卡片、材料项会被截断到可配长度；问题答案只回传 `{id, selected, custom?}`。
- **Provider 用量**来自 `assistant/message.usage`（真实上报），不是插件自算；重试/失败请求、缓存规则、折扣与最终账单以 provider 为准。`snapshotEvents()` 不可用时退化为本插件记录的数据。
- **插件注入估算**是字数 × 系数，不是 tokenizer；不含工具 schema、系统提示其它部分、模型思考/输出，也不能当作“净节省”。`/align stats` 不接任何计费/账单 API。

## 已知限制

- 卡片内不能上传文件（宿主卡片接口只回传选项/自定义文字）；材料上传走主输入框/工作区。
- 方向/方式菜单现在同时包含内置与自定义项；第一版限制：只支持通过弹窗/HTTP 路由做增删改，不支持导入导出、独立配置编辑器页面或自定义项改 ID；内置项不可编辑/删除；自定义项每类最多 50 个，`presets.json` 中不合法的旧条目加载时会被忽略。
- 客户端控件文案目前为中文，不跟随 DSH 界面语言自动切换；极窄侧栏配合超大字体时工具栏仍可能拥挤，需要按实际主题/布局验证。菜单用固定定位向上弹出，视口高度很小或滚动时可能被关闭。
- `lean` 的“最后补文档”和 `consolidate` / `single` 的交付纪律是提示词/验收标准层面的软约束，不是工具硬门禁；模型仍可能提前写文档或漏记变更。`review` 则有引擎级只读拦截（独立固定白名单），但仍放行只读/搜索/对齐/待办类工具。
- 材料门禁靠模型主动调用 `align_materials` 发现缺料；引擎只能在它调用后锁住执行工具，不能自动判断材料是否足够。
- 对齐门禁只拦截工具调用；纯文字问答不强制走复述（闲聊直接回答）。
- `subagent` 会话免对齐门禁（不免 `review`）；定时/自动化交付的会话现在自动豁免对齐门禁（`exemptSchedule: true` 时），无需为了定时任务手动 `/align off`；下一条普通用户消息会恢复门禁。如果某个自动化来源不使用 DSH 的 `source.kind = "schedule"`，仍需将其 origin 加入 `exemptOrigins` 或关闭该会话对齐。
- 持久需求卡是精简版（每段约 1/4 `maxCardChars`），完整复述仍在本轮工具结果/历史里。
- 客户端开关/徽标、方向/方式菜单和自定义管理弹窗需要 Web 客户端与 `conversation.input.right` 插槽；当前仅支持并验证 DSH `0.4.0-rc.2`（Windows x64），其它 DSH 版本或平台未测试也不承诺兼容。
- 本地以 `link:` 安装时需要先在插件目录安装依赖（`pnpm install`，至少 `@deepseek-ai/schemastery`）；用插件管理器从本仓库安装时按插件管理器的依赖安装流程处理。

## 开发 / 测试

```bash
pnpm install          # 本地 link 开发需要 @deepseek-ai/schemastery
node --check index.js
node --check client.js
node test/flow.test.mjs
```

（CI 直接运行 `node test/flow.test.mjs`；若本地受限沙箱无法启动 `node --test` 子进程，也直接运行该测试文件即可。）

## 隐私、安全与开源发布

- **本地状态**：会话状态位于 `$DSH_HOME/dsh-preflight/state.json`，其中保存会话模式、方向/方式、材料结果、统计、以及**压缩后的需求卡文本**（目标、交付物、范围边界、验收标准）；自定义方向/工作方式位于同目录 `presets.json`。从旧版升级时会从 `$DSH_HOME/dsh-align-gate` 复制缺失的 `state.json` / `presets.json` 到新目录（旧目录保留为备份）。删除这两个文件即可重置本地状态。客户端只向同源状态路由发 GET、向同源 toggle/template/workflow/presets 路由发 POST，不向外部发送数据，不带遥测，不需要任何 API Key；POST 不携带草稿、引用、附件或对话内容。
- **最小权限**：状态/toggle/template/workflow/presets 路由默认使用 DSH Web 鉴权（不设 `anonymous`），只暴露模式、方向、方式与自定义预设；POST 另需 JSON content-type、自定义头、8 KiB 正文上限和参数/ID 校验；会话状态的键使用 null 原型存储，不会把 `__proto__` 之类的会话 id 写到 `Object.prototype`。工具执行门禁仍由 Host 的 `ctx.tools.guard()` 负责，其中 `review` 方式是独立只读白名单，客户端按钮不是授权边界。
- **依赖与源码**：`@deepseek-ai/schemastery` 声明在 `dependencies`，锁文件已提供；`node_modules` 不入库。`client.js` 是可直接加载的模块格式源码，不含压缩/生成物。
- **分发与支持**：MIT 许可；GitHub 仓库 <https://github.com/shuizhaoTZH/dsh-preflight>；暂不发布 npm（保持 `private: true`）；当前只支持 DSH `0.4.0-rc.2`，不承诺其它版本或平台；无自定义图标，使用 DSH 默认图标。
