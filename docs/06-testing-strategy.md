# 06 · 测试方案与发布门槛（`tests/`）

TEX-52 生命周期专项：`tournament-lifecycle.test.ts` 的 100 轮终局/卸载/失败重试，`rooms/runtime-lifecycle.test.ts` 的 24 房间 × 3 轮（72 场）验证重型对象、Writer 队列、连接 epoch、timer 与 10 分钟墓碑全部回到基线；使用 Fake Clock，记录 heap/RSS，不依赖真实 sleep 或偶然 GC。此 bounded soak 不替代 §10 的正式长时容量/发布 Soak。终局保留期间验证旧成功动作可重放、新动作拒绝、最终 Snapshot 可取，卸载后 Hand History 仍经数据库侧授权读取，CLOSED 不再授权。

生命周期指标口径：`texas_active_tournaments` 仅 RUNNING；`texas_registered_tournaments` / `texas_finished_retained_tournaments` / `texas_frozen_tournaments` 分离总注册/终局保留/冻结。Room 使用 `texas_active_rooms`、`texas_registered_rooms`、`texas_closed_room_tombstones`；Writer 驻留队列用 `texas_persistence_registered_queues`，均无高基数标签。

TEX-51 恢复专项：`src/persistence/room-recovery.test.ts` 验证身份/配置/检查点交叉一致性、缺房/损坏隔离、重复屏障及失败撤销；真实 PostgreSQL `tests/integration/room-recovery.test.ts` 验证一致读取和 revision 号段；`room-restart.test.ts` 使用生产入口子进程与两个真实 WS 客户端，整手提交后 SIGKILL、原库重启、原 token 认证并再完成一手，核对 Host、邀请码、筹码、Game sequence 与私有投影。缺测试数据库按现有约定跳过，跳过不得作为 TEX-51 完成证据。

> 状态：草稿（实施基线 v0.5；测试基础设施已按 TEX-12 落地，持久化 Integration 已按 TEX-18 落地，Headless Simulator 长跑已按 TEX-16 落地，其余业务测试随对应任务回填）
> 规划核对：2026-08-21（TEX-12 基线）；2026-08-23（TEX-18 持久化 Integration 落地）；2026-08-24（TEX-16 Headless Simulator 落地）——其余章节在对应任务落地前仍为**设计意图**
> 权威范围：本文是测试体系的唯一权威来源——测试分层与归属、确定性回归集、P0 必测范围矩阵、Invariant 自动断言、Headless Simulator、联机/重连/投影安全测试范围、P1 AI 测试、UI E2E 与人工验收组织、性能与监控指标、CI 分层与门禁、缺陷分级处理与发布门槛。范围之外的事实见对应文档：规则语义 [01](./01-engine-spec.md)、协议与错误码 [02](./02-protocol-spec.md)、持久化 [03](./03-data-model.md)、服务端运行时行为 [04](./04-game-server-architecture.md)、前端交互与验收界面 [05](./05-frontend-spec.md)。
> 依据：《德州扑克项目总规划.md》v1.0（2026-08-20，§9/§10）；《德州扑克项目规划_区块6-10_v0.2.docx》§9/§10（仅在《总规划》未覆盖处补充）
> 对应代码：`tests/`（support/meta/e2e/simulator，TEX-12 已落地）、根 `vitest.config.ts`（分层配置）、`tests/e2e/playwright.config.ts`（E2E）、各包内 `*.test.ts`
> 上级索引：[工程文档总索引](./README.md)

> **【设计意图 · 未实现】** 本文同时包含上游规划要求和为使其可执行而新增的工程基线；后者以“工程基线”标识，不反向改变 01–05 的业务语义。实现落地后须逐条回填真实命令、耗时与覆盖状态；任何偏离均应先更新本文或记录 ADR，不得让 CI 与文档长期分叉。当前测试策略 TBD 已全部裁决，记录见 §15。

## 1. Purpose 与测试优先级

TEX-61 PR #71 审查回归：控制帧积压或事件数/年龄仍达阈值时恢复成功不能重置原期限；恢复快照已写出后同 sequence 更新须继续交付，后续快照回调停滞时须保留原期限、正常排空后取消期限；撤销成员的小帧回调停滞须限时关闭，正常排空须取消期限；墙钟回拨与指标失败不得中断异步发送。复现、定级与跳过依据见 [Findings Ledger](./03-engineering/TEX-61-findings-ledger.md)。

规则正确性是本产品的核心价值：P0 级缺陷（错误发牌、重复牌、Pot/赢家错误、私密底牌泄露、比赛死锁）直接禁止上线（《总规划》§9.2）。测试优先级据此排序（《区块6-10 v0.2》§9.1）：

1. Poker Engine 规则测试、状态一致性（Invariant）与随机长跑——最危险的是极端牌局状态错误；
2. 联机/WebSocket/重连与投影安全测试；
3. UI E2E；动画流畅度与下注体验必须在 Release 阶段做真实设备人工验收。

测试与交付路线绑定（《总规划》§10；与《区块6-10 v0.2》§10.12 的 10 阶段顺序兼容）：先 Engine 与规则测试/Simulator（步骤 1–2），联机与服务端测试随步骤 3–4，实机 E2E、稳定性与安全测试在步骤 6 收口；P1 AI Scenario 测试在步骤 7。原则："漂亮 UI 不应该早于核心规则稳定"（《区块6-10 v0.2》§10.13）。

## 2. 测试分层与职责

分层顺序（《区块6-10 v0.2》§9.1）：

```text
Unit Test → Poker Rule Test → Integration Test → Multiplayer/WebSocket Test
→ E2E Test → Long-running Simulation + Manual UI/Animation/UX Review
```

| 层次 | 范围 | 归属（规划） | 框架与命令 | 本文章节 |
| --- | --- | --- | --- | --- |
| Unit Test | 纯函数与独立模块（Hand Evaluator、金额计算、`TournamentConfig` 校验等） | 与源码同包的 `*.test.ts`，以及 `apps/*/tests/unit`、`tests/support`、`tests/meta` | Vitest；`pnpm test:unit`【工程基线，TEX-12 已落地】 | §3.1 |
| Poker Rule Test | Engine 规则正确性（下注/Pot/淘汰/事件） | `packages/poker-engine/tests/**/*.test.ts` | Vitest + fast-check；`pnpm test:rules`【工程基线，TEX-12 已落地；引擎落地前受控跳过】 | §3.1/§4 |
| Integration Test | Engine × 串行执行器 × Scheduler × 持久化 | `apps/game-server/tests/integration` | Vitest + 隔离测试库；`pnpm test:integration`【工程基线，TEX-12 已落地；持久化用例（迁移/控制面/Commit Bundle/约束/最小权限）已按 TEX-18 落地，缺测试库配置时受控跳过】 | §3.2/§6 |
| Multiplayer/WebSocket Test | 多客户端一致性、Snapshot/Event、重连 | `apps/game-server/tests/ws` + `tests/clients/` | Vitest + 可编程 WS 客户端；`pnpm test:ws`【工程基线，TEX-12 已落地；WS 实现落地前受控跳过】 | §6 |
| E2E Test | 完整用户旅程（创建房间 → 完赛） | `tests/e2e/`（mock WS 投影注入）+ `tests/e2e/real/`（真实链路） | Playwright + axe-core；`pnpm test:e2e` / `pnpm test:e2e:real`【工程基线，TEX-12 已落地；业务旅程随前端任务回填；TEX-28 已落地真实链路套件（真实浏览器 → web → game-server → PostgreSQL，runId 隔离 Schema + `TEX_TEST_RNG_SEED` 确定性重放），未配置 `TEX_TEST_DATABASE_URL` 时快速失败不静默降级】 | §9 |
| Long-running Simulation | 随机长跑与不变量自动断言 | `tests/simulator/`（模块自测归 unit 层） | 独立 Node CLI；`pnpm test:sim -- --seed ...` / `--tier smoke\|nightly\|rc`【已落地 · TEX-16：长跑主循环、每转移不变量断言、Watchdog、Smoke/Nightly/RC 三档与失败产物】 | §5 |
| Load / Soak Test | 多 Room/WS、突发命令、重连风暴与稳定性（真实链路 HTTP/WS/DB） | `tests/performance/`（模块自测归 unit 层） | 独立 Node CLI；`pnpm test:perf --scenario smoke\|normal\|burst\|reconnect\|soak\|headroom`【已落地 · TEX-29：真实链路压测工具 + SLO 门禁；PR 只跑 smoke，正式场景仅 Release/隔离环境运行】 | §10 |
| Manual UI/Animation/UX Review | 真实设备人工验收 | 人工 | 不适用 | §9 |

上游规划未指定测试工具；上表为基于既定 TypeScript/pnpm 技术栈作出的工程基线。根脚本必须作为唯一公共入口，包内命令可调整，但 CI、本地和文档不得各自维护不同命令。分层入口的落地事实（2026-08-21，TEX-12）：根 `vitest.config.ts` 以互斥 include 定义 unit/rules/integration/ws 四层（`pnpm test` 为 Vitest 层总入口），E2E 与 Simulator 分别为 Playwright 与独立 CLI；`tests/support/` 提供 Seed 解析、确定性 PRNG、Fake Clock、Fixture Builder 与测试数据库隔离工具（自带自测），`tests/meta/` 守护入口与分层互斥性；空层以 `passWithNoTests` 成功退出并明确输出未发现测试，不伪造结果。

### 2.1 测试可重复性与隔离原则【工程基线】

- Engine 测试不得读取系统时间或非注入式随机源；随机、时钟、ID 与 Scheduler 均可替换，失败必须能由 Seed + Fixture 重放。
- Integration 使用独立数据库 Schema/实例与唯一 `runId`；每例自行创建并清理数据，不依赖执行顺序，不共享可变 Tournament。
- 涉及时序的测试使用 Fake Clock/受控 Scheduler，不以任意 `sleep` 证明正确性；真实网络 E2E 仅在确需验证浏览器/网络栈时等待可观察条件。
- 持久化 Integration 使用与生产兼容的真实 PostgreSQL；DeepSeek、Supabase 托管 HTTP API 等进程外网络依赖默认使用契约一致的 Fake，并另设少量受控 Sandbox Contract Test。PR 门禁不得依赖不稳定的第三方网络。
- 重试只能用于采集诊断，不能把“重试后通过”记为门禁通过；Flaky 用例等同失败，须修复或经负责人书面批准后带期限隔离。

### 2.2 覆盖率与状态覆盖【工程基线】

| 范围 | 最低门槛 | 补充要求 |
| --- | --- | --- |
| `packages/poker-engine` | 行 ≥95%，分支 ≥90% | §3.1 列出的规则分支与合法状态迁移 100% 有确定性用例；不得以覆盖率替代规则断言 |
| `packages/protocol` 投影/Schema | 行 ≥95%，分支 ≥90% | 每种消息、错误码和接收者角色均有正反契约用例 |
| 其他 P0 代码 | 行 ≥80%，分支 ≥75% | 新增/修改代码不得降低包级门槛 |

覆盖率排除项必须在配置中逐项写明理由；生成代码、纯类型声明可排除，业务分支不可通过忽略标记绕过。

### 2.3 第三方 Sandbox Contract Test【工程基线】

Sandbox Contract Test 是使用第三方服务的**真实非生产账号/项目**发起少量请求，验证认证、连接、请求/响应 Schema、权限和错误映射仍符合本项目假设。它处在 Fake 测试与生产之间：Fake 负责快速、确定地穷举成功/失败分支；Sandbox 负责发现第三方 API 漂移、密钥/网络/权限配置错误；它不读取生产数据、不验证容量，也不替代 AI 策略质量测试。

| 服务 | 隔离与测试内容 | 频率与额度 | 凭证管理 |
| --- | --- | --- | --- |
| Supabase | 独立非生产 Project + 私有测试 Schema；执行迁移、连接、事务回滚、最低权限/RLS 与原始表不可访问测试；每次运行后按 `runId` 清理 | 主分支每日一次 + 每个 Release Candidate；使用免费或最低付费档，禁用自动付费超额，资源达到套餐 70% 告警 | game-server 专用最小权限 Role；连接串只进入受保护的 `sandbox` CI Environment |
| DeepSeek（P1） | 独立测试 Key；验证认证、超时配置、结构化输出可解析、Token 统计与错误映射；策略质量仍按 §8 的 80 场景执行 | 每周一次 + 每个 P1 Release Candidate；每次最多 100 请求，月度硬预算 ¥50，达到 70% 告警并停止非 RC 运行 | Key 只进入受保护的 `sandbox` CI Environment；Fork PR/普通 PR 不注入 |

所有 Sandbox Secret 由总负责人管理，GitHub Actions 日志必须 Mask；至少每 90 天轮换，疑似泄露立即吊销。Sandbox Job 只允许受保护主分支、定时任务和经批准的 Release Environment 使用。Sandbox 不稳定只阻断依赖该服务的 Release Candidate，不得让 P0 核心牌局测试变成第三方网络依赖。

## 3. P0 必测清单（范围矩阵）

合并《总规划》§9.1 必测项与《区块6-10 v0.2》§9.2–§9.8 分类细节。规则语义的权威来源是 01–05，本文只定"测什么、在哪层测"，不重述规则本身。

### 3.1 Engine 规则（权威：[01](./01-engine-spec.md)）

| 必测项 | 层次 | 规格来源 |
| --- | --- | --- |
| Deck：52 张唯一、Shuffle、Hole/Board/Burn 不重复 | Unit / Rule | 01 §7 |
| Burn 标准发牌顺序 `Hole×2 → Burn → Flop×3 → Burn → Turn → Burn → River`；Burn 牌面永不进入 PlayerView/BotView | Rule + 投影 | 01 §7；[02](./02-protocol-spec.md) §9 |
| Dealer/Blind：首局随机、顺时针移动、跳过淘汰/退出、Heads-Up | Rule | 01 §11 |
| 全部动作序列：Check/Call/Bet/Raise/Re-Raise/All-in | Rule | 01 §8.1 |
| Raise 边界：min/max Raise、Short All-in（多序列，非单一 Case）、Call All-in（剩余 < `callAmount`）、Raise 权重开 | Rule | 01 §8.2–8.4 |
| Pot：普通 Pot、单/多 Side Pot、Fold 贡献、Split Pot、Odd Chip | Rule | 01 §9 |
| Evaluator：全部牌型、同牌型内部比较（Pair Kicker、Two Pair 高低对、Full House trips、Flush 逐张、Straight 最高张）、A2345、Board Plays | Unit / Rule | 01 §10 |
| Tournament：淘汰、同手多人淘汰（本手开始 Stack + `seatIndex` 稳定排序）、盲注变更边界（计时到期 → 下一手生效；按手数升盲边界）、Heads-Up 切换、唯一 Champion | Rule | 01 §12 |
| 下降盲注：每 Level 独立校验、不继承上一手最小加注幅度 | Rule | 01 §8.2/§12 |
| 不限时模式：无行动超时任务、不自动 Check/Fold、`USE_TIME_BANK` 被拒绝 | Integration | [04](./04-game-server-architecture.md) §8；《总规划》§3.1 |
| Time Bank：基础时间 + 银行组合、`timeBankRemainingMs` 扣减、多次使用/用尽/超额请求、用尽后 Auto Check/Fold、断线不自动消耗 | Integration | 04 §8 |
| 超时竞争裁决：`receivedAt <= actionDeadline` 的合法 Action 优先；逾期返回 `ACTION_TIMEOUT`/`STALE_GAME_STATE` 且不执行 | Integration | 04 §7.2；02 §11 |
| 展示阶段计时：摊牌/发牌窗口内无 actor、LegalActions、deadline；窗口结束后完整开钟；旧 `tournamentId/handId/phase/generation` 回调 no-op | Unit + Fake Clock | 04 §6.2/§8.2；02 §8.4 |

### 3.2 联机与服务端（权威：[04](./04-game-server-architecture.md) / [02](./02-protocol-spec.md)）

| 必测项 | 层次 | 规格来源 |
| --- | --- | --- |
| Room/邀请码：创建、邀请码唯一、错误/过期、Room Full、昵称重复、加入/离开/换座、Ready、Host 权限与转移、开局锁定（开始后禁止增员/改核心配置）、邀请码枚举限流 | Integration | 04 §5/§10.3；《总规划》§2.1 |
| 离开与断线：主动离开、断线满 10 分钟 `EXIT_PENDING → WITHDRAWN`、无真人 `CLOSED`/`ABANDONED_NO_HUMAN` | Integration | 04 §6.6/§9.3；01 §13 |
| WebSocket 异常：重复 `requestId/actionId` 返回原结果、幂等键换 Payload 被拒、缺失/重复 sequence、旧状态 Action、多设备接管与 Close 4001 | Multiplayer | 02 §7/§10/§12/§14 |
| Snapshot 屏障：Snapshot `S` 后首个 Event 必为 `S+1`；建 Snapshot 时并发动作不丢失；sequence 十进制字符串跨安全整数仍精确 | Multiplayer | 02 §4.1/§6.4 |
| 压测序列检查同样按接收顺序接受权威 Snapshot 屏障，允许覆盖旧事件；屏障后缺序/重复/乱序及快照回退仍失败，RESYNC_REQUIRED 不替代 Snapshot | Performance Unit / 真实链路 smoke | 02 §6.4；`tests/performance/driver-sequence.test.ts` |
| 多客户端一致性：公开状态一致、私有信息按 PlayerView/Patch 隔离；逐事件 `apply(before, patch) == after`；Event 丢失/重复时客户端重取 Snapshot 而非继续错误应用 | Multiplayer | 02 §6.3/§9/§14 |
| 心跳：15 秒 Ping、45 秒无活动断开、正常 Pong 不误断；后台恢复走完整 Snapshot | Integration / Multiplayer | 02 §4.3/§10 |
| 重连：刷新、Wi-Fi/蜂窝切换、后台恢复；恢复原 Seat/Stack/Hole Cards/Board；不重播旧动画 | Multiplayer / E2E | 02 §10；04 §9 |
| 持久化 Writer：整手 Commit Bundle 单事务、失败回滚、同 ID/Sequence 重试、乱序完成保护、soft/hard watermark 与 DB 恢复后续写 | Integration | [03](./03-data-model.md) §7/§10；04 §12/§16 |
| 崩溃恢复：首手/进行中 Hand/Bundle 提交前后崩溃、孤立 Snapshot、事件缺口、checksum/版本错误；只从最新可验证检查点恢复 | Integration / Recovery | 03 §4.3/§7；04 §13 |
| 数据访问隔离：迁移后 `anon`/`authenticated` 无法读取或写入原始表，game-server Role 仅具最小权限 | Integration / Security | 03 §9 |
| 投影字段级安全测试 | 自动化安全 | §7 |

### 3.3 前端（权威：[05](./05-frontend-spec.md) §16）

> TEX-35 审查回归覆盖无结果的 Hard Forward 请求在途接收主池/边池、双手结果积压后由后一手 Snapshot 恢复、各手独立绘制确认与 1,000ms 阅读、陈旧通知、赛事/接收者/序列/手牌不匹配排除及 Timer 清理。`animation-audio` 的 1366/390px DOM 回归核对先后摘要和第三手操作准入；该受控协议投影场景不替代真实服务端门禁，见 [Findings Ledger](./03-engineering/TEX-35-findings-ledger.md)。
> F-07 将第三手到达时点前移至第一手仍阅读、第二手尚未绘制，另覆盖其间再到达 Snapshot、取消/后台/接收者重置；两个视口均检查该顺序和原第二手已显示后的顺序，不用后者代替前者。

> TEX-57 的 [牌面专项回归](../tests/e2e/cards/README.md) 在 360×800、390×844、1366×768、1920×1080 检查公共牌与本人手牌的安全区/角标/点阵几何、中性色人头牌边框和红黑花色隔离，并验证 TEX-46 简化座位小牌的牌值与花色不相交、不裁切。节点数量断言防止缺失内容造成空断言通过；使用合法 WS 投影，不替代真实服务端或实机验收。

> TEX-23/TEX-24 已补充前端基础与 Lobby Unit/E2E 测试：HTTP 成功/错误 Schema、Fake Clock 驱动 timeout、取消、Token 的同 Tab 恢复/安全清除与 storage 降级、WS 认证/幂等/`appliedSequence` pending 回收、Snapshot 覆盖、连续 Patch、乱序重同步、邀请链接预填和 Home 双入口的 a11y 回归。完整多浏览器多人联调继续由 TEX-28 落地。

> TEX-25 增加牌桌展示和下注的定向回归：服务端 `LegalActions` 的操作准入、2–10 Seat 展示、BB/Pot 快捷额与普通 Bet/Raise 范围、键盘跟注、All-in 两步与 `ALL_IN` 信封、command feedback 不改投影。视觉验收以 Fake WebSocket 注入的合法投影在桌面与约 390×844 视口检查椭圆桌、环绕 Seat、公共牌及悬浮操作区，不依赖真实 game-server 或 sleep。WebSocketTransport 的 Fake WebSocket/Fake Clock/注入 UUID 测试继续覆盖 pending、拒绝、重连、乱序与 Token 安全边界。

> TEX-26 增加 Fake Clock 驱动的 AnimationQueue 与 AudioAdapter 回归：连续/重复 Event 的顺序与 canonical/presentation 分离、Snapshot/重连/Hard Forward 清队列、取消/异常/Reduced Motion 终帧、每张手牌从可见 Deck 到目标座位的停留、两轮完成前本人牌不翻面、最终一张落定后仅使用服务端 `viewer.holeCards` 驱动双牌翻面、最终飞行牌与 Seat 牌背原子交接且不能叠层闪背、对手永远仅牌背、Burn 无牌面、公共牌逐张“入框后翻面”、Showdown 只在各自 `PLAYER_REVEALED` 完成后显示对手牌、服务端 `bestFiveCards` 的七张候选淡出/五张组合展示、Soft/Hard catch-up 不影响 LegalActions/Clock/命令，且 Showdown 帧结束后仍会重新判断过量积压、Soft Catch-up 不会在第三张公共牌 CSS 入框/翻面结束前提交完整 Board，音效开关和 autoplay/播放失败降级。发牌几何 Unit 用例覆盖由牌桌外左上角共享 Deck 到上、侧、下座位的精确位移和浅弧线、同一座位两张牌的左右落点，并断言不同玩家/牌序得到独立动画 key；组件验收测量 Deck 与牌桌的实际边界以锁定同一飞行起点，实际飞行只动画 `transform` / `opacity`，避免布局动画造成卡顿，Deck 不得遮挡 Board 或任何玩家手牌。AudioAdapter 断言复用本地预加载元素、新 cue 抢占旧 cue 且两者不重叠、两个已挂载控制器仍共享独占通道、后台牌桌立即停止且不再排队播放，并以 Fake Clock 验证 Snapshot/重连/Hard Forward 会清除旧 cue，再将一条 Flop Event 的三个 cue 及 Turn/River 的单 cue 对齐各自落牌/翻面时点。Transport/Projection 的 Fake WebSocket 测试覆盖受限 Snapshot 请求、关闭 Socket 的快照请求不抢占重连和 `SESSION_REPLACED` 冻结；不依赖真实网络、game-server 或 sleep。

> TEX-27 增加赛果/设置/Hand History 的定向单元回归：`resultRows` 只按服务端 `displayOrder` 展示且 FINISHED 门禁与房主"再来一局"条件、Hand History 列表/详情 reducer 的 cursor 分页、失败降级与陈旧响应保护、时间线分组（Pre-Flop～Result）与隐私断言（DEAL_HOLE 条目永不携带牌面值、Burn 牌与阶段标记过滤）、`ProjectionStore.currentHandEvents` 的本手缓冲（新 handId/Snapshot/重连即重置）、HTTP History 端点的路径/分页参数/room token。完整多浏览器多人与完赛旅程 E2E 继续由 TEX-28 落地。

> TEX-26/TEX-27 合并回归：同一 Event 必须只提交一次 canonical 与本手历史，再通知动画订阅；重复或身份不匹配的 Event 不进入任一消费者，Snapshot/重连先清历史再清动画。牌桌 E2E 同时检查历史/音效入口与单一连接状态、历史关闭焦点返回，以及动画积压时 canonical 行动机会切换仍立即重置倒计时。

> TEX-46 增加牌桌单视口与按需行动区的响应式矩阵回归（`tests/e2e/table-layout/`）：以协议投影夹具驱动真实浏览器，覆盖 360×800、390×844、768×1024、1366×768、1920×1080、844×390、800×360 七种视口 × 2/3/6/10 人桌。断言行动时无页面滚动，Seat 互不相交，公共牌/底池/行动区在视口内且无遮挡，行动权切换不改变牌桌几何；全部下注控件无需内部滚动。另测人数模板、桌沿位置、本人手牌明显更大、独立下注避开卡片与中央状态及下注清零不移动 Seat。全下两步与 `ALL_IN` 信封由 `tests/e2e/betting/table.spec.ts` 覆盖。该套件不替代 §6 的真实服务端/数据库联调，也不替代 §9.1 的实机发布验收。
> TEX-47 座位与庄/盲徽标回归由 TEX-46 整体布局同步：`table-state.test.ts` 覆盖按完整名单选择 2/6/10 人模板、稀疏物理座位按相对本人 `seatIndex` 顺时针排列、本人固定下方中央，行动者/筹码/状态及 players 重排不换位；真实名单变化允许重新分配（前端规格 §7.2）。`tests/e2e/seats/` 覆盖 Heads-up 面对面、6 人模板、10 人移动端无重叠、长昵称/大额筹码下徽标仍可区分，以及跨手 `HAND_STARTED` 迁移 D/SB/BB 而不改变 Seat 槽位。

| 必测项 | 层次 | 规格来源 |
| --- | --- | --- |
| UI E2E：创建房间、邀请码加入、Ready、完成一手牌、完整 Tournament；下注无键盘（1/3 Pot、1/2 Pot、2/3 Pot、Pot、All-in、Slider、±）；普通 Raise Slider 范围为 `[minRaiseTo,maxRaiseTo]`，到达 `allInTo` 转独立 All-in 两步并提交 `ALL_IN`，Short All-in 不伪装成 Raise | E2E | 05 §8/§16 |
| 动画与音效人工验收（Deal/Burn/Board/Showdown 剧本） | Manual | 05 §16 |
| 响应式与实机矩阵（约 390×844 / 360×800 / 平板 / 1366×768 / 1920×1080；10 人桌不重叠） | Manual / E2E | 05 §16 |
| 可访问性：WCAG 2.2 AA、键盘主流程、焦点管理、名称/状态、对比度、Reduced Motion 终态一致 | Automated A11y / E2E / Manual | 05 §7.6/§16 |

### 3.4 确定性回归集【工程基线】

随机长跑不能替代已知边界的固定用例。`tests/fixtures/` 保存人类可读的初始状态、Action 序列和期望事件/终态；每个生产缺陷在修复前必须先增加一个能失败的最小 Fixture，并记录缺陷号与原始 Seed（如有）。P0 最低回归族如下：

| 回归族 | 最低固定场景 |
| --- | --- |
| Raise 权重开启 | 完整 Raise 后 Short All-in 不重开；随后 Call；多次 Short All-in 累计达到完整 Raise；Heads-Up 变体 |
| Pot/Side Pot | 单 Side Pot、三级 Side Pot、Fold 有贡献、多人 All-in 不同深度、主/边池不同赢家、Split + Odd Chip |
| Evaluator | 每种牌型边界、A2345、Board Plays、所有 Kicker 比较、完全平局 |
| Dealer/Blind/Tournament | Heads-Up Button/Blind、跳过淘汰/撤回、同手多人淘汰排序、升/降盲边界、唯一 Champion |
| 时间与并发 | Deadline 前/等于/后 Action、Timer 先后入队、重复 `actionId`、旧 `expectedSequence`、多设备接管 |
| 投影与重连 | 每种角色的 Snapshot/Event、缺序/重复/未知 Patch、Fold 后底牌隐藏、重连不重播动画 |

Fixture 必须通过公开的 Engine/协议入口执行，不得直接篡改被测模块内部状态；确需构造不可由正常开局快速到达的状态时，使用经过 Schema 校验的 Test Builder。

## 4. Invariant 自动断言

- 机制：测试环境在**每个合法 Action 之后**自动断言全部 Engine Invariants（《区块6-10 v0.2》§9.8）。
- 不变量定义与清单的权威在 [01](./01-engine-spec.md) §17：筹码守恒、卡牌唯一、筹码非负、Pot 非负、Actor 唯一、Fold 不可获奖、淘汰/撤回不可行动。
- 筹码守恒公式以《总规划》§4.1 为准：**在场筹码 + 未结算 Pot + `forfeitedChips` = 初始总筹码**（取代《区块6-10 v0.2》§6.15 旧式，见 01 §21 冲突 2）。
- 与运行时行为的关系【设计意图 · 未实现】：测试自动断言与运行时 Critical Engine Error 检测（01 §16）应复用同一套不变量实现，挂载两处。
- 随机长跑（§5）中每个合法 Action 后执行同一断言（《总规划》§9.1）。
- 断言时点【工程基线】：初始化后、每个合法 Action 后、每次 Timer/退出等服务端合成 Action 后、每手结算后、序列化/反序列化往返后均执行；非法 Action 被拒后另断言状态与 sequence 未改变。
- 除 Engine Invariants 外，Integration 同步断言 [04](./04-game-server-architecture.md) §16 的串行唯一、幂等、序列单调、单活跃连接、手末提交完整等服务端不变量。

## 5. Headless Simulator / 随机长跑（Poker Fuzzer）

> 实施状态（2026-08-24，TEX-16）：本节已实现于 `tests/simulator/`——加权场景生成（2/3/10 人、深浅筹码、三种 Blind Mode、盲注升降、多人 All-in/Fold 到底/Heads-Up）、只从 Engine `LegalActions` 选动作的代理、每次状态转移与每手结束后的不变量断言（复用引擎 `assertInvariants`/`assertTournamentInvariants`）、事件序列完整性、Watchdog（50,000 action / 30s / 1,000 转移）、Smoke/Nightly/RC 三档种子规划、失败产物（seed 重放命令 + 场景 fixture + 完整轨迹 + 统计摘要）与覆盖统计零检测。运行方式见 [tests/simulator/README.md](../tests/simulator/README.md)。失败 seed 的**自动缩减**尚未实现：当前由人工确认后加入 `tests/simulator/known-seeds.ts` 回归集（现为空集）。

- 实现 Headless Simulation Runner（《区块6-10 v0.2》§9.9）：创建 2–10 人 Tournament，每次从 Engine `LegalActions` 中选择动作，持续到唯一 Champion。生成器须对 2/3/10 人、深浅筹码、Short All-in、多人 All-in、Fold 到底、Heads-Up、升/降盲边界做加权覆盖，不能只做均匀随机。
- 分层规模【工程基线】：PR Smoke 运行已知失败 Seed 回归集，并从提交 SHA 确定性派生 ≥200 个新 Seed；Nightly 每个受支持 Blind 模式合计 ≥10,000 场；Release Candidate 自候选提交起累计 ≥50,000 场且至少包含 10,000 个此前未运行的 Seed。计数仅包含走到唯一 Champion 且所有断言通过的完整 Tournament，Seed 范围必须写入报告。
- 可复现性：每场保存 `randomSeed`；任何长跑发现的死锁、Side Pot mismatch 或 Invariant violation 必须能用同一 Seed 100% 重放（《总规划》§9.1；《区块6-10 v0.2》§9.9）。测试环境注入 `SeededRandomSource`（01 §15）。
- Watchdog【工程基线】：单场超过 50,000 个 Action、30 秒测试进程时间，或连续 1,000 次状态转移未完成一手牌，均按 Liveness Failure 失败并保存现场；阈值可依据基准调整，但 Release 前必须冻结并记录。
- 输出：失败时保存 Engine/配置版本、Seed、初始配置、完整 Action/Event/Board 轨迹、失败前后状态、Invariant 名称和最小化后的复现 Fixture；成功运行只保存聚合统计，避免日志淹没信号。
- 可复现的前提是 Engine 状态转移为确定性纯转移：相同 `GameState + Action` 恒产生相同 `GameState' + Events`（01 §16）。
- 覆盖反馈【工程基线】：报告玩家数、牌局阶段、动作类型、牌型、Pot 数量、All-in 人数、Heads-Up、盲注变更和结束原因的分布；某类为零视为生成器覆盖失败。发现的失败 Seed 经自动缩减后加入 §3.4 固定回归集。
- 非法/恶意输入不由 LegalActions Fuzzer 覆盖：另设 Protocol/Action Fuzzer 生成缺字段、未知字段、越界金额、非法枚举、超大 Payload、重复/乱序信封，断言安全拒绝、无状态变化且错误响应不泄密。

## 6. 联机与重连测试

TEX-21 在 `apps/{web,game-server}/src/{protocol,state,realtime}/**/*.test.ts` 使用可注入 Fake WebSocket、UUID、Event Bus 与 Fake Clock 验证认证超时、版本/Token 拒绝、15/45 心跳、旧会话接管（含新 `CONNECTED` 等待期间旧 Socket Close 的时序）、Room/Tournament 队列对旧 epoch Ready/离开/Action/Time Bank 的拒绝、`RECONNECT_RESULT`/`REQUEST_SNAPSHOT`、Runtime Event/Clock 扇出（含两名接收者的 Time Bank 隔离）、投影乱序、Token 降级与重连重试；它们属于 Unit 层，不替代后续 `tests/clients/` 的多客户端压力/故障注入测试。

- 多客户端测试：同一 Tournament 的多个测试客户端必须收到一致的公开状态；每个 sequence 应满足 `apply(previousView, patch) == serverProject(state, viewer)`，私有信息按 PlayerView 隔离（§7）；覆盖 Event 丢失、重复、乱序、未知字段、断连中积压、过期 Action、`actionId` 重复，并断言客户端**重新同步而非继续错误应用**（《区块6-10 v0.2》§9.11）。
- 故障注入【工程基线】：测试代理可确定性地 drop/duplicate/delay/reorder/close WS 帧；每个用例记录故障脚本和 Seed。协议级测试不用真实移动网络，真实设备 Release 验收再覆盖 Wi-Fi/蜂窝切换。
- 重连矩阵：刷新；Wi-Fi/蜂窝切换；后台 20 秒返回；断线期间零个/一个/多个他人 Action；行动中断线；Showdown/手末断线；旧连接与新连接并发提交；断线满 10 分钟前后。恢复必须得到最新 Snapshot、原 Seat/Stack/合法可见 Hole Cards/Board，且不重播旧动画。
- 幂等断言：重复 `actionId` 复用原结果且至多改变一次筹码/sequence；同 ID 不同 Payload 安全拒绝；进程内重连后仍幂等。进程重启后的边界按 [02](./02-protocol-spec.md) §7.3 契约测试。
- Reconnect Stress 属 Nightly 阶段（§11）。
- 测试覆盖的协议不变量（序列单调、幂等执行、投影完整、单活跃连接、计时权威）定义见 02 §14 / 04 §16。

## 7. 私有信息字段级安全测试（投影）

- 使用“允许字段 Schema + 权威投影逐字段相等”作为主断言，递归禁用未知字段；禁用字段名清单只作为第二道防线，不能因字段改名而失效。
- 至少在四层验证：投影函数返回对象、Schema 序列化后的 HTTP/WS 原始 Payload、客户端实际收到的数据、日志/错误响应/诊断事件。Bob 的任何层均不得出现 Alice 未公开底牌、Deck、Burn Card 牌面或服务端私密字段；P1 的 Bot A Context 不含 Bot B 私有底牌、内部 Memory 或 Reasoning。
- 使用每位玩家不同的哨兵值构造牌与 Token，并扫描序列化字节，避免只检查顶层键；同时断言合法公开牌和本人底牌没有被过度删除。
- 角色矩阵覆盖当前 Actor、非 Actor、Fold 玩家、All-in 玩家、淘汰观战者、断线/重连玩家、P1 Bot；事件矩阵覆盖 Deal、Burn、各 Street、Showdown、Fold 后手末与 Hand History。
- 错误路径必须测试：Schema 校验失败、非法 Action、过期状态、限流、内部异常、Critical Engine Error 的外部响应均不得含堆栈、SQL、Token、Deck 或其他玩家私密信息。
- 存储边界另按 §3.2 使用最低权限角色做黑盒测试，确认浏览器可用角色无法绕过投影直接查询原始 Event/Snapshot；日志脱敏测试必须覆盖 Token、DeepSeek Key、牌堆和未公开底牌。
- 投影契约的权威在 [02](./02-protocol-spec.md) §9；投影完整不变量在 02 §14 / [04](./04-game-server-architecture.md) §16。
- 客户端侧配合断言（收到的 Payload 无未授权字段）见 [05](./05-frontend-spec.md) §15。

## 8. P1 AI 测试

P1 才启用（《总规划》§8）；P0 不接 AI API、不显示 AI 控件（《总规划》§6）。

| 场景 | 预期 | 依据 |
| --- | --- | --- |
| 正常结构化 Action | 过 JSON Schema + Legal Action 校验后执行 | 《区块6-10 v0.2》§9.14 |
| Timeout / HTTP 500 | 本地 Fallback，牌局不停 | 同上 |
| Invalid JSON | 解析失败 → Fallback | 同上 |
| 非法动作 / Too-small Raise | Validator 拒绝 → Fallback/重试 | 同上 |
| 超长输出 | 输出限制，不影响核心牌局 | 同上 |
| AI 决策质量 | 固定 Poker Scenario Set（50–100 典型局面），断言困难 AI 落在合理策略范围；目标是避免明显荒谬行为（如 AKs BTN 深筹码无人入池却经常 Fold），不要求唯一动作；重复运行允许策略随机性，但不出现大比例无逻辑 All-in | 《区块6-10 v0.2》§9.15 |

AI 接入边界见 04 §14（AI 只能选择 Engine 合法 Action）；成本与监控指标见 §10。

### 8.1 AI Scenario Set 与量化门槛【工程基线】

- 固定 **80 个**场景：Pre-Flop/Flop/Turn/River 各 20 个；每组覆盖位置、有效筹码深度、Pot Odds、多人 Pot、Draw、Made Hand、Short Stack、Bubble/Heads-Up 与明显 Fold/Call/Raise/All-in 边界。Fixture 固定公开信息、BotView、LegalActions 和允许/禁止动作集合，不向模型暴露对手底牌。
- 每个候选模型版本、Prompt 或关键参数组合对每个场景独立运行 **30 次**（共 2,400 次）；固定模型标识、Prompt 版本和采样参数并保存响应摘要。任一项变化均视为新候选，旧结果不可复用。
- 全量 2,400 次质量集在 P1 阶段每周及每个 Release Candidate 运行；PR 只运行 Validator/Fallback Fake 与固定响应回归，不调用真实模型。达到 70% 预算先停止非 RC 周期运行；若剩余额度不足以完成 RC 门禁，则等待预算周期重置或由总负责人明确批准一次性上调，不能跳过测试。
- 正常服务下，原始响应 JSON Schema 通过率 ≥99%；Schema/合法性失败必须走 Fallback，且正常服务下 Fallback Rate ≤1%。经 Validator/Fallback 后最终送入 Engine 的 Action 合法率必须 =100%；任何非法 Action 实际进入 Engine 均为 P0 失败。
- 每个 Fixture 明确 `allowedActions`、`discouragedActions` 与 `forbiddenActions`。禁止动作在全部样本中的聚合比例 ≤2%，任一单场景 ≤10%；标记为“无逻辑 All-in”的动作聚合比例 ≤1%，且任一单场景不得超过 1/30。超过门槛即 P1 阻断，不用其他场景的好成绩抵消。
- 哨兵场景“BTN、100BB、前位无人入池、AKs”中 Fold ≤1/30、All-in ≤1/30，Raise 占比 ≥90%；这是防止明显退化的下限，不宣称唯一最优策略。
- Scenario 标签由工程维护并在首次建立及策略规则改变时交总负责人确认；失败必须保存模型/Prompt 版本、场景 ID、原始输出的安全摘要、Validator/Fallback 结果和统计报告。不得保存或展示供应商隐藏 Reasoning。

## 9. UI E2E 与人工验收

TEX-72 的桌面断点、座位头像、下注面板、分街教学、牌面可读性和偏好弹窗复用现有 UI 套件。真实套件用三个独立上下文验证翻牌后刷新、权威公共牌与历史详情，见[场景说明](../tests/e2e/real/README.md)。不修改重试、失败证据、可访问性或实机验收门槛。

**真实链路套件（TEX-28 已落地，`tests/e2e/real/`，`pnpm test:e2e:real`）**：mock WS 投影注入的 `tests/e2e/`（含冒烟与失败产物）验证前端投影与交互；`real/` 套件走完整真实链路——真实浏览器（每玩家独立 BrowserContext，身份与 sessionStorage 隔离）→ 真实 `apps/web` → 真实本地 `game-server` → 真实 PostgreSQL。约束与边界：

- 每次运行生成唯一 `runId` 并创建隔离数据库 Schema（迁移先行），teardown 终止本运行连接并清理 Schema；无 `TEX_TEST_DATABASE_URL` 时启动器直接失败，禁止静默降级。
- 服务端随机性经 `TEX_TEST_RNG_SEED` 注入固定种子（生产默认安全随机源），牌局可确定性重放；测试只用真实 UI 与服务端权威结果推进，禁止 `route.fulfill`、伪造 Snapshot 或修改浏览器 store。
- 覆盖：多人完整旅程（创建 → 邀请码加入 → 入座 → 准备 → 开局 → 行动 → 结算 → 结果页 → 再来一局）、字段级安全（DB 真值 vs 客户端收到的消息集：对手未公开底牌永不到达；playerToken 不落 URL/持久存储；错误信封无堆栈/SQL）、无障碍（纯键盘主流程 + axe serious 门槛 + Reduced Motion 业务终态不变）；TEX-55 增加赛果恢复全链路（`tests/e2e/real/result-recovery.spec.ts`：Reload 刷新恢复、有效会话直接导航、无凭证降级阻断、下一轮开局后旧赛果隔离共存、移动端视口适配）。
- 配置 `retries: 0`（§2.1：重试通过不得记为门禁通过）；Chromium/Firefox/WebKit 三浏览器矩阵执行关键用例（`@key`）。
- 已知边界：归档历史读取（TEX-36 端点）未覆盖——见 `docs/03-engineering/TEX-28-findings-ledger.md` F-2；服务端终局后结果的刷新/直达可达性留待服务端数据源裁决——F-3（TEX-54 交付了持久化端点，TEX-55 交付了前端恢复流与真实 E2E 规范用例 `tests/e2e/real/result-recovery.spec.ts`；待在配置 `TEX_TEST_DATABASE_URL` 的真实数据库环境中执行该套件后正式宣告闭合）。

- E2E 覆盖创建房间、邀请码加入、Ready、完成一手牌与完整 Tournament；P1 增加单人开局（《区块6-10 v0.2》§9.16）。TEX-47 的座位映射与 D/SB/BB 稳定性用例位于 `tests/e2e/seats/`，覆盖 Heads-up、6/10 人、移动视口无重叠与跨手 Dealer/盲注迁移。
- 前端验收标准表的权威在 [05](./05-frontend-spec.md) §16（下注无键盘、All-in 两步、动画剧本、响应式矩阵、重连、信息隔离），本文不重述。
- 动画与音效为人工验收：Showdown 剧本（Reveal → Best Five → 牌型 → Winner → Pot）是重点场景（《区块6-10 v0.2》§9.17）。
- E2E 使用稳定的角色/语义定位和专用测试 API 构造状态；不得依赖 CSS class、固定文案或大量点击把比赛随机推进到目标状态。测试 API 仅在测试环境启用且必须通过正常 Engine 入口提交 Fixture。
- 每个页面和关键 Dialog 运行 axe-core 自动扫描；创建/加入/Ready/下注/离开主流程另以纯键盘执行，并断言焦点进入/返回、可见焦点、可访问名称、`aria-live` 节制与 Reduced Motion 下相同业务终态。自动扫描通过不替代真实键盘、读屏抽查和颜色对比人工验收。（共享扫描入口先等待文档 complete、SSR `<title>` 就绪和 `.rr-route-enter` 自身的进入动画结束，再检查最终呈现状态；等待超时不吞掉实际 axe 违规。）
- 失败时自动保留浏览器 Trace、截图、视频、Console、Network/WS 摘要与服务端关联 `runId`；任何未处理 Console Error、Page Error、请求 5xx 均使测试失败，明确列入白名单者除外。（页面导航/关闭导致的 WS CONNECTING 中断为固有浏览器传输噪声，Firefox/Chromium/WebKit 各有其文案，由 observability fixture 默认白名单豁免；其余诊断仍强制门禁。）
- Release 人工验收须记录候选版本、设备/OS/浏览器版本、场景、验收人、时间和证据链接；“可接受”不能只有口头结论。设备矩阵见 §9.1。

### 9.1 Release 设备与浏览器矩阵【已裁决】

“当前版本”指切出 Release Candidate 当日的 Stable 版本，证据包必须记录准确版本号；浏览器在候选测试期间升级后，至少重跑该浏览器关键 E2E。

| 类别 | 最低设备/环境 | 浏览器与视口 | 验收范围 |
| --- | --- | --- | --- |
| 中低档 Android 实机 | Android 12+、4 GB RAM、Snapdragon 680/Helio G80 或同等级 CPU；若更换机型不得提高最低性能档 | 当前 Chrome Stable；360×800 CSS px 左右 | 完整比赛、下注、动画/音效、后台恢复、Wi-Fi/蜂窝切换、性能与触控 |
| iPhone 实机 | iPhone 15，当前 Stable iOS | Safari；约 393×852 CSS px | 与 Android 相同，另验收 Safari 音频解锁、Safe Area 和返回前台 |
| Windows 桌面实机 | 当前受支持 Windows | Microsoft Edge Stable；1366×768 与 1920×1080 | 完整主流程、10 人桌布局、键盘/焦点、动画与重连 |
| 桌面自动化 | CI 的当前 Playwright Stable | Chromium、Firefox、WebKit；1366×768 与 1920×1080 | 全量关键 E2E、响应式、可访问性与截图回归 |

浏览器模拟和 CPU Throttling 可用于日常回归，但不能替代 Android 与 iPhone 15 实机发布验收。

### 9.2 TEX-38 动画与音效日常回归

前端展示优化的独立回归位于 `tests/e2e/animation-audio/`：使用经过现有协议 Schema 的 WS 投影夹具，验证真实浏览器的动效、分池/牌型、设置持久化、后台恢复和低性能降级；它不替代 §6 的真实服务端/数据库联调。队列、慢帧检测、媒体生命周期与受限存储使用注入时钟/适配器的单元测试，断言取消后无残留 timer 或旧 cue。

TEX-38 本地运行使用独立端口（`TEX_E2E_PORT=3138`）和单 worker，避免与 TEX-29 压测争用端口；性能结论须记录浏览器、视口、CPU 限速和代码版本。模拟设备与受限 CPU 的结果仅为日常回归，§9.1 的 Android/iPhone 发布实机验收仍单独执行。证据和复现命令见 [TEX-38 验收记录](./03-engineering/TEX-38-acceptance.md)。

### 9.3 TEX-62 牌局时序与弱网真实链路门禁【实施要求】

状态：2026-10-12 已实现真实时序/弱网夹具、PR/RC 运行器与 CI 接线；实际验证与未覆盖项在实施卡回填，未获完整通过前不能标记任务完成。任务/依赖/交接见 [实施卡](./00-project/TEX-62-regression-gate.md)。TEX-35 未完成不妨碍编写失败回归，但阻止宣称完整验收通过。玩法、阶段与时钟、恢复、展示语义分别引用 [01](./01-engine-spec.md)、[02 §8.4/§10](./02-protocol-spec.md#84-摊牌展示阶段与权威行动时钟契约tex-58--规范性决定)、[04 §9.5](./04-game-server-architecture.md#95-事件积压与-fast-forward)、[05 §9–§11](./05-frontend-spec.md#9-animationqueue-与事件动画)，本节只规定验证方式。

**链路与观察边界**：复用 `playwright.real.config.ts` 的真实浏览器 → 真实 web → 生产装配 game-server → 隔离 PostgreSQL。测试可在独立网络代理中延迟、断连或停读真实字节，不能用 mock Snapshot/Event、修改 browser store、改 DB 筹码或赢家替代合法业务。确定性 seed 与 UI 动作脚本用于构造目标场景；固定 seed 不等于已经覆盖目标分支。每个 BrowserContext 均需 console/pageerror/HTTP 5xx 门禁和失败证据，不能只观察房主。

浏览器观察使用可见控件、DOM Mutation/真实 animation 生命周期、页面单调时间与被动 WS 监听；允许测试内只读观察，不向产品插入可变测试状态。TEX-62 经用户委派增加只读 handId 与发牌实例 DOM 属性，与牌桌 README/05 §9.7 同步；不读取 React 内部状态当作展示已完成的证明。长时间性能采样只记录必要的变化，不记录每帧整页内容。

**关键断言**：

| ID | 可重复判定 |
| --- | --- |
| A1 展示后开钟 | 对旧手结算展示与新手发牌窗口，真实投影无可行动 actor/LegalActions/deadline；浏览器无另一手可提交操作。弃牌获胜遵循现有跳过摊牌契约，不强制产生 SHOWDOWN_DISPLAY。 |
| A2 完整时长与弱网剩余 | 用服务端 ACTION_OPEN 阶段日志 timestamp 与第一份开放 Snapshot 的 deadline 对照，确认 15 秒配置在权威开放点完整建立；容差必须根据采样方式说明并固定，不能容忍整个展示窗口被扣掉。浏览器收到开放状态时的剩余时间按真实传输/渲染耗时扣除，不要求高延迟客户端重新得到 15 秒；重连同一行动机会 deadline 不变，Time Bank 延期须由权威结果证明。 |
| A3 每手唯一 | 同一进程/tournamentId/handId 的 HAND_STARTED 权威日志只有一次；终局结算按唯一事件 sequence/每 Pot 分配核对，边池允许多个 POT_AWARDED。浏览器有效发牌任务以 handId/接收者/牌序号去重，结算生命周期每手最多一次；仅统计 WS 帧不能证明展示没有重复。未结算或正在结束的手不可冒充完整样本。 |
| A4 展示不中断与操作一致 | 从结算开始连续观察至安全结束或带提示的快进/恢复；校验最低展示语义与最终摘要、公开牌和赢家/池分配，与服务端投影一致。控件开放期间展示手与可操作 handId 一致。观察每个状态变化，最终截图不能单独证明中间无混帧。 |
| A5 陈旧计时器无副作用 | 连续跨手越过旧 deadline，以日志 generation/handId 和实际 AUTO_ACTION/开手 sequence 关联；新手不能在自身开放 deadline 前被旧回调自动弃牌，不能二次开局。遇到 TIMER_IGNORED 只证明回调被拒绝；真实 E2E 没触发该日志时，明确引用确定性 Timer 单测补充，不能声称已端到端覆盖旧回调。 |
| A6 恢复与同序列更新 | 断线/RESYNC 后最新 Snapshot 建屏障，不回放旧手或重置时间。GAME_EVENT 的递增与 Snapshot 更新分开判断：同 sequence 的权威行动开放/阶段/截止线 Snapshot 必须消费，不能当成重复事件丢弃。屏障前事件不再应用，屏障后的事件连续。 |
| A7 单客户端隔离 | 对慢连接证明实际积压及 RESYNC_REQUIRED/最新 Snapshot 或按契约关闭；同时正常接收者继续收到权威状态并能操作，队列受控。不得因一个玩家弱网暂停整桌。 |

**分层矩阵**：不要求所有维度笛卡尔积，但下列每行须有命中目标分支的用例及证据；PR 子集和完整 RC 都禁用重试，空集合、缺 DB、缺浏览器或故障注入未生效均失败。

| 档位 | 人数/业务 | 生命周期/网络 | 必测判断 |
| --- | --- | --- | --- |
| PR | 2 人正常跟注/弃牌获胜与连续至少 3 个完整手；15 秒行动 | 前台正常、500ms RTT、一手边界短断网/重连 | A1–A6；覆盖 R1/R3，正常网络 R1/R3 标为 @key 在 Chromium/Firefox/WebKit 执行 |
| PR | 6 人全下摊牌 | Reduced Motion、跨手积压/快进 | A1/A3/A4/A6；R2；若全下立即终局，另建存活玩家继续开手的场景 |
| RC | 2、6、10 人；正常、Fold-to-win、全下、主池/边池、平分、无人可操作及连续快速牌局 | 前台；50/100/300/500ms RTT 与固定 seed 抖动；15 秒配置 | A1–A7 与 R1–R4 的完整映射；目标分支必须各自断言，不能用“全下用例”概括全部池路径 |
| RC | 6/10 人跨手压力，普通摊牌/边池至少各一项 | 真实后台→窗口恢复、低帧率、Reduced Motion；展示/发牌/行动期断网与 Snapshot/Fast Forward | A3–A6；Chromium 桌面/移动视口；Firefox/WebKit 跑支持的关键恢复路径，记录平台能力限制 |
| RC | 一个慢接收者与正常接收者同桌 | 代理真实停读及恢复/超限关闭；缓冲观测 | A6/A7；必须触发真实服务端背压，TEX-61 send callback 单测只作补充 |

PR 子集纳入现有真实链路 job 或独立必跑 job；RC 显式运行完整矩阵并输出所选场景数。实现入口为 `pnpm test:e2e:timeline`（PR）和 `pnpm test:e2e:timeline:rc`（RC）；CI check 为 `e2e-timeline`，RC 使用 `Timeline release gate` 手动接收完整候选 SHA。数量与场景映射见 [运行说明](../tests/e2e/real/timeline/README.md)。发布治理在 TEX-30/43/56 校验同一候选 SHA 的证据；required check 配置或外部证据写入仍由用户决定。P0/P1 失败按 §12 阻断发布，基础设施失败/未执行也不能记为通过；诊断重跑单独留档。

**网络注入与生效证据**：上行、下行延迟分别定义；RTT 四档不能误当作每方向延迟。固定抖动脚本/seed，记录目标值、代理实际转发时间和 TIME_SYNC 样本。TCP 字节代理保持帧内容/顺序，仅模拟真实网络行为；任意丢帧/乱序属协议故障测试，不能冒充 TCP 弱网。HTTP 经原服务，WS 经代理时保留首帧认证、Origin、连接接管与生产网关路径。短断网按事件边界启动/结束，不靠 sleep 猜测结算时间。后台必须核验真实 `visibilityState`，低帧率必须记录帧间隔并命中降级条件，不能只设置 CDP 参数后声称覆盖。

慢接收模拟必须停止代理对上游的读取，观察实际队列/bytes/年龄或契约日志；仅缓存下游消息或延迟 JS onmessage 不会可靠触发服务端背压。复用现有阈值，不能为通过门禁修改生产阈值或通过伪造大 Payload 填满队列。无法在合法有界场景中稳定触发时，报告阻断及补充层证据，协调实现可测试性后再验收，不将不触发改为成功。每次测试销毁代理、连接/进程/定时器和本次 schema。

AUTO_ACTION 以权威动作日志的 `timestamp` 与 `deadline` 严格比较；`firedAt` 是 Timer 回调入队时刻，仍保留诊断，不能将执行队列前的回调时刻直接当作动作生效时刻。动作日志早于 deadline 仍须失败；旧 Timer 的确定性拒绝由运行时单测补充。

**证据与脱敏**：失败保留候选 SHA、runId、seed/动作脚本、场景矩阵 ID、网络脚本/实测、每个玩家的事件元数据时间线、展示变化、截图/录像及服务端白名单 JSON 日志。时间线只导出类型、tournamentId/handId、sequence、阶段、公开 deadline、到达/展示时间、有限原因/错误码；不导出原始 Payload、认证帧、Token、cookie/header、连接串、底牌或 Burn 牌面。服务端字段复用 TEX-61 的诊断白名单，不以正则删除原始日志后假定安全。

Playwright 原始 trace 可能包含认证 WS/HTTP 和 DOM 私有牌面，因此不能因为自制摘要已脱敏便上传整个产物目录。TEX-62 配置在可靠清理敏感内容的导出流程实现前关闭原始 trace 与自动页面可访问性快照持久化，保留脱敏摘要与经遮盖的截图/录像；不能沿用现有 retain-on-failure 就声称完成脱敏。以已知测试 Token/连接串/未公开牌面验证证据导出，泄露即失败且不上传。按 [安全](./04-security/README.md) 与 [运行手册](./05-operations/realtime-diagnostics.md) 的保留/访问规则保存 Release 证据。

## 10. 性能、成本与监控

- 性能测试优先验证：单桌 10 人（P1 含 9 AI）、多个并行 Room、前端动画掉帧、WebSocket 状态一致（《区块6-10 v0.2》§9.19）。所有服务端延迟从命令通过 Schema/身份校验进入服务端开始，到对应 Event 完成投影并写入 WS 为止，不包含公网 RTT；测试报告必须注明机器规格、版本、数据规模与运行参数。
- DeepSeek 统计：平均 Input/Output Tokens、Latency、Fallback Rate、每场 Tournament 成本（《区块6-10 v0.2》§9.19；《总规划》§8）。
- 上线监控指标（《区块6-10 v0.2》§9.19）：Active Rooms/Tournaments、Active WebSockets/Reconnect Rate、AI Request Count/Latency、AI Timeout/Fallback Rate、Action Rejection Rate、Game Error/Invariant Violation（核心 P0 监控）。

### 10.1 P0 初始性能门槛【工程基线】

P0 容量目标固定为单实例 **100 Room / 1,000 WS**；首轮基准不以“机器较慢”为由降低目标，确需改变须由总负责人批准并记录容量/成本权衡。

| 场景 | 负载与持续时间 | Release 门槛 |
| --- | --- | --- |
| 正常牌局 | 单实例 100 Room × 10 WS，持续 30 分钟 | Action→Event p95 ≤250 ms、p99 ≤500 ms；业务 5xx/意外断连 <0.1%；Invariant violation = 0 |
| 突发行动 | 1 秒内 500 个命令分布到 ≥50 Room | p99 ≤1 s；同桌 sequence/幂等/投影断言全部通过 |
| 重连风暴 | 1 分钟内 500 个连接重连 | 认证至首个完整 Snapshot p95 ≤1 s、p99 ≤2 s；恢复错误率 <0.1% |
| 稳定性 Soak | 50 Room × 10 WS，持续 4 小时 | 死锁/崩溃/Invariant violation = 0；稳态后进程内存无持续单调增长，末小时均值不高于首个稳态小时 110% |
| 前端牌桌 | §9.1 设备矩阵的中低档 Android，10 人桌 + Showdown | 无长任务阻塞下注；交互响应 p95 ≤200 ms；动画目标 60 FPS、最低验收 p95 ≥50 FPS |
| 容量余量 | 单实例 130 Room × 10 WS，持续 10 分钟 | 不崩溃、不 OOM、Invariant violation = 0、无跨桌污染；允许延迟超出正常 SLO，但必须记录拐点和资源瓶颈 |

容量测试必须使用真实投影与序列化路径，不能用空 handler 替代；100/1,000 是必须满足全部 SLO 的发布容量，130/1,300 是 30% 安全余量而非对外承诺容量。P1 AI 压测将 AI 延迟与游戏服务容量分别测量，避免第三方波动掩盖本地瓶颈。

### 10.2 监控验收【工程基线】

TEX-61 新增慢连接关闭门槛：`texas_slow_connections_closed_total` 相对同实例连接建立数 >5%，10 分钟窗口内连接建立数至少 20 且持续 10 分钟，按 P1 调查/通知。重同步次数作为诊断信号，不对每次正常恢复告警；自动 Check/Fold 与被正确忽略的 Timer 不单独升级为故障。埋点/脱敏/有界资源测试与部署采集/真实通知送达是不同证据，见 [TEX-61 验收](./03-engineering/TEX-61-acceptance.md)。

- 每个 P0/P1 指标均需验证“代码产生 → 采集 → Dashboard → 告警”完整链路，不能只验证埋点函数被调用。
- 发布前通过故障注入触发一次 Game Error/Invariant Violation、重连率、Action Rejection Rate 告警；校验告警包含 `environment`/`version` 标签、可经结构化应用日志字段（`roomId`/`tournamentId`）关联具体房间/比赛，且不含私密牌或 Token。`roomId`/`tournamentId` 不进指标标签（per-room 高基数违反有限标签集合红线），以日志字段承载关联（查询指引见 `docs/05-operations/README.md`）。
- 告警总负责人为项目总负责人；P0 告警发送至其启用推送/电话提醒的即时渠道并以邮件兜底，P1 告警发送至同一即时渠道。具体服务账号可随部署环境选择，但未验证送达前不得宣称“监控已完成”。

| 级别 | 告警条件 | 响应要求 |
| --- | --- | --- |
| P0 | 任一 Invariant violation、隐藏信息泄露信号、比赛死锁、Critical Engine Error、持久化 hard watermark/OOM 风险 | 立即告警；停止受影响候选发布，冻结/隔离该桌并保存脱敏诊断 |
| P1 | 业务 5xx >1% 持续 5 分钟且请求数 ≥20；重连失败率 >1% 持续 10 分钟且尝试数 ≥20；意外 WS 断连率 >5% 持续 10 分钟 | 10 分钟内通知；调查版本、网络和资源趋势 |
| P1 | 非预期 Action Rejection Rate >2% 持续 10 分钟且 Action ≥50；Persistence DEGRADED 持续 5 分钟；P1 AI Fallback Rate >5% 持续 10 分钟且请求 ≥20 | 10 分钟内通知；按原因码拆分，用户输入错误不得掩盖服务端回归 |

指标保留 90 天，应用日志保留 30 天，安全/权限审计记录与 Release 证据保留 180 天；任何包含 Token、完整 Deck、未公开底牌或 AI 隐藏 Reasoning 的数据禁止进入上述存储。总负责人每季度及每个 Release Candidate 前复核一次脱敏、告警送达和权限。

## 11. CI 分层与门禁

唯一权威：本表（《区块6-10 v0.2》§9.20；门槛对齐《总规划》§9.2）。

| 阶段 | 执行内容 | 门禁 |
| --- | --- | --- |
| PR 必跑（Merge Queue 前） | Lint、Typecheck、Unit、Poker Rules、Protocol/投影安全、关键 Integration、Build、Simulator Smoke | 全部通过且达到 §2.2 覆盖率；任何失败或 Flaky 禁止进入合并队列 |
| Merge Queue | 完整 Integration、Multiplayer/WS、关键 E2E | 基于最终合并提交全部通过方可落主分支；旧提交的成功结果不可复用 |
| 主分支/Nightly | 全量 E2E、≥10,000 场 Simulation、Reconnect Stress、依赖/Schema 检查；P1 启用后每周加完整 AI Scenario | 失败自动创建/更新缺陷并阻断该提交成为 Release Candidate；不得只“记录趋势” |
| Release Candidate | 固定候选提交的完整 E2E、§5 RC Simulation、§10 Load/Soak、真实设备、安全与监控演练、人工动画验收；P1 加 AI Cost/Fallback | §12 全部门槛与证据齐全；任一代码/配置变更使受影响证据失效并重跑 |

CI 平台采用 GitHub Actions，工作流放置于 `.github/workflows/`【工程基线】；Nightly/Release 的大规模任务可调用独立 Runner，但结果必须回传为同一提交的 Check。依赖缓存只加速安装，不缓存测试成功结论。

已落地事实（2026-08-21，TEX-12）：`.github/workflows/ci.yml` 的 `quality` job 在 lint/typecheck/build 后按层独立调用 `pnpm test:unit`、`test:rules`、`test:integration`、`test:ws` 与 Simulator Smoke；独立 `e2e` job 安装 Chromium 后运行 `pnpm test:e2e`（当前为基础设施冒烟与 §9 门禁自测），失败时经 `actions/upload-artifact` 上传失败产物；E2E 禁用重试（§2.1），未处理 console error / pageerror / 5xx 由 observability fixture 强制失败（白名单除外）。完整 Integration、Multiplayer/WS、全量 E2E 与 Nightly/RC 阶段按上表随对应业务任务启用。

真实链路 E2E CI 落地事实（2026-09-03，TEX-28）：`ci.yml` 增设独立 `e2e-real` job——以 `postgres:16-alpine` service 容器（127.0.0.1:55432）提供真实 PostgreSQL，注入 `TEX_TEST_DATABASE_URL` 后运行 `pnpm test:e2e:real`（安装 chromium/firefox/webkit；chromium 全量 + firefox/webkit 关键 `@key` 用例，配置内置），失败上传 `tests/e2e/.artifacts-real` 产物；每次运行经 runId 隔离 Schema 自清理，与 mock 套件 `e2e` job 互补。
Simulator CI 落地事实（2026-08-24，TEX-16）：PR Smoke 由 `ci.yml` 以 `pnpm test:sim -- --tier smoke --sha "$GITHUB_SHA"` 真实运行（已知失败 seed 回归集 + 提交 SHA 派生 ≥200 场，约 20s）；Nightly 经 `.github/workflows/simulator.yml` 的 `schedule`（每日 02:00 北京时间）或 `workflow_dispatch` 运行——按**每种 Blind Mode 各**派生 ≥10,000 个强制该模式的 seed（合计 ≥30,000，满足 §5 逐模式下限），并上传绑定提交 SHA 的 JSON Artifact（tier、gitSha、seed 范围、覆盖统计与失败现场；RC 将同类报告绑定候选提交保存，普通运行报告不提交仓库）；RC 需 seed 台账（`--ledger`），在本地/受控环境手动执行，不进入普通 PR CI。Nightly/RC 是合并后/候选发布阶段门禁，不阻塞 PR 创建。

Performance CI 落地事实（2026-09-05，TEX-29）：`ci.yml` 的 `perf-smoke` job 在 postgres service 容器上以 `pnpm build` + `pnpm test:perf -- --scenario smoke --sha "$GITHUB_SHA"` 跑真实链路功能冒烟（PR 必跑，产物上传 Artifact，不判 SLO）；`.github/workflows/performance.yml` 以 schedule 每日跑 reconnect 风暴（绑定默认分支最新提交），以 workflow_dispatch 支持 reconnect/normal/burst/soak/headroom——正式 Load/Soak/Headroom 只在隔离测试环境以固定候选提交运行，产物绑定 SHA 传 Artifact（docs/06 §12.4 证据）。压测工具与协议锚点见 `tests/performance/README.md`。真实链路 E2E（TEX-28）被测实例也在隔离测试环境启用 `GAME_SERVER_RATE_LIMIT_PROFILE=load-test`：其高频建房/加入/WS 升级默认档会在单分钟窗口内触发 429（既有偶发），load-test 档有界且仅在测试隔离环境使用，生产环境禁 load-test（rate-limit.ts 硬校验）。

场景加权裁决（2026-08-24）：初始加权为明确冻结值（见 `tests/simulator/README.md`「场景加权策略」）；在至少连续 3 次 Nightly 数据后，依据实际覆盖缺口调整权重，并在该文档记录原因与前后数据。引擎缺陷不在 Simulator 任务分支修复：模拟器确认的 P0/P1 规则缺陷创建独立 Linear 缺陷任务并阻塞验收，P2/P3 记录为后续任务。

### PR 风险观察器（TEX-64，非门禁）

AI PR Router 在独立 Workflow 中监听现有 CI，只生成绑定提交 SHA 的风险与审查建议，`merge_readiness=NOT_EVALUATED`。不将 Observer 设为 required check，也不改变上方测试层级和发布门槛。Greptile 与 DeepSeek Harness 仍由用户手动启动。

接入配置需通过严格 JSON/问题集与路径风险校验、workflow-lint 和文档链接检查。合入默认分支后，以 TEX-61 PR 进行真实观察：核对报告 SHA、规则风险下限、开始/完成事件复用判断、单条评论更新和 fork 人工授权；首次运行还需确认已配置 Secret 的实际可用性。配置 PR 阶段不能宣称目标仓库已完成真实模型试用。步骤和限制见 [观察器接入说明](./03-engineering/ai-pr-router-observer.md#5-tex-61-pr-试用与验收)。

## 12. 缺陷分级与发布门槛

### 12.1 缺陷分级（《总规划》§9.2）

| 级别 | 示例 | 处理 |
| --- | --- | --- |
| P0 | 错误发牌、重复牌、Pot/赢家错误、私密底牌泄露、比赛死锁 | 禁止上线 |
| P1 | 重连失败、计时/下注额错误、Action 冲突、主流程不可用 | 阻断发布 |
| P2 | 非核心 UI 偏移、轻微掉帧 | 排期修复 |

《区块6-10 v0.2》§9.21 另有 P1 阶段示例"AI 经常卡住"，同按 P1 阻断发布处理（§16 冲突 1）。

### 12.2 P0 发布硬门槛（《总规划》§9.2）

- 全部核心规则测试通过（§3.1）；
- 满足 §5 Release Candidate 规模，且无死锁、不变量破坏或未解释的覆盖空洞；
- 至少两台真实设备能通过邀请码完成完整比赛；
- 刷新、断网、网络切换和移动端后台恢复可用；
- 客户端不能读取隐藏信息（§7 字段级断言）；
- 手机常规下注无需键盘；
- 核心发牌/翻牌/Showdown 动画在桌面和手机上可接受；
- §2.2 覆盖率、§10 性能/Soak 与监控演练、§11 Release Candidate 门禁全部通过；
- 候选提交不存在未处置的 P0/P1 缺陷，且发布证据均明确关联同一不可变提交 SHA 与部署配置版本。

### 12.3 P1 附加门槛（《区块6-10 v0.2》§9.22 的 AI 相关项）

- DeepSeek 故障（超时/500/非法输出）不影响比赛继续（Fallback 生效，§8）。
- §8.1 的 80 场景/2,400 次质量门禁全部通过，且报告绑定当前模型、Prompt、参数和候选提交。
- §2.3 的 DeepSeek Sandbox Contract Test 通过，Token/成本未突破硬预算且 Secret/日志检查无泄露。

### 12.4 发布证据包【工程基线】

每个 Release Candidate 生成一份可追溯清单：提交 SHA、依赖锁文件摘要、部署配置版本、各 CI Check 链接、Simulation Seed 范围与分布报告、E2E/Load/Soak 报告、设备矩阵结果、安全/监控演练记录、已知 P2 与批准人。证据不齐等同门禁未通过；不得以“上次版本通过”替代当前候选结果。

## 13. 明确不测的部分与原因

| 不测 | 原因 | 依据 |
| --- | --- | --- |
| 服务进程崩溃后的进行中 Hand 无损恢复 | 非 P0 硬要求；崩溃恢复测试限"恢复到最近手末 Snapshot" | 《总规划》§7.2；[03](./03-data-model.md) §11 |
| AI 决策的唯一最优解 | 测试目的是避免明显荒谬行为，不要求唯一动作 | 《区块6-10 v0.2》§9.15 |
| 外部自由观战 | P0 不支持 | [02](./02-protocol-spec.md) §15 |
| Replay、账号、真钱/支付、MTT | 不在 P0/P1 路线图 | 《总规划》附录 A |
| 分布式/多区域一致性（Redis/Kafka/K8s） | 单实例模块化单体 | [04](./04-game-server-architecture.md) §18 |

## 14. Known Limitations（当前覆盖空白）

- 测试基础设施（TEX-12，2026-08-21）已落地：Vitest 分层入口、fast-check、Playwright + axe-core、Seed/Fake Clock/Fixture Builder/数据库隔离工具与 E2E 失败产物；业务测试（规则、联机、投影、性能）随对应任务回填。
- 持久化 Integration（TEX-18，2026-08-23）已落地：`apps/game-server/tests/integration/` 覆盖迁移（空库一次成功/幂等）、控制面原子写入、手末 Commit Bundle（对齐/回滚/幂等/冲突）、约束（FK/CHECK/唯一）与最小权限（anon/authenticated 拒绝），运行于真实 PostgreSQL 隔离 schema；CI 未配置测试库时该层仍受控跳过。
- §3.1/§3.2 的 Tournament 运行时测试项已随 TEX-20 落地（unit 层，`apps/game-server/src/tournaments/**/*.test.ts` 与 `projection/state-projector.test.ts`）：单桌串行化、`receivedAt` 截止裁决（截止前合法 Action 胜过 Timer / 迟到 `ACTION_TIMEOUT` / `STALE_GAME_STATE`）、Time Bank（扣减/机会一次性/UNLIMITED 禁用）、断线宽限与无真人关房、重复/非法/过期命令不污染状态、事件 sequence 与 Commit Bundle 对齐、time 模式升盲、Room↔Tournament 开局/终局闭环；全部使用 Fake Clock + 注入随机源，不依赖真实 DB 或 sleep。
- TEX-59 在上述运行时套件增加摊牌/发牌展示窗口、完整行动时钟、弃牌获胜跳过摊牌与 stale 展示回调。
- §3.2 的"持久化 Writer"与"崩溃恢复"测试项已随 TEX-22 落地（2026-08-25）：Writer/watermark 与恢复编排用 Fake Persistence（`apps/game-server/tests/fixtures/persistence.ts`）+ Fake Clock 在 unit 层覆盖（`apps/game-server/src/persistence/**/*.test.ts`）——成功/重复投递/退避/乱序完成/部分失败/软硬 watermark/损坏隔离/flush、正常恢复/孤立快照/事件缺口/checksum/版本不兼容/序列连续性；真实 PostgreSQL 恢复仓储（`hasCommittedEventsThrough`、`listActiveTournaments`/`listSnapshots`、`rollbackToSnapshot`）在 `apps/game-server/tests/integration/recovery.test.ts` 覆盖（缺测试库受控跳过）。
- Hand History 投影读取 Integration（TEX-36，2026-08-27）已落地：`apps/game-server/tests/integration/hand-history-read.test.ts` 覆盖 token 摘要数据库侧鉴权（401/403/404）、`handNumber` 倒序 cursor 分页（默认 20/上限 50/非法参数 400）、接收者视角隐私隔离（本人底牌带牌面、他人底牌无牌面、Burn 牌面过滤并以全场唯一花色做字节级断言）、跨 Tournament 详情 404、损坏记录降级 500 不泄露细节；运行于真实 PostgreSQL 隔离 schema，缺测试库时受控跳过。
- PR #30 审查回归（TEX-36，2026-09-03）：增加关闭/离开后的凭证拒绝、重复分页参数、事件首/中/尾缺失与 hand/global 双序列连续性；用真实 TournamentExecutor → Commit Bundle → PostgreSQL → HTTP 覆盖手间撤回归属及仍在房间的淘汰观战者读取无冠军终局。共享 v3 Schema、前端时间线与旧版本拒绝路径同步验证；完整判定见 [Findings Ledger](./03-engineering/TEX-36-findings-ledger.md)。
- 真实链路 Load/Soak 工具已按 TEX-29 落地（`tests/performance/`，§10；原 `tests/load`+Artillery 规划由本目录取代，见 `tests/performance/README.md`）；正式 normal/burst/soak/headroom 数字需在隔离测试环境运行并回填 Release 证据，PR/Nightly 只覆盖 smoke 与 reconnect 风暴。
- Simulator 失败 seed 的自动缩减未实现（§5 实施状态说明）：当前失败 seed 由人工确认后加入 `tests/simulator/known-seeds.ts`；首次大规模运行尚未执行，回归集为空。
- 覆盖率工具（`@vitest/coverage-v8`）尚未安装；§2.2 覆盖率门槛在首个业务包落地任务中启用并回填。
- §2.2 覆盖率和 §10.1 性能数字是初始门槛；实现后仍需基于真实基准验证其可达性，调整必须留有评审记录且不得掩盖回归。
- 动画/音效/下注手感依赖真实设备人工验收，无法全自动（《区块6-10 v0.2》§9.1）。
- P0 无 BOT：AI 测试全部挂 P1（《总规划》§6）。
- 当前没有部署环境，监控端到端告警、第三方 Sandbox Contract Test 和真实移动网络只能在环境建立后落地。

## 15. TBD 裁决记录（当前无待确认项）

以下裁决由总负责人于 2026-08-21 确认；其中量化细节由工程基线补全：

| # | 已裁决事项 | 规范落点 | 责任人 |
| --- | --- | --- | --- |
| 1 | 实机为中低档 Android + iPhone 15；桌面包含 Edge，并自动覆盖 Chromium/Firefox/WebKit；“当前版本”在 RC 时冻结 | §9.1 | 总负责人 |
| 2 | AI Scenario Set 固定 80 个、每场景 30 次；Schema/Fallback、禁止动作、无逻辑 All-in 与 AKs 哨兵阈值按量化门禁执行 | §8.1 | 工程维护，总负责人确认标签/变更 |
| 3 | 总负责人承担告警、值班、脱敏和权限审计总责；阈值、送达方式与 90/30/180 天保留期已锁定 | §10.2 | 总负责人 |
| 4 | P0 发布容量固定 100 Room/1,000 WS，并验证 130 Room/1,300 WS 的 30% 安全余量 | §10.1 | 工程执行，变更须总负责人批准 |
| 5 | Supabase/DeepSeek 使用隔离 Sandbox；账号、频率、额度、预算、Secret 范围和 90 天轮换规则已锁定 | §2.3 | 总负责人管理凭证与预算，工程维护测试 |

此前已关闭的其他 TBD：测试框架与目录（§2）、E2E 框架（§2/§9）、CI 平台（§11）、Simulator 分层规模（§5）、覆盖率（§2.2）、多客户端测试驱动方式（§2/§6）和负载工具/性能基线（§10.1）。实现验证若推翻任何选择，必须重新打开明确编号的 TBD、记录证据并由总负责人批准，不得直接修改门禁以迁就失败实现。

## 16. 来源与冲突记录

规划文档链：《区块1-5 v0.1》(2026-08-20) → 《区块6-10 v0.2》(2026-08-20) → 《总规划》v1.0 (2026-08-20，声明"已合并区块 1–10 与本轮决策")。本文以《总规划》v1.0 为最高依据；《区块6-10 v0.2》§9 提供《总规划》未重述的分层细节。

| # | 冲突点 | 旧版本 | 新版本 | 裁决 |
| --- | --- | --- | --- | --- |
| 1 | P1 缺陷示例 | 《区块6-10 v0.2》§9.21："AI 经常卡住" | 《总规划》§9.2："计时/下注额错误、Action 冲突、主流程不可用"（P1 口径） | 以《总规划》为准；docx 的 AI 项保留为 P1 阶段缺陷示例（§12.1） |
| 2 | 发布门槛范围 | 《区块6-10 v0.2》§9.22 为含 AI 的 MVP 硬门槛 | 《总规划》§9.2 为 P0 发布门槛（不含 DeepSeek 项） | 分两档：P0 门槛按《总规划》§9.2；AI 项并入 P1 附加门槛（§12.3） |
| 3 | Invariant 断言中的筹码守恒公式 | 《区块6-10 v0.2》§9.8 隐含 §6.15 旧式"玩家筹码 + 未结算 Pot = 比赛总筹码" | 《总规划》§4.1："在场筹码 + 未结算 Pot + `forfeitedChips` = 初始总筹码" | 以《总规划》为准（同 01 §21 冲突 2，本文只记测试侧影响） |

本版为关闭“有范围、无执行口径”的空白而新增以下工程决策；它们不声称来自上游规划：

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| 测试工具 | Vitest + fast-check + Playwright/axe-core + 自研真实链路压测 CLI（`tests/performance`，TEX-29，取代早期 Artillery 规划）+ Node Simulator CLI | 与 TypeScript/pnpm Monorepo 一致，分别覆盖确定性、性质测试、真实浏览器/可访问性、真实链路 WS 负载/Soak 与引擎长跑 |
| CI | GitHub Actions + 受保护合并队列 | 让结果绑定最终合并提交，避免分支通过但合并后失败 |
| 质量量化 | §2.2 覆盖率、§5 Simulation 分层、§10.1 性能基线 | 将“充分测试/性能可接受”变为可复核门禁 |
| 发布追溯 | §12.4 候选版本证据包 | 确保自动化、人工与部署配置均绑定同一候选提交 |

《总规划》v1.0 新增、docx 未覆盖的测试相关决策（本文已吸收）：不限时模式测试项（§3.1）；超时竞争裁决四步语义可重放、可测试（§3.2）；无真人关房 `ABANDONED_NO_HUMAN`（§4.2，对应 §3.2 测试项）；P0 开局 ≥2 真人且房主不能绕过 Ready（§2.1，对应 §3.2 Ready/开局锁定测试）。

规划书是产品意图、非实现事实：本文所有实现类陈述在代码落地前一律视为设计意图（见文首标记）。

TEX-53 增加公开 D/SB/BB 契约回归：协议必填/nullable/范围与 v3 拒绝；2/3/6/10 人、非连续座位、撤回、真实全下淘汰/观战、三手庄位移动与每事件 apply 不变量；INITIAL/RECONNECT/RESYNC/FAST_FORWARD 无历史快照恢复；真实 HTTP/WS 重连、GAP 请求与开手事件对照；生产 Bundle→PostgreSQL→恢复→下一手盲注与 wire 水位+1。覆盖文件、命令与结果见 [TEX-53 验收记录](./03-engineering/TEX-53-acceptance.md)。

## TEX-54：持久化赛果验收

协议单元测试覆盖严格嵌套白名单、并列组/冠军/撤回语义、未知字段和不安全筹码。真实 PostgreSQL 套件从 TournamentExecutor 生成生产 Commit Bundle，经原子仓储写入后从 result GET 读取，覆盖冠军、同手并列、手内主动退出、无冠军、Room 非参赛成员、多 Tournament 隔离、有效淘汰观战身份、缺失/错误/LEFT/CLOSED/撤销凭证、到期读取、11 类损坏、私密字段隔离和全局限流 no-store。

重建 app 时不提供 TournamentManager 且 RoomManager 为空，证明结果不依赖旧内存。读取仓储故障单元测试检查安全500、日志不包含原始异常，其他HTTP端点继续可用。验收证据与现存手间写入/旧live筹码投影限制见 [TEX-54验收记录](./03-engineering/TEX-54-acceptance.md)，不能将未覆盖的旧写入路径宣称为已修复。

TEX-60 弱网回归：server-clock.test.ts 覆盖 50/100/300/500ms RTT、非对称抖动、处理耗时、延迟渲染与时间跳变；time-sync.test.ts 覆盖 v6 严格契约与未知/非法字段；websocket-transport.test.ts 覆盖单探针/失联/重复回显/关闭清理、重连原字节与失效 pending、Event-before-ACK 回收；Gateway 验证入口时间先于慢访问检查及校时无状态副作用；Executor 用 Fake Clock 比较 D-1/D/D+1 两种入队顺序。betting/table.spec.ts 用受控浏览器时钟验证四档 RTT、校时/安全余量/超时提示、迟到 Snapshot、本地墙钟跳变及 Time Bank 延长，不以 sleep 或重试通过冒充验证。真实公网与完整时序门禁仍由 TEX-62 承担。

TEX-60 PR #69 R1 增加 Time Bank 独立截止窗口浏览器回归：安全余量已耗尽且估计服务器 deadline 尚未到达时保留延时入口，验证 pending、权威延期恢复下注及估计 deadline 到期关闭；不把客户端余量当作服务端 Time Bank 截止。

## TEX-48 下一轮筹备回归

`src/rooms/lobby-lifecycle.test.ts` 覆盖显式重新开放、HTTP 并发幂等/键冲突、房主/状态/revision 拒绝、同码恢复、所有保留真人在线/入座/Ready 门禁、新人未入座、离开身份不复活、配置/换座重置、加入与开局两种队列顺序、旧终局/关闭信号拒绝及 Host Grace 59999/60000ms、重连取消与无人在线后的首位连接。`tests/ws/lobby-lifecycle.test.ts` 经真实 HTTP+WS、真实 Tournament 引擎验证比赛/结果阶段原 Token 重连、邀请暂停、显式重开、WS 重新准备、新 ID/初始筹码与旧 Runtime 共存。`tests/integration/terminal-history.test.ts` 验证 PostgreSQL 的 LOBBY 提交、新场身份/场号/筹码/空排名、旧历史授权和撤销；`hand-commit-bundle.test.ts` 验证旧终局 Bundle 延迟提交不覆写 LOBBY/新赛。恢复回归移除 FINISHED 自动 Ready，bounded lifecycle soak 每轮显式重开并准备。

浏览器结果页按钮、导航和文案由 TEX-49 接入；TEX-48 不以旧“直接再来一局”浏览器用例作为新行为的验收证据。

TEX-48 浏览器兼容回归：既有多人旅程和赛果恢复用例通过真实 HTTP 桥接 REOPEN_LOBBY，再使用现有 Lobby UI 重新准备/开局；先断言旧结果页直接开局为 ROOM_LOCKED。不跳过用例、不伪造状态，也不将该桥接视为 TEX-49 新产品入口已交付。

## TEX-49 前端复玩闭环

`lobby-view.test.ts` 覆盖 P0 人数、在线/入座/Ready、活跃比赛门禁和邀请码可见性；`result-view.test.ts` 覆盖 FINISHED 当前房主权限。`tests/e2e/next-round` 用共享 Schema 的 HTTP/WS 投影夹具驱动真实浏览器，验证重开不直接开赛、全员 Ready 重置、新加入/离线/踢人/房主转移、revision 竞态、重复提交锁、刷新、CLOSED 凭证清理提示、新比赛快照导航与旧赛果/历史隔离，含 axe 严重违规检查。补充开局缺失 GameSnapshot 基线回归：仅广播新 RoomSnapshot 时，要求一次主动认证恢复并自动入桌，不依赖 ACTION_OPEN 后的快照。该夹具不代替服务端权威测试。

真实 `multiplayer-journey` 与 `result-recovery` 删除旧按钮拒绝后的 HTTP 桥接，直接经新 UI 重开；第三人用恢复的邀请码加入、入座并准备后新开局，以 PostgreSQL Tournament 数量和 ID 验证没有在重开时创建比赛，并复验旧结果刷新。具体命令、结果和实机边界见 [TEX-49 验收](./03-engineering/TEX-49-acceptance.md)。

TEX-49 / PR #85 审查回归：next-round 的非空历史列表和详情覆盖无实时快照、下一场缺席原玩家与同 ID 改名，断言归档赢家/动作/派奖昵称；普通数组的请求计数须等实际 route 回调写入，不以按钮 pending 作为请求到达证明。逐 finding 的有效性、严重度和跳过依据见 [Findings Ledger](./03-engineering/TEX-49-findings-ledger.md)。

TEX-49 CI 后续：真实 WS 安全用例需在双方牌桌连接建立后，通过 UI 弃牌推进到下一手，并以实际收到脱敏 DEAL 为屏障，再完成锦标赛及数据库对照。不得把首手事件跨重认证必达当作测试前提；保持逐 socket 泄露检查、本人底牌和公开牌可见性检查，至少两手保证在线发牌审计非空。
