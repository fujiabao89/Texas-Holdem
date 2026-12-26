# Table layout E2E

single-viewport.spec.ts 验证手机/平板/桌面牌桌布局、行动区域与全下确认的可访问性。使用权威投影 mock，不计算扑克规则；TEX-60 通过共享 fixtures/time-sync.ts 显式回复 wire v6 校时。

运行：pnpm exec playwright test -c tests/e2e/playwright.config.ts table-layout --workers=1。校时/弱网行为由 betting 套件覆盖。

TEX-48：比赛快照夹具的 inviteCode 改为 null，以符合共享 RoomSnapshotSchema；测试行为和页面实现不变。

TEX-69：`tex-69-visual-upgrade.spec.ts` 验证悬浮顶栏实时赛况胶囊与连接告警切换、双层本人铭牌、左下角 50 万/1,000 万筹码自动 Color-Up 防膨胀与下注扣减飘字、桌面右侧 10 级手牌排序条外贴把手几何与服务端实时档位联动，以及 375px 手机竖屏 2/6/10 人桌零重叠与右侧排序抽屉。

TEX-72 的 single-viewport 覆盖带头像的桌面铭牌、视口边界与座位避让，并继续检查 1920×1080 等尺寸的金额控件在操作区内。头像和插画不参与判定下注状态。
