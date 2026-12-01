import { replyTimeSync } from "../fixtures/time-sync";
import { PROTOCOL_VERSION } from "../../../packages/protocol/src";
import { scanAxeViolations } from "../fixtures/a11y";
import { expect, test } from "../fixtures/observability";
import type { Page } from "@playwright/test";

function makeRoom(seatCount: number, startingStack = 10_000) {
  return {
    snapshotVersion: 1,
    roomId: "room-1",
    roomRevision: "1",
    status: "IN_GAME",
    inviteCode: null,
    hostPlayerId: "player-1",
    config: {
      maxPlayers: seatCount,
      startingStack,
      smallBlind: 50,
      bigBlind: 100,
      blindMode: "fixed",
      blindStructure: [{ smallBlind: 50, bigBlind: 100 }],
      actionTime: 30,
      timeBank: 60,
    },
    activeTournamentId: "tournament-1",
    players: Array.from({ length: seatCount }, (_, index) => ({
      playerId: `player-${index + 1}`,
      displayName: index === 0 ? "556" : `玩家${index + 1}`,
      seat: index,
      ready: true,
      connectionStatus: "CONNECTED",
      pokerStatus: "ACTIVE",
    })),
  };
}

function makeGame(
  seatCount: number,
  options: {
    readonly startingStack?: number;
    readonly viewerStack?: number;
    readonly handNumber?: number;
    readonly currentHandTier?: number | null;
    readonly handPhase?: "PREFLOP" | "FLOP" | "TURN" | "RIVER";
  } = {},
) {
  const startingStack = options.startingStack ?? 10_000;
  const viewerStack = options.viewerStack ?? startingStack - 50;
  const handPhase = options.handPhase ?? "PREFLOP";
  return {
    snapshotVersion: 1,
    reason: "INITIAL",
    tournamentId: "tournament-1",
    sequence: "1",
    handId: "hand-4",
    handNumber: options.handNumber ?? 4,
    tournamentStatus: "RUNNING",
    handPhase,
    blindLevel: { index: 0, smallBlind: 50, bigBlind: 100, ante: 0 },
    dealerSeat: 0,
    smallBlindSeat: seatCount === 2 ? 0 : 1,
    bigBlindSeat: seatCount === 2 ? 1 : 2 % seatCount,
    board:
      handPhase === "PREFLOP"
        ? []
        : [
            { rank: "10", suit: "CLUBS" },
            { rank: "7", suit: "DIAMONDS" },
            { rank: "7", suit: "SPADES" },
          ],
    pots: [
      {
        amount: 150,
        eligiblePlayerIds: Array.from({ length: seatCount }, (_, index) => `player-${index + 1}`),
      },
    ],
    currentActorPlayerId: "player-1",
    actionDeadline: 45_000,
    showdownDisplayUntil: null,
    players: Array.from({ length: seatCount }, (_, index) => ({
      playerId: `player-${index + 1}`,
      displayName: index === 0 ? "556" : `玩家${index + 1}`,
      seat: index,
      stack: index === 0 ? viewerStack : startingStack - 100,
      streetBet: index === 0 ? 50 : index === 1 ? 100 : 0,
      totalCommitted: index === 0 ? 50 : index === 1 ? 100 : 0,
      pokerStatus: "ACTIVE",
      hasHoleCards: true,
      revealedCards: [],
    })),
    viewer: {
      playerId: "player-1",
      role: "PLAYER",
      holeCards: [
        { rank: "10", suit: "DIAMONDS" },
        { rank: "7", suit: "CLUBS" },
      ],
      currentHandTier: options.currentHandTier === undefined ? 10 : options.currentHandTier,
      legalActions: {
        canFold: true,
        canCheck: false,
        canCall: true,
        callAmount: 50,
        canBet: false,
        minBetTo: null,
        canRaise: true,
        minRaiseTo: 200,
        maxRaiseTo: viewerStack + 50,
        canAllIn: true,
        allInTo: viewerStack + 50,
      },
      timeBankRemainingMs: 60_000,
    },
    rankings: [],
  };
}

async function openTex69Table(
  page: Page,
  seatCount: number,
  options: Parameters<typeof makeGame>[1] = {},
): Promise<(payload: unknown) => void> {
  let push: ((payload: unknown) => void) | undefined;
  await page.addInitScript(
    'sessionStorage.setItem("texas-holdem:player-token:room-1", "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");sessionStorage.setItem("texas-holdem:player-id:room-1", "player-1");',
  );
  await page.routeWebSocket("**/api/v1/ws", (socket) => {
    push = (payload) => socket.send(JSON.stringify(payload));
    socket.onMessage((raw) => {
      if (replyTimeSync(socket, raw)) return;
      const incoming = JSON.parse(raw.toString()) as { type: string };
      if (incoming.type !== "AUTHENTICATE") return;
      socket.send(
        JSON.stringify({
          type: "RECONNECT_RESULT",
          protocolVersion: PROTOCOL_VERSION,
          serverTime: 1_000,
          payload: {
            connectionId: "connection-1",
            resumed: true,
            tookOver: false,
            roomSnapshot: makeRoom(seatCount, options.startingStack ?? 10_000),
            gameSnapshot: makeGame(seatCount, options),
          },
        }),
      );
    });
  });
  await page.goto("/room/room-1/table");
  await expect(page.locator("[data-chip-rack]")).toBeVisible();
  return (payload: unknown) => push!(payload);
}

function overlaps(
  a: { x: number; y: number; right: number; bottom: number },
  b: { x: number; y: number; right: number; bottom: number },
): boolean {
  const gap = 0.5;
  return a.x < b.right - gap && b.x < a.right - gap && a.y < b.bottom - gap && b.y < a.bottom - gap;
}

test.describe("TEX-69 牌桌页视觉与交互升级", () => {
  test("桌面端悬浮顶栏、双层本人铭牌、右侧 10 级排序条外贴把手与实时牌力联动", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const push = await openTex69Table(page, 6, { handNumber: 4, currentHandTier: 10 });

    // 1. 顶栏实时赛况胶囊 + 工具胶囊 + 低调在线绿点
    const matchPill = page.locator("[data-match-pill]");
    await expect(matchPill).toContainText("第 4 手");
    await expect(matchPill).toContainText("盲注 50 / 100");
    await expect(matchPill).toContainText("存活 6/6");
    await expect(
      page.locator(".rr-header").getByRole("link", { name: "设置与规则" }),
    ).toBeVisible();
    const connStatus = page.locator("[data-conn-healthy='true']");
    await expect(connStatus).toBeVisible();

    // 2. 本人双层铭牌（探出式 D 庄家扣、BB 副标、倒计时进度条），对手保持紧凑小卡
    await expect(page.locator("[data-viewer='true'] .rr-dealer-puck")).toBeVisible();
    await expect(page.locator("[data-viewer='true'] .rr-viewer-bb")).toContainText("99.5BB");
    await expect(page.locator("[data-viewer='true'] [data-viewer-timer-bar]")).toBeVisible();

    // 3. 右侧 10 级排序条：把手完全位于左边框外侧（right-full），展开/收起均不压边框
    const ladder = page.locator("[data-rank-ladder]");
    const toggle = page.locator("[data-ladder-toggle]");
    await expect(ladder).toBeVisible();
    await expect(page.locator("[data-rank-tier='10'][data-active='true']")).toBeVisible();
    await expect(page.locator("[data-ladder-live-badge]")).toContainText("当前：高牌");

    const checkHandleOutside = async () => {
      const measured = await page.evaluate(() => {
        const ladderEl = document.querySelector("[data-rank-ladder]");
        const toggleEl = document.querySelector("[data-ladder-toggle]");
        if (!ladderEl || !toggleEl) return null;
        const l = ladderEl.getBoundingClientRect();
        const t = toggleEl.getBoundingClientRect();
        return { ladderX: l.left, ladderWidth: l.width, toggleRight: t.right };
      });
      expect(measured).not.toBeNull();
      expect(measured!.toggleRight).toBeLessThanOrEqual(measured!.ladderX + 0.5);
      return measured!.ladderWidth;
    };

    const expandedWidth = await checkHandleOutside();
    expect(expandedWidth).toBeGreaterThan(150);

    await toggle.click();
    await expect(ladder).toHaveAttribute("data-compact", "true");
    const compactWidth = await checkHandleOutside();
    expect(compactWidth).toBeLessThan(80);
    await toggle.click();

    // 悬停/点击弹出 5 张示例牌浮层，Esc 关闭
    await page.locator("[data-rank-tier='1']").click();
    const popover = page.locator("[data-rank-popover]");
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("皇家同花顺");
    await expect(popover.locator(".rr-rank-example-card")).toHaveCount(5);
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    // 服务端推送翻牌事件更新 viewer.currentHandTier -> 4（葫芦）
    push({
      type: "GAME_EVENT",
      protocolVersion: PROTOCOL_VERSION,
      serverTime: 2_000,
      payload: {
        tournamentId: "tournament-1",
        sequence: "2",
        handId: "hand-4",
        event: {
          type: "FLOP_DEALT",
          payload: {
            cards: [
              { rank: "10", suit: "CLUBS" },
              { rank: "7", suit: "DIAMONDS" },
              { rank: "7", suit: "SPADES" },
            ],
          },
        },
        patch: {
          handPhase: "FLOP",
          board: [
            { rank: "10", suit: "CLUBS" },
            { rank: "7", suit: "DIAMONDS" },
            { rank: "7", suit: "SPADES" },
          ],
          viewer: { currentHandTier: 4 },
        },
      },
    });
    await expect(page.locator("[data-rank-tier='4'][data-active='true']")).toBeVisible();
    await expect(page.locator("[data-ladder-live-badge]")).toContainText("当前：葫芦");

    // 缺序触发同步禁用时，顶栏连接胶囊展开为琥珀色告警胶囊
    push({
      type: "GAME_EVENT",
      protocolVersion: PROTOCOL_VERSION,
      serverTime: 3_000,
      payload: {
        tournamentId: "tournament-1",
        sequence: "99",
        handId: "hand-4",
        event: {
          type: "PLAYER_CHECKED",
          payload: { playerId: "player-2", seat: 1, source: "HUMAN_SOCKET" },
        },
        patch: {},
      },
    });
    await expect(page.locator("[data-conn-healthy='false']")).toBeVisible();
    expect(await scanAxeViolations(page, { minImpact: "serious" })).toEqual([]);
  });

  for (const scale of [500_000, 10_000_000] as const) {
    test(`超大筹码量级 ${scale.toLocaleString("zh-CN")} 自动 Color-Up 防膨胀，点击快捷加注与下注实时扣减`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      const push = await openTex69Table(page, 6, {
        startingStack: scale,
        viewerStack: scale - 50,
      });

      const stacks = page.locator("[data-chip-rack] [data-chip-denom]");
      const stackCount = await stacks.count();
      expect(stackCount).toBeGreaterThan(0);
      expect(stackCount).toBeLessThanOrEqual(5);

      const discCounts = await stacks.evaluateAll((nodes) =>
        nodes.map((node) => node.querySelectorAll("[data-chip-disc]").length),
      );
      for (const count of discCounts) {
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(7);
      }

      // 点击筹码堆累加至加注面板（遵守服务端 LegalActions 区间）
      await stacks.first().click();
      await expect(page.locator(".table-wager-editor")).toBeVisible();

      // 服务端确认跟注后，左下角筹码真实减少并展示 -金额 飘字
      push({
        type: "GAME_EVENT",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 2_000,
        payload: {
          tournamentId: "tournament-1",
          sequence: "2",
          handId: "hand-4",
          event: {
            type: "PLAYER_CALLED",
            payload: {
              playerId: "player-1",
              seat: 0,
              source: "HUMAN_SOCKET",
              amount: 50,
              betTo: 100,
            },
          },
          patch: {
            currentActorPlayerId: "player-2",
            players: [{ playerId: "player-1", stack: scale - 100, streetBet: 100 }],
            viewer: { legalActions: null },
          },
        },
      });
      await expect(page.locator("[data-chip-rack-total]")).toContainText(
        (scale - 100).toLocaleString("zh-CN"),
      );
      await expect(page.locator("[data-chip-delta]")).toContainText("-50");
    });
  }

  for (const seatCount of [2, 6, 10] as const) {
    test(`手机竖屏 375px ${seatCount} 人桌零重叠、零裁切，右侧手牌排序抽屉可开关`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await openTex69Table(page, seatCount, { handNumber: 4, currentHandTier: 9 });

      const metrics = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        scrollWidth: document.documentElement.scrollWidth,
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
      }));
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight + 1);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

      const layout = await page.evaluate(() => {
        const read = (el: Element) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left,
            y: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          };
        };
        const chipRack = document.querySelector("[data-chip-rack]");
        const mobileTrigger = document.querySelector("[data-mobile-ladder-trigger]");
        const dock = document.querySelector(".table-action-dock");
        const seats = Array.from(document.querySelectorAll("[data-seat]")).map(read);
        return {
          chipRack: chipRack ? read(chipRack) : null,
          mobileTrigger: mobileTrigger ? read(mobileTrigger) : null,
          dock: dock ? read(dock) : null,
          seats,
        };
      });

      expect(layout.chipRack).not.toBeNull();
      expect(layout.mobileTrigger).not.toBeNull();
      expect(layout.dock).not.toBeNull();
      expect(layout.seats).toHaveLength(seatCount);

      for (const box of [layout.chipRack!, layout.mobileTrigger!, layout.dock!, ...layout.seats]) {
        expect(box.x).toBeGreaterThanOrEqual(-0.5);
        expect(box.right).toBeLessThanOrEqual(375.5);
        expect(box.y).toBeGreaterThanOrEqual(-0.5);
        expect(box.bottom).toBeLessThanOrEqual(812.5);
      }

      for (const seat of layout.seats) {
        expect(overlaps(seat, layout.chipRack!)).toBe(false);
        expect(overlaps(seat, layout.dock!)).toBe(false);
      }

      if (seatCount === 10) {
        const trigger = page.locator("[data-mobile-ladder-trigger]");
        await trigger.click();
        const drawer = page.locator("[data-mobile-rank-drawer]");
        await expect(drawer).toBeVisible();
        await expect(
          drawer.locator("[data-mobile-rank-tier='9'][data-active='true']"),
        ).toBeVisible();
        await page.getByRole("button", { name: "收起手牌大小排序抽屉" }).click();
        await expect(drawer).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
    });
  }
});
