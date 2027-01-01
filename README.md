# dsh-align-gate（先对齐再开工）

[English README](README.en.md)

- 仓库：<https://github.com/shuizhaoTZH/dsh-align-gate>
- 许可：MIT（作者 `shuizhaoTZH`）
- 分发：GitHub 仓库与 npm 包 `dsh-align-gate`
- 支持范围：已验证 DSH `0.4.0-rc.2`（Windows x64）；`engines.dsh` 允许 `>=0.4.0-rc.2` 尝试安装，但其它 DSH 版本或平台暂未验证

DSH 的 Host 插件（带可选的 Web 客户端 UI）：在动手之前，先让 agent 用原生卡片**复述需求**并请你确认；材料门禁关闭时确认即**自动放行**，不再重复弹开工确认；只有真正存在决策点时才弹选择题；材料门禁开启时先检查开工材料。支持方向/工作方式（含“只评审”硬只读与自定义预设）、定时会话自动豁免、以及 `/align` 状态与用量统计。适合希望“目标明确、少返工”的场景，同时尽量节省 token。

插件自身**不调用任何模型**；所有交互都是状态机 + DSH 原生卡片。

## 界面预览

| 需求确认卡 | 选项卡 |
| --- | --- |
| <img src="docs/images/restatement-card.png" alt="需求确认卡" width="420"> | <img src="docs/images/options-card.png" alt="选项卡" width="420"> |

| 方向菜单（含专业分组） | 工作方式菜单 |
| --- | --- |
| <img src="docs/images/direction-menu-groups.png" alt="方向菜单" width="280"> | <img src="docs/images/workflow-menu.png" alt="工作方式菜单" width="213"> |

| 管理预设：内置预设勾选 | 管理预设：更多专业分组 |
| --- | --- |
| <img src="docs/images/preset-manager-builtins.png" alt="管理预设内置预设勾选" width="420"> | <img src="docs/images/preset-manager-groups.png" alt="管理预设更多专业分组" width="420"> |

| 选择题卡（含推荐项与自定义回答） |
| --- |
| <img src="docs/images/scope-question-card.png" alt="选择题卡" width="420"> |

## 功能

### 开工前对齐

- `/align` 提供全局/会话级对齐开关；复述卡上的“直接开始，不再提问”可单次跳过后续流程。
- `align_restate` 用 goal / deliverables / boundaries / acceptance 四段式复述需求，由用户确认。
- 材料门禁关闭时，确认复述即**自动放行**（返回 `started`），不再弹第二次开工确认。
- 材料门禁开启时，先检查材料；材料就绪、跳过或按假设继续后同样自动放行。
- 只有确实存在决策点时，模型才调用 `align_questions`；没有决策点直接执行，不需要 `align_start`。

### 方向与工作方式

- 方向和方式相互独立，可自由组合；通过输入框旁菜单或 `/align area`、`/align workflow` 设置。
- **方向**（`template` 字段）：内置 28 个方向——原有实验（报告/设计/设计+报告）、Logisim 数字电路（MIPS CPU/码表计时器/存储器/通用逻辑）、软件/插件/程序、图纸/工程；新增学术（论文/文献综述、开题/项目申报、答辩/汇报）、数据（数据分析/报表、数学建模）、工程（电子/嵌入式、机械/CAD、建筑/土木/结构）、商业（市场/商业分析、财务/审计、产品/项目）、法律（合同审查/起草、合规/隐私）、教学（教案/课件、出题/试卷）、内容（翻译/本地化、文案/脚本）、其他（专利/检索答复、竞赛/计划书）。默认菜单显示 16 个（原有 9 个 + 论文、数据分析、电子/嵌入式、机械/CAD、建筑/土木、市场/商业分析、合同审查），其余 12 个内置方向在“管理预设…”中勾选启用。另有“由模型建议”和“不指定方向”。每个方向附带简短检查点和默认材料清单。
- **工作方式**：`standard` 默认（不启用工作方式）、`lean` 轻量修改（最后补文档，默认不自动提交/推送）、`consolidate` 最终汇编（多轮合并）、`single` 单版交付（只留一个版本）、`review` 只评审（不改文件）。`standard` 是默认轻量模式；`review` 才是只读重模式。`standard`/`lean`/`consolidate`/`single` 都默认只在本地修改和验证，不自动 `git commit`/`git push`、打 tag、创建 GitHub Release 或发布 npm；只有用户明确要求“提交/推送/发布”时才执行对应操作。该 Git/远程规则作为全局提示统一注入，不写进各工作方式说明，自定义工作方式同样继承。
- **预设管理**：从菜单“管理预设…”打开弹窗，可新增、编辑、删除自定义方向与工作方式，也可勾选内置或自定义预设是否显示在菜单（支持“全部显示/恢复默认”）。隐藏后不再允许通过 `/align area`、`/align workflow`、POST 路由或新的显式 `template` 选择；已有会话的当前选择保留并继续生效，重新选择需先在弹窗里勾选启用。隐藏不删除预设。若全部隐藏，菜单仍保留“不指定”/当前已选项，提示词和列表会显示兜底提示。自定义项和显示设置保存在 `$DSH_HOME/dsh-align-gate/presets.json`，所有会话共享、重启保留。字段与第一版限制见[已知限制](#已知限制)。

### 门禁与安全

- **引擎级工具门禁**：未放行前只允许只读工具与对齐工具；由 `ctx.tools.guard()` 强制执行，不是只靠提示词。
- **只评审硬只读**：`review` 使用独立白名单，即使对齐已放行、`preAlignTools` 配置了写工具或属于子会话，也会拦截写文件、修改命令、子代理等副作用工具。
- **可选远程硬门禁（默认关闭）**：配置 `remoteGuard: true` 后，shell 工具（`pwsh` / `bash` 等）中的 `git push`、`npm publish`、`pnpm publish`、`yarn publish`、`gh release create` 会被引擎拦截；需在当前会话执行 `/align remote allow` 授权，`/align remote revoke` 撤销，`/align reset` 也会清除授权。默认关闭，不改变现有提示词流程；只基于命令文本匹配，不覆盖非 shell 执行路径。
- **定时/自动化会话自动豁免**：定时任务投递的会话自动跳过对齐门禁（`scheduleExempt`），下一条普通用户消息或显式切换对齐后恢复；`review` 只读仍优先。可用 `exemptSchedule: false` 关闭。

### 材料与澄清

- **材料门禁（可选，默认关闭）**：`align_materials` 检查开工前必需/可选材料，清单可来自方向默认项或模型填写；支持任务中途补料。文件上传走主输入框或工作区，卡片本身不接收文件。
- **结构化问题**（`align_questions`）：默认最多 4 道题（可配置 1–6 道），每题默认最多 4 个选项（可配置 2–6 个），支持多选、自定义输入和推荐项；问题卡末尾仍带“开工确认”题（开工/修改/取消）。
- 材料门禁开启时，交付前按验收标准输出“## 成果验收单”（✅/⚠️/❓ + 证据/假设/未验证项）；可用 `/align standard` 查看当前验收标准。

### 界面与状态

- **输入框旁控件**：Web 客户端通过 `conversation.input.right` 插槽显示方向/方式菜单和对齐/材料状态条；不经过输入框，不改写草稿、引用或附件。详见[输入框旁的开关/徽标](#输入框旁的开关徽标)。
- **需求卡持久化**：复述确认后压缩成需求卡写入状态；重启后门禁 fail-closed，但需求卡和自定义预设保留。
- **原生卡片**：复述、问题、材料确认均走 DSH 自带卡片，不替换卡片组件。
- **图形化配置**：导出 `Config` schema，可在插件详情/配置编辑器修改默认开关、题数/选项数、长度上限、材料门禁等。
- **状态反馈**：`/align status` 查看模式、阶段、材料门禁、方向/方式；`/align stats` 查看用量统计。

### Token 统计

- **Provider 真实用量**：汇总 `assistant/message.usage` 的请求数、缓存读写、输入/输出与合计，并显示最近一次对齐/材料门禁周期的用量增量。
- **插件注入估算**：按复述/问题/选项/摘要/材料清单/模板字数 × `tokenEstimatePerChar` 粗估等待/放行/关闭三种状态的提示词量；不是 tokenizer，也不接计费 API。
- 插件自身不调用辅助模型；关闭对齐且没有方向/非标准方式时不注入提示词段，`/align off` 时隐藏全部 `align_*` 工具。

## 安装

### 要求

- DSH **`0.4.0-rc.2`**（已验证；`engines.dsh` 允许 `>=0.4.0-rc.2` 尝试安装其它版本，但暂未验证）
- Node.js `>=22`

### 安装方式

1. 克隆仓库：`git clone https://github.com/shuizhaoTZH/dsh-align-gate.git`
2. 进入目录执行 `pnpm install`（本地 `link:` 安装需要 `@deepseek-ai/schemastery` 等依赖）
3. 在 DSH 插件管理器中添加本目录，或按当前 DSH 版本支持的本地 bundle 流程接入；`cordis.patch.yml` 会插入 `align-gate` 行
4. 也可以通过 DSH 插件管理器安装 npm 包 `dsh-align-gate`（发布后可用），或直接从本 GitHub 仓库安装

### 默认行为

- 安装后默认**开启对齐**、默认**关闭材料门禁**
- Web 客户端 UI 是可选的；headless profile 仍可使用 Host 功能
- 未提供自定义图标，DSH 使用默认插件图标，不影响安装或功能

## 使用

### 命令速查

**对齐与状态**

```text
/align                              切换本会话对齐开关
/align on|off                       本会话开启/关闭
/align status                       查看模式、门禁、材料门禁、方向/方式、本会话统计
/align stats                        双口径 token 统计
/align standard                     查看本任务的成果验收标准
/align remote [allow|revoke|status] 可选远程硬门禁的授权/撤销/状态
/align reset                        清除会话模式覆盖，回到全局默认
/align default on|off               设置全局对齐默认（未覆盖的会话生效）
```

**材料门禁**

```text
/align materials                    切换本会话材料门禁
/align materials on|off             明确开启/关闭材料门禁
/align materials reset              清除材料门禁会话覆盖，回到配置默认
/align materials status             查看材料门禁状态
```

**方向与工作方式**

```text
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

### 复述确认后的流程

1. **确认无误，继续**
   - 材料门禁关闭：直接自动放行，可以执行；有决策点再调用 `align_questions`
   - 材料门禁开启：先调用 `align_materials`（`stage=pre`），材料确认、跳过或按假设继续后自动放行
2. **需要修改**：在输入框写清差异，模型把反馈并入新版复述后再次确认，不会先动手
3. **直接开始，不再提问**：立即放行，跳过材料/问题门禁
4. **取消本次**：停止

“继续 / 好的 / ok”等短延续消息不会重新锁定已放行任务；新的任务消息会重新进入对齐。材料暂停期间发来的“已上传”等消息不会重置复述，而是留给模型重新检查材料。

### 材料门禁怎么用

1. 通过 `/align materials on`（或配置 `materialsMode: on`）开启
2. 模型复述确认后弹“开工材料”卡：列出已有/缺失/可选材料
3. 可选操作：
   - **材料已齐，继续**：自动放行并执行
   - **没有材料，按通用版本继续**：自动放行，交付时标注未验证项
   - **我马上去补充材料**：把文件拖进聊天主输入框并发送消息（或放进工作区并告诉模型路径），模型重新检查
   - **取消本次**：停止任务
4. 任务中途发现缺材料/歧义时，模型调用 `align_materials`（`stage=mid`）暂停；可选择补齐、按假设继续（假设写入验收单）或取消
5. 完成后最终回复带“成果验收单”；也可随时 `/align standard` 查看验收标准和材料缺口

> 注意：材料门禁是**流程门禁**，不自动验证材料真伪；材料是否足够由模型判断并重查。可随时 `/align materials off` 关闭。

### 输入框旁控件

#### 布局

从左到右依次是：

1. **方向 [菜单]**
2. **方式 [菜单]**
3. **● 对齐 开/关**
4. **● 材料 开/关/待补**

补充状态：

- 对齐关闭时，材料段禁用并显示 `—`
- 材料等待补充时显示“待补”和琥珀色圆点
- 没有方向时触发器显示“不指定”
- 对齐段在定时豁免时显示“自动”

#### 菜单与弹窗行为

- 两个菜单通过 `createPortal(menu, document.body)` 挂到页面根节点，并按触发器位置用 `position: fixed` 向上弹出
  - 原因：DSH 输入区 `.composerSeat` 带 `will-change: transform`，会让 fixed 元素相对它定位
  - `react-dom`/`createPortal` 不可用时，回退为 `.dag-picker-wrap` 内的绝对定位菜单
- 点击外部、按 Esc、滚动或调整窗口大小会关闭菜单；子菜单根据右侧空间自动向左/右展开
- 打开菜单时焦点进入第一项，↑/↓ 在菜单项间移动；Esc 先收起子菜单，再关闭菜单
- 窄屏（`<=720px`）隐藏触发器的“方向/方式”小标签，只保留当前值
- “管理预设…”打开弹窗，包含“方向 / 工作方式”页签、内置预设勾选区（分组标题本身也可勾选，一键显示/隐藏该组；支持“全部显示/恢复默认”，并显示当前可见数量）、自定义列表（显示复选框 + 编辑/删除）和表单；删除前浏览器确认，错误直接显示服务端校验信息，操作中禁用遮罩/Esc 关闭

#### 写入接口

| 操作 | 方法与路径 | 请求体 |
| --- | --- | --- |
| 切换对齐/材料 | `POST /dsh-align-gate/toggle` | `{sessionId, target: "align"\|"materials"}` |
| 选择方向 | `POST /dsh-align-gate/template` | `{sessionId, template: "<id>"\|"auto"\|"none"}` |
| 选择工作方式 | `POST /dsh-align-gate/workflow` | `{sessionId, workflow: "standard"\|"lean"\|"consolidate"\|"single"\|"review"}` |
| 保存/删除自定义预设 | `POST /dsh-align-gate/presets/save`、`POST /dsh-align-gate/presets/delete` | `{sessionId, kind, preset}` / `{sessionId, kind, id}` |
| 显示/隐藏内置预设 | `POST /dsh-align-gate/presets/visibility` | `{sessionId, kind, visible: ["<builtin-id>", ...]}` 或 `{sessionId, kind, reset: true}` |

所有写入接口：

- 沿用 DSH 默认 Web 鉴权（非 anonymous）
- 要求 `content-type: application/json` 和 `x-dsh-align-gate: 1` 自定义头（防止跨站表单直接调用）
- 限制正文 8 KiB、`sessionId` 长度，并校验参数/ID
- 失败时不改变状态；不读写 composer，不会清空草稿或丢引用/附件

#### 生效时机

| 设置 | 生效时机 |
| --- | --- |
| 方向 | 只对下一次复述生效，不修改已确认需求卡 |
| 工作方式 | 立即生效；切到 `review` 下一次工具调用即被拦截；切到其它方式/`standard` 后已放行任务的提示词立即更新 |

对齐关闭时：

- 固定方向会作为工作清单注入系统提示
- 非标准工作方式（`lean` / `consolidate` / `single` / `review`）仍通过 `offTemplateText` 注入
- `review` 继续触发只读工具门禁
- 方向 `auto` 不生效，菜单项显示“（需开启对齐）”
- 材料门禁依附对齐，方向默认材料只在对齐 + 材料门禁开启时才会弹卡索要

#### 状态接口

`GET /dsh-align-gate/state?sessionId=...` 为只读接口，约 2.5 秒轮询。返回以下非敏感字段：

- 模式/阶段：`mode`、`materialsMode`、`phase`（`off|waiting|restated|open|materials|exempt`）、`gateOpen`、`restated`、`pending`（`pre|mid|null`）、`scheduleExempt`
- 选择：`template`（方向 id / `auto` / null）、`templates`（含 summary、`group`、`leaf`、`custom`、`visible`；自定义项额外含 `cardLine` 与 `defaultMaterials`）
- 工作方式：`workflow`、`workflows`（含 summary、`custom`、`visible`；自定义项额外含 `line` 与 `reviewOnly`）
- 菜单元数据：`templateGroupOrder`、`templateItemOrder`（方向分组的展示顺序和组内顺序由宿主下发）

不返回对话、材料或卡片正文。无 `sessionId` 时控件禁用；操作失败时标题提示“上次操作失败，请重试”。

#### 主题与可访问性

- 控件使用 DSH `--dsw-alias-*` 主题令牌，自动跟随浅色/深色/自定义主题
- 菜单/弹窗文字和背景成对使用 `--dsw-alias-bg-overlay` 与 `--dsw-alias-label-primary`
- “保存”主按钮成对使用 `--dsw-alias-button-primary-fill`、`--dsw-alias-button-primary-hover` 与 `--dsw-alias-label-primary-foreground`
- “只评审”复选框用 `--dsw-alias-button-info-fill` 作为 `accent-color`
- 令牌不存在时回退到中性/系统色；字号跟随 DSH 字体缩放；高对比模式提高禁用项透明度
- 手写客户端 bundle（`client.js`，DSH `__ModuleLoader__` 格式），无需构建链

## 配置

`cordis.patch.yml` 的 `align-gate` 行 config，或插件详情页可编辑。

### 基础与存储

| 键 | 默认 | 说明 |
|---|---|---|
| `defaultMode` | `on` | 全局对齐默认；配置编辑器改动在重载后优先生效，`/align default` 是运行时覆盖，直到配置默认再次改变 |
| `materialsMode` | `off` | 材料门禁默认开关（会话可用 `/align materials` 覆盖） |
| `sectionOrder` | `10420` | 提示词段顺序 |
| `storageDir` | `$DSH_HOME/dsh-align-gate` | 状态文件目录 |
| `tokenEstimatePerChar` | `0.7` | 插件注入估算系数（token/字），不是 provider 计费 |

### 问题与长度上限

| 键 | 默认 | 说明 |
|---|---|---|
| `maxQuestions` | `4` | 每次 `align_questions` 最多题数（1–6） |
| `maxOptions` | `4` | 每题最多选项数（2–6） |
| `maxRevisions` | `3` | 同一轮对齐修改次数提示上限（1–20）；达到后提示模型先与用户确认收敛（软约束） |
| `maxQuestionChars` | `240` | 单题文字上限 |
| `maxOptionChars` | `60` | 单个选项 label 上限 |
| `maxRestatementChars` | `600` | 复述/摘要每个字段上限 |
| `maxCardChars` | `640` | 持久需求卡总长度上限（平均分到四段） |
| `maxMaterialItems` | `5` | 一次材料检查最多列几项材料（1–8） |

### 工具与豁免

| 键 | 默认 | 说明 |
|---|---|---|
| `preAlignTools` | `read, glob, grep, web_search, web_fetch, todo_write, ask_user_question` | 放行前额外允许的只读/安全工具；对齐工具（含 `align_materials`）始终允许；不会扩大 `review` 白名单 |
| `exemptOrigins` | `["subagent"]` | 免对齐门禁的会话 origin（子会话不能弹卡；不免 `review`） |
| `exemptSchedule` | `true` | 定时任务交付（`source.kind=schedule`）的会话自动豁免对齐门禁；`false` 时仍走普通对齐；不影响 `review` 只读门禁 |
| `remoteGuard` | `false` | 可选远程硬门禁：开启后拦截 shell 工具中的 `git push` / `npm publish` / `pnpm publish` / `yarn publish` / `gh release create`，需 `/align remote allow` 授权；只做命令文本匹配，默认关闭 |

## 省 token 与统计口径

### 提示词注入与工具可见性

- 对齐期间注入完整协议段（约 1000 字 + 材料门禁说明约 300 字，若开启）
- 放行后换成短句 + 持久需求卡 + 当前工作方式（非标准或与卡内记录不同时）
- `/align off` 时，若没有固定方向/非标准工作方式则提示段为空；否则仍注入对应说明
- 子会话不注入本插件的提示段
- `/align off` 隐藏全部 `align_*` 工具；`/align on` 且材料门禁关闭时隐藏 `align_materials`，材料门禁开启时四个工具可见；由 `ctx.tools.restrict()` 在 Agent 级同步
- 插件不发起辅助模型请求；问题数、选项数、复述、选项、卡片、材料项均有上限或截断，问题答案只回传 `{id, selected, custom?}`

### 统计口径

- **Provider 用量**：来自 `assistant/message.usage` 的真实上报，不是插件自算；重试/失败请求、缓存规则、折扣与最终账单以 provider 为准；`snapshotEvents()` 不可用时退化为本插件记录的数据
- **插件注入估算**：字数 × 系数，不是 tokenizer；不含工具 schema、系统提示其它部分、模型思考/输出，不能当作“净节省”
- `/align stats` 不接任何计费/账单 API

## 已知限制

### 交互与材料

- 卡片内不能上传文件（宿主卡片接口只回传选项/自定义文字）；上传走主输入框/工作区
- 材料门禁靠模型主动调用 `align_materials` 发现缺料；引擎只能在调用后锁执行工具，不能自动判断材料是否足够或真伪
- 对齐门禁只拦截工具调用；纯文字问答不强制走复述

### 模式与边界

- `lean` / `consolidate` / `single` 的交付纪律及“默认不自动提交/推送”是提示词/验收标准层面的软约束，不是工具硬门禁；模型仍可能提前写文档、漏记变更或误判推送意图，但提示词要求只有用户明确说“提交/推送/发布”时才执行
- `review` 是引擎级只读拦截（独立固定白名单），但仍放行只读、搜索、对齐、待办类工具
- `subagent` 会话免对齐门禁（不免 `review`）；定时/自动化交付自动豁免对齐门禁（`exemptSchedule: true` 时），下一条普通用户消息恢复门禁；其它自动化来源需加入 `exemptOrigins` 或关闭该会话对齐
- 隐藏预设只阻止新选择，不会清除已有会话的当前方向/方式；隐藏项仍保留在注册表和状态里
- 可选的 `remoteGuard` 只匹配 shell 工具参数里的命令文本，不覆盖非 shell 工具/脚本内部的远程操作，也不是完整的安全边界；默认关闭
- 持久需求卡是精简版（每段约 1/4 `maxCardChars`），完整复述仍在本轮工具结果/历史里

### 界面与兼容性

- 客户端文案目前仅中文，不跟随 DSH 界面语言自动切换
- 极窄侧栏配合超大字体时工具栏仍可能拥挤；菜单固定定位向上弹出，视口很矮或滚动时可能关闭
- 客户端控件需要 Web 客户端与 `conversation.input.right` 插槽；目前验证 DSH `0.4.0-rc.2`（Windows x64）；其它 DSH 版本可尝试安装但暂未验证
- 本地以 `link:` 安装时需要先在插件目录执行 `pnpm install`；用插件管理器从本仓库安装时按插件管理器的依赖流程处理

### 自定义与数据

- 自定义预设第一版只支持通过弹窗/HTTP 路由增删改；不支持导入导出、独立配置编辑器页面或编辑时改 ID
- 内置方向/工作方式不可编辑或删除，只能通过弹窗/路由勾选是否显示；自定义项同样可以显示/隐藏；每类最多 50 个自定义项；`presets.json` 中不合法的旧条目加载时会被忽略

## 开发 / 测试

```bash
pnpm install          # 本地 link 开发需要 @deepseek-ai/schemastery
node --check index.js
node --check client.js
node --check templates.js
node test/flow.test.mjs
```

- `npm test` 同样运行 `node test/flow.test.mjs`
- CI（GitHub Actions，Node 22，Ubuntu + Windows）执行安装、语法检查、测试和 `npm pack --dry-run`
- 若本地受限沙箱无法启动 `node --test` 子进程，直接运行 `node test/flow.test.mjs`

## 隐私、安全与分发

### 本地状态

- 会话状态：`$DSH_HOME/dsh-align-gate/state.json`
  - 保存会话模式、方向/方式、材料结果、统计、最近一次门禁用量、`scheduleExempt` 标记
  - 还保存**压缩后的需求卡文本**（目标、交付物、范围边界、验收标准）
- 自定义预设：`$DSH_HOME/dsh-align-gate/presets.json`
- 从 `dsh-preflight` 版本迁回：`$DSH_HOME/dsh-preflight` 中的 `state.json` / `presets.json` 若比 `$DSH_HOME/dsh-align-gate` 中的更新，会自动复制到后者（较旧的备份不会覆盖新状态）；旧目录保留为备份
- 删除上述两个文件即可重置本地状态

### 网络与权限

- 客户端只向同源状态路由发 GET、向同源 toggle/template/workflow/presets 路由发 POST；不向外部发送数据，不带遥测，不需要 API Key
- POST 不携带草稿、引用、附件或对话内容；不读写 composer
- 写路由使用 DSH Web 鉴权（非 anonymous）、JSON content-type、`x-dsh-align-gate: 1`、8 KiB 正文上限和参数/ID 校验
- 会话状态键使用 null 原型存储，`__proto__` 等 id 只作为自有键
- 工具执行门禁由 Host `ctx.tools.guard()` 负责；`review` 使用独立只读白名单，客户端按钮不是授权边界

### 依赖与分发

- 运行时依赖：`@deepseek-ai/schemastery`（已声明在 `dependencies`）；锁文件已提供；`node_modules` 不入库
- `client.js` 是可直接加载的模块格式源码，不含压缩/生成物
- 许可：MIT（作者 `shuizhaoTZH`）
- 仓库：<https://github.com/shuizhaoTZH/dsh-align-gate>
- 分发：GitHub 仓库与 npm 包 `dsh-align-gate`
- 支持范围：已验证 DSH `0.4.0-rc.2`；其它版本可尝试安装但暂未验证
- 无自定义图标，使用 DSH 默认插件图标
