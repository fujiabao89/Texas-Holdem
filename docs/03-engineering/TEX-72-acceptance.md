# TEX-72 · River & Raise 桌面插画版验收

[Linear TEX-72](https://linear.app/texas-holdem/issue/TEX-72) 对应分支 `refactor/TEX-72-river-raise-desktop`。基线为 `origin/main` 的 `372d97a0`，包含 TEX-68、TEX-69。原工作区的 TEX-70 未合入本次实现。页面规格见 [05 §6](../05-frontend-spec.md#6-页面规格)，验证策略见 [06 §9](../06-testing-strategy.md#9-ui-e2e-与人工验收)。

## 页面和状态来源

| 入口 | 可检查的行为 |
| --- | --- |
| 首页、玩法与牌型 | 创建、加入直达链接，开局选择，分街演示与十档牌型。教学使用固定示例，不写入房间。 |
| 创建、加入和大厅 | 真实表单与幂等请求，邀请链接仅预填，座位和头像随权威快照变化。准备、规则编辑、移出成员与开局保留原权限。 |
| 牌桌 | 服务端合法动作控制可见操作。桌面可预览范围、调整金额与明确确认。全下仍二次确认。保留延时、侧栏牌型、音效、筹码、断线提示和观战状态。 |
| 赛果和历史 | 按比赛区分结果与归档昵称。保留无冠军、并列、返回大厅筹备下一局与旧赛果入口。 |
| 偏好 | 牌桌打开快捷设置时保持本桌挂载，关闭后恢复焦点。音效、音量与动态效果复用设备偏好。 |

## 验证

从仓库根目录执行。先构建共享包，真实套件需要单独的 PostgreSQL 测试库并设置 `TEX_TEST_DATABASE_URL`。两个 Playwright 套件依次运行，均关闭自动重试。截图由测试写入忽略目录，不随源码提交。

- `pnpm --filter @texas-holdem/web typecheck`、`pnpm --filter @texas-holdem/web lint`、`pnpm exec tsc --noEmit -p tsconfig.test.json` 和本次变更的测试文件 ESLint 均通过。
- `pnpm test:unit --maxWorkers=3` 通过 100 个文件、1,045 项。首次与多个浏览器并发运行时，三个服务端用例超过默认 5 秒时限。独立运行保留原时限，不修改用例或生产逻辑。
- 投影浏览器套件覆盖 [品牌交互](../../tests/e2e/create-room/README.md)、[大厅碰撞](../../tests/e2e/next-round/README.md)、[牌桌几何](../../tests/e2e/table-layout/README.md)、[发牌和摊牌](../../tests/e2e/animation-audio/README.md)。首轮发现宽屏金额按钮超出列宽、隐藏的旧字形参与测量、并发时产生延迟提示。尺寸限制改为与列宽一致，印刷字形与 SVG 分别检查，不放宽网络阈值。
- [真实联机套件](../../tests/e2e/real/README.md) 使用真实本地 game-server、独立数据库 schema 与浏览器身份。首次扫描发现带延时按钮时小号加注文字对比度不足，已加深此状态按钮底色。清理阶段测试脚本主动终止本次数据库连接，可能伴随 PostgreSQL 57P01 日志，核对退出状态与 schema 清理结果。

## 交付边界

桌面入口自 1024px 起启用，短横屏牌桌使用既有紧凑布局。此次没有重新设计手机页面，也未进行手机实机或生产发布验收。发布前仍按仓库原有 CI、跨浏览器与实机规范执行。

产品、任务卡、前端规格、测试说明与对应目录 README 随本次实现更新。总体路线图、引擎、通信协议、持久化、权限投影、安全与运维说明已检查，无需更新。此次只改变页面、交互与验证，不新增后端命令、账户字段、外部服务或部署配置。

## 本地结果（2026-12-14）

| 验证 | 结果 |
| --- | --- |
| `pnpm test:e2e --workers=3 --output=tests/e2e/.artifacts/regression` | 262 项通过，包括预期失败的可观测性门禁自测。 |
| `pnpm test:e2e:real --project=chromium` | 10 项通过，退出码 0。包含双人复玩、三人摊牌、字段隔离及新增的三人翻牌后刷新场景。清理阶段记录 57P01，确认本轮测试 schema 已移除。 |
| `pnpm --filter @texas-holdem/web build` | 生产编译和类型检查通过，九条产品路由均出现在构建清单中。 |
| `git diff --check` | 通过。变更文档的本地相对路径均可解析，牌组含 52 张牌和 1 张背面，头像图集含 10 个座位。 |

复看真实三人局后，统一历史编号与大厅的 1 起始编号，避免同一场比赛的旧房间快照在赛果页显示为下一轮已开始。通过当前场号判断同步状态，实际开放大厅始终要求服务端许可。

最后定向复核 `pnpm test:e2e:real --project=chromium tex-72-desktop result-recovery` 通过 3 项，`pnpm test:e2e --workers=2 next-round/next-round create-room/brand-experience` 通过 17 项。

首页路由滚动与冠军插画加载提示调整后，品牌、玩法与归档历史定向 5 项通过，生产构建再次通过。
