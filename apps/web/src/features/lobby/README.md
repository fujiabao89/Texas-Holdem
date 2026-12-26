# Lobby feature

TEX-24 的 Home/Create/Join/Lobby 客户端流程：创建或加入的 HTTP 响应、以及 Lobby
WebSocket 的 `RECONNECT_RESULT` / `ROOM_SNAPSHOT` 都先经共享 Schema，再写入
`ProjectionStore`。此目录不复制 Room DTO，也不根据 `COMMAND_RESULT` 乐观修改成员、
Ready、座位、权限或锁定状态。

连接 hook 同时监听浏览器 `online` 与恢复可见，以已有 `WebSocketTransport` 的单连接重试流程提前一次尝试；不创建第二套 WebSocket 或投影缓存。

TEX-38 为权威入座/离座/Ready 更新提供 180ms 轻量淡入和 140ms 控件按压反馈；准备好的座位保留静态绿色状态。系统或设备偏好减少动态效果时取消位移，状态内容保持一致。时长复用 `animations/timings.ts`，不会为动画延迟 RoomSnapshot 或锁定操作。

TEX-44 将创建表单按身份、牌桌设置、行动节奏分组，加入页保留邀请码预填并显示大写 6 位输入；时间下拉展示中文单位，值保持原协议。大厅采用座位主区和邀请/配置侧栏，小屏纵向排列。请求 payload、幂等重试、Ready、选座、房主开局与快照消费未变。

TEX-49：`lobby-view.ts` 从权威快照派生邀请可见性与逐成员开局阻塞（P0 至少两名真人、所有成员在线/入座/Ready、无活跃比赛）；未入座成员单列，离线者提示可等待重连或由房主移出。`use-room-mutation.ts` 复用既有 updateRoom/startTournament，提供同步重复提交锁、相同 payload 的幂等重试、过期 revision 后重新认证及卸载取消。Ready 回执只展示错误，状态始终等 RoomSnapshot；新比赛 ID 匹配 GameSnapshot 后全员自动进入牌桌。房主配置编辑器随权威配置更新，邀请码仅 LOBBY 可显示/复制。定向测试：`pnpm exec vitest run --project unit apps/web/src/features/lobby`、`pnpm exec playwright test -c tests/e2e/playwright.config.ts next-round`。

TEX-49 CI 修复：收到 IN_GAME 新 activeTournamentId、但 GameSnapshot 尚无基线或仍是旧场时，按新场号仅执行一次既有 Transport 重新认证；获取权威初始快照后再导航，避免等到 ACTION_OPEN 才从大厅进入。直接广播已有匹配快照时不额外认证。

TEX-72 在宽度 ≥ 1024 CSS px 时启用 [River & Raise 桌面样式](./lobby-desktop.css)。较窄视口沿用原有表单和 TEX-68 桌盘。两种布局共用同一组输入和命令处理函数，依照 [前端规格 §6](../../../../../docs/05-frontend-spec.md#6-页面规格) 消费权威快照。

- `room-flows.tsx` 保留创建页的昵称、人数、初始筹码、大小盲注、行动时间和延时储备。加入页按邀请码、昵称的顺序输入，邀请链接仅预填邀请码。两页插画为装饰，昵称旁展示品牌图标，入座后才按服务端座位号显示对应头像。
- `lobby-table.tsx` 在桌面端以品牌水印为桌心，座位卡显示昵称、房主、本人和准备状态。右侧票券集中展示邀请码、复制操作、比赛结构、入座、离座、准备与开赛按钮。票券下方的「开赛条件」和桌下的「房间成员」链接可直接定位到逐项说明与成员管理。
- `lobby-sidebar.tsx` 复用房主规则编辑、逐人开赛条件、未入座分组和移出操作。验证可从仓库根目录执行 `pnpm exec playwright test -c tests/e2e/playwright.config.ts create-room next-round`。

TEX-68 的基础布局（TEX-72 桌面端的差异见上文）：
- `lobby-seat-layout.ts`：纯函数计算 2–10 席在桌面横向椭圆与手机纵向椭圆上的桌沿锚点，并导出 `lobbyLayoutMetrics` 作为 CSS 自定义属性与单元测试的单一几何真源。
- `lobby-table.tsx`：深绿椭圆绒面牌桌、空座整块可点击虚线座垫（为 P1 空位加 AI 预留入口，P0 不显示 AI 控件）、已入座实体身份卡（区分本人/他人、头像首字、在线状态点、房主标记、初始筹码、已准备柔和绿光与卡片内侧边缘相对锚定的鎏金 `✓ READY` / 移动端紧凑 `✓` 筹码）、桌心筹备铭牌（`<= 760px` 使用纵向桌盘，铭牌移至桌顶卡片，桌心保留盲注水印）与桌下操作坞。紧凑视口的准备和开赛按钮至少为 `44×44 CSS px`。
- `lobby-sidebar.tsx`：可视化「开赛条件」勾选清单（由 `lobbyStartChecklist` 派生，与 `lobbyStartBlockers` 保持同源）、默认只读的「比赛结构」2×2 摘要卡（房主点「编辑规则」展开表单，保存成功后收起，保存失败且权威配置未变时保留草稿）、以及「房间成员 / 等待入座的成员」区（房主移出按钮收纳于对应成员行内，保留原有可访问名称与语义）。
- 基础样式位于 `src/app/river-and-raise.css`。定向单元验证可执行 `pnpm exec vitest run --project unit apps/web/src/features/lobby`。
