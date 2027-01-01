# v0.16.0 发布说明

## 方向与预设

- 新增 19 个专业方向预设，内置方向共 28 个：学术、数据、工程、商业、法律、教学、内容、其他。
- 默认菜单显示 16 个方向，其余 12 个内置方向默认隐藏；可在“管理预设…”中勾选启用。
- 内置预设支持整组开关（如实验、Logisim 数字电路、学术等），部分可见时显示半选状态。
- 自定义预设的增删改、导入导出限制保持不变。

## 推送与远程操作

- `standard`、`lean`、`consolidate`、`single` 现在默认只在本地修改和验证。
- 不会自动执行 `git commit`、`git push`、打 tag、创建 GitHub Release 或发布 npm。
- 只有用户明确说“提交/commit”才提交；明确说“推送/push”才先验证再提交并推送；明确说“发布/release/publish”才发布。
- 用户只说“做一版/修改/加上”时，保持本地改动，并说明改动的文件和验证结果。
- 这是提示词层面的软约束，不是工具硬门禁；`review` 仍是硬只读门禁。

## 文档

- README 预览新增方向菜单专业分组、“管理预设…”内置预设勾选与分组开关截图。
- 中英文 README、DETAIL、CHANGELOG 已同步。

## 验证

- `node test/flow.test.mjs`：36/36 通过。
- `node --check index.js / client.js / templates.js`：通过。

## 升级说明

- `presets.json` v2 保存 `visibleBuiltins`；旧版没有该字段时使用默认可见列表。
- 已有会话、需求卡和自定义预设不受影响。
- 隐藏的内置方向仍可用 `/align area <id>` 或显式 `template` 指定。
