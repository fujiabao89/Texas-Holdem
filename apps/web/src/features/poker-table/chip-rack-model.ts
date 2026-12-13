import type { MessageKey } from "../../messages/zh-CN";

export type ChipColorClass =
  | "chip-red"
  | "chip-gold"
  | "chip-teal"
  | "chip-orange"
  | "chip-purple"
  | "chip-yellow"
  | "chip-blue"
  | "chip-black"
  | "chip-green"
  | "chip-ivory";

export interface ChipDenomination {
  readonly value: number;
  readonly label: string;
  readonly colorClass: ChipColorClass;
  readonly nameKey: MessageKey;
}

export interface DecomposedChipStack extends ChipDenomination {
  readonly count: number;
  readonly visualCount: number;
}

export const MAX_CHIP_STACKS = 5;
export const MAX_CHIPS_PER_STACK = 7;

/**
 * Standard tournament Color-Up palette (25 green -> 5M red), plus low-blind
 * 5 / 1 denominations so micro-stakes rooms (e.g. 1/2 blinds, 20 stack) render
 * exact chip values without inflating or misrepresenting small stacks.
 */
export const TOURNAMENT_CHIP_DENOMS: readonly ChipDenomination[] = [
  { value: 5_000_000, label: "5M", colorClass: "chip-red", nameKey: "table.chipRack.denoms.c5m" },
  { value: 1_000_000, label: "1M", colorClass: "chip-gold", nameKey: "table.chipRack.denoms.c1m" },
  {
    value: 500_000,
    label: "500K",
    colorClass: "chip-teal",
    nameKey: "table.chipRack.denoms.c500k",
  },
  {
    value: 100_000,
    label: "100K",
    colorClass: "chip-orange",
    nameKey: "table.chipRack.denoms.c100k",
  },
  { value: 25_000, label: "25K", colorClass: "chip-purple", nameKey: "table.chipRack.denoms.c25k" },
  { value: 5_000, label: "5K", colorClass: "chip-red", nameKey: "table.chipRack.denoms.c5k" },
  { value: 1_000, label: "1K", colorClass: "chip-yellow", nameKey: "table.chipRack.denoms.c1k" },
  { value: 500, label: "500", colorClass: "chip-blue", nameKey: "table.chipRack.denoms.c500" },
  { value: 100, label: "100", colorClass: "chip-black", nameKey: "table.chipRack.denoms.c100" },
  { value: 25, label: "25", colorClass: "chip-green", nameKey: "table.chipRack.denoms.c25" },
  { value: 5, label: "5", colorClass: "chip-orange", nameKey: "table.chipRack.denoms.c5" },
  { value: 1, label: "1", colorClass: "chip-ivory", nameKey: "table.chipRack.denoms.c1" },
];

/**
 * Pure Auto Color-Up decomposition:
 * - Hard-caps horizontal columns at <= 5 stacks and vertical height at <= 7 discs
 *   regardless of stack magnitude (from 20 up to 500K, 10M or MAX_SAFE_INTEGER).
 */
export function decomposeTournamentChips(stack: number): readonly DecomposedChipStack[] {
  let remaining = Math.max(0, Math.floor(stack));
  if (remaining === 0) return [];
  const stacks: DecomposedChipStack[] = [];
  for (const denom of TOURNAMENT_CHIP_DENOMS) {
    if (stacks.length >= MAX_CHIP_STACKS) break;
    const count = Math.floor(remaining / denom.value);
    if (count > 0) {
      stacks.push({
        ...denom,
        count,
        visualCount: Math.min(count, MAX_CHIPS_PER_STACK),
      });
      remaining -= count * denom.value;
    }
  }
  return stacks;
}

export function formatChipCountBadge(count: number): string {
  return count > 999 ? "×999+" : `×${count}`;
}

export function formatChipRackTotal(stack: number): string {
  if (stack >= 100_000_000) {
    const yi = stack / 100_000_000;
    return stack >= 1_000_000_000_000
      ? stack.toExponential(2)
      : `${yi.toFixed(1).replace(/\.0$/, "")}亿`;
  }
  return stack.toLocaleString("zh-CN");
}
