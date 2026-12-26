# End-to-end tests

从玩家操作到服务端结果的完整流程测试（Playwright + axe-core）。

## 入口与配置

```bash
pnpm test:e2e                       # 根目录统一入口（启动 apps/web dev server）
pnpm test:e2e -- --grep "创建房间"   # 按标题过滤（业务用例落地后）
```

- 配置：[playwright.config.ts](./playwright.config.ts)；**禁用重试（含 CI）**——docs/06 §2.1 规定重试只可用于诊断，不得把"重试后通过"记为门禁通过（`tests/meta` 有防回归断言）。
- 端口默认 `3100`，可用 `TEX_E2E_PORT` / `TEX_E2E_BASE_URL` 覆盖；本地已运行的服务会被复用。
- 业务场景（创建房间、下注、重连等）按目录组织：[all-in/](./all-in)、[betting/](./betting)、[cards/](./cards/README.md)、[create-room/](./create-room)、[full-hand/](./full-hand)、[join-table/](./join-table)、[reconnect/](./reconnect)、[seats/](./seats/README.md)、[side-pot/](./side-pot)、[table-layout/](./table-layout)。TEX-25 的 [betting/table.spec.ts](./betting/table.spec.ts) 通过 Playwright WebSocket mock 注入合法投影，覆盖键盘跟注、All-in 两步、房间关闭、被移出与 Session Replaced；TEX-26 的 [reconnect/tex-26.spec.ts](./reconnect/tex-26.spec.ts) 仅覆盖新增的接管对话框可访问性。TEX-46 的 [table-layout/single-viewport.spec.ts](./table-layout/single-viewport.spec.ts) 覆盖单视口、按需行动区与稀疏座位矩阵；TEX-47 的 [seats/stable-seats.spec.ts](./seats/stable-seats.spec.ts) 覆盖座位相对 `seatIndex` 的固定映射、Heads-up/6/10 人、跨手 D/SB/BB 迁移与移动视口无重叠。TEX-57 的 [cards/card-face.spec.ts](./cards/card-face.spec.ts) 检查四个视口的牌面安全区、简化座位小牌与花色隔离。这些用例均不依赖真实 game-server 或 sleep。

TEX-38 新增 [animation-audio/](./animation-audio/README.md) 的动画/音频/偏好与后台浏览器回归，使用协议投影夹具，独立于真实服务端套件。运行：`pnpm exec playwright test -c tests/e2e/playwright.config.ts animation-audio --workers=1`；并行开发时通过 `TEX_E2E_PORT=3138` 隔离端口。

## 真实链路套件（TEX-28：`real/`）

TEX-62 时序与弱网扩展已接入独立 [timeline 套件](./real/timeline/README.md)，入口为 `pnpm test:e2e:timeline`（PR）与 `pnpm test:e2e:timeline:rc`（RC）；结果与阻断见 [实施卡](../../docs/00-project/TEX-62-regression-gate.md)。以下通用 trace 策略不适用于 timeline，该套件关闭原始 trace/自动页面快照并遮盖截图/录像牌面；真实 Snapshot/时钟、展示生命周期、每个客户端的诊断、网络注入与失败证据要求以 [06 §9.3](../../docs/06-testing-strategy.md#93-tex-62-牌局时序与弱网真实链路门禁实施要求) 为准。现有 TEX-28 通过不能代替该矩阵验收。

`pnpm test:e2e:real` 走完整真实链路：真实浏览器（独立 BrowserContext 身份隔离）→ 真实 apps/web → 真实本地 game-server → 真实 PostgreSQL（每次运行独立 `tex_e2e_real_<runId>` schema，结束清理）。与上面基于 Playwright WebSocket mock 的套件互补，**禁止**以 `route.fulfill`、伪造 Snapshot/Event 或直接改浏览器 store 替代被测业务链路（docs/06 §5）。

- 配置：[playwright.real.config.ts](./playwright.real.config.ts)（`retries: 0`、独立 `.artifacts-real` 产物目录、独立端口段）；`tests/meta` 有入口与配置自测。
- 依赖：环境变量 `TEX_TEST_DATABASE_URL`（缺失时启动即失败并提示设置指引——真实链路不允许静默降级或跳过）；服务由 Playwright `webServer` 托管启停；洗牌由 `TEX_TEST_RNG_SEED` 固定（main.ts 测试入口，生产默认安全随机）。
- 用例：[real/multiplayer-journey.spec.ts](./real/multiplayer-journey.spec.ts)（双人完整锦标赛+再来一局、三人全下摊牌/最佳五张/筹码守恒）、[real/security.spec.ts](./real/security.spec.ts)（WS 逐帧字段级隔离以 DB 私有事实为权威对照、token 不落 URL/持久存储、HTTP 错误信封脱敏）、[real/accessibility.spec.ts](./real/accessibility.spec.ts)（纯键盘主流程 + axe critical/serious 门禁 + Reduced Motion 业务结果不变）、[real/result-recovery.spec.ts](./real/result-recovery.spec.ts)（TEX-55：赛果页刷新恢复、有效会话直接导航、无凭证降级阻断、下一轮开局后旧赛果隔离共存、移动端视口适配）。
- 浏览器矩阵：chromium 全量；firefox/webkit 仅 `@key` 关键流程（配置内置 `grep`）。本断言门槛不宣称完整 WCAG 2.2 AA 通过（moderate/minor 与人工边界见 docs/06 §8）。
- 已知边界：Hand History 归档读取端点（TEX-36）未落地前，归档历史真实联调不宣称通过（见 docs/03-engineering/TEX-28-findings-ledger.md F-2）。

## 失败产物保留策略（TEX-12）

| 产物 | 策略 |
| --- | --- |
| Trace / 视频 | `retain-on-failure`（仅失败保留，成功运行自动清理） |
| 截图 | `only-on-failure` |
| 浏览器 console error / pageerror | [fixtures/observability.ts](./fixtures/observability.ts) 收集：测试失败时输出 `[TEX-E2E-DIAGNOSTICS]` 摘要；**测试通过时执行 docs/06 §9 门禁——未处理的 console error / pageerror / HTTP 5xx 使测试失败** |
| 网络 / WebSocket 摘要 | 同上：仅 method + origin/path + status / 开闭状态 |
| CI 失败产物 | CI e2e job 失败时经 `actions/upload-artifact` 上传 `tests/e2e/.artifacts`（`.github/workflows/ci.yml`） |

脱敏约束：URL 剥离 query/hash（防 token 泄露）；不采集 headers、cookies 或请求/响应 body——私密牌面与密钥不会进入产物。本地全部产物写入 `.artifacts/`（已 gitignore）。

**门禁白名单**：预期内的浏览器错误（如已知第三方脚本报错）在用例内调用 `diagnostics.allow("子串或正则")` 豁免；页面导航/关闭导致的 WS CONNECTING 中断（Firefox/Chromium/WebKit 各有文案）由 fixture **默认白名单**豁免；其余诊断仍强制门禁。门禁行为由 [observability.spec.ts](./observability.spec.ts) 自测守护。

## 可访问性扫描

[fixtures/a11y.ts](./fixtures/a11y.ts) 封装 `@axe-core/playwright`：`criticalViolations(page)` 或按 impact 阈值扫描。共享扫描入口会等待文档与 SSR `<title>` 就绪，并等待 `.rr-route-enter` 自身的进入动画结束，再对最终呈现状态执行 axe；等待超时不会吞掉实际 axe 违规。具体页面的 WCAG 2.2 AA 验收门槛由前端任务按 docs/05-frontend-spec.md §16 落地。

TEX-44 在 [create-room/](./create-room/README.md) 增加品牌首页键盘开局、390/1366 布局、严重可访问性、设备/系统动态偏好、历史焦点与服务端赛果展示回归；沿用既有可观测性门禁，不将受控 HTTP/WS 夹具当作真实后端联调。

## 牌桌单视口矩阵（TEX-46：`table-layout/`）

[single-viewport.spec.ts](./table-layout/single-viewport.spec.ts) 以 WS 投影夹具驱动真实浏览器，按 360×800、390×844、768×1024、1366×768、1920×1080、844×390、800×360 七种视口 × 2/3/6/10 人桌矩阵断言：

- 轮到本人行动时页面无纵向、横向滚动，行动区、牌桌、公共牌与底池完整落在视口内，且行动区不遮挡公共牌与底池；
- 各 Seat 卡片矩形互不相交（`data-seat` 只存在于已入座座位，测量前等待整圈座位渲染完成）；
- 2/6/10 人模板、桌沿座位、本人手牌明显大于对手；当前下注不在 Seat 内且避开公共牌、状态与玩家卡，下注清零不改变座位几何；短横屏操作区位于桌面右侧；
- 中央留白覆盖双人/十人桌（另含 1467×897）：旋转后的本人牌面与公共牌保持间距、座位不挤入操作区、街/底池/行动者不被座位遮挡；单池只保留一个派奖锚点，三底池投影保留各池明细且不移动本人座位；
- 行动区随行动权出现与消失，且不改变牌桌几何；
- 品牌、牌桌标题/盲注及历史、音效、连接状态位于同一顶栏，宽窄视口内均不遮挡；
- 手机及桌面金额面板的快捷额、Slider、±、精确输入、返回、全下与提交全部在行动区预留带内可达，无页面或面板内部滚动；`Number.MAX_SAFE_INTEGER` 筹码值在手机竖屏及短横屏中也会完整折行、不溢出快捷额/全下/提交控件；断点边界另覆盖 640×800 与 1467×897（两步全下与 `ALL_IN` 信封由 `betting/table.spec.ts` 覆盖）。

运行：`pnpm exec playwright test -c tests/e2e/playwright.config.ts table-layout`。该套件只验证受控投影下的前端布局，不替代真实 game-server/PostgreSQL 联调，也不替代 docs/06 §9.1 的实机发布验收。

TEX-48 同步所有 IN_GAME mock Snapshot 的 inviteCode=null（betting/reconnect/animation-audio/seats/table-layout）。真实多人/赛果第二场通过已认证 HTTP 显式重开后重新准备；TEX-49 新入口尚未实现，不能把桥接 helper 当作页面验收。

TEX-49 完成新产品入口：受控 [next-round](./next-round/README.md) 测试验证权限、邀请/成员状态、过期 revision、离线/踢人、并发加入与多轮隔离；real 多人旅程/赛果恢复改为直接点击“返回大厅，筹备下一局”，删除 TEX-48 的临时 HTTP 桥接。

## TEX-72 桌面插画版

[品牌与引导](./create-room/README.md)、[大厅](./next-round/README.md)、[牌桌](./table-layout/README.md)及[牌面](./animation-audio/README.md)按投影检查。另有[真实三人局](./real/README.md)在翻牌后刷新当前行动人并核对赛果历史，使用隔离 PostgreSQL。两个套件依次执行，避免共用 Next 开发锁。
