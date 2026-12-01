"use client";

import { useEffect, useRef, useState } from "react";

import { formatMessage, message, type MessageKey } from "../../messages/zh-CN";

type SuitCode = "S" | "H" | "D" | "C";

interface ExampleCard {
  readonly rank: string;
  readonly suit: SuitCode;
}

export interface HandLadderTier {
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  readonly crown?: boolean;
  readonly num: string;
  readonly suffix: string;
  readonly nameKey: MessageKey;
  readonly enKey: MessageKey;
  readonly descKey: MessageKey;
  readonly cards: readonly ExampleCard[];
}

export const HAND_LADDER_TIERS: readonly HandLadderTier[] = [
  {
    tier: 1,
    crown: true,
    num: "1",
    suffix: "st",
    nameKey: "table.handLadder.tiers.t1.name",
    enKey: "table.handLadder.tiers.t1.en",
    descKey: "table.handLadder.tiers.t1.desc",
    cards: [
      { rank: "A", suit: "S" },
      { rank: "K", suit: "S" },
      { rank: "Q", suit: "S" },
      { rank: "J", suit: "S" },
      { rank: "10", suit: "S" },
    ],
  },
  {
    tier: 2,
    num: "2",
    suffix: "nd",
    nameKey: "table.handLadder.tiers.t2.name",
    enKey: "table.handLadder.tiers.t2.en",
    descKey: "table.handLadder.tiers.t2.desc",
    cards: [
      { rank: "9", suit: "H" },
      { rank: "8", suit: "H" },
      { rank: "7", suit: "H" },
      { rank: "6", suit: "H" },
      { rank: "5", suit: "H" },
    ],
  },
  {
    tier: 3,
    num: "3",
    suffix: "rd",
    nameKey: "table.handLadder.tiers.t3.name",
    enKey: "table.handLadder.tiers.t3.en",
    descKey: "table.handLadder.tiers.t3.desc",
    cards: [
      { rank: "A", suit: "S" },
      { rank: "A", suit: "H" },
      { rank: "A", suit: "D" },
      { rank: "A", suit: "C" },
      { rank: "K", suit: "S" },
    ],
  },
  {
    tier: 4,
    num: "4",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t4.name",
    enKey: "table.handLadder.tiers.t4.en",
    descKey: "table.handLadder.tiers.t4.desc",
    cards: [
      { rank: "7", suit: "C" },
      { rank: "7", suit: "D" },
      { rank: "7", suit: "S" },
      { rank: "10", suit: "D" },
      { rank: "10", suit: "C" },
    ],
  },
  {
    tier: 5,
    num: "5",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t5.name",
    enKey: "table.handLadder.tiers.t5.en",
    descKey: "table.handLadder.tiers.t5.desc",
    cards: [
      { rank: "A", suit: "D" },
      { rank: "J", suit: "D" },
      { rank: "9", suit: "D" },
      { rank: "6", suit: "D" },
      { rank: "2", suit: "D" },
    ],
  },
  {
    tier: 6,
    num: "6",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t6.name",
    enKey: "table.handLadder.tiers.t6.en",
    descKey: "table.handLadder.tiers.t6.desc",
    cards: [
      { rank: "9", suit: "C" },
      { rank: "8", suit: "D" },
      { rank: "7", suit: "H" },
      { rank: "6", suit: "S" },
      { rank: "5", suit: "C" },
    ],
  },
  {
    tier: 7,
    num: "7",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t7.name",
    enKey: "table.handLadder.tiers.t7.en",
    descKey: "table.handLadder.tiers.t7.desc",
    cards: [
      { rank: "Q", suit: "S" },
      { rank: "Q", suit: "H" },
      { rank: "Q", suit: "D" },
      { rank: "8", suit: "C" },
      { rank: "4", suit: "S" },
    ],
  },
  {
    tier: 8,
    num: "8",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t8.name",
    enKey: "table.handLadder.tiers.t8.en",
    descKey: "table.handLadder.tiers.t8.desc",
    cards: [
      { rank: "10", suit: "D" },
      { rank: "10", suit: "C" },
      { rank: "7", suit: "C" },
      { rank: "7", suit: "D" },
      { rank: "A", suit: "S" },
    ],
  },
  {
    tier: 9,
    num: "9",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t9.name",
    enKey: "table.handLadder.tiers.t9.en",
    descKey: "table.handLadder.tiers.t9.desc",
    cards: [
      { rank: "10", suit: "D" },
      { rank: "10", suit: "C" },
      { rank: "A", suit: "S" },
      { rank: "8", suit: "H" },
      { rank: "3", suit: "D" },
    ],
  },
  {
    tier: 10,
    num: "10",
    suffix: "th",
    nameKey: "table.handLadder.tiers.t10.name",
    enKey: "table.handLadder.tiers.t10.en",
    descKey: "table.handLadder.tiers.t10.desc",
    cards: [
      { rank: "A", suit: "S" },
      { rank: "K", suit: "D" },
      { rank: "10", suit: "D" },
      { rank: "7", suit: "C" },
      { rank: "2", suit: "S" },
    ],
  },
];

function suitSymbol(suit: SuitCode): string {
  switch (suit) {
    case "S":
      return "♠";
    case "H":
      return "♥";
    case "D":
      return "♦";
    case "C":
      return "♣";
  }
}

function ExampleCardsRow({
  cards,
  compact = false,
}: {
  readonly cards: readonly ExampleCard[];
  readonly compact?: boolean;
}) {
  return (
    <div aria-hidden="true" className="rr-rank-example-cards">
      {cards.map((card, index) => {
        const red = card.suit === "H" || card.suit === "D";
        return (
          <span
            key={`${card.rank}-${card.suit}-${index}`}
            data-red={red}
            data-compact={compact}
            className="rr-rank-example-card"
          >
            <span className="rr-rank-example-rank">{card.rank}</span>
            <span className="rr-rank-example-suit">{suitSymbol(card.suit)}</span>
          </span>
        );
      })}
    </div>
  );
}

export function DesktopHandRankingLadder({ matchedTier }: { readonly matchedTier: number | null }) {
  const [compact, setCompact] = useState(false);
  const [hoveredTier, setHoveredTier] = useState<number | null>(null);
  const [pinnedTier, setPinnedTier] = useState<number | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);

  const previewTierNumber = hoveredTier ?? pinnedTier;
  const previewItem =
    previewTierNumber === null
      ? null
      : (HAND_LADDER_TIERS.find((item) => item.tier === previewTierNumber) ?? null);
  const matchedItem =
    matchedTier === null
      ? null
      : (HAND_LADDER_TIERS.find((item) => item.tier === matchedTier) ?? null);

  useEffect(() => {
    if (previewTierNumber === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHoveredTier(null);
        setPinnedTier(null);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (asideRef.current !== null && !asideRef.current.contains(event.target as Node)) {
        setPinnedTier(null);
        setHoveredTier(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [previewTierNumber]);

  return (
    <aside
      ref={asideRef}
      data-desktop-rank-aside
      aria-label={message("table.handLadder.title")}
      onMouseLeave={() => setHoveredTier(null)}
      className="rr-rank-aside"
    >
      <button
        type="button"
        data-ladder-toggle
        aria-expanded={!compact}
        aria-label={
          compact
            ? message("table.handLadder.expandLabel")
            : message("table.handLadder.collapseLabel")
        }
        title={
          compact
            ? message("table.handLadder.expandLabel")
            : message("table.handLadder.collapseLabel")
        }
        onClick={() => setCompact((value) => !value)}
        className="rr-rank-toggle-handle"
      >
        <span aria-hidden="true">{compact ? "‹" : "›"}</span>
      </button>

      <div data-rank-ladder data-compact={compact} className="rr-rank-ladder">
        <div className="rr-rank-ladder-head">
          <div className="rr-rank-ladder-kicker">
            {message(compact ? "table.handLadder.compactTitle" : "table.handLadder.title")}
          </div>
          <div data-ladder-live-badge className="rr-rank-live-badge">
            {matchedItem === null
              ? message(
                  compact ? "table.handLadder.compactTitle" : "table.handLadder.referenceBadge",
                )
              : compact
                ? message(matchedItem.nameKey)
                : formatMessage("table.handLadder.currentPrefix", {
                    name: message(matchedItem.nameKey),
                  })}
          </div>
        </div>

        <ol className="rr-rank-list">
          {HAND_LADDER_TIERS.map((item) => {
            const active = item.tier === matchedTier;
            const name = message(item.nameKey);
            const en = message(item.enKey);
            return (
              <li key={item.tier} className="rr-rank-list-item">
                <button
                  type="button"
                  data-rank-tier={item.tier}
                  data-active={active}
                  aria-current={active ? "true" : undefined}
                  aria-label={`${item.num}${item.suffix} ${name}${active ? `（${message("table.handLadder.currentTag")}）` : ""}`}
                  onMouseEnter={() => setHoveredTier(item.tier)}
                  onFocus={() => setHoveredTier(item.tier)}
                  onBlur={() =>
                    setHoveredTier((current) => (current === item.tier ? null : current))
                  }
                  onClick={() =>
                    setPinnedTier((current) => (current === item.tier ? null : item.tier))
                  }
                  className={`rr-rank-row ${compact ? "rr-rank-row-compact" : ""} ${active ? "rr-rank-row-active" : ""}`}
                >
                  <span className="rr-rank-ord-slot" aria-hidden="true">
                    {item.crown ? (
                      <span className="rr-rank-crown">👑</span>
                    ) : (
                      <span className="rr-rank-ordinal">
                        {item.num}
                        <sup>{item.suffix}</sup>
                      </span>
                    )}
                  </span>
                  {!compact && (
                    <span className="rr-rank-copy">
                      <span className="rr-rank-name-row">
                        {active && (
                          <span className="rr-rank-current-pill">
                            {message("table.handLadder.currentTag")}
                          </span>
                        )}
                        <span className="rr-rank-name">{name}</span>
                      </span>
                      <span className="rr-rank-en">{en}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {previewItem !== null && (
        <div
          data-rank-popover
          role="region"
          aria-label={message(previewItem.nameKey)}
          className="rr-rank-popover"
        >
          <div className="rr-rank-popover-head">
            <strong className="rr-rank-popover-title">
              {previewItem.crown ? "👑 " : `${previewItem.num}${previewItem.suffix} · `}
              {message(previewItem.nameKey)}
            </strong>
            <span className="rr-rank-popover-en">{message(previewItem.enKey)}</span>
          </div>
          <ExampleCardsRow cards={previewItem.cards} />
          <p className="rr-rank-popover-desc">{message(previewItem.descKey)}</p>
        </div>
      )}
    </aside>
  );
}

export function MobileHandRankingTrigger({
  matchedTier,
  open,
  onOpen,
  triggerRef,
}: {
  readonly matchedTier: number | null;
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const matchedItem =
    matchedTier === null
      ? null
      : (HAND_LADDER_TIERS.find((item) => item.tier === matchedTier) ?? null);
  return (
    <button
      ref={triggerRef}
      type="button"
      data-mobile-ladder-trigger
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={
        matchedItem === null
          ? message("table.handLadder.title")
          : `${message("table.handLadder.title")}（${formatMessage(
              "table.handLadder.currentPrefix",
              {
                name: message(matchedItem.nameKey),
              },
            )}）`
      }
      onClick={onOpen}
      className="rr-mobile-ladder-tab"
    >
      <span aria-hidden="true" className="rr-mobile-ladder-crown">
        👑
      </span>
      <span aria-hidden="true" className="rr-rank-ordinal rr-mobile-ladder-ord">
        {matchedItem === null ? (
          "1–10"
        ) : (
          <>
            {matchedItem.num}
            <sup>{matchedItem.suffix}</sup>
          </>
        )}
      </span>
      <span className="rr-mobile-ladder-label">{message("table.handLadder.mobileTab")}</span>
    </button>
  );
}

export function MobileHandRankingDrawer({
  matchedTier,
  onClose,
}: {
  readonly matchedTier: number | null;
  readonly onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [selectedTier, setSelectedTier] = useState<number>(matchedTier ?? 1);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    closeButtonRef.current?.focus();
    return () => dialog?.close();
  }, []);

  const previewItem =
    HAND_LADDER_TIERS.find((item) => item.tier === selectedTier) ?? HAND_LADDER_TIERS[0]!;

  return (
    <dialog
      ref={dialogRef}
      data-mobile-rank-drawer
      aria-label={message("table.handLadder.title")}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="rr-rank-drawer-dialog"
    >
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="rr-rank-drawer-backdrop"
      />
      <section
        aria-label={message("table.handLadder.title")}
        className="rr-rank-ladder rr-rank-drawer-sheet"
      >
        <header className="rr-rank-drawer-head">
          <h2 className="rr-rank-drawer-title">{message("table.handLadder.title")}</h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={message("table.handLadder.closeDrawerLabel")}
            onClick={onClose}
            className="rr-rank-drawer-close"
          >
            {message("table.handLadder.closeDrawer")}
          </button>
        </header>

        <ol className="rr-rank-list">
          {HAND_LADDER_TIERS.map((item) => {
            const active = item.tier === matchedTier;
            const selected = item.tier === selectedTier;
            const name = message(item.nameKey);
            return (
              <li key={item.tier} className="rr-rank-list-item">
                <button
                  type="button"
                  data-mobile-rank-tier={item.tier}
                  data-active={active}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSelectedTier(item.tier)}
                  className={`rr-rank-row ${active ? "rr-rank-row-active" : selected ? "rr-rank-row-selected" : ""}`}
                >
                  <span className="rr-rank-ord-slot" aria-hidden="true">
                    {item.crown ? (
                      <span className="rr-rank-crown">👑</span>
                    ) : (
                      <span className="rr-rank-ordinal">
                        {item.num}
                        <sup>{item.suffix}</sup>
                      </span>
                    )}
                  </span>
                  <span className="rr-rank-copy">
                    <span className="rr-rank-name-row">
                      {active && (
                        <span className="rr-rank-current-pill">
                          {message("table.handLadder.currentTag")}
                        </span>
                      )}
                      <span className="rr-rank-name">{name}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="rr-rank-drawer-preview">
          <div className="rr-rank-popover-head">
            <strong className="rr-rank-popover-title">{message(previewItem.nameKey)}</strong>
            <span className="rr-rank-popover-en">{message(previewItem.enKey)}</span>
          </div>
          <ExampleCardsRow cards={previewItem.cards} compact />
          <p className="rr-rank-popover-desc">{message(previewItem.descKey)}</p>
        </div>
      </section>
    </dialog>
  );
}
