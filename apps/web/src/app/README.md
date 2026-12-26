# App entry and routing

唯一的前端路由、Provider 与应用启动入口。不得再引入并行的 `pages` 路由体系。

TEX-38 的 `globals.css` 补充 Seat 动作/筹码/烧牌/派奖与轻量控件反馈，公共牌轨迹从实测 Deck 起点出发。时长由 `animations/timings.ts` 注入 CSS 变量，动态偏好关闭位移/翻转但保留静态结果；Showdown 不动画 filter。路由和网络入口未改变。

TEX-23 提供 `/`、`/create`、`/join`、`/settings`、`/room/[roomId]`、`/room/[roomId]/table` 和 `/room/[roomId]/result/[tournamentId]` 的路由壳。TEX-24 实现创建/加入/Lobby；TEX-25 实现 `/room/[roomId]/table`，该路由仅组合 `features/poker-table/`，不接入第二套 WebSocket 或投影缓存。TEX-27 实现 `/settings`（组合 `features/settings/`）与 `/room/[roomId]/result/[tournamentId]`（组合 `features/result/`），两页均只读取 `RoomClient` 投影与既有 HTTP 端点，不引入新的连接或状态源。

TEX-26 的 transform/opacity 手牌、公共牌、翻牌和摊牌组合关键帧：牌堆位于牌桌外左上角白色留白区，每张手牌都由独立 Event 展示实例从其实测中心沿浅弧线飞向座位，最后一张在落地边界原子交接给 Seat，避免飞行牌背覆盖翻面；两轮全部完成后本人两张牌再依次纵轴翻开。公共牌按“飞入 → 停顿 → 翻面”逐张可读地播放，Showdown 保留候选牌淡出与 Best Five 组合停留。Reduced Motion 下这些关键帧不运行，队列立即提交终态。

TEX-44：`page.tsx` 为已确认的产品首页；`layout.tsx` 在原 Provider 内组合 `SiteChrome`。`river-and-raise.css` 定义共享品牌 token、表单/大厅/牌桌/赛果/抽屉展示与 reduced-motion 规则；`landing.css` 仅作用于 `.landing-page`，无外部字体或图片请求。现有路由和邀请码 query 保持兼容；页面入场不重置根 Provider。

TEX-45：`globals.css` 仅新增对 `features/poker-table/poker-table.css` 的导入。新样式全部限制于牌桌根节点，不改变既有全局动效、声音或路由行为。

TEX-46 整体布局将 `globals.css` 中旧的移动端座位坐标迁入 `features/poker-table/poker-table.css`，由牌桌作用域统一管理人数模板和横竖屏布局；全局动画关键帧不变。

TEX-46：`features/poker-table/poker-table.css` 的**牌桌路由专属**站点层规则使用 `:has()` 将站点容器改为占满一个 `100dvh` 的 flex 列，让 `#page-content` 填充页头之外的剩余高度，并使顶栏铺满视口、品牌标识靠左。牌桌标题与操作控件分别进入 `SiteChrome` 的顶栏插槽，内容区不再有独立白色页头；窄屏插槽在顶栏内换行。其他路由的滚动布局与 `SiteChrome` 结构不变；牌桌路由也不再有页脚。

TEX-49 复用原赛果与 Lobby 路由：重开成功进入 `/room/[roomId]`；Lobby 在新 Tournament 的 RoomSnapshot/GameSnapshot ID 匹配后自动进入 `/room/[roomId]/table`。旧赛果 URL 与其历史入口继续独立可访问。

TEX-68 的大厅响应式布局由 `river-and-raise.css` 管理。紧凑桌盘与操作坞尺寸见 [Lobby 说明](../features/lobby/README.md)。

TEX-72 在 `globals.css` 中先导入原基础样式，再导入 `club-desktop.css` 与功能目录中的桌面样式。首页保留 #how 引导与开始一局弹窗，桌面另有创建和加入直达入口。`guide/page.tsx` 使用固定示例演示翻牌前至摊牌，`ranks/page.tsx` 复用牌桌的 HAND_LADDER_TIERS。两者不创建对局状态。新入口见[前端规格 §4.2、§6](../../../../docs/05-frontend-spec.md)。
