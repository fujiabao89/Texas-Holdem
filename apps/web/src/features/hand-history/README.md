# Hand history feature

当前玩家视角的牌局历史（TEX-27，docs/05 §13）：从牌桌和赛果页的“牌局记录”入口打开的原生对话框（宽度达到 1024px 时居中，窄屏沿用右侧抽屉或全屏面板），只读、打开/关闭不改变牌局状态或动画队列。

- `hand-history-drawer.tsx` — 列表/详情 Drawer：`GET /api/v1/tournaments/{tournamentId}/hands` 的 cursor 分页（每页 20，滚动到底加载下一页），顶部只读渲染 `ProjectionStore.currentHandEvents` 暂存的"本手进行中"事件；加载失败保留牌桌并提供局部重试，不使用全局 Error Boundary。
- `hand-history-model.ts` — 列表与详情的纯 reducer（加载/分页/失败状态），详情响应带 handId 防陈旧保护。
- `hand-timeline.ts` — 把服务端投影事件分组为 Pre-Flop/Flop/Turn/River/Showdown/Result 时间线的纯函数；过滤 Burn 牌与纯阶段标记，DEAL_HOLE 条目永不携带牌面值。

TEX-36 读取对接：跳过 `handId: null` 的手间前导事件，保留本手正常的撤回 Result 条目；wire v3 的无冠军终局显示“比赛结束，无冠军”。`hand-timeline.test.ts` 覆盖 wire/暂存两种来源、手间归属与 null 冠军，语义见协议 §4.2 / §8.3。

数据只来自服务端按 `playerToken` 投影的列表/详情端点与已应用的 `GAME_EVENT`；原始事件、sequence、内部 ID、Burn 牌面与他人未公开底牌不进入 UI。本目录不推导规则、不缓存跨会话历史、不提供 Replay 或外部观战。

合并 TEX-26 后，时间线测试夹具复用共享 `PROTOCOL_VERSION`，公开摊牌与分池牌型包含服务端 `bestFiveCards`；候选牌与最佳五张保持一致，不在历史模块新增选牌或牌型计算。

TEX-44 将面板统一为暖白品牌抽屉，采用原生 dialog 约束焦点与背景交互；Esc、关闭按钮或遮罩关闭，页面既有逻辑恢复入口焦点。面板入场 240ms，系统或设备减少动态效果时取消位移；分页、权限投影与牌局队列保持独立。

TEX-49：赛果页也可按其 URL tournamentId 打开此 Drawer，查看上一场历史。实时“本手进行中”仅在请求场号与当前 GameSnapshot.tournamentId 相同才显示，避免下一场事件混入旧历史；同一实例仍只消费原有权限投影端点。

PR #85 审查修复：Drawer 可接收只读 `playerNames` 归档昵称映射；该映射优先于请求 tournamentId 对应的实时玩家昵称。其他场次的实时投影不得作为回退，避免刷新赛果后显示 ID 或下一场昵称覆盖旧历史。牌桌调用不传此参数时沿用同场实时昵称。

TEX-72 的 [history-desktop.css](./history-desktop.css) 提供 632px 宽的桌面面板。归档列表按服务端授权字段显示手号、公共牌、盲注、底池、赢家、结束时间和原因。详情保留分街时间线，并标出本人动作。进入详情后保留列表滚动位置，不从底池和动作反推个人净变化。焦点与同场昵称隔离验证见 `tests/e2e/create-room/brand-experience.spec.ts` 和 `tests/e2e/next-round/next-round.spec.ts`。历史事件中的零基座位号仅在渲染时加一，与大厅和庄家座位编号一致。
