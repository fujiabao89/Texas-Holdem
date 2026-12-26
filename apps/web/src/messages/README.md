# P0 messages

`zh-CN.ts` 是 P0 用户可见中文文案的单一入口。组件通过类型安全 key 读取文案；错误展示只按稳定 `ErrorCode` 映射，绝不按服务端 `message` 分支。

Hand History 的 `history.entries.tournamentEndNoChampion` 用于服务端明确投影无冠军的终局，客户端不从排名推断或补造冠军。

TEX-38 的 `table.feedback` 统一 Seat 动作、分池结果与服务端牌型的中文显示；`settings` 补充音量、减少动态效果和素材署名。牌型仅映射服务器 category，不运行本地牌型计算。

TEX-44 的 `brand` 命名空间集中首页、品牌导航、开局选择、表单引导与时间单位文案。页面展示不使用协议调试字段作为品牌文案。

TEX-45 补充牌桌游戏类型、盲注摘要、本人标记和行动提示文案；仍统一使用 `zh-CN.ts`。

TEX-46 的 `table.landscapeHint` 提供手机竖屏下非阻断的横屏对局建议，不代表强制锁定方向。

TEX-54 只补共享新增赛果错误码的中文映射，确保按 ErrorCode 展示兼容；赛果页面的 HTTP 恢复逻辑仍属后续任务。

TEX-60：table.clockCalibrating/networkSlow/timeInsufficient 明确校时、高延迟与安全窗口耗尽；remainingTime 表示“可提交剩余时间”。ACTION_TIMEOUT 只说明操作到达服务端时超时，不宣称已自动弃牌，等待权威状态。

TEX-49 增加重新开放筹备大厅、成员在线/未入座/未准备阻塞、邀请暂停/永久失效文案；ROOM_LOCKED 指向当前大厅未开放，避免 FINISHED 被错误描述为已开始。文案只解释状态，不替代服务端开局裁决。

TEX-72 新增 `club` 的品牌、玩法分街与牌型页文案。房间、历史、偏好和赛果继续使用各自的命名空间。教学示例与服务端牌型名称分开管理。
