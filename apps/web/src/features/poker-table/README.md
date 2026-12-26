# Poker table feature

TEX-35：展示旧手公开结算时隐藏下一手操作、行动高亮/提示与倒计时；完整分池摘要至少显示 1,000ms，再切换 presentation handId。普通阶段 Snapshot 保留已接收的语义展示；恢复和降级只跳过装饰帧，权威状态、sequence 与 deadline 持续正常更新。

TEX-38 的 `event-feedback.ts` 只映射公开事件为中文动作/金额/牌型及 DOM 坐标；筹码从对应座位飞向实测 Pot，退回/派奖反向飞向服务端指定玩家。Burn 与 Fold 仅移动牌背；每 Pot 的分配逐条显示赢家与金额。静态本手结果保留已展示的公开牌型、最佳五张与分池金额，减少动态效果时同样可读。Reveal 和各动作以队列 `eventKey` 重建动画实例；最新行动者、下注按钮和时钟使用 canonical。页面视觉关键帧仅 transform/opacity，几何在 layoutEffect 中每任务测量并缓存，公共牌先到位再翻面。

回归：`pnpm exec vitest run --project unit apps/web/src/features/poker-table --maxWorkers 1`；浏览器见 [animation-audio](../../../../../tests/e2e/animation-audio/README.md)。

牌桌状态投影、2–10 Seat 布局、公共牌、底池、行动者、可见底牌及终局排名展示（TEX-25）。视觉层为暖白页面中的深绿色椭圆牌桌：本人始终位于下方，公共牌与底池居中，其他已入座玩家环绕，操作区以暖白悬浮面板呈现。公共牌和本人手牌采用标准扑克样式：真实牌宽高比、两端牌值和花色、2–10 的牌点阵列、A 的居中大花色；底牌则使用深绿花纹牌背。对手亮牌、摊牌候选/最佳五张和结算中的小牌使用上下分开的单组牌值与花色，字形随 `--seat-card-width` 缩放，不叠加牌角、中央牌点或人头牌字样。组件只消费 `ProjectionStore` 的权威 Snapshot/Event/Clock 镜像；私有牌只读取 `viewer.holeCards`，其他玩家只显示已投影公开牌或牌背。

`table-state.ts` 保持为可测的纯展示准入逻辑：没有当前行动、连续投影、有效连接或存在 pending 命令时不展示操作区。它不计算筹码、合法性或胜负。`tableLayout` 与 `tableSeatSlots` 按完整参赛名单选择 2/6/10 人模板，按相对本人 `seatIndex` 的顺时针顺序填充，本人固定视觉槽位 5；双人对手固定槽位 0。状态变化不筛除玩家，因此行动者、筹码、连接、弃牌/全下/淘汰/撤回、昵称与重渲染不会改变位置；名单实际变化时允许重新分配。该规则由 TEX-46 整体布局调整取代原 TEX-47 统一十槽位偏移，权威约定见 [前端规格 §7.2](../../../../../docs/05-frontend-spec.md)。`seatBadges` 仍只读取权威 `dealerSeat/smallBlindSeat/bigBlindSeat`，Heads-Up 的 D=SB 并排显示。回归：`pnpm exec vitest run --project unit apps/web/src/features/poker-table` 与 [座位稳定性 E2E](../../../../../tests/e2e/seats/README.md)。

TEX-26/TEX-27 合并时，顶部历史按钮和音效开关共用一个控件组，连接状态只渲染一次；牌桌容器及其 Deck/定位 ref 也只保留一套。TEX-27 的历史抽屉、淘汰观战提示和赛果入口读取 canonical，关闭历史后焦点返回按钮；倒计时的行动机会 key 同样读取 canonical，不随动画积压延迟切换。

公共牌与本人手牌的牌角、牌点、A 大花色和 J/Q/K 中央图案同样按各自牌宽同比缩放，不再用固定像素字号覆盖手机尺寸；牌框尺寸、牌点位置和动画时序不变。

Showdown 的 canonical target 可以先包含多个已公开 `revealedCards`；Seat 仍只根据 presentation 中已完成的逐人 `PLAYER_REVEALED` 显示对手牌。Snapshot 屏障则直接对齐权威终态，不重放旧 Reveal。

TEX-26 的牌桌将队列 presentation state 仅用于牌、筹码和 Overlay；下注区、倒计时和命令 payload 一律使用最新 canonical Snapshot。物理 Deck 固定在牌桌外左上角的白色留白区，不占用任何玩家手牌或 Board 空间；每张手牌按其已投影的 `DEAL_HOLE_CARD` 读取 Deck 与牌桌的实际 DOM 边界，从同一 Deck 沿 transform/opacity 合成层的浅弧线、保持正向地飞向目标座位。第一、二轮的每张牌背都对全桌可见，第二轮最后一张落定后，本人才将服务端投影的两张牌依次纵轴翻开，其他人始终只有牌背；`cardIndex` 还用于把两轮牌落在手牌区左右两侧。每个 `handId + playerId + cardIndex` 都生成新的飞行组件 key，保证连续发牌不会复用已经结束的 CSS animation。TEX-38 改为 `event-feedback.ts` 的 DOM 实测坐标，逐任务读取 Deck、Seat 左右手牌槽和 Pot；`deal-flight.ts` 保留原独立工具与单元资产，不再作为当前 UI 几何入口，其测试不代替实际页面验收。公共牌在对应目标框中按“入框 → 停顿 → 翻面”逐张可读地呈现，Soft Catch-up 不会抢先以 canonical Board 替换尚未翻完的第三张；Burn Overlay 没有牌面。Showdown 先摊开服务端公开的底牌，再使七张已公开候选牌中非最佳牌淡出并组合 `PLAYER_REVEALED.handRank.bestFiveCards`，并保留 Best Five 的长阅读停留；前端只比较卡牌身份以展示服务端已判定集合，绝不计算牌型或赢家。牌桌提供音效开关、非阻断重连提示、`EXIT_PENDING`/`WITHDRAWN` 文案及 `SESSION_REPLACED` 的键盘可达阻断对话框。

手机牌桌使用更高的纵向布局，拉开十人座位并给五张公共牌留出独立中间区域，桌面保持横向椭圆。360/390/1366 像素的座位矩形不相交和下注可操作性由专用 E2E 检查。TEX-46 起手机不再需要滚动到操作区：整页固定在一个视口内，见下。

TEX-44 将桌面、牌背、牌面和下注操作区统一到 River & Raise 品牌色；跟注、加注、全下仍用可读文字区分。座位坐标、Deck/Board DOM ref、牌局动画队列、权威 LegalActions、时钟与全下两步流程保持不变。

TEX-45：`poker-table.css` 是仅限 `.rr-table-page` 的静态视觉样式，采用细纹毛毡、双层桌沿、独立底池数字、暖白本人座位和易读牌角。顶部显示权威盲注，桌面收紧到 1060px，640–1000px 使用较高椭圆（640–760px 进一步拉开左右座位）和紧凑座位；手机保持纵向牌桌。牌面与牌背保留原尺寸，座位旋转映射、全部动画参数/关键帧、DOM 几何读取和音效保持不变。页面继续从原有投影渲染；不增加本地牌局或示例路由。验收见 [TEX-45 记录](../../../../../docs/03-engineering/TEX-45-acceptance.md)。

TEX-57：公共牌和本人手牌的牌角保持透明，点阵与 A/J/Q/K 内容收进独立安全区，7–10 使用安全区内的点阵坐标，人头牌边框固定为中性色。合入 TEX-46 后保留随实际牌宽缩放的字号，以及对手亮牌/摊牌/结算小牌的单组牌值与花色，不恢复小牌的角标或点阵。四个验收视口的几何、红黑语义与角标透明背景由 [cards E2E](../../../../../tests/e2e/cards/README.md) 检查。

不限时且存在行动者时，时钟栏显示“本桌不限行动时间”，避免与操作区的“轮到你行动”提示冲突；不新增计时逻辑。

TEX-46：牌桌页收敛为单一视口，操作区按需出现在本人 Seat 前方的牌桌下沿。

牌桌标题、权威盲注、牌局记录、音效开关与连接状态通过 React Portal 渲染到 `SiteChrome` 顶栏；原独立白色页头已移除。历史抽屉和音效状态仍由 `PokerTablePage` 持有，关闭抽屉后焦点返回顶栏的记录按钮。窄屏顶栏换行，不改变操作区准入或牌桌投影。

`.rr-site:has(.rr-table-page)` 把站点页头之外的剩余高度交给页面，`#page-content` 改为 flex 填充且页面本身不滚动；牌桌容器以 `container-type: size` 按 `--felt-ratio` 在剩余空间内取最大可用尺寸。操作区预留 `--dock-reserve`（桌面 124px、手机竖屏 176px，短横屏改用右侧列），行动区（`.table-action-dock`）只在该预留区域内出现或消失，因此不改变牌桌几何、不产生布局跳动。操作区采用半透明模糊底材、双层高光边缘和胶囊玻璃按钮，主提交按钮使用绿色高光渐变，全下二次确认时转为深暖色。手机主操作以两列排列，延时入口存在时占满最后一行。浏览器不支持背景模糊或用户偏好降低透明度时回退为不透明浅色面板。桌面金额编辑器以两行并列展示快捷额、滑杆、返回、精确输入、全下与提交；手机保留三行排列，均不依赖面板内部滚动。快捷额分层显示比例与金额，通过 `aria-pressed` 表达选中状态；完整筹码数保留原值，并随窄按钮缩小字级、必要时折行，全下与提交金额也允许折行，避免安全整数金额挤出控件；圆形滑杆手柄与填充轨道反映当前权威范围内的草稿金额。

行动区仍只在服务端投影表明本人是当前行动者且 `viewer.legalActions` 非空时渲染——`table-state.ts` 的准入条件（当前行动者、连接、无 pending、无同步禁用）未变；等待、观战、淘汰、断线与 pending 期间不渲染任何可提交控件。金额编辑器在所有视口替换主操作行时都保留“返回操作”，玩家可取消 Bet/Raise 草稿并重新选择其他合法动作。

座位围绕桌沿居中，信息卡跨坐桌边；对手卡片和手牌约缩小三分之一，自己的手牌保持明显更大。`streetBet` 从 Seat 中移到独立 `.table-bets` 层，带玩家名称的辅助标签与内侧筹码标记，不因下注清零而改变 Seat 高度。连续与稀疏物理座位共用人数模板；公共牌、底池与行动区互不遮挡。本手结果层（`HandOutcomeSummary`、终局排名与赛果入口）仍为浮层。牌局动画、命令信封、投影语义与音效未变。

回归见 `tests/e2e/table-layout/single-viewport.spec.ts`（视口 × 人数矩阵）。

中央信息区将当前街、底池总额与行动者集中在公共牌上方；手机竖屏分两行。仅有主池时不再重复显示下方的“主池”标签，总额节点同时保留 `data-pot-index=0` 作为派奖坐标与高亮目标；存在边池时仍显示各池明细。本人手牌正常桌面 88px 高、矮桌面 76px、手机竖屏 66px、短横屏 60px；对手分别使用 42px 或 28px 高手牌，发牌槽、牌背、翻面组件共享尺寸变量。动画仍读取实际 DOM 边界，时序不变。

手机优先横屏但不强制锁定：宽度至少 640px 且高度不超过 500px 的横屏使用左桌面、右侧 252px 操作列与紧凑顶栏；操作列永久预留，时钟和提示位于其下方。竖屏保留完整操作和非阻断横屏建议。舞台内边距同时为桌沿外溢卡片和操作区留位，不再用舞台最小高度撑出视口。浏览器验收覆盖公共牌/边池/手牌间距、独立下注、桌沿位置和全套下注控件，实机横竖屏切换仍需发布前验证。

TEX-60：单一 countdown 从 ProjectionStore 接收锚点计算可提交时间并扣除网络余量；校时前限时操作禁用，余量耗尽提示等待服务器确认，不发送自动动作。不限时操作保留；Time Bank 的真实 deadline 延长可恢复入口。handler 再读单调时间，pending 只阻塞原行动机会，旧拒绝重试按钮不能进入新手/新场。浏览器回归见 betting/table.spec.ts。

倒计时每 250ms 仅更新 ClockStatus 子组件；整张牌桌的操作准入为安全窗口和估计截止窗口各安排一次到期任务，不跟随每个 tick 重绘座位/牌/动画。不限时没有 countdown/窗口定时任务。

TEX-62 压力恢复修正：倒计时与行动窗口直接从本次 render 的 canonical clock 计算，不在每个新 Snapshot 的 effect 中立即复制派生状态，避免快照突发触发 React 更新深度超限。原有刷新/到期/可见性任务只触发重新计算；仍使用同一服务端 deadline、单调校时和安全余量。256 个连续 Snapshot 的浏览器回归与真实慢接收门禁共同验证，不吞掉恢复帧或忽略浏览器异常。

TEX-62 的只读观测属性：毛毡 `data-hand-id` 表示 presentation 手，操作区 `data-action-hand-id` 表示 canonical 手，结果层 `data-outcome-hand-id` 表示展示结果所属手；发牌飞行 `data-deal-event-key` 使用既有 handId/playerId/cardIndex 标识。真实 E2E 通过 DOM Mutation/animationstart 连续观察跨手与重复发牌，不读取 React 私有状态；这些属性不改变投影、操作准入或队列时序。

Greptile PR #69 R1：Time Bank 使用独立的估计服务器截止窗口，不随普通下注安全余量提前隐藏。操作区在该区间只保留延时按钮，金额编辑器关闭；待提交、非本人行动、余额耗尽或截止后仍禁用。两类窗口各安排一次到期更新，不让整桌跟随 countdown tick 重绘。

TEX-69：在单视口几何不回归的前提下升级牌桌视觉与交互——（1）`poker-table.css` 为 `.rr-site:has(.rr-table-page)` 提供纯 CSS 径向台灯微光与棉纸经纬微纹背景；（2）`SiteChrome` 顶栏改为渐隐细线轻磨砂悬浮条，居中渲染实时赛况胶囊（桌面显示手数/盲注/存活，手机显示紧凑手数/盲注并保留无障碍 `h1`），右侧合并记录、喇叭静音图标与规则入口为紧凑工具胶囊，连接正常时收敛为低调绿点、断线或同步时展开琥珀告警胶囊；（3）`chip-rack-model.ts` 与 `chip-rack.tsx` 在左下角展示标准多档自动 Color-Up 的 3D 比赛实体筹码堆（硬上限 5 叠 × 7 枚），随本人 `stack` 实时减少并展示 `-金额` 飘字，轮到本人可加注时支持点击筹码按服务端 `LegalActions` 区间累加；（4）`hand-ranking-ladder.tsx` 在桌面右侧展示深绿鎏金 10 级手牌大小竖向排序条（外贴 `right-full` `‹ / ›` 把手、悬停/聚焦/点击 5 张示例牌浮层，窄屏/375px 手机收纳为筹码堆旁皇冠入口 + 原生 `<dialog>` 右侧抽屉），实时高亮仅消费服务端 `PlayerView.viewer.currentHandTier`；（5）仅本人座位采用双层象牙金铭牌、左肩外探庄家扣 `D`、桌面 `BB` 副标与内嵌行动倒计时条，对手座位维持紧凑尺寸。

TEX-72 的 [poker-desktop.css](./poker-desktop.css) 在宽 ≥1024px 且高 >500px 时使用纸纹、椭圆桌布、头像铭牌与扇形手牌。动画仍测量原发牌锚点。座位上的行动摘要仅取当前展示手、展示序列已到达的可见事件，牌力只读服务端字段。行动区沿用现有下注组件与确认路径，保留时间储备、精确金额、全下二次确认与防重复提交。参见[桌面几何测试](../../../../../tests/e2e/table-layout/README.md)。
