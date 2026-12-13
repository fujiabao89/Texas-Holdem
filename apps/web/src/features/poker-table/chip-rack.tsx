"use client";

import { useEffect, useState, type ReactNode } from "react";

import { formatMessage, message } from "../../messages/zh-CN";
import type { ProjectionStore } from "../../state/projection-store";
import {
  decomposeTournamentChips,
  formatChipCountBadge,
  formatChipRackTotal,
} from "./chip-rack-model";

interface ChipDelta {
  readonly key: string;
  readonly amount: number;
}

export function TournamentChipRack({
  projection,
  viewerPlayerId,
  stack,
  eliminated,
  canQuickAdd,
  reducedMotion,
  onQuickAddChip,
  mobileAccessory,
}: {
  readonly projection: ProjectionStore;
  readonly viewerPlayerId: string;
  readonly stack: number;
  readonly eliminated: boolean;
  readonly canQuickAdd: boolean;
  readonly reducedMotion: boolean;
  readonly onQuickAddChip: (chipValue: number) => void;
  readonly mobileAccessory?: ReactNode;
}) {
  const [delta, setDelta] = useState<ChipDelta | null>(null);

  useEffect(() => {
    return projection.subscribeAcceptedGameEvents(({ message: envelope }) => {
      const { event, sequence } = envelope.payload;
      if (
        (event.type === "BLIND_POSTED" ||
          event.type === "PLAYER_CALLED" ||
          event.type === "PLAYER_BET" ||
          event.type === "PLAYER_RAISED" ||
          event.type === "PLAYER_ALL_IN") &&
        event.payload.playerId === viewerPlayerId &&
        event.payload.amount > 0
      ) {
        setDelta({ key: sequence, amount: event.payload.amount });
      }
    });
  }, [projection, viewerPlayerId]);

  const stacks = decomposeTournamentChips(stack);
  const fullStackText = stack.toLocaleString("zh-CN");

  return (
    <section
      data-chip-rack
      aria-label={message("table.chipRack.label")}
      className="rr-chip-rack-panel"
    >
      <div className="rr-chip-rack-inner">
        <div className="rr-chip-rack-core">
          {delta !== null && (
            <span
              key={delta.key}
              data-chip-delta
              aria-hidden="true"
              onAnimationEnd={() => setDelta(null)}
              className={`rr-chip-delta ${reducedMotion ? "rr-chip-delta-static" : "rr-chip-delta-pop"}`}
            >
              -{delta.amount.toLocaleString("zh-CN")}
            </span>
          )}
          <div data-chip-stacks className="rr-chip-stacks-stage">
            {stacks.length === 0 ? (
              <span data-chip-empty className="rr-chip-empty-pill">
                {message(
                  eliminated ? "table.chipRack.emptyEliminated" : "table.chipRack.emptyAllIn",
                )}
              </span>
            ) : (
              stacks.map((item) => {
                const name = message(item.nameKey);
                const discStack = (
                  <>
                    <span className="rr-chip-column" aria-hidden="true">
                      {Array.from({ length: item.visualCount }, (_, index) => (
                        <span
                          key={index}
                          data-chip-disc
                          className={`rr-clay-chip ${item.colorClass}`}
                        >
                          {index === item.visualCount - 1 && (
                            <span className="rr-clay-chip-label">{item.label}</span>
                          )}
                        </span>
                      ))}
                    </span>
                    <span className="rr-chip-count-badge" aria-hidden="true">
                      {formatChipCountBadge(item.count)}
                    </span>
                  </>
                );

                return canQuickAdd ? (
                  <button
                    key={item.value}
                    type="button"
                    data-chip-denom={item.value}
                    aria-label={formatMessage("table.chipRack.stackActionLabel", {
                      name,
                      count: item.count.toLocaleString("zh-CN"),
                      value: item.value.toLocaleString("zh-CN"),
                    })}
                    title={formatMessage("table.chipRack.stackActionLabel", {
                      name,
                      count: item.count.toLocaleString("zh-CN"),
                      value: item.value.toLocaleString("zh-CN"),
                    })}
                    onClick={() => onQuickAddChip(item.value)}
                    className="rr-chip-stack-btn"
                  >
                    {discStack}
                  </button>
                ) : (
                  <div
                    key={item.value}
                    data-chip-denom={item.value}
                    role="img"
                    aria-label={formatMessage("table.chipRack.stackStaticLabel", {
                      name,
                      count: item.count.toLocaleString("zh-CN"),
                    })}
                    title={formatMessage("table.chipRack.stackStaticLabel", {
                      name,
                      count: item.count.toLocaleString("zh-CN"),
                    })}
                    className="rr-chip-stack-static"
                  >
                    {discStack}
                  </div>
                );
              })
            )}
          </div>
          <div
            className="rr-chip-rack-caption"
            title={`${message("table.chipRack.myChips")} ${fullStackText}`}
          >
            <strong data-chip-rack-total className="rr-chip-rack-total">
              {formatMessage("table.chipRack.myChipsAmount", {
                amount: formatChipRackTotal(stack),
              })}
            </strong>
            {canQuickAdd && (
              <span className="rr-chip-rack-hint">{message("table.chipRack.quickRaiseHint")}</span>
            )}
          </div>
        </div>
        {mobileAccessory}
      </div>
    </section>
  );
}
