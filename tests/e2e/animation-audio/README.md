# 动画与音效回归（TEX-38）

`experience.spec.ts` 使用真实 Chromium、现有可观测性门禁和合法 WS 投影 fixture，覆盖：

- 设置页纯键盘静音、音量与减少动态效果，以及刷新/牌桌入口的偏好一致性。
- 注入浏览器 autoplay、播放和加载失败后，事件 sequence 与键盘下注继续可用。
- Flop/Turn/River 终帧、连续两位玩家摊牌的动画节点重建，以及只展示服务端最佳五张。
- TEX-46 小牌：1366×768 桌面、360×800 竖屏、844×390 横屏，检查公共牌、本人手牌、摊牌候选/最佳五张、静态结算与对手亮牌的牌值/花色文字边界不相交且不溢出牌框；覆盖 A/J/Q/K/10 与红黑花色，保留阶段截图。最佳五张截图使用 Playwright 的 `animations: "disabled"` 完成 CSS 动画，仅用于观察最终牌面排版，不代替既有动画时序回归。
- 系统减少动态效果下，公开牌型、最佳五张、主池/边池及平分金额保持可读。
- 模拟 `visibilitychange` 后取消旧动画/声音，返回时请求权威 Snapshot，新事件正常恢复。
- 360/390/1366 像素十人桌横向边界、座位矩形两两不相交、下注点击和完整页面截图。
- Chromium CDP 6x CPU 限速下，十人桌公共牌动画期间仍能提交正确 sequence 的下注；记录 90 个真实 rAF 帧间隔、是否自动降级和自动化点击至命令观察耗时。
- 设置页与减少动态效果公开结果的 axe critical/serious 门禁；非完整 WCAG 认证。

## 运行

```powershell
$env:TEX_E2E_PORT = '3138'
pnpm exec playwright test -c tests/e2e/playwright.config.ts tests/e2e/animation-audio/experience.spec.ts --workers=1
```

无重试。需要 Node/pnpm 与已安装的 Playwright Chromium；不依赖 game-server 或 PostgreSQL。设置页用例预置非默认的本地音效偏好，并等待 SSR 默认值切换为客户端持久值，以此确认水合完成后再发送键盘事件；不使用固定等待或重试。时序回归使用 Playwright Clock，CPU 采样使用真实 rAF。成功截图保存在 `output/playwright/TEX-38-*.png`，并作为附件进入现有 `.artifacts`；CPU 报告作为 JSON 附件和 `[TEX-38-CPU-6X]` 运行输出保留。失败 trace/视频和浏览器错误由共享配置/fixture 处理。

CPU 采样只报告当前机器和浏览器条件下的帧间隔，不将 CDP 6x 等同于指定 Android/iPhone，也不要求高性能主机必然触发慢帧降级。持续慢帧的确定性阈值由 `FrameHealth` 单元测试覆盖；本浏览器用例在真实受限 CPU 下验证事件终帧与操作可达性。点击至命令耗时包含自动化开销，不作为原生输入延迟的精确测量。

`table-fixture.ts` 只经真实 WS 客户端入口发送 Schema 校验消息；不导入或修改浏览器投影 store。音频使用可控的浏览器 Audio 替身定位失败降级与取消行为，不证明实际编码支持、听感、真实浏览器自动播放策略或设备性能。模拟 visibility 和 viewport 也不替代手机系统后台、真实移动网络及实机动画验收；这些仍按 [测试权威规格](../../../docs/06-testing-strategy.md) §9 验证。

TEX-44 新增全站动态偏好容器后，CPU 回归的降级断言精确定位 `main[data-reduced-motion]`，继续测量牌桌自己的自动性能降级，而不是外层设备偏好。

CPU 用例先用 MutationObserver 记录飞牌或自动降级，避免跨进程轮询漏掉瞬态。90 个真实帧采样与 trace/video 共享的整条用例时限为 60 秒；没有放宽下注序列或终帧断言。验证记录见 [TEX-44](../../../docs/03-engineering/TEX-44-acceptance.md)。

TEX-53 的 wire v4 夹具补齐 smallBlindSeat/bigBlindSeat，沿用既有动画与音效断言。

TEX-60：table-fixture.ts 显式回复共享 v6 TIME_SYNC，保持校时路径可用；动画仍不决定行动截止或阻塞整桌。

TEX-35 审查回归在 1366/390px 使用连续合法投影接收两手不同的分配；夹具 `resync()` 发送 RESYNC_REQUIRED，经应用现有 REQUEST_SNAPSHOT 路径返回后一手 Snapshot，避免同序列正常阶段更新被误当作恢复。DOM 须依次显示 111、222，后一手摘要独立停留后才开放第三手操作。使用真实 React 与 Playwright Clock，不修改产品 store；`--grep 'TEX-35'` 可定向执行，结果与其他受控 UI 测试一样不替代真实服务端/数据库或实机门禁。

F-07 补齐第三手提前到达的顺序：第三手在第一手仍阅读、第二手尚未绘制时到达，也必须先显示第二手 222 摘要并独立停留。与第三手在第二手呈现后才到达的旧顺序一起构成两视口 × 两顺序的四项 DOM 回归。

TEX-62 新增 256 个同序列 Snapshot 突发后的时钟/下注回归：经过真实 React、共享 Schema 和 WS 入口，后续 Event 的跟注必须使用最新 sequence，所有 pageerror 继续阻断。fixture 按 API WS 路径匹配，也支持 production build 中配置的独立服务端 Origin；只用于受控投影回归，不替代真实压力用例。

TEX-48：比赛快照夹具的 inviteCode 改为 null，以符合共享 RoomSnapshotSchema；测试行为和页面实现不变。

TEX-72 对扇形牌按单牌坐标检查可见角标和印刷字形，保留截图中的实际转角。PC 的 A、J、Q、K 另检查 SVG 图形已加载与两角完整，窄屏继续检查原中央字形。
