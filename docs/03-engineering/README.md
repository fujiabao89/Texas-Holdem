# Engineering documents

- [TEX-35-acceptance.md](./TEX-35-acceptance.md)：跨手展示、普通阶段快照与恢复阅读窗口的修复和验证边界。
- [TEX-35-findings-ledger.md](./TEX-35-findings-ledger.md)：PR #79 的逐条审查核验、恢复期间与后一手已接收结果的最小修复及重复/非阻塞建议处置。

- [TEX-61-acceptance.md](./TEX-61-acceptance.md)：慢客户端队列阈值、序列屏障、权威时序诊断和本地验证边界。
- [TEX-61-findings-ledger.md](./TEX-61-findings-ledger.md)：PR #71 的 Codex、Greptile、CodeRabbit 意见逐条复核、最小修复、重复/风格建议处置与验证证据。


开发流程、编码约定、测试策略、错误处理和可观测性规范。

多 Agent 的共同协作规范以仓库根目录的 [AGENTS.md](../../AGENTS.md) 为权威来源；各角色入口见 `CLAUDE.md`、`TRAE.md` 与 `CODEX.md`。

## 索引

- [TEX-72 桌面插画版](./TEX-72-acceptance.md) 记录联机回归、布局验证和未覆盖项。

- [TEX-68 Findings Ledger](./TEX-68-findings-ledger.md) 记录 PR #93 的 Codex 和 CodeRabbit 审查核验、修复与验证。

- [TEX-62 门禁实施卡](../00-project/TEX-62-regression-gate.md)：实施顺序、运行环境与验收证据；测试要求以 [06 §9.3](../06-testing-strategy.md#93-tex-62-牌局时序与弱网真实链路门禁实施要求) 为准，实际运行结果见实施卡。
- [TEX-62-findings-ledger.md](./TEX-62-findings-ledger.md)：PR #80 的 Actions 失败核验、无效压力命令修复及排除项。

- [ai-pr-router-observer.md](./ai-pr-router-observer.md)：TEX-64 的 PR 风险观察器接入、固定工具版本、路径风险、模型授权、状态恢复与 TEX-61 PR 试用步骤。

- [dependency-patch-validation.md](./dependency-patch-validation.md)：TEX-63 最小依赖补丁升级的范围、安装与回归验证，以及 CI、评审与合并的交付边界。

- [TEX-51-52-acceptance.md](./TEX-51-52-acceptance.md)：Room/身份真实重启、终局运行时卸载、持久历史权限、有界生命周期 soak 的验证证据与部署边界。
- [TEX-38-acceptance.md](./TEX-38-acceptance.md)：前端动画/音效优化的需求核对、验证证据与日常浏览器/实机发布边界。
- [TEX-38-findings-ledger.md](./TEX-38-findings-ledger.md)：PR #40 的 Copilot、Codex、CodeRabbit 与 Greptile 审查意见逐项核验、定级和处置记录。
- [TEX-58-findings-ledger.md](./TEX-58-findings-ledger.md)：PR #54 的 Codex、Greptile 与 CodeRabbit 审查意见逐项核验、定级和处置记录。
- [TEX-59-findings-ledger.md](./TEX-59-findings-ledger.md)：PR #59 的 Greptile、CodeRabbit 审查意见与质量警告逐项核验、定级和处置记录。

- [monorepo-and-quality-baseline.md](./monorepo-and-quality-baseline.md)：pnpm monorepo、Turborepo、TypeScript、ESLint、Prettier、环境变量样例与质量命令说明。
- [pull-request-and-linear-naming.md](./pull-request-and-linear-naming.md)：Linear、分支与 GitHub Pull Request 的编号和标题关联规则。
- [TEX-25-findings-ledger.md](./TEX-25-findings-ledger.md)：PR #27 的 Codex、CodeRabbit 与 Greptile 审查意见逐项核验、严重性与处置记录。
- [TEX-26-findings-ledger.md](./TEX-26-findings-ledger.md)：TEX-26 PR 的审查意见逐项核验、main/TEX-27 合并冲突与验证处置记录。
- [TEX-28-findings-ledger.md](./TEX-28-findings-ledger.md)：TEX-28 联调 E2E/安全测试工程执行中发现并处置的生产缺陷与修复记录（F-1~F-7）。
- [TEX-36-findings-ledger.md](./TEX-36-findings-ledger.md)：PR #30 的 Codex、CodeRabbit、Greptile 意见核验、去重、定级与处置证据。
- [TEX-47-findings-ledger.md](./TEX-47-findings-ledger.md)：PR #55 的人工验收、Codex、CodeRabbit、Greptile 与 Copilot/Qodo 意见逐项核验、定级与处置记录。

处理 GitHub Pull Request 审查意见时，须按 `AGENTS.md` 的“Pull Request 审查意见闭环”要求：完成修改、验证、提交并推送后，在对应的原始审查评论线程回复 `已修正`。

DeepSeek Harness 审查由用户手动启动；工程 Agent 不自行调用它。用户提供审查结果后，按上述 PR 审查意见闭环处理。

- [TEX-44-acceptance.md](./TEX-44-acceptance.md)：产品首页、全站品牌交互、移动端/键盘/动态偏好与既有牌桌回归证据。

- [TEX-45 牌桌与扑克牌视觉验收](./TEX-45-acceptance.md)：静态样式、响应式与既有游戏交互回归，TEX-44 后续 PR 交付。
- [TEX-45-findings-ledger.md](./TEX-45-findings-ledger.md)：PR #46 的 Codex、CodeRabbit 与 Greptile 审查意见逐项核验、定级和处置记录。
- [TEX-46-findings-ledger.md](./TEX-46-findings-ledger.md)：PR #56 的 Codex、CodeRabbit 与 Greptile 审查意见逐项核验、去重、定级与处置记录（F-01~F-06）。
- [TEX-53-acceptance.md](./TEX-53-acceptance.md)：权威庄位/盲注座位、wire v4、恢复和多客户端一致性验证。
- [TEX-54-acceptance.md](./TEX-54-acceptance.md)：持久化赛果读取的协议/真实PostgreSQL/授权隐私验收与既有终局写入边界。
- [TEX-46 单视口牌桌与按需行动区验收](./TEX-46-acceptance.md)：5 视口 × 2/3/6/10 人桌的单视口与不遮挡矩阵证据。
- [TEX-55-acceptance.md](./TEX-55-acceptance.md)：赛果页权威HTTP接口恢复、刷新与直接访问、未认证降级、多轮隔离与E2E验证。
- [TEX-55-findings-ledger.md](./TEX-55-findings-ledger.md)：PR #57 的 Codex、CodeRabbit 与 Greptile 审查意见逐项核验、精确失败场景、严重度与处置台账。

- [TEX-60-acceptance.md](./TEX-60-acceptance.md)：弱网四时间戳校时、安全余量、截止仲裁与重连命令的验证和部署边界。

- [TEX-48-acceptance.md](./TEX-48-acceptance.md)：显式下一轮筹备、邀请码暂停/恢复、Host Grace、协议/HTTP/WS/PostgreSQL 回归与前端交接边界。

- [TEX-49-acceptance.md](./TEX-49-acceptance.md)：赛果重开大厅、成员开局门禁、邀请状态、新旧场隔离的前端与真实浏览器验证。

- [TEX-49-findings-ledger.md](./TEX-49-findings-ledger.md)：PR #85 的 Codex、Greptile、CodeRabbit 逐条核验、阻塞修复、重复合并和 P3 建议处置。
