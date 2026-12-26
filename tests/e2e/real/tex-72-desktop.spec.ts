import { expect, type Page } from "@playwright/test";

import { scanAxeViolations } from "../fixtures/a11y";
import { test } from "../fixtures/observability";
import {
  createRoomViaUi,
  driveTournamentToFinish,
  enterTableWhenReady,
  joinViaUi,
  readInviteCode,
  startTournamentViaUi,
  takeSeatAndReady,
} from "./support/ui";

test("TEX-72 PC 三人跟注至翻牌、局内偏好、刷新恢复及终局历史", async ({
  page,
  browser,
  diagnostics,
}, testInfo) => {
  test.setTimeout(210_000);
  diagnostics.allow("WebSocket is closed before the connection is established");
  const viewport = { width: 1440, height: 900 };
  const guests = await Promise.all([
    browser.newContext({ viewport }),
    browser.newContext({ viewport }),
  ]);
  const capture = async (target: Page, name: string) => {
    await target.evaluate(() => document.fonts.ready);
    await target.screenshot({ path: testInfo.outputPath(name + ".png"), animations: "disabled", style: "nextjs-portal { display: none !important }" });
  };
  try {
    await page.setViewportSize(viewport);
    const players = [page, ...(await Promise.all(guests.map((context) => context.newPage())))];
    for (const player of players) await player.emulateMedia({ reducedMotion: "reduce" });
    await createRoomViaUi(page, { displayName: "阿麦", maxPlayers: 6, actionTime: "UNLIMITED" });
    const code = await readInviteCode(page);
    await joinViaUi(players[1]!, code, "小北");
    await joinViaUi(players[2]!, code, "Luna");
    for (const player of players) await takeSeatAndReady(player);
    await expect(page.getByRole("button", { name: "开始比赛" })).toBeEnabled();
    await capture(page, "lobby");

    await startTournamentViaUi(page);
    await Promise.all(players.slice(1).map(enterTableWhenReady));
    // Every player acts exactly once preflop when nobody raises. Wait for the
    // server to open each seat's action instead of assuming a button order.
    await Promise.all(
      players.map(async (player) => {
        await player.getByRole("button", { name: /^(跟注 \d+|过牌)$/ }).click();
      }),
    );
    const board = (player: Page) =>
      player.locator('.table-board-zone [data-card-variant="board"][data-card-rank]');
    for (const player of players) await expect(board(player)).toHaveCount(3);
    const actor = await Promise.any(
      players.map(async (player) => {
        await player
          .getByRole("button", { name: "过牌", exact: true })
          .waitFor({ state: "visible" });
        return player;
      }),
    );
    const visibleBoard = await board(actor).evaluateAll((cards) =>
      cards.map((card) => card.getAttribute("aria-label")),
    );
    await actor.getByRole("link", { name: "设置与规则" }).click();
    await expect(actor.getByRole("dialog", { name: "偏好设置" })).toBeVisible();
    await actor.keyboard.press("Escape");
    await expect(actor.getByRole("button", { name: "过牌", exact: true })).toBeEnabled();
    await capture(actor, "table");
    await actor.reload();
    await expect(actor.getByRole("button", { name: "过牌", exact: true })).toBeEnabled();
    await expect(board(actor)).toHaveCount(3);
    expect(
      await board(actor).evaluateAll((cards) =>
        cards.map((card) => card.getAttribute("aria-label")),
      ),
    ).toEqual(visibleBoard);
    await driveTournamentToFinish(players);
    await page.getByRole("link", { name: "查看比赛结果" }).click();
    await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "返回大厅，筹备下一局" })).toBeEnabled();
    await capture(page, "result");
    await page.getByRole("button", { name: "牌局记录" }).click();
    const history = page.getByRole("dialog", { name: "牌局记录" });
    await history.getByRole("button", { name: /第 1 手/ }).click();
    await expect(history.getByRole("button", { name: "返回列表" })).toBeVisible();
    await expect(history).toContainText("阿麦（座位 1）");
    await expect(history).not.toContainText("座位 0");
    await expect(history).toContainText("Luna");
    expect(await scanAxeViolations(page, { minImpact: "serious" })).toEqual([]);
    await capture(page, "history");
  } finally {
    await Promise.all(guests.map((context) => context.close()));
  }
});
