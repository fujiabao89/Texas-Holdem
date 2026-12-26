# Web application

TEX-35：展示旧手公开结算时隐藏下一手操作、行动高亮/提示与倒计时；完整分池摘要至少显示 1,000ms，再切换 presentation handId。普通阶段 Snapshot 保留已接收的语义展示；恢复和降级只跳过装饰帧，权威状态、sequence 与 deadline 持续正常更新。

玩家 Web 客户端（Next.js 16 + React 19 + Tailwind CSS 4）。采用单一 `src/app` 路由入口；页面组合功能模块，扑克规则以服务端投影和共享协议为准，客户端绝不裁决牌局。

TEX-24 已实现 Home、创建/加入表单、邀请码预填/复制和 Lobby 的选座、Ready、房主配置/踢人/开局反馈。TEX-21 在同一 Transport 上实现 WebSocket 认证、Room/Game 权威快照、断线重连、Token 恢复和有序投影消费；页面不根据命令回执模拟状态。TEX-25 已实现白色页面中的深青绿色椭圆响应式牌桌、服务端 `LegalActions` 驱动的下注/加注/All-in/Time Bank、命令 pending 与重连反馈。TEX-26 在同一投影/Transport 生命周期上增加 AnimationQueue、可访问的本地 Kenney CC0 音效开关和重连/接管体验：牌桌外左上角白色留白区的共享 Deck 不占用 Board 或玩家手牌空间，第一、二轮手牌从其实际 DOM 位置逐张飞向全部座位，两轮结束后本人的服务端投影双牌才依次翻开；公共牌在目标框内逐张入框、翻面，Showdown 仅按服务端 `bestFiveCards` 组合公开候选牌；本地音效预加载，同一页面以共享单通道抢占、后台牌桌停声，Snapshot/重连/Hard Forward 同步清除延迟 cue，过牌、跟注、下注、加注、All-in 与弃牌使用不同声音。动画只消费已连续应用的 Event，Snapshot/重连是清队列的展示屏障，操作、计时和命令仍只读 canonical projection。

TEX-27 已实现服务端权威赛果页与房主"再来一局"、设置/规则页、当前玩家视角的 Hand History Drawer 与淘汰观战横幅。

TEX-38 优化对应座位的动作与筹码方向、每 Pot 获奖金额、公开牌型及静态本手结果。音效开关、音量和减少动态偏好由设置与牌桌共享持久化；后台、快照、快进与卸载统一清理展示/声音，减少动态效果仍保留声音和结算信息。队列对连续跨手与重复事件保持独立进度，慢帧自动使用静态降级。验收与可复现命令见 [TEX-38 验收记录](../../docs/03-engineering/TEX-38-acceptance.md)，行为契约见 [前端规格](../../docs/05-frontend-spec.md) §9.7/§10.3。

## 命令

依赖基线：Next.js 最低版本为 16.3.6。安装使用仓库锁文件；本次依赖补丁的范围与验证见 [依赖补丁验收记录](../../docs/03-engineering/dependency-patch-validation.md)。

```bash
pnpm --filter @texas-holdem/web dev        # 本地开发
pnpm --filter @texas-holdem/web build      # 生产构建
pnpm --filter @texas-holdem/web lint       # ESLint
pnpm --filter @texas-holdem/web typecheck  # tsc --noEmit
```

也可经根目录 `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` 由 Turbo 统一编排。

## 结构

- `src/app/` — App Router 路由壳与全局 Provider；没有 `pages` router。
- `src/protocol/` — 严格 Schema 边界的 HTTP/WS 客户端、当前 Tab Token 存储。
- `src/state/` — Server 投影镜像、重同步状态与纯 UI Jotai atoms。
- `src/messages/` — 唯一的 P0 中文用户文案与类型安全 key。
- `src/features/lobby/` — 创建、加入与 Lobby 的客户端流程；不维护平行 Room DTO。
- `src/features/poker-table/`、`src/features/betting/` — 只展示投影的牌桌/Seat/Board/Pot 与基于 `LegalActions` 的交互；不裁决牌局或推演筹码。
- `src/features/result/`、`src/features/settings/`、`src/features/hand-history/` — 服务端权威赛果与"再来一局"、音效/规则设置、当前玩家视角的牌局历史 Drawer；不计算赛果、不缓存跨会话历史、不泄露未公开底牌。

## 环境变量

TEX-62 真实时序回归在生产构建上运行，牌桌只增加 handId/发牌实例的只读 DOM 观测属性；协议、操作准入和动画时序保持既有实现。PR/RC 入口、失败证据与当前阻断见 [时序门禁说明](../../tests/e2e/real/timeline/README.md) 和 [任务记录](../../docs/00-project/TEX-62-regression-gate.md)。

见 [.env.example](./.env.example)。仅 `NEXT_PUBLIC_*` 前缀变量暴露到浏览器，只放非敏感公开配置；敏感值只由部署平台注入。HTTP API 和 WebSocket base URL 可以使用该公开配置；`playerToken` 绝不能写入 URL、环境变量或日志。

TEX-44 接入 River & Raise 产品首页，并统一暖白、深绿、陶橙视觉、表单分组、按钮和路由反馈。`SiteChrome` 位于既有 Provider 内但在页面外，入场动画不重置根 Provider；连接仍由既有房间 hook 按路由管理。系统/设备减少动态效果覆盖新展示层。运行与验收见 [TEX-44 记录](../../docs/03-engineering/TEX-44-acceptance.md)。

TEX-45 优化游戏内牌桌、牌面、牌背、座位和下注面板；静态样式集中于 `src/features/poker-table/poker-table.css`。动画和声音沿用 TEX-38；本地验收与未发布边界见 [TEX-45](../../docs/03-engineering/TEX-45-acceptance.md)。

TEX-53 随共享 wire v4 补齐 Snapshot 夹具并验证投影存储在重连、重同步、Fast Forward 和跨手事件中保留权威 D/SB/BB；本任务未增加牌桌座位标识 UI。

座位按相对本人 `seatIndex` 的顺时针顺序填入人数模板，本人始终位于下方中央。TEX-46 整体布局以 2/6/10 人模板取代 TEX-47 的统一十槽位偏移公式；完整名单不变时，行动者、筹码、连接、弃牌、全下、淘汰与重渲染均不重排座位。名单实际变化时允许重新分配，权威规则见 [前端规格 §7.2](../../docs/05-frontend-spec.md)。D/SB/BB 徽标只消费 Snapshot 的 `dealerSeat/smallBlindSeat/bigBlindSeat`（TEX-53），Heads-Up 的 D=SB 并排显示。验收见 [座位稳定性套件](../../tests/e2e/seats/README.md)。

TEX-55 通过 `HttpTransport.getTournamentResult` 接入 TEX-54 权威持久化赛果端点，使赛果页（`/room/[roomId]/result/[tournamentId]`）支持页面刷新（Reload）与复制 URL 直接访问；内存快照优先展示，按 `tournamentId` 隔离多轮结果，处理请求竞态并在 HTTP 401 `AUTH_FAILED` 时安全展示权限错误并隔离房间凭证。

PR 审查回归同时把牌桌座位筹码文字调整为满足深色桌面上的 WCAG AA 对比度，真实 WebKit axe 检查不得再以临界色值失败。

TEX-46 把牌桌页收敛为单一视口：站点页头之外的剩余高度交给页面，牌桌在剩余空间内自适应，并固定预留操作区域。操作区只在服务端投影表明轮到本人且存在 `LegalActions` 时出现，隐藏与显示都不改变牌桌几何。对手信息卡和手牌缩小约三分之一，自己的手牌保留更大尺寸，Seat 跨坐桌沿；当前下注为桌内独立筹码标记，不参与 Seat 高度。短横屏手机采用左侧牌桌、右侧完整操作列，竖屏仍可完成对局并提示横屏建议。本手结果层为覆盖层。标题、权威盲注和历史/音效/连接状态位于共用顶栏。回归见 [tests/e2e/table-layout](../../tests/e2e/table-layout/single-viewport.spec.ts) 与 [前端规格](../../docs/05-frontend-spec.md) §7.5/§8.1。

TEX-60：传输层每连接 5 秒应用层校时，10 秒无回复重连；ProjectionStore 持有单调接收锚点与 RTT 安全余量。牌桌显示可提交剩余时间及校时/高延迟/时间不足提示，重连不续发行动时间。规格见 [05 §11.1](../../docs/05-frontend-spec.md)，验收见 [TEX-60](../../docs/03-engineering/TEX-60-acceptance.md)。

TEX-49 完成赛果→重新开放筹备大厅→全员在线/入座/重新准备→独立开赛。结果页不再调用 startTournament；开局由 Lobby 负责，新比赛快照匹配后进入牌桌。邀请码按 LOBBY/IN_GAME/FINISHED/CLOSED 展示可邀请、暂时停用或永久失效；旧赛果与同场历史仍可访问。见 [前端规格 §6.4/§6.6](../../docs/05-frontend-spec.md) 与 [验收记录](../../docs/03-engineering/TEX-49-acceptance.md)。

TEX-68 将房间大厅升级为 River & Raise 视觉语言的可交互实体桌盘与双端零重叠布局（零后端/协议改动，仅消费既有 `RoomSnapshot`）：桌面端为左桌右控双栏（深绿椭圆绒面牌桌、环绕桌沿的 2–10 席空座垫/身份卡、卡片内侧边缘相对锚定的鎏金 `✓ READY` 筹码、桌心筹备铭牌、桌下操作坞，以及右侧开赛条件勾选清单、默认只读可折叠的比赛结构与行内移出的成员区）；紧凑视口（`<= 760px`，含 375px 手机竖屏）切换为纵向椭圆，邀请码卡抽离至桌顶，桌心仅留盲注水印，左右座位向外偏置（`translate(-70% / -30%)`）并配紧凑圆形 `✓` 筹码，保证 2/6/10 满座全员准备零重叠、零裁切。见 [Lobby 说明](./src/features/lobby/README.md) 与 [前端规格 §6.4](../../docs/05-frontend-spec.md)。

TEX-69 在单视口（TEX-46）不回归前提下升级牌桌视觉与交互：纯 CSS 微光聚光灯与棉纸纹理舞台背景、悬浮渐隐细线顶栏（居中实时赛况胶囊、右侧紧凑工具胶囊、低调绿点与琥珀断线告警胶囊）、左下角多档自动 Color-Up 的 3D 比赛实体筹码堆（硬上限 5 叠 × 7 枚、实时扣减与 `-金额` 飘字、遵守 `LegalActions` 的点击快捷加注）、右侧深绿鎏金 10 级手牌大小竖向排序条（外贴 `right-full` 把手、5 张示例牌浮层、手机 375px 右侧滑出 `<dialog>` 抽屉，仅消费服务端投影 `viewer.currentHandTier`），以及仅本人座位的双层象牙金铭牌与内嵌倒计时进度条。见 [牌桌说明](./src/features/poker-table/README.md) 与 [前端规格 §7.1](../../docs/05-frontend-spec.md)。

TEX-72 在 1024px 及以上提供 River & Raise 插画版。首页可直达创建与加入，也可从顶栏打开选择框、设备偏好、`/guide` 分街演示和 `/ranks` 牌型参考。大厅、牌桌、赛果与历史沿用原路由和连接。可用两个独立浏览器上下文体验同一局。详见[前端规格 §6](../../docs/05-frontend-spec.md)与[验收记录](../../docs/03-engineering/TEX-72-acceptance.md)。
