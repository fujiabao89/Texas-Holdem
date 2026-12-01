# TEX-68 Findings Ledger

审查对象为 [PR #93](https://github.com/fujiabao89/Texas-Holdem/pull/93) 的源提交 `b0dd5b9b`，验收范围见 [Linear TEX-68](https://linear.app/texas-holdem/issue/TEX-68)。核对了全部 3 条原始审查线程、审查提交和 Conversation 摘要。严重度与是否阻塞本 PR 分别判断。

| 编号 / 来源 | 有效性、精确失败场景与既有覆盖 | 等级 | 处置 |
| --- | --- | --- | --- |
| F-01 / [Codex](https://github.com/fujiabao89/Texas-Holdem/pull/93#discussion_r4750347746) | 成立。641px 下仍启用横向桌盘，实际桌布宽 399px。10 人满座且全员准备时，10 枚准备筹码与桌心铭牌相交。几何单测的横向桌布为 580/660px，原浏览器测试视口只有 375/1280px。 | P2 | 阻塞本 PR 的零重叠验收。复用纵向桌盘和桌顶铭牌，紧凑断点扩展至 760px。新增 640/641、760/761、1119/1120px 实际 DOM 回归。 |
| F-02 / [CodeRabbit](https://github.com/fujiabao89/Texas-Holdem/pull/93#discussion_r4750386092) | 成立。房主在 375px 满座大厅操作「取消准备」与「开始比赛」时，基础样式将两个目标高度设为 40px，低于 [前端规格 §7.6](../05-frontend-spec.md#76-可访问性p0) 的 44px。原移动端几何及 serious axe 检查没有测量这两个目标。 | P2 | 阻塞本 PR 的移动主操作尺寸验收。紧凑断点内将两个按钮最小高度设为 44px，并断言实测宽高。 |
| F-03 / [CodeRabbit](https://github.com/fujiabao89/Texas-Holdem/pull/93#discussion_r4750386105) | 成立。房主把初始筹码改为 2500，保存请求使用过期 revision 而被拒绝时，旧回调在 HTTP 结果到达前卸载编辑器。错误提示能显示，草稿已丢失。超时或其他返回 `null` 的失败也会走同一卸载路径。原测试仅覆盖保存成功。 | P2 | 阻塞本 PR 的房主改规则回归。等待既有 mutation 返回，成功后收起。请求期间锁定编辑控件，失败且权威配置未变时保留草稿。浏览器测试验证挂起、拒绝、保留草稿、重试成功及摘要更新。 |

[CodeRabbit 风险摘要](https://github.com/fujiabao89/Texas-Holdem/pull/93#issuecomment-7240429277) 和[审查总览](https://github.com/fujiabao89/Texas-Holdem/pull/93#pullrequestreview-6126501079) 重复 F-02、F-03，沿用原分级和处置。[Codex 审查总览](https://github.com/fujiabao89/Texas-Holdem/pull/93#pullrequestreview-6126455472) 指向 F-01。机器人状态、配额消息和 PR Router 风险标记未提出独立缺陷。三条独立意见均有可复现场景。

## 验证

- 修复前用新增浏览器断言复现三条发现。641px 铭牌相交、375px 主操作目标高度不足，以及保存被拒后找不到草稿字段均失败。
- 文档同步覆盖 Web、App、Lobby 与 E2E 的 README、[前端规格](../05-frontend-spec.md)与本台账索引。Linear 验收、路线图、其他权威规格、安全和运维文档已检查，无需更新。修复满足既有大厅验收，沿用现有权限、快照、协议及部署流程。
- `pnpm exec vitest run --project unit apps/web/src/features/lobby` 通过 11/11。
- `pnpm exec playwright test -c tests/e2e/playwright.config.ts next-round create-room --workers=2` 通过 28/28（Chromium，零测试重试）。较早的四并发尝试遇到 Chromium 的 `ERR_NO_BUFFER_SPACE`，最终运行使用 CI 的两并发设置，未放宽断言。预期的 409 仅在对应测试局部声明。
- Web lint、Web typecheck、两个改动 E2E 文件的 ESLint、`git diff --check` 及 6 个本地 Markdown 链接检查通过。
- `pnpm --filter @texas-holdem/protocol build` 随 E2E 启动通过，`pnpm --filter @texas-holdem/web build` 通过。
- 本地浏览器验证使用 HTTP/WS 夹具。真实 PostgreSQL 与其他浏览器的结果以新提交的 GitHub Checks 为准。
