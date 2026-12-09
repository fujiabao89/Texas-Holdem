# Schemas

共享通用字段、Snapshot/View 和投影的运行时校验。`projection.ts` 只接收明确列出的最小服务端源字段，并以 allow-list 重建 PlayerView/BotView；不会展开或透传内部状态。

`common.ts` 的 `PROTOCOL_VERSION` 是客户端、服务端和测试夹具共同使用的版本来源；TEX-36 提升到 v3，TEX-53 提升到 v4，TEX-58 再提升到 v5，兼容策略见协议规格 §4.1 / ADR-0002 / ADR-0005。完整 PlayerView/BotView/GameSnapshot 必填 smallBlindSeat/bigBlindSeat 与 showdownDisplayUntil，patch 支持可选与 null 清空；最小源模型与 allow-list 投影同步这些公开字段。

TEX-54：`http.ts` 增加持久化赛果 GET 的严格 UUID 参数、空查询、成功信封与推导类型；`views.ts` 导出既有 `RankingViewSchema` 供 HTTP 与 WS 复用。结果校验冠军、身份、并列组完整性、展示序、撤回无排名与安全筹码，详见 [02](../../../../docs/02-protocol-spec.md) 的 TEX-54 小节。

TEX-58：`common.ts` 的 `HandPhaseSchema` 新增 `"SHOWDOWN_DISPLAY"` 阶段；`views.ts` 增加 `showdownDisplayUntil`（可为 null）并添加跨字段严格校验（`validateShowdownAndClockInvariants`），确保展示阶段与行动权/倒计时严格互斥。wire 主版本提升至 v5。

TEX-60：common.ts 提供 MonotonicMillisecondsSchema（非负有限安全范围内小数），区分客户端采样时间与服务端 epoch 整数时间。TEX-60 将 PROTOCOL_VERSION 提升至 6；旧版本认证/消息明确拒绝。

TEX-48：RoomSnapshotSchema 要求所有非 LOBBY 快照的 inviteCode=null；内部保留原码不影响公开投影。状态相关约束与拒绝路径由服务端 `lobby-lifecycle.test.ts` 结合共享 Schema 验证。

TEX-69：`PlayerView` / `GameSnapshot` / `PlayerViewPatch` 新增可选字段 `handNumber`（1 基锦标赛手数）与接收者隔离的 `viewer.currentHandTier`（1–10 级成牌档位）；Schema 校验禁止淘汰观战者或底牌不足两张的视图携带非空 `currentHandTier`，部分 Patch 清空底牌时同步归零。因旧客户端视图 Schema 为 `strictObject`，`PROTOCOL_VERSION` 同步提升至 `7`，使旧 v6 客户端进入 `UNSUPPORTED_PROTOCOL_VERSION` 升级流程。
