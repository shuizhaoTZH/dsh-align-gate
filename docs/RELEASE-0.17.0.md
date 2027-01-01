# v0.17.0 发布说明

## 预设与方向

- 隐藏预设不能再被新选：`/align area`、`/align workflow`、POST 路由和显式 `align_restate.template` 都会拒绝，路由返回 `hidden-template` / `hidden-workflow`（400）。已有会话的当前选择保留并继续生效。
- 自定义预设与内置预设都支持显示/隐藏；`presets.json` v3 保存 `hiddenCustom`，管理弹窗可逐项勾选。
- 内置方向的 `label` 由 `group` + `leaf` 派生，移除重复前缀；分组顺序与组内顺序由宿主下发，客户端不再解析文本或硬编码顺序；无分组的自定义 `label` 若含 `" · "` 会在宿主侧拆分。
- 可见项全部隐藏时，提示词、命令列表与错误信息会显示明确兜底提示；客户端交互逻辑（菜单过滤、隐藏当前项、分组半选、可见性切换）增加测试覆盖。

## Git/远程操作纪律

- Git/远程操作规则改为全局单次注入（等待、已放行、对齐关闭时非空说明），不再写进 `standard`/`lean`/`consolidate`/`single` 的工作方式行，避免重复，自定义工作方式也会继承。
- 新增可选硬门禁 `remoteGuard`（默认 `false`）：开启后会拦截 shell 工具命令文本中的 `git push`、`npm publish`、`pnpm publish`、`yarn publish`、`gh release create`，需当前会话执行 `/align remote allow` 授权；`/align remote status` 查看状态，`/align remote revoke` 撤销，`/align reset` 也会清除授权。只做命令文本匹配，不覆盖非 shell 执行路径。

## 文档与预览

- 新增选择题卡截图 `docs/images/scope-question-card.png`。
- 中英文 README 的预览图不再集中在一个区域，而是移入各自对应的功能说明旁：方向/工作方式菜单、结构化问题、复述确认流程、管理预设弹窗。
- README、DETAIL、CHANGELOG 已同步。

## 验证

- `node test/flow.test.mjs`：39/39 通过。
- `node --check index.js / client.js / templates.js`：通过。

## 升级说明

- `presets.json` v3 保存 `hiddenCustom`，旧版配置加载时自动兼容；已有会话、需求卡和自定义预设保留。
- 隐藏预设的行为变更：隐藏后不能再新选；如需重新选择，请先在“管理预设…”中勾选启用。已有会话当前选择不受影响。
- `remoteGuard` 默认关闭，不改变现有提示词流程。
- npm 已发布 v0.17.0；本标签包含随后补充的发布说明。
