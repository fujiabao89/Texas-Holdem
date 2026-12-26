import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures/observability";
import { scanAxeViolations } from "../fixtures/a11y";
import { nextRoundFixture } from "./lobby-fixture";
import type { RoomSnapshot } from "../../../packages/protocol/src";

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

function overlaps(a: Box, b: Box, tolerance = 1): boolean {
  return a.left + tolerance < b.right && a.right - tolerance > b.left && a.top + tolerance < b.bottom && a.bottom - tolerance > b.top;
}

function fullReadyPlayers(count: number): RoomSnapshot["players"] {
  return Array.from({ length: count }, (_, seat) => ({
    playerId: `player-${seat + 1}`,
    displayName: `牌友${seat + 1}号玩家`,
    seat,
    ready: true,
    connectionStatus: "CONNECTED" as const,
    pokerStatus: "ACTIVE" as const,
  }));
}

async function measureBoxes(page: Page, selector: string): Promise<Box[]> {
  return page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    }),
  );
}

/** Include the portrait and host badge protruding above the card, plus the ready line below. */
async function checkClubLayout(page: Page, width: number) {
  const [felt] = await measureBoxes(page, ".lobby-felt");
  const [mark] = await measureBoxes(page, ".lobby-club-mark");
  const ticket = await measureBoxes(page, '.lobby-plaque, [aria-labelledby="config-heading"], .lobby-dock');
  const seats = await page.locator(".lobby-seat-slot").evaluateAll((nodes) =>
    nodes.map((node) => {
      const parts = Array.from(node.querySelectorAll(
        ".lobby-avatar, .lobby-badge-host, .lobby-seat-card, .lobby-ready-chip, .lobby-seat-empty",
      ), (part) => part.getBoundingClientRect());
      const left = Math.min(...parts.map((part) => part.left));
      const right = Math.max(...parts.map((part) => part.right));
      const top = Math.min(...parts.map((part) => part.top));
      const bottom = Math.max(...parts.map((part) => part.bottom));
      return { left, right, top, bottom, width: right - left, height: bottom - top };
    }),
  );
  expect(ticket).toHaveLength(3);
  expect(mark!.width).toBeGreaterThan(0);
  expect(mark!.left).toBeGreaterThanOrEqual(felt!.left);
  expect(mark!.right).toBeLessThanOrEqual(felt!.right);
  expect(mark!.top).toBeGreaterThanOrEqual(felt!.top);
  expect(mark!.bottom).toBeLessThanOrEqual(felt!.bottom);
  for (const part of ticket) {
    expect(part.left).toBeGreaterThan(felt!.right);
    expect(part.right).toBeLessThanOrEqual(width);
    expect(part.height).toBeGreaterThan(0);
  }
  const regions = [...seats, mark!, ...ticket];
  for (const [index, box] of regions.entries()) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    const collisions = regions.flatMap((other, i) => i > index && overlaps(box, other) ? [i] : []);
    expect(collisions, `Overlap with region ${index} at ${width}px`).toEqual([]);
  }
}

for (const maxPlayers of [2, 6, 10] as const) {
  test(`TEX-72 桌面端 ${maxPlayers}/${maxPlayers} 满座全员准备零重叠且无障碍通过`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const fixture = nextRoundFixture();
    fixture.change({
      status: "LOBBY",
      inviteCode: "ABC234",
      config: { ...fixture.snapshot().config, maxPlayers },
      players: fullReadyPlayers(maxPlayers),
    });
    await fixture.install(page);
    await page.goto("/room/room-49");

    await expect(page.locator(".lobby-seat-card")).toHaveCount(maxPlayers);
    await expect(page.locator(".lobby-ready-chip")).toHaveCount(maxPlayers);

    const cards = await measureBoxes(page, ".lobby-seat-card");
    const chips = await measureBoxes(page, ".lobby-ready-chip");
    await checkClubLayout(page, 1280);
    await page.screenshot({ path: info.outputPath(`lobby-${maxPlayers}.png`), fullPage: true });
    for (let i = 0; i < maxPlayers; i += 1) {
      expect(overlaps(chips[i]!, cards[i]!, 0)).toBe(false);
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    if (maxPlayers === 10) {
      expect(await scanAxeViolations(page, { minImpact: "serious" })).toEqual([]);
    }
  });

  test(`TEX-68 手机竖屏 375px ${maxPlayers}/${maxPlayers} 满座全员准备零重叠零裁切`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const fixture = nextRoundFixture();
    fixture.change({
      status: "LOBBY",
      inviteCode: "ABC234",
      config: { ...fixture.snapshot().config, maxPlayers },
      players: fullReadyPlayers(maxPlayers),
    });
    await fixture.install(page);
    await page.goto("/room/room-49");

    await expect(page.locator(".lobby-seat-card")).toHaveCount(maxPlayers);
    await expect(page.locator(".lobby-ready-chip")).toHaveCount(maxPlayers);

    const cards = await measureBoxes(page, ".lobby-seat-card");
    const chips = await measureBoxes(page, ".lobby-ready-chip");
    const [plaque] = await measureBoxes(page, ".lobby-plaque");
    const [felt] = await measureBoxes(page, ".lobby-felt");
    const [watermark] = await measureBoxes(page, ".lobby-felt-watermark");

    // Portrait oval: taller than wide, plaque sits cleanly above the felt, watermark sits inside.
    expect(felt!.height).toBeGreaterThan(felt!.width);
    expect(plaque!.bottom).toBeLessThanOrEqual(felt!.top);
    expect(watermark!.width).toBeGreaterThan(0);

    for (let i = 0; i < maxPlayers; i += 1) {
      // Ready chip must never overlap its OWN seat card!
      expect(overlaps(chips[i]!, cards[i]!, 0)).toBe(false);
      // Zero horizontal clipping at 375px.
      expect(cards[i]!.left).toBeGreaterThanOrEqual(0);
      expect(cards[i]!.right).toBeLessThanOrEqual(375);
      expect(chips[i]!.left).toBeGreaterThanOrEqual(0);
      expect(chips[i]!.right).toBeLessThanOrEqual(375);
      expect(overlaps(cards[i]!, watermark!)).toBe(false);
      expect(overlaps(chips[i]!, watermark!)).toBe(false);
      for (let j = i + 1; j < maxPlayers; j += 1) {
        expect(overlaps(cards[i]!, cards[j]!)).toBe(false);
        expect(overlaps(chips[i]!, chips[j]!)).toBe(false);
        expect(overlaps(chips[i]!, cards[j]!)).toBe(false);
        expect(overlaps(chips[j]!, cards[i]!)).toBe(false);
      }
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    if (maxPlayers === 10) {
      const primaryButtons = await measureBoxes(page, ".lobby-dock-primary > button");
      expect(primaryButtons).toHaveLength(2);
      for (const button of primaryButtons) {
        expect(button.width).toBeGreaterThanOrEqual(44);
        expect(button.height).toBeGreaterThanOrEqual(44);
      }
      expect(await scanAxeViolations(page, { minImpact: "serious" })).toEqual([]);
    }
  });
}

test("TEX-68 过渡视口 10/10 满座全员准备零重叠零裁切", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = nextRoundFixture();
  fixture.change({
    status: "LOBBY",
    inviteCode: "ABC234",
    config: { ...fixture.snapshot().config, maxPlayers: 10 },
    players: fullReadyPlayers(10),
  });
  await fixture.install(page);
  await page.goto("/room/room-49");
  await expect(page.locator(".lobby-ready-chip")).toHaveCount(10);

  for (const width of [640, 641, 760, 761, 1023, 1024, 1119, 1120, 1270, 1271, 1366, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    if (width >= 1024) await checkClubLayout(page, width);
    const cards = await measureBoxes(page, ".lobby-seat-card");
    const chips = await measureBoxes(page, ".lobby-ready-chip");
    const [plaque] = await measureBoxes(page, ".lobby-plaque");
    const [felt] = await measureBoxes(page, ".lobby-felt");
    const [watermark] = await measureBoxes(page, ".lobby-felt-watermark");
    const boxes = [...cards, ...chips];
    const collisions = boxes.flatMap((box, index) =>
      boxes.slice(index + 1).flatMap((other, offset) =>
        overlaps(box, other) ? [[index, index + 1 + offset]] : []),
    );
    const plaqueCollisions = boxes.flatMap((box, index) => overlaps(box, plaque!) ? [index] : []);
    expect.soft(plaqueCollisions, `Plaque overlap at ${width}px (felt ${felt!.width}px)`).toEqual([]);
    expect.soft(collisions, `Seat or chip overlap at ${width}px`).toEqual([]);
    expect.soft(boxes.some((box) => box.left < 0 || box.right > width), `Clipping at ${width}px`).toBe(false);
    if (watermark!.width > 0) {
      expect.soft(plaque!.bottom, `Plaque position at ${width}px`).toBeLessThanOrEqual(felt!.top);
      expect.soft(boxes.some((box) => overlaps(box, watermark!)), `Watermark overlap at ${width}px`).toBe(false);
    }
  }
});

test("TEX-72 桌面端换座同步更新座位头像、准备状态和成员列表", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = nextRoundFixture();
  fixture.change({
    status: "LOBBY",
    inviteCode: "ABC234",
    config: { ...fixture.snapshot().config, maxPlayers: 6 },
    players: fullReadyPlayers(5).map((player, seat) => ({ ...player, displayName: `牌友${seat + 1}` })),
  });
  await fixture.install(page);
  await page.goto("/room/room-49");
  const self = page.locator('.lobby-seat-card[data-self="true"]');
  await expect(self.locator(".lobby-avatar-art use")).toHaveAttribute("href", /#seat-0$/);
  await expect(self.locator(".lobby-ready-chip")).toBeVisible();
  await checkClubLayout(page, 1366);
  await page.getByRole("button", { name: "选择此座位（座位 6）" }).click();
  await expect(self.locator(".lobby-avatar-art use")).toHaveAttribute("href", /#seat-5$/);
  await expect(self).toContainText("未准备");
  await expect(page.getByRole("button", { name: "开始比赛" })).toBeDisabled();
  await expect(page.locator(".lobby-member-row").filter({ hasText: "牌友1" })).toContainText("座位 6");
  await checkClubLayout(page, 1366);
  await page.screenshot({ path: info.outputPath("lobby-change-seat.png") });
});

test("TEX-68 实体桌盘选座、离座、随机入座、准备筹码与折叠规则编辑", async ({ page, diagnostics }) => {
  diagnostics.allow(/^console error: Failed to load resource: the server responded with a status of 409 \(Conflict\)$/);
  await page.setViewportSize({ width: 1280, height: 800 });
  const fixture = nextRoundFixture();
  fixture.change({
    status: "LOBBY",
    inviteCode: "ABC234",
    config: { ...fixture.snapshot().config, maxPlayers: 6 },
    players: [
      { playerId: "player-1", displayName: "房主甲", seat: null, ready: false, connectionStatus: "CONNECTED", pokerStatus: "ACTIVE" },
      { playerId: "player-2", displayName: "牌友乙", seat: 1, ready: true, connectionStatus: "CONNECTED", pokerStatus: "ACTIVE" },
    ],
  });
  await fixture.install(page);
  await page.goto("/room/room-49");

  // Structure card is read-only by default; host expands it with "编辑规则".
  await expect(page.getByRole("button", { name: "保存房间配置" })).toHaveCount(0);
  await page.getByRole("button", { name: "编辑规则" }).click();
  const startingStack = page.getByLabel("初始筹码");
  const saveConfig = page.getByRole("button", { name: "保存房间配置" });
  const structure = page.locator(".lobby-structure-grid");
  await startingStack.fill("2500");
  fixture.holdNext();
  await saveConfig.click();
  await expect.poll(() => fixture.requests.length).toBe(1);
  await expect(startingStack).toBeDisabled();
  await expect(startingStack).toHaveValue("2500");
  fixture.change({});
  fixture.release();
  await expect(page.getByText("房间信息已更新，请重新确认操作。")).toBeVisible();
  await expect(startingStack).toHaveValue("2500");
  await expect(structure).not.toContainText("2,500");
  await saveConfig.click();
  await expect(structure).toContainText("2,500");
  await expect(page.getByRole("button", { name: "保存房间配置" })).toHaveCount(0);

  // Select empty seat 4, then leave seat, then random seat, then ready.
  await page.getByRole("button", { name: "选择此座位（座位 4）" }).click();
  await expect(page.locator("[data-lobby-seat='3'] .lobby-seat-card[data-self='true']")).toBeVisible();
  await page.getByRole("button", { name: "离开座位" }).click();
  await expect(page.getByRole("button", { name: "准备", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "随机入座" }).click();
  await expect(page.locator("[data-lobby-seat='0'] .lobby-seat-card[data-self='true']")).toBeVisible();

  // The authoritative Ready state adds the status and unlocks start.
  await page.getByRole("button", { name: "准备", exact: true }).click();
  await expect(page.locator("[data-lobby-seat='0'] .lobby-ready-chip")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始比赛" })).toBeEnabled();
});
