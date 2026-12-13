import { describe, expect, it } from "vitest";

import {
  decomposeTournamentChips,
  formatChipCountBadge,
  MAX_CHIP_STACKS,
  MAX_CHIPS_PER_STACK,
} from "./chip-rack-model";

describe("TEX-69 decomposeTournamentChips (Auto Color-Up)", () => {
  it("decomposes a standard 9,950 tournament stack into the 5 classic denominations", () => {
    const stacks = decomposeTournamentChips(9_950);
    expect(
      stacks.map((s) => ({ value: s.value, count: s.count, visualCount: s.visualCount })),
    ).toEqual([
      { value: 5_000, count: 1, visualCount: 1 },
      { value: 1_000, count: 4, visualCount: 4 },
      { value: 500, count: 1, visualCount: 1 },
      { value: 100, count: 4, visualCount: 4 },
      { value: 25, count: 2, visualCount: 2 },
    ]);
  });

  it("auto colors up 500,000 and 10,000,000 stacks while respecting <=5 columns and <=7 discs", () => {
    for (const amount of [20, 990, 10_000, 497_500, 500_000, 10_000_000, Number.MAX_SAFE_INTEGER]) {
      const stacks = decomposeTournamentChips(amount);
      expect(stacks.length).toBeGreaterThan(0);
      expect(stacks.length).toBeLessThanOrEqual(MAX_CHIP_STACKS);
      for (const item of stacks) {
        expect(item.visualCount).toBeGreaterThanOrEqual(1);
        expect(item.visualCount).toBeLessThanOrEqual(MAX_CHIPS_PER_STACK);
      }
    }

    const halfMillion = decomposeTournamentChips(500_000);
    expect(halfMillion[0]?.label).toBe("500K");

    const tenMillion = decomposeTournamentChips(10_000_000);
    expect(tenMillion).toHaveLength(1);
    expect(tenMillion[0]).toMatchObject({ label: "5M", count: 2, visualCount: 2 });
  });

  it("returns empty stacks when all-in or eliminated (stack === 0) and caps huge count badges", () => {
    expect(decomposeTournamentChips(0)).toEqual([]);
    expect(formatChipCountBadge(12)).toBe("×12");
    expect(formatChipCountBadge(12_000)).toBe("×999+");
  });
});
