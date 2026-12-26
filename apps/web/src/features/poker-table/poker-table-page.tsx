"use client";

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import type { Card, ErrorCode, GameSnapshot, SubmitAction } from "@texas-holdem/protocol";

import {
  clampWager,
  quickAmounts,
  wagerRange,
  wagerStep,
  type WagerRange,
} from "../betting/amounts";
import { ClubAvatar, ClubCard, ClubIcon } from "../../components/club-art";
import { SettingsDialog } from "../settings/settings-page-content";
import { HandHistoryDrawer } from "../hand-history/hand-history-drawer";
import { errorMessage, formatMessage, message, type MessageKey } from "../../messages/zh-CN";
import { useAudioController } from "../../audio/use-audio-controller";
import { useTableCues } from "../../audio/use-table-cues";
import { animationTimings, visualTimings } from "../../animations/timings";
import { useTablePresentation } from "../../animations/use-table-presentation";
import type {
  HoleDealPresentation,
  OutcomeEvent,
  PresentationOverlay as PresentationOverlayState,
} from "../../animations/animation-queue";
import {
  blocksTableSubmission,
  matchesActionOpportunity,
  type PendingCommand as TransportPendingCommand,
} from "../../protocol/websocket-transport";
import type { ClockProjection, AppliedHandEvent } from "../../state/projection-store";
import { estimatedServerNow, submissionTimeRemaining } from "../../state/server-clock";
import { useProjectionState } from "../../state/use-projection-state";
import { useLobbyConnection, useRoomClient } from "../lobby/room-client";
import { TournamentChipRack } from "./chip-rack";
import {
  actionFeedback,
  awardedTo,
  feedbackFlight,
  potName,
  publicHandRankName,
  publicPlayerName,
  relativeCenter,
  type Point,
} from "./event-feedback";
import {
  HAND_LADDER_TIERS,
  DesktopHandRankingLadder,
  MobileHandRankingDrawer,
  MobileHandRankingTrigger,
} from "./hand-ranking-ladder";
import {
  canSubmitTableAction,
  seatBadges,
  tableLayout,
  tableSeatSlots,
  tableSeats,
  type SeatBadge,
  type TableLayout,
} from "./table-state";

type AmountMode = WagerRange["kind"] | null;
type TerminalError = Extract<
  ErrorCode,
  "AUTH_FAILED" | "UNSUPPORTED_PROTOCOL_VERSION" | "SESSION_REPLACED"
>;

export function PokerTablePage({ roomId }: { readonly roomId: string }) {
  const { projection, tokens, websocket, connectionState } = useRoomClient();
  const state = useProjectionState(projection);
  const [audio, soundEnabled, setSoundEnabled] = useAudioController();
  useTableCues(projection, connectionState, audio);
  const presentation = useTablePresentation(
    projection,
    websocket,
    (event, options) => audio.playEvent(event, options),
    () => audio.cancelPending(),
  );
  const [pending, setPending] = useState<TransportPendingCommand | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [retryCommand, setRetryCommand] = useState<TransportPendingCommand | null>(null);
  const [amountMode, setAmountMode] = useState<AmountMode>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [showExactInput, setShowExactInput] = useState(false);
  const [exactAmount, setExactAmount] = useState("");
  const [allInConfirmSequence, setAllInConfirmSequence] = useState<string | null>(null);
  const [terminalError, setTerminalError] = useState<TerminalError | null>(null);
  const [tableElement, setTableElement] = useState<HTMLDivElement | null>(null);
  const [deckElement, setDeckElement] = useState<HTMLDivElement | null>(null);
  const wasDisconnected = useRef(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasHistoryOpen = useRef(false);
  const [mobileLadderOpen, setMobileLadderOpen] = useState(false);
  const mobileLadderButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileLadderOpen = useRef(false);
  // sessionStorage is deliberately client-only. Keep SSR and hydration output
  // identical until React has switched to the browser snapshot.
  const isBrowser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const headingSlot = useSyncExternalStore(subscribeNever, getTableHeadingSlot, () => null);
  const actionsSlot = useSyncExternalStore(subscribeNever, getTableActionsSlot, () => null);

  useLobbyConnection(roomId);

  useEffect(() => {
    if (connectionState !== "CONNECTED") wasDisconnected.current = true;
    else if (wasDisconnected.current) {
      wasDisconnected.current = false;
      setFeedback(message("table.reconnected"));
    }
  }, [connectionState]);
  // Closing the drawer returns focus to its opener (docs/05 §7.6 dialog rule).
  useEffect(() => {
    if (wasHistoryOpen.current && !historyOpen) historyButtonRef.current?.focus();
    wasHistoryOpen.current = historyOpen;
  }, [historyOpen]);
  useEffect(() => {
    if (wasMobileLadderOpen.current && !mobileLadderOpen) mobileLadderButtonRef.current?.focus();
    wasMobileLadderOpen.current = mobileLadderOpen;
  }, [mobileLadderOpen]);

  useEffect(
    () =>
      websocket.subscribeCommandResults((next, result) => {
        if (pending?.requestId !== next.requestId) return;
        setPending(next);
        if (result.status === "REJECTED") {
          setFeedback(errorMessage(result.error?.code ?? "INVALID_MESSAGE"));
          setRetryCommand(
            result.error?.retryable && result.error.code !== "STALE_GAME_STATE" ? next : null,
          );
        } else {
          setFeedback(message("table.actionAccepted"));
        }
      }),
    [pending?.requestId, websocket],
  );

  useEffect(
    () =>
      websocket.subscribeProtocolErrors((code) => {
        setFeedback(errorMessage(code));
        if (
          code === "AUTH_FAILED" ||
          code === "UNSUPPORTED_PROTOCOL_VERSION" ||
          code === "SESSION_REPLACED"
        )
          setTerminalError(code);
      }),
    [websocket],
  );

  const canonicalGame = state.game;
  const presentationMatchesHand =
    presentation.game === null ||
    (presentation.game.tournamentId === canonicalGame?.tournamentId &&
      presentation.game.handId === canonicalGame.handId);
  const hasPendingCommand = blocksTableSubmission(pending, canonicalGame);
  const visibleFeedback =
    pending?.status === "SENDING" &&
    !hasPendingCommand &&
    feedback === message("table.actionPending")
      ? message("table.actionStateUpdated")
      : feedback;
  const timeAvailable = useSubmissionWindow(state.clock);
  const deadlineAvailable = useSubmissionWindow(state.clock, false);
  const opportunityAvailable =
    presentationMatchesHand &&
    canSubmitTableAction(canonicalGame, connectionState, state.actionsDisabled, hasPendingCommand);
  const submitEnabled = opportunityAvailable && timeAvailable;
  const timeBankEnabled =
    opportunityAvailable &&
    deadlineAvailable &&
    state.clock?.actionDeadline != null &&
    state.clock.timeBankRemainingMs > 0;
  const legal =
    submitEnabled || timeBankEnabled ? (canonicalGame?.viewer.legalActions ?? null) : null;
  const range = legal === null || !submitEnabled ? null : wagerRange(legal);
  const rangeForMode = range !== null && range.kind === amountMode ? range : null;

  const submit = (action: SubmitAction) => {
    if (canonicalGame === null || !submitEnabled) return;
    if (!hasSubmissionTime(projection.getSnapshot().clock)) return;
    try {
      const command = websocket.prepareSubmitAction(
        canonicalGame.tournamentId,
        canonicalGame.sequence,
        action,
      );
      websocket.send(command);
      setPending(command);
      setRetryCommand(null);
      setFeedback(message("table.actionPending"));
    } catch {
      setFeedback(message("table.connectionDisconnected"));
    }
  };
  const retry = () => {
    if (
      retryCommand === null ||
      !submitEnabled ||
      !matchesActionOpportunity(retryCommand, canonicalGame) ||
      !hasSubmissionTime(projection.getSnapshot().clock)
    )
      return;
    try {
      const command = { ...retryCommand, status: "SENDING" as const, appliedSequence: undefined };
      websocket.send(command);
      setPending(command);
      setRetryCommand(null);
      setFeedback(message("table.actionPending"));
    } catch {
      setFeedback(message("table.connectionDisconnected"));
    }
  };
  const chooseAmount = (
    next: number,
    nextMode: AmountMode = amountMode,
    closeExactInput = true,
  ) => {
    if (rangeForMode === null && !(range !== null && range.kind === nextMode)) return;
    const effectiveRange = rangeForMode ?? range!;
    setAmount(clampWager(next, effectiveRange));
    setAmountMode(effectiveRange.kind);
    if (closeExactInput) setShowExactInput(false);
    setAllInConfirmSequence(null);
  };
  const quickAddChip = (chipValue: number) => {
    if (!submitEnabled || range === null) return;
    const baseAmount =
      rangeForMode !== null ? clampWager(amount ?? rangeForMode.min, rangeForMode) : range.min;
    setAmountMode(range.kind);
    setAmount(clampWager(baseAmount + chipValue, range));
    setShowExactInput(false);
    setAllInConfirmSequence(null);
  };

  if (!isBrowser)
    return (
      <TableFrame>
        <p aria-live="polite">{message("table.loading")}</p>
      </TableFrame>
    );
  if (state.room?.status === "CLOSED")
    return (
      <TableFrame>
        <p role="alert">{message("table.roomClosed")}</p>
        <Link className="underline" href="/">
          {message("room.back")}
        </Link>
      </TableFrame>
    );
  if (tokens.get(roomId) === null)
    return (
      <TableFrame>
        <p role="alert">{message("table.missingSession")}</p>
        <Link className="underline" href="/join">
          {message("room.joinTitle")}
        </Link>
      </TableFrame>
    );
  if (connectionState === "STOPPED") {
    if (terminalError === "UNSUPPORTED_PROTOCOL_VERSION")
      return (
        <TableFrame>
          <p role="alert">{errorMessage(terminalError)}</p>
          <a className="underline" href={`/room/${roomId}/table`}>
            {message("table.refresh")}
          </a>
        </TableFrame>
      );
    return (
      <TableFrame>
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-replaced-title"
          className="mx-auto grid max-w-xl gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h1 id="session-replaced-title" className="text-xl font-bold">
            {message("table.sessionReplacedTitle")}
          </h1>
          <p>{message("table.sessionReplacedDescription")}</p>
          <div className="flex flex-wrap gap-3">
            <Link className={buttonClass} href="/">
              {message("room.back")}
            </Link>
            <button
              className={buttonClass}
              onClick={() => {
                const token = tokens.get(roomId);
                if (token !== null) websocket.connect(roomId, token);
              }}
            >
              {message("table.takeOverHere")}
            </button>
          </div>
        </section>
      </TableFrame>
    );
  }
  if (
    state.room !== null &&
    state.room.roomId === roomId &&
    !state.room.players.some((player) => player.playerId === tokens.getPlayerId(roomId))
  )
    return (
      <TableFrame>
        <p role="alert">{message("table.removed")}</p>
        <Link className="underline" href="/">
          {message("room.back")}
        </Link>
      </TableFrame>
    );
  if (canonicalGame === null || state.room?.roomId !== roomId)
    return (
      <TableFrame>
        <p aria-live="polite">{message("table.loading")}</p>
      </TableFrame>
    );

  const game = presentation.game ?? canonicalGame;

  const seatSlots = tableSeatSlots(game);
  // Density follows the occupied-seat count: physical Seats may be non-contiguous
  // (the room lets a player CHANGE_SEAT into any free Seat), so keying the
  // crowded layout on seat numbers would pick the wrong geometry.
  const occupiedSeats = game.players.filter(
    (player) => player.seat >= 0 && player.seat < 10,
  ).length;
  const alivePlayers = canonicalGame.players.filter(
    (player) => player.pokerStatus === "ACTIVE" || player.pokerStatus === "EXIT_PENDING",
  ).length;
  const handNumber = resolveHandNumber(canonicalGame, state.currentHandEvents);
  const viewerPlayer =
    canonicalGame.players.find((player) => player.playerId === canonicalGame.viewer.playerId) ??
    null;
  const viewerEliminated =
    canonicalGame.viewer.role === "ELIMINATED_SPECTATOR" ||
    viewerPlayer?.pokerStatus === "ELIMINATED" ||
    viewerPlayer?.pokerStatus === "WITHDRAWN";
  const stagedViewerDeal =
    presentation.holeDeal !== null && game.handId === presentation.holeDeal.handId;
  const displayedHandTier = stagedViewerDeal ? null : (game.viewer.currentHandTier ?? null);

  const viewerTier = HAND_LADDER_TIERS.find((entry) => entry.tier === displayedHandTier);
  const lastActions = seatActions(game, state.currentHandEvents);

  return (
    <TableFrame reducedMotion={presentation.reducedMotion} layout={tableLayout(occupiedSeats)}>
      {headingSlot !== null &&
        createPortal(
          <div className="table-heading">
            <h1 className="sr-only">{message("table.title")}</h1>
            <div data-match-pill className="rr-header-match-pill">
              {handNumber !== null && (
                <span data-match-hand className="rr-match-segment rr-match-hand">
                  <span className="rr-match-desktop">
                    {formatMessage("table.header.handNumber", { number: handNumber })}
                  </span>
                  <span className="rr-match-mobile">
                    {formatMessage("table.header.handNumberCompact", { number: handNumber })}
                  </span>
                </span>
              )}
              <span data-match-blinds className="rr-match-segment rr-match-blinds">
                <span className="rr-match-desktop">
                  {formatMessage("table.blinds", {
                    small: canonicalGame.blindLevel.smallBlind.toLocaleString("zh-CN"),
                    big: canonicalGame.blindLevel.bigBlind.toLocaleString("zh-CN"),
                  })}
                </span>
                <span className="rr-match-mobile">
                  {formatMessage("table.header.blindsCompact", {
                    small: canonicalGame.blindLevel.smallBlind.toLocaleString("zh-CN"),
                    big: canonicalGame.blindLevel.bigBlind.toLocaleString("zh-CN"),
                  })}
                </span>
              </span>
              <span data-match-alive className="rr-match-segment rr-match-alive">
                {formatMessage("table.header.alive", {
                  alive: alivePlayers,
                  total: canonicalGame.players.length,
                })}
              </span>
            </div>
          </div>,
          headingSlot,
        )}
      {actionsSlot !== null &&
        createPortal(
          <div className="table-header-actions">
            <div className="rr-header-tool-capsule">
              <button
                className="rr-header-tool-btn"
                aria-label={message("history.open")}
                title={message("history.open")}
                onClick={() => setHistoryOpen(true)}
                ref={historyButtonRef}
                type="button"
              >
                <ClubIcon className="club-table-art" name="history" size={19} />
                <span className="club-table-art">{message("history.open")}</span>
                <svg
                  aria-hidden="true"
                  className="rr-header-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
                <span className="rr-header-tool-label">{message("table.header.historyShort")}</span>
              </button>
              <button
                className="rr-header-tool-btn rr-header-tool-sound"
                aria-label={message("table.soundLabel")}
                aria-pressed={soundEnabled}
                title={soundEnabled ? message("table.soundOn") : message("table.soundOff")}
                onClick={() => {
                  void audio.unlock();
                  setSoundEnabled(!soundEnabled);
                }}
                type="button"
              >
                {soundEnabled ? (
                  <svg
                    aria-hidden="true"
                    className="rr-header-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg
                    aria-hidden="true"
                    className="rr-header-icon rr-header-icon-muted"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </button>
              <Link
                className="rr-header-tool-btn"
                href="/settings"
                onNavigate={(event) => {
                  if (!window.matchMedia(desktopQuery).matches) return;
                  event.preventDefault();
                  setPreferencesOpen(true);
                }}
                aria-label={message("navigation.settings")}
                title={message("navigation.settings")}
              >
                <svg
                  aria-hidden="true"
                  className="rr-header-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span className="rr-header-tool-label">{message("table.header.rulesShort")}</span>
              </Link>
              <Link
                className="rr-header-tool-btn club-table-art"
                href="/"
                title={message("room.back")}
                aria-label={message("room.back")}
              >
                <ClubIcon name="exit" />
              </Link>
            </div>
            <ConnectionStatus connectionState={connectionState} syncing={state.actionsDisabled} />
          </div>,
          actionsSlot,
        )}
      <div className="rr-table-workspace">
        <div className="rr-table-main-col">
          {canonicalGame.viewer.role === "ELIMINATED_SPECTATOR" && (
            <p
              className="rr-spectator-banner mx-auto w-full max-w-5xl rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs text-amber-900"
              role="status"
            >
              {message("spectator.banner")}
              <Link className="ml-2 underline" href="/">
                {message("spectator.exit")}
              </Link>
            </p>
          )}
          <section
            className="table-stage relative mx-auto w-full"
            aria-label={message("table.title")}
          >
            <DealerDeck onElement={setDeckElement} />
            <div
              ref={setTableElement}
              data-hand-id={game.handId ?? undefined}
              data-presentation-mode={presentation.mode}
              className="rr-table-felt table-presentation relative mx-auto rounded-[46%] border-[10px] border-[#172029] bg-[#00795d] shadow-[0_22px_45px_rgba(10,45,35,0.22)] sm:border-[18px]"
            >
              <div
                aria-hidden="true"
                className="table-stitch absolute inset-[4%] rounded-[46%] border border-emerald-300/25 bg-[radial-gradient(ellipse_at_center,rgba(20,148,111,0.28),transparent_65%)]"
              />
              <div className="table-center-info absolute left-1/2 top-[31%] z-20 flex -translate-x-1/2 items-center gap-2 text-center sm:top-[34%]">
                <span className="table-phase rounded-full bg-emerald-100/35 px-2.5 py-1 text-[10px] font-semibold text-emerald-50 backdrop-blur sm:px-3 sm:text-xs">
                  {phaseName(game.handPhase)}
                </span>
                <span
                  data-pot-total
                  data-pot-index={game.pots.length === 1 ? 0 : undefined}
                  data-awarded={
                    game.pots.length === 1 &&
                    presentation.overlay?.event.type === "POT_AWARDED" &&
                    presentation.overlay.event.payload.potIndex === 0
                  }
                  className="table-pot-total rounded-full bg-amber-300/85 px-2.5 py-1 text-[10px] font-bold text-amber-950 shadow-sm sm:px-3 sm:text-xs"
                >
                  <span className="club-table-art club-pot-chips" aria-hidden="true">
                    <ChipPile count={4} />
                    <ChipPile count={6} />
                    <ChipPile count={2} />
                  </span>
                  <span className="table-pot-label">{message("table.pot")}</span>
                  <strong>
                    {game.pots
                      .reduce((total, pot) => total + pot.amount, 0)
                      .toLocaleString("zh-CN")}
                  </strong>
                </span>
                <span
                  className="table-actor-caption text-[10px] font-medium text-emerald-100/75"
                  title={`${message("table.currentActor")}：${presentationMatchesHand ? (actorName(canonicalGame) ?? message("table.waiting")) : message("table.waiting")}`}
                >
                  <span>{message("table.currentActor")}：</span>
                  <span className="font-semibold text-white">
                    {presentationMatchesHand
                      ? (actorName(canonicalGame) ?? message("table.waiting"))
                      : message("table.waiting")}
                  </span>
                </span>
              </div>
              <div
                className="table-board-zone absolute left-1/2 top-1/2 z-20 w-[94%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-emerald-100/10 bg-emerald-100/20 p-2.5 shadow-inner sm:w-auto sm:p-3"
                aria-label={message("table.board")}
              >
                <p className="sr-only">{message("table.board")}</p>
                <CommunityCards
                  cards={game.board}
                  overlay={presentation.overlay}
                  deckElement={deckElement}
                />
              </div>
              {game.pots.length > 1 && (
                <div
                  className="table-pot-list absolute left-1/2 top-[63%] z-20 flex w-[68%] -translate-x-1/2 flex-wrap justify-center gap-1"
                  aria-label={message("table.pot")}
                >
                  {game.pots.map((pot, index) => (
                    <span
                      data-pot-index={index}
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold sm:text-[11px] ${presentation.overlay?.event.type === "POT_AWARDED" && presentation.overlay.event.payload.potIndex === index ? "border-amber-200 bg-amber-100 text-amber-950" : "border-emerald-100/25 bg-emerald-950/65 text-emerald-50"}`}
                      key={index}
                    >
                      {potName(index)} · {pot.amount}
                    </span>
                  ))}
                </div>
              )}
              <div
                data-muck
                className="pointer-events-none absolute left-0 -top-6 rounded-lg border border-dashed border-emerald-100/20 px-2 py-1 text-[8px] text-emerald-100/60 sm:text-[10px]"
                aria-label={message("table.feedback.muck")}
              >
                {message("table.feedback.muck")}
              </div>
              <div className="absolute inset-0 z-30" aria-label={message("room.seats")}>
                {tableSeats(game).map((player, seat) => (
                  <SeatCard
                    game={game}
                    currentActorPlayerId={
                      presentationMatchesHand ? canonicalGame.currentActorPlayerId : null
                    }
                    clock={presentationMatchesHand ? state.clock : null}
                    holeDeal={presentation.holeDeal}
                    revealedPlayerIds={presentation.revealedPlayerIds}
                    overlay={presentation.overlay}
                    room={state.room}
                    player={player}
                    seat={seat}
                    slot={seatSlots[seat] ?? null}
                    lastAction={player === null ? undefined : lastActions.get(player.playerId)}
                    tierName={
                      player?.playerId === game.viewer.playerId && viewerTier
                        ? message(viewerTier.nameKey)
                        : null
                    }
                    key={seat}
                  />
                ))}
              </div>
              <div
                className="table-bets pointer-events-none absolute inset-0 z-20"
                aria-label={message("table.streetBet")}
              >
                {game.players
                  .filter((player) => player.streetBet > 0)
                  .map((player) => {
                    const slot = seatSlots[player.seat];
                    return slot === null || slot === undefined ? null : (
                      <span
                        data-seat-bet={player.seat}
                        data-seat-slot={slot}
                        style={seatPosition(slot)}
                        className="table-seat-bet"
                        aria-label={`${player.displayName}，${message("table.streetBet")} ${player.streetBet}`}
                        key={player.playerId}
                      >
                        <span aria-hidden="true" className="table-bet-chip" />
                        <ChipPile count={3} />
                        {player.streetBet.toLocaleString("zh-CN")}
                      </span>
                    );
                  })}
              </div>
              {presentation.overlay !== null && (
                <PresentationOverlay
                  overlay={presentation.overlay}
                  boardCards={game.board}
                  game={game}
                  tableElement={tableElement}
                  deckElement={deckElement}
                  key={presentation.overlay.eventKey}
                />
              )}
            </div>
            <div className="rr-bottom-hud">
              <TournamentChipRack
                projection={projection}
                viewerPlayerId={canonicalGame.viewer.playerId}
                stack={viewerPlayer?.stack ?? 0}
                eliminated={viewerEliminated}
                canQuickAdd={submitEnabled && range !== null}
                reducedMotion={presentation.reducedMotion}
                onQuickAddChip={quickAddChip}
                mobileAccessory={
                  <MobileHandRankingTrigger
                    matchedTier={displayedHandTier}
                    open={mobileLadderOpen}
                    onOpen={() => setMobileLadderOpen(true)}
                    triggerRef={mobileLadderButtonRef}
                  />
                }
              />
              <div className="rr-action-dock-slot">
                {legal !== null && (
                  <div
                    data-action-hand-id={canonicalGame.handId ?? undefined}
                    className="table-action-dock"
                  >
                    <BettingControls
                      game={canonicalGame}
                      legal={legal}
                      actionsEnabled={submitEnabled}
                      timeBankEnabled={timeBankEnabled}
                      rangeForMode={rangeForMode}
                      amount={amount}
                      showExactInput={showExactInput}
                      exactAmount={exactAmount}
                      allInConfirm={allInConfirmSequence === canonicalGame.sequence}
                      onAction={submit}
                      onSelectMode={(mode) => {
                        setAmountMode(mode);
                        setAmount(range?.kind === mode ? range.min : null);
                        setShowExactInput(false);
                        setAllInConfirmSequence(null);
                      }}
                      onChooseAmount={chooseAmount}
                      onExactChange={(value) => {
                        setExactAmount(value);
                        setAllInConfirmSequence(null);
                      }}
                      onToggleExact={() => setShowExactInput((value) => !value)}
                      onSetAllInConfirm={(value) =>
                        setAllInConfirmSequence(value ? canonicalGame.sequence : null)
                      }
                      onUseTimeBank={() => {
                        if (
                          !timeBankEnabled ||
                          !hasSubmissionTime(projection.getSnapshot().clock, false)
                        )
                          return;
                        const command = websocket.prepareCommand({
                          type: "USE_TIME_BANK",
                          payload: {
                            tournamentId: canonicalGame.tournamentId,
                            expectedSequence: canonicalGame.sequence,
                          },
                        });
                        try {
                          websocket.send(command);
                          setPending(command);
                          setFeedback(message("table.actionPending"));
                        } catch {
                          setFeedback(message("table.connectionDisconnected"));
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
            <div className="table-post-hand mx-auto w-full max-w-3xl">
              <HandOutcomeSummary events={presentation.outcomeEvents} game={game} />
              {canonicalGame.tournamentStatus === "FINISHED" && (
                <RankingSummary game={canonicalGame} />
              )}
              {canonicalGame.tournamentStatus === "FINISHED" && (
                <Link
                  className="mx-auto mt-2 block w-fit rounded-xl bg-emerald-700 px-4 py-2 text-center text-sm font-bold text-white shadow-sm hover:bg-emerald-800"
                  href={`/room/${roomId}/result/${canonicalGame.tournamentId}`}
                >
                  {message("result.view")}
                </Link>
              )}
            </div>
          </section>
          <section
            className="table-clock-bar mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-center text-xs shadow-sm"
            aria-labelledby="clock-heading"
          >
            <h2 id="clock-heading" className="sr-only">
              {message("table.timeBank")}
            </h2>
            <ClockStatus
              hasActor={presentationMatchesHand && canonicalGame.currentActorPlayerId !== null}
              clock={presentationMatchesHand ? state.clock : null}
            />
          </section>
          <div className="table-notices mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-amber-900">
            <span className="table-landscape-hint">{message("table.landscapeHint")}</span>
            {state.actionsDisabled && (
              <span className="rounded bg-amber-50 px-2 py-1" role="status">
                {message("table.syncing")}
              </span>
            )}
            {presentation.notice === "SYNCED" && (
              <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-900" role="status">
                {message("table.progressSynced")}
              </span>
            )}
            {connectionState !== "CONNECTED" && (
              <span className="rounded bg-amber-50 px-2 py-1" role="status" aria-live="polite">
                {message("table.reconnectingNotice")}
              </span>
            )}
            {ownPokerStatus(state.room, canonicalGame.viewer.playerId) === "EXIT_PENDING" && (
              <span className="rounded bg-amber-50 px-2 py-1" role="status">
                {message("table.exitPendingNotice")}
              </span>
            )}
            {ownPokerStatus(state.room, canonicalGame.viewer.playerId) === "WITHDRAWN" && (
              <span className="rounded bg-slate-100 px-2 py-1 text-slate-700" role="status">
                {message("table.withdrawnNotice")}
              </span>
            )}
            {hasPendingCommand && (
              <span className="text-neutral-600" aria-live="polite">
                {message("table.actionPending")}
              </span>
            )}
            {visibleFeedback !== null && (
              <span
                className="rounded bg-neutral-100 px-2 py-1 text-neutral-700"
                role="status"
                aria-live="polite"
              >
                {visibleFeedback}
              </span>
            )}
            {retryCommand !== null && matchesActionOpportunity(retryCommand, canonicalGame) && (
              <button className={buttonClass} disabled={!submitEnabled} onClick={retry}>
                {message("table.retry")}
              </button>
            )}
          </div>
        </div>
        <DesktopHandRankingLadder matchedTier={displayedHandTier} />
      </div>
      {mobileLadderOpen && (
        <MobileHandRankingDrawer
          matchedTier={displayedHandTier}
          onClose={() => setMobileLadderOpen(false)}
        />
      )}
      {preferencesOpen && <SettingsDialog onClose={() => setPreferencesOpen(false)} />}
      {historyOpen && (
        <HandHistoryDrawer
          key={canonicalGame.tournamentId}
          roomId={roomId}
          tournamentId={canonicalGame.tournamentId}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </TableFrame>
  );
}

const desktopQuery = "(min-width: 1024px) and (min-height: 501px)";
function watchTableWidth(update: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

function BettingControls({
  game,
  legal,
  actionsEnabled,
  timeBankEnabled,
  rangeForMode,
  amount,
  showExactInput,
  exactAmount,
  allInConfirm,
  onAction,
  onSelectMode,
  onChooseAmount,
  onExactChange,
  onToggleExact,
  onSetAllInConfirm,
  onUseTimeBank,
}: {
  readonly game: GameSnapshot;
  readonly legal: NonNullable<GameSnapshot["viewer"]["legalActions"]>;
  readonly actionsEnabled: boolean;
  readonly timeBankEnabled: boolean;
  readonly rangeForMode: WagerRange | null;
  readonly amount: number | null;
  readonly showExactInput: boolean;
  readonly exactAmount: string;
  readonly allInConfirm: boolean;
  readonly onAction: (action: SubmitAction) => void;
  readonly onSelectMode: (mode: AmountMode) => void;
  readonly onChooseAmount: (amount: number, mode?: AmountMode, closeExactInput?: boolean) => void;
  readonly onExactChange: (value: string) => void;
  readonly onToggleExact: () => void;
  readonly onSetAllInConfirm: (value: boolean) => void;
  readonly onUseTimeBank: () => void;
}) {
  // The desktop rail previews the very same range the editor uses. A slider,
  // preset or chip selection opens that draft without submitting a command.
  const desktop = useSyncExternalStore(
    watchTableWidth,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
  const currentRange = rangeForMode ?? (actionsEnabled && desktop ? wagerRange(legal) : null);
  const preview = rangeForMode === null;
  const step = wagerStep(game.blindLevel.bigBlind);
  const displayedAmount =
    currentRange === null
      ? 0
      : clampWager(preview ? currentRange.min : (amount ?? currentRange.min), currentRange);
  const exactNumber = Number(exactAmount);
  const exactValid =
    currentRange !== null &&
    Number.isInteger(exactNumber) &&
    exactNumber >= currentRange.min &&
    exactNumber <= currentRange.max;
  const quick = useMemo(
    () => (currentRange === null ? [] : quickAmounts(game, currentRange)),
    [currentRange, game],
  );
  const submitAmount = () => {
    if (currentRange === null) return;
    const submittedAmount = showExactInput && exactValid ? exactNumber : displayedAmount;
    if (legal.canAllIn && submittedAmount === legal.allInTo) {
      onSetAllInConfirm(true);
      return;
    }
    onAction(
      currentRange.kind === "BET"
        ? { type: "BET", betTo: submittedAmount }
        : { type: "RAISE", raiseTo: submittedAmount },
    );
  };
  return (
    <section
      data-wager-open={!preview}
      data-all-in-confirm={allInConfirm}
      className="rr-betting-panel table-controls-enter relative z-20 grid w-full gap-2"
      aria-labelledby="actions-heading"
    >
      <div className="table-action-heading">
        <h2 id="actions-heading">{message("betting.actions")}</h2>
        <span>{message("table.yourTurn")}</span>
      </div>
      <div className="table-primary-actions grid grid-cols-3 gap-2 sm:grid-cols-4">
        {actionsEnabled && (
          <>
            {legal.canFold && (
              <ActionButton
                tone="fold"
                label={message("betting.fold")}
                onClick={() => onAction({ type: "FOLD" })}
              />
            )}
            {legal.canCheck && (
              <ActionButton
                tone="call"
                label={message("betting.check")}
                onClick={() => onAction({ type: "CHECK" })}
              />
            )}
            {legal.canCall && (
              <ActionButton
                tone="call"
                label={formatMessage("betting.call", { amount: legal.callAmount })}
                onClick={() => onAction({ type: "CALL" })}
              />
            )}
            {legal.canBet && preview && (
              <ActionButton
                tone="bet"
                label={message("betting.bet")}
                onClick={() => onSelectMode("BET")}
              />
            )}
            {legal.canRaise && preview && (
              <ActionButton
                tone="bet"
                label={message("betting.raise")}
                onClick={() => onSelectMode("RAISE")}
              />
            )}
            {legal.canAllIn && preview && (
              <ActionButton
                tone="allIn"
                label={
                  allInConfirm
                    ? formatMessage("betting.confirmAllIn", { amount: legal.allInTo })
                    : formatMessage("betting.allIn", { amount: legal.allInTo })
                }
                onClick={() =>
                  allInConfirm ? onAction({ type: "ALL_IN" }) : onSetAllInConfirm(true)
                }
              />
            )}
          </>
        )}
        {timeBankEnabled && (
          <ActionButton
            tone="neutral"
            label={message("table.useTimeBank")}
            onClick={onUseTimeBank}
          />
        )}
      </div>
      {currentRange !== null && (
        <div className="table-wager-editor grid gap-3 rounded-2xl bg-slate-50 p-3">
          <p className="text-sm text-slate-600">
            {formatMessage("betting.range", { min: currentRange.min, max: currentRange.max })}
          </p>
          <div className="table-quick-amounts grid grid-cols-2 gap-2 sm:grid-cols-4">
            {quick.map((item) => (
              <button
                key={item.label}
                type="button"
                className="rr-action rr-action-neutral table-quick-amount"
                aria-label={`${item.label} · ${item.amount}`}
                aria-pressed={!showExactInput && displayedAmount === item.amount}
                onClick={() => onChooseAmount(item.amount, currentRange.kind)}
              >
                <span>{item.label}</span>
                <strong>{item.amount}</strong>
              </button>
            ))}
          </div>
          <div className="table-wager-slider flex items-center gap-2">
            <ActionButton
              tone="neutral"
              label="−"
              ariaLabel={message("betting.decrease")}
              onClick={() => onChooseAmount(displayedAmount - step, currentRange.kind)}
            />
            <input
              className="min-w-0 flex-1 accent-emerald-700"
              style={
                {
                  "--wager-progress": `${currentRange.max === currentRange.min ? 100 : ((displayedAmount - currentRange.min) / (currentRange.max - currentRange.min)) * 100}%`,
                } as CSSProperties
              }
              type="range"
              aria-label={message("betting.amount")}
              min={currentRange.min}
              max={currentRange.max}
              step={step}
              value={displayedAmount}
              onChange={(event) => onChooseAmount(Number(event.target.value), currentRange.kind)}
            />
            <ActionButton
              tone="neutral"
              label="+"
              ariaLabel={message("betting.increase")}
              onClick={() => onChooseAmount(displayedAmount + step, currentRange.kind)}
            />
            <output aria-live="polite" className="table-wager-output font-semibold text-slate-950">
              {displayedAmount}
            </output>
          </div>
          <div className="table-wager-meta flex flex-wrap items-center gap-2">
            {!preview && (
              <button
                className="table-wager-back min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-slate-50"
                onClick={() => onSelectMode(null)}
                type="button"
              >
                {message("betting.backToActions")}
              </button>
            )}
            <button
              className="table-wager-exact-toggle min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-slate-50"
              onClick={() => {
                if (preview) onSelectMode(currentRange.kind);
                onToggleExact();
              }}
              type="button"
            >
              {message("betting.openExactInput")}
            </button>
          </div>
          {showExactInput && (
            <label className="table-exact-amount grid gap-1 text-sm">
              <span>{message("betting.amountInput")}</span>
              <input
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2"
                inputMode="numeric"
                value={exactAmount}
                onChange={(event) => onExactChange(event.target.value)}
                onBlur={() => {
                  if (exactValid) onChooseAmount(exactNumber, currentRange.kind, false);
                }}
              />
              {!exactValid && exactAmount !== "" && (
                <span className="table-exact-error text-red-700" role="alert">
                  {message("betting.invalidAmount")}
                </span>
              )}
            </label>
          )}
          {legal.canAllIn && !preview && (
            <div className="table-wager-allin">
              <ActionButton
                tone="allIn"
                label={
                  allInConfirm
                    ? formatMessage("betting.confirmAllIn", { amount: legal.allInTo })
                    : formatMessage("betting.allIn", { amount: legal.allInTo })
                }
                onClick={() =>
                  allInConfirm ? onAction({ type: "ALL_IN" }) : onSetAllInConfirm(true)
                }
              />
            </div>
          )}
          {!preview && (
            <ActionButton
              tone="bet"
              label={
                currentRange.kind === "BET"
                  ? formatMessage("betting.submitBet", { amount: displayedAmount })
                  : formatMessage("betting.submitRaise", { amount: displayedAmount })
              }
              disabled={showExactInput && !exactValid}
              onClick={submitAmount}
            />
          )}
        </div>
      )}
    </section>
  );
}

function ChipPile({ count }: { readonly count: number }) {
  return (
    <span className="club-table-art club-chip-pile" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} style={{ bottom: index * 12 + "%" }} />
      ))}
    </span>
  );
}

// Restrict the static action captions to events already reached on this hand.
// A new street clears betting captions. Fold and all-in last until the hand ends.
function seatActions(game: GameSnapshot, events: readonly AppliedHandEvent[]) {
  const actions = new Map<string, AppliedHandEvent["event"]>();
  for (const entry of events) {
    if (entry.handId !== game.handId || BigInt(entry.sequence) > BigInt(game.sequence)) continue;
    const event = entry.event;
    switch (event.type) {
      case "FLOP_DEALT":
      case "TURN_DEALT":
      case "RIVER_DEALT":
        for (const [id, last] of actions) {
          if (last.type !== "PLAYER_ALL_IN" && last.type !== "PLAYER_FOLDED") actions.delete(id);
        }
        break;
      case "PLAYER_FOLDED":
      case "PLAYER_ALL_IN":
      case "PLAYER_CHECKED":
      case "PLAYER_CALLED":
      case "PLAYER_BET":
      case "PLAYER_RAISED":
        actions.set(event.payload.playerId, event);
    }
  }
  return actions;
}

function SeatCard({
  game,
  currentActorPlayerId,
  clock,
  holeDeal,
  revealedPlayerIds,
  overlay,
  room,
  player,
  seat,
  slot,
  lastAction,
  tierName,
}: {
  readonly game: GameSnapshot;
  readonly currentActorPlayerId: string | null;
  readonly clock: ClockProjection | null;
  readonly holeDeal: HoleDealPresentation | null;
  readonly revealedPlayerIds: readonly string[];
  readonly overlay: PresentationOverlayState | null;
  readonly room: ReturnType<typeof useProjectionState>["room"];
  readonly player: GameSnapshot["players"][number] | null;
  readonly seat: number;
  readonly slot: number | null;
  readonly lastAction: AppliedHandEvent["event"] | undefined;
  readonly tierName: string | null;
}) {
  if (player === null || slot === null)
    return <span className="sr-only">{formatMessage("table.seat", { position: seat + 1 })}</span>;
  const viewer = player.playerId === game.viewer.playerId;
  const active = player.playerId === currentActorPlayerId;
  const stagedDeal = holeDeal !== null && game.handId === holeDeal.handId;
  const stagedCardCount = stagedDeal
    ? Math.min(2, holeDeal.dealtCardCounts[player.playerId] ?? 0)
    : null;
  const revealCards =
    viewer && stagedDeal && holeDeal.viewerCardsForReveal.length === 2
      ? holeDeal.viewerCardsForReveal
      : null;
  const cards = stagedDeal
    ? []
    : viewer
      ? game.viewer.holeCards
      : revealedPlayerIds.includes(player.playerId)
        ? player.revealedCards
        : [];
  const connectionStatus = room?.players.find(
    (roomPlayer) => roomPlayer.playerId === player.playerId,
  )?.connectionStatus;
  const status =
    connectionStatus === "DISCONNECTED"
      ? message("table.disconnected")
      : player.pokerStatus === "ELIMINATED"
        ? message("table.eliminated")
        : player.pokerStatus === "EXIT_PENDING"
          ? message("table.exitPending")
          : player.pokerStatus === "WITHDRAWN"
            ? message("table.withdrawn")
            : null;
  const award = awardedTo(overlay?.event ?? null, player.playerId);
  const playerEvent =
    overlay !== null &&
    "playerId" in overlay.event.payload &&
    overlay.event.payload.playerId === player.playerId
      ? overlay
      : null;
  const eventText = playerEvent === null ? null : actionFeedback(playerEvent.event);
  const departing =
    playerEvent?.event.type === "PLAYER_ELIMINATED" ||
    playerEvent?.event.type === "PLAYER_WITHDRAWN";
  const badges = seatBadges(game, player.seat);
  const hasDealerBadge = badges.includes("D");
  const blindBadges = badges.filter((badge): badge is "SB" | "BB" => badge !== "D");
  return (
    <article
      style={seatPosition(slot)}
      data-seat={seat}
      data-folded={lastAction?.type === "PLAYER_FOLDED"}
      data-awarded={award !== null}
      data-seat-slot={slot}
      data-viewer={viewer}
      data-active={active ? "true" : "false"}
      className="table-seat absolute z-30 text-center"
      aria-label={`${player.displayName}，${formatMessage("table.seat", { position: seat + 1 })}${active ? `，${message("table.currentActor")}` : ""}`}
    >
      <div
        data-seat-cards
        className={`relative z-10 mx-auto flex w-fit justify-center ${playerEvent?.event.type === "PLAYER_FOLDED" ? "opacity-35" : ""}`}
      >
        {revealCards === null ? (
          stagedCardCount === null ? (
            <CardRow
              cards={cards}
              hiddenCount={
                viewer
                  ? Math.max(0, 2 - cards.length)
                  : player.hasHoleCards
                    ? Math.max(0, 2 - cards.length)
                    : 0
              }
              variant={viewer ? "hole" : "seat"}
            />
          ) : (
            <HoleDealBacks landedCount={stagedCardCount} variant={viewer ? "hole" : "seat"} />
          )
        ) : (
          <HoleCardsReveal cards={revealCards} landedCount={stagedCardCount ?? 2} />
        )}
      </div>
      {viewer ? (
        <div
          data-seat-chips
          className={`rr-viewer-plate relative z-20 ${award !== null ? "rr-viewer-plate-award" : active ? "rr-viewer-plate-active" : ""} ${departing ? "table-seat-departing" : ""} ${player.pokerStatus === "ELIMINATED" || player.pokerStatus === "WITHDRAWN" ? "opacity-55" : ""}`}
          style={
            playerEvent === null
              ? undefined
              : ({ "--feedback-duration": `${playerEvent.durationMs}ms` } as CSSProperties)
          }
        >
          <ClubAvatar seat={player.seat} className="club-table-art club-portrait" />
          {hasDealerBadge && (
            <span data-seat-badges className="rr-viewer-dealer-anchor">
              <span
                data-seat-badge="D"
                role="img"
                aria-label={message(seatBadgeLabel.D)}
                title={message(seatBadgeLabel.D)}
                className="rr-dealer-puck"
              >
                D
              </span>
            </span>
          )}
          <div className="rr-viewer-plate-inner">
            <span data-seat-name-row className="rr-viewer-tier-top">
              <strong
                data-seat-name
                className="table-player-name rr-viewer-name"
                title={player.displayName}
              >
                <span className="table-you" aria-label={message("table.you")}>
                  ●{" "}
                </span>
                {player.displayName}
                <span className="club-table-art"> · {message("table.you")}</span>
              </strong>
              {blindBadges.length > 0 && (
                <span data-seat-badges className="rr-viewer-blinds">
                  {blindBadges.map((badge) => (
                    <span
                      data-seat-badge={badge}
                      role="img"
                      aria-label={message(seatBadgeLabel[badge])}
                      className={`rr-viewer-blind-pill rr-viewer-blind-${badge.toLowerCase()}`}
                      key={badge}
                    >
                      {badge}
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className="rr-viewer-tier-bottom">
              <span data-seat-stack className="table-player-stack rr-viewer-stack">
                <span className="table-chip" aria-hidden="true" />
                {player.stack.toLocaleString("zh-CN")}
              </span>
              <span aria-hidden="true" className="rr-viewer-bb">
                {formatBigBlinds(player.stack, game.blindLevel.bigBlind)}
              </span>
            </span>
            <ViewerTurnTimerBar
              active={active}
              clock={clock}
              actionTime={room?.config.actionTime ?? null}
            />
          </div>
          {award !== null && (
            <span
              key={overlay?.eventKey}
              className="table-seat-award absolute -right-2 -top-3 rounded-full border border-amber-100 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950"
              style={{ "--feedback-duration": `${animationTimings.winner}ms` } as CSSProperties}
            >
              {formatMessage("table.feedback.winnerAmount", { amount: award })}
            </span>
          )}
        </div>
      ) : (
        <div
          data-seat-chips
          className={`relative z-20 rounded-xl border px-1.5 py-1.5 shadow-lg sm:rounded-2xl sm:px-3 sm:py-2 ${award !== null ? "border-amber-100 bg-[#315d37] ring-2 ring-amber-200" : active ? "border-amber-300 bg-[#315d37] ring-2 ring-amber-300/75" : "border-slate-700 bg-[#203c2e]"} ${departing ? "table-seat-departing" : ""} ${player.pokerStatus === "ELIMINATED" || player.pokerStatus === "WITHDRAWN" ? "opacity-55" : ""}`}
          style={
            playerEvent === null
              ? undefined
              : ({ "--feedback-duration": `${playerEvent.durationMs}ms` } as CSSProperties)
          }
        >
          <ClubAvatar seat={player.seat} className="club-table-art club-portrait" />
          <span data-seat-name-row className="flex items-center justify-center gap-0.5">
            {badges.length > 0 && (
              <span data-seat-badges className="flex shrink-0 items-center gap-0.5">
                {badges.map((badge) => (
                  <span
                    data-seat-badge={badge}
                    role="img"
                    aria-label={message(seatBadgeLabel[badge])}
                    className={`grid h-4 min-w-4 shrink-0 place-items-center rounded-full border border-white/80 px-0.5 text-[8px] font-bold leading-none text-white shadow-sm sm:h-5 sm:min-w-5 sm:px-1 sm:text-[10px] ${seatBadgeTone[badge]}`}
                    key={badge}
                  >
                    {badge}
                  </span>
                ))}
              </span>
            )}
            <strong
              data-seat-name
              className="table-player-name block min-w-0 truncate text-[10px] font-semibold text-white sm:text-sm"
              title={player.displayName}
            >
              {player.displayName}
            </strong>
          </span>
          <span
            data-seat-stack
            className="table-player-stack mt-0.5 block font-mono text-[9px] font-semibold text-emerald-100 sm:text-xs"
          >
            <span className="table-chip" aria-hidden="true" />
            {player.stack.toLocaleString("zh-CN")}
          </span>
          {award !== null && (
            <span
              key={overlay?.eventKey}
              className="table-seat-award absolute -right-2 -top-3 rounded-full border border-amber-100 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950"
              style={{ "--feedback-duration": `${animationTimings.winner}ms` } as CSSProperties}
            >
              {formatMessage("table.feedback.winnerAmount", { amount: award })}
            </span>
          )}
        </div>
      )}
      {eventText !== null && (
        <span
          className={`table-action-badge absolute left-1/2 top-full z-50 mt-1 w-max max-w-36 -translate-x-1/2 rounded-full px-2 py-1 text-[9px] font-semibold shadow sm:text-xs ${playerEvent?.event.type === "PLAYER_ALL_IN" ? "bg-amber-200 text-amber-950" : "bg-white text-slate-900"}`}
          style={{ "--feedback-duration": `${playerEvent?.durationMs ?? 0}ms` } as CSSProperties}
          key={playerEvent?.eventKey}
        >
          {eventText}
        </span>
      )}
      {tierName && !status && lastAction?.type !== "PLAYER_FOLDED" && (
        <span className="club-table-art club-my-tier">{tierName}</span>
      )}
      {!eventText && !status && !active && lastAction && (
        <span className="club-table-art club-last-action">{actionFeedback(lastAction)}</span>
      )}
      {status !== null && <span className="table-seat-status">{status}</span>}
    </article>
  );
}

function CommunityCards({
  cards,
  overlay,
  deckElement,
}: {
  readonly cards: readonly Card[];
  readonly overlay: PresentationOverlayState | null;
  readonly deckElement: HTMLDivElement | null;
}) {
  const dealingBoard = overlay?.kind === "BOARD" ? overlay : null;
  return (
    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
      {Array.from({ length: 5 }, (_, index) => {
        const card = cards[index];
        const dealingIndex = dealingBoard === null ? -1 : index - dealingBoard.boardStartIndex;
        const dealingCard = dealingIndex >= 0 ? dealingBoard?.boardCards[dealingIndex] : undefined;
        return card !== undefined ? (
          <CardFace card={card} variant="board" key={`${card.rank}-${card.suit}-${index}`} />
        ) : dealingCard !== undefined ? (
          <BoardDealCard
            card={dealingCard}
            index={dealingIndex}
            deckElement={deckElement}
            key={`${dealingBoard?.eventKey}:${index}`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`table-card-slot ${cardDimensions("board")} rounded-lg border-2 border-dashed border-emerald-200/15 bg-emerald-950/10`}
            key={`empty-${index}`}
          />
        );
      })}
    </div>
  );
}

function BoardDealCard({
  card,
  index,
  deckElement,
}: {
  readonly card: Card;
  readonly index: number;
  readonly deckElement: HTMLDivElement | null;
}) {
  const slotRef = useRef<HTMLSpanElement | null>(null);
  const [origin, setOrigin] = useState<Point | null>(null);
  useLayoutEffect(() => {
    if (slotRef.current === null || deckElement === null) return;
    // Measure the stationary slot, never the animated child. Cache for this
    // event so React clock updates cannot read layout during a flight.
    const slot = slotRef.current.getBoundingClientRect();
    const deck = deckElement.getBoundingClientRect();
    setOrigin({
      x: deck.x + deck.width / 2 - slot.x - slot.width / 2,
      y: deck.y + deck.height / 2 - slot.y - slot.height / 2,
    });
  }, [deckElement]);
  const interval = animationTimings.flopCard + animationTimings.flopInterval;
  return (
    <span ref={slotRef} className={`relative block ${cardDimensions("board")}`}>
      {origin !== null && (
        <span
          role="img"
          className="board-deal-flight relative block h-full w-full"
          style={
            {
              "--deal-delay": `${index * interval}ms`,
              "--board-origin-x": `${origin.x}px`,
              "--board-origin-y": `${origin.y}px`,
            } as CSSProperties
          }
          aria-label={cardName(card)}
        >
          <span className="board-deal-flip relative block h-full w-full">
            <CardBack variant="board" className="board-deal-back !absolute inset-0" />
            <CardFace card={card} variant="board" className="board-deal-face !absolute inset-0" />
          </span>
        </span>
      )}
    </span>
  );
}

function CardRow({
  cards,
  hiddenCount = 0,
  variant = "seat",
}: {
  readonly cards: readonly Card[];
  readonly hiddenCount?: number;
  readonly variant?: "seat" | "hole";
}) {
  if (cards.length === 0 && hiddenCount === 0) return null;
  const fan =
    variant === "hole" ? "first:-rotate-6 last:rotate-6" : "first:-rotate-3 last:rotate-3";
  const spacing = variant === "hole" ? "-space-x-5 sm:-space-x-6" : "-space-x-2 sm:-space-x-3";
  return (
    <div className={`flex justify-center ${spacing}`}>
      {cards.map((card, index) => (
        <CardFace
          card={card}
          variant={variant}
          className={fan}
          key={`${card.rank}-${card.suit}-${index}`}
        />
      ))}
      {Array.from({ length: hiddenCount }, (_, index) => (
        <CardBack variant={variant} className={fan} key={`hidden-${index}`} />
      ))}
    </div>
  );
}

function HoleDealBacks({
  landedCount,
  variant,
}: {
  readonly landedCount: number;
  readonly variant: "seat" | "hole";
}) {
  const spacing = variant === "hole" ? "-space-x-5 sm:-space-x-6" : "-space-x-2 sm:-space-x-3";
  const rotation = variant === "hole" ? ["-rotate-6", "rotate-6"] : ["-rotate-3", "rotate-3"];
  return (
    <div className={`flex justify-center ${spacing}`}>
      {[0, 1].map((index) => (
        <span
          data-hole-slot={index}
          className={`relative block ${cardDimensions(variant)} shrink-0 ${rotation[index]}`}
          key={index}
        >
          {index < landedCount && <CardBack variant={variant} className="!absolute inset-0" />}
        </span>
      ))}
    </div>
  );
}

function HoleCardsReveal({
  cards,
  landedCount,
}: {
  readonly cards: readonly Card[];
  readonly landedCount: number;
}) {
  return (
    <div className="flex justify-center -space-x-5 sm:-space-x-6">
      {cards.map((card, index) => {
        const arrivesWithFinalFlight = index >= landedCount;
        const style = {
          "--hole-arrival-delay": `${animationTimings.deal}ms`,
          "--hole-reveal-delay": `${animationTimings.deal + animationTimings.holeRevealPause + index * animationTimings.ownCardRevealStagger}ms`,
          "--hole-reveal-duration": `${animationTimings.ownCardReveal}ms`,
        } as CSSProperties;
        return (
          <span
            data-hole-slot={index}
            className={`relative block ${cardDimensions("hole")} shrink-0 ${index === 0 ? "-rotate-6" : "rotate-6"} ${arrivesWithFinalFlight ? "hole-reveal-arrival" : ""}`}
            style={style}
            key={`reveal-${card.rank}-${card.suit}-${index}`}
          >
            <span className="hole-group-flip relative block h-full w-full">
              <CardBack variant="hole" className="hole-deal-back !absolute inset-0" />
              <CardFace card={card} variant="hole" className="hole-deal-face !absolute inset-0" />
            </span>
          </span>
        );
      })}
    </div>
  );
}

function CardFace({
  card,
  variant,
  className = "",
}: {
  readonly card: Card;
  readonly variant: "board" | "seat" | "hole";
  readonly className?: string;
}) {
  const red = card.suit === "DIAMONDS" || card.suit === "HEARTS";
  const dimensions = cardDimensions(variant);
  const cornerText = variant === "seat" ? "text-[8px] sm:text-xs" : "text-[10px] sm:text-sm";
  const color = red ? "text-rose-600" : "text-slate-900";
  return (
    <span
      role="img"
      data-card-rank={card.rank}
      data-card-suit={card.suit}
      data-card-variant={variant}
      className={`table-card-face relative block ${dimensions} ${className} shrink-0 overflow-hidden rounded-[0.45rem] border border-slate-200 bg-[linear-gradient(135deg,#fffef9,#eeeee2)] font-serif font-bold shadow-[0_3px_7px_rgba(15,23,42,0.24)] ${color}`}
      aria-label={cardName(card)}
    >
      {variant === "seat" ? (
        <span
          aria-hidden="true"
          className="table-card-compact absolute inset-0 flex flex-col items-center justify-center"
        >
          <span>{card.rank}</span>
          <span>{cardSuit(card)}</span>
        </span>
      ) : (
        <>
          <CardCorner
            rank={card.rank}
            suit={cardSuit(card)}
            className={`left-[8%] top-[6%] ${cornerText}`}
          />
          <CardPips card={card} variant={variant} />
          <CardCorner
            rank={card.rank}
            suit={cardSuit(card)}
            className={`bottom-[6%] right-[8%] rotate-180 ${cornerText}`}
          />
        </>
      )}
    </span>
  );
}

function CardBack({
  variant,
  className = "",
}: {
  readonly variant: "board" | "seat" | "hole";
  readonly className?: string;
}) {
  return (
    <span
      role="img"
      data-card-variant={variant}
      className={`table-card-back relative grid ${cardDimensions(variant)} ${className} shrink-0 place-items-center overflow-hidden rounded-[0.45rem] border border-[#dce5c9]/70 bg-[#355e40] shadow-[0_3px_7px_rgba(15,23,42,0.24)]`}
      aria-label={message("table.hiddenCard")}
    >
      <span
        aria-hidden="true"
        className="absolute inset-1 rounded-[0.28rem] border border-[#dce5c9]/60 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.13)_0_1px,transparent_1px_5px)]"
      />
      <span
        aria-hidden="true"
        className="table-card-seal relative h-1/3 w-1/2 rounded-full border border-[#dce5c9]/70 bg-[#dce5c9]/20"
      >
        ♠
      </span>
      <ClubCard code="back" className="club-table-art" />
    </span>
  );
}

function CardCorner({
  rank,
  suit,
  className,
}: {
  readonly rank: Card["rank"];
  readonly suit: string;
  readonly className: string;
}) {
  const compactTen = rank === "10" ? "table-card-ten text-[8px] tracking-[-0.08em] sm:text-xs" : "";
  return (
    <span
      aria-hidden="true"
      data-card-corner
      className={`table-card-corner absolute z-10 grid justify-items-center gap-px leading-[0.95] ${className} ${compactTen}`}
    >
      <span>{rank}</span>
      <span>{suit}</span>
    </span>
  );
}

function CardPips({
  card,
  variant,
}: {
  readonly card: Card;
  readonly variant: "board" | "seat" | "hole";
}) {
  const suit = cardSuit(card);
  const layout = pipLayouts[card.rank];
  const code = card.rank + card.suit.charAt(0).toLowerCase();
  return (
    <span
      aria-hidden="true"
      data-card-content
      data-card-content-variant={variant}
      className="table-card-content absolute inset-[20%_22%]"
    >
      {layout !== undefined ? (
        layout.map((pip, index) => (
          <span
            data-card-pip
            className={`table-card-pip absolute -translate-x-1/2 -translate-y-1/2 leading-none ${pip.inverted ? "rotate-180" : ""}`}
            style={{ left: `${pip.x}%`, top: `${pip.y}%` }}
            key={index}
          >
            {suit}
          </span>
        ))
      ) : card.rank === "A" ? (
        <span
          data-card-pip
          className="table-card-ace absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 leading-none"
        >
          <span>{suit}</span>
          <ClubCard code={code} className="club-table-art" />
        </span>
      ) : (
        <span
          data-card-court
          className="table-card-court absolute inset-[8%_20%] grid place-content-center justify-items-center rounded-sm border bg-white/55 leading-none"
        >
          <ClubCard code={code} className="club-table-art" />
          <span>{card.rank}</span>
          <span>{suit}</span>
        </span>
      )}
    </span>
  );
}

function cardDimensions(variant: "board" | "seat" | "hole"): string {
  return variant === "board"
    ? "h-[var(--board-card-height)] w-[var(--board-card-width)]"
    : variant === "hole"
      ? "h-[var(--hole-card-height)] w-[var(--hole-card-width)]"
      : "h-[var(--seat-card-height)] w-[var(--seat-card-width)]";
}

type PipPosition = { readonly x: number; readonly y: number; readonly inverted?: boolean };
const pipLayouts: Readonly<Partial<Record<Card["rank"], readonly PipPosition[]>>> = {
  "2": [
    { x: 50, y: 31 },
    { x: 50, y: 69, inverted: true },
  ],
  "3": [
    { x: 50, y: 28 },
    { x: 50, y: 50 },
    { x: 50, y: 72, inverted: true },
  ],
  "4": [
    { x: 30, y: 24 },
    { x: 70, y: 24 },
    { x: 30, y: 76, inverted: true },
    { x: 70, y: 76, inverted: true },
  ],
  "5": [
    { x: 30, y: 20 },
    { x: 70, y: 20 },
    { x: 50, y: 50 },
    { x: 30, y: 80, inverted: true },
    { x: 70, y: 80, inverted: true },
  ],
  "6": [
    { x: 30, y: 14 },
    { x: 70, y: 14 },
    { x: 30, y: 50 },
    { x: 70, y: 50 },
    { x: 30, y: 86, inverted: true },
    { x: 70, y: 86, inverted: true },
  ],
  "7": [
    { x: 27, y: 10 },
    { x: 73, y: 10 },
    { x: 50, y: 32 },
    { x: 27, y: 54 },
    { x: 73, y: 54 },
    { x: 27, y: 90, inverted: true },
    { x: 73, y: 90, inverted: true },
  ],
  "8": [
    { x: 27, y: 8 },
    { x: 73, y: 8 },
    { x: 50, y: 29 },
    { x: 27, y: 50 },
    { x: 73, y: 50 },
    { x: 50, y: 71, inverted: true },
    { x: 27, y: 92, inverted: true },
    { x: 73, y: 92, inverted: true },
  ],
  "9": [
    { x: 27, y: 6 },
    { x: 73, y: 6 },
    { x: 27, y: 35 },
    { x: 73, y: 35 },
    { x: 50, y: 50 },
    { x: 27, y: 65, inverted: true },
    { x: 73, y: 65, inverted: true },
    { x: 27, y: 94, inverted: true },
    { x: 73, y: 94, inverted: true },
  ],
  "10": [
    { x: 32, y: 5 },
    { x: 68, y: 5 },
    { x: 32, y: 28 },
    { x: 68, y: 28 },
    { x: 32, y: 50 },
    { x: 68, y: 50, inverted: true },
    { x: 32, y: 72, inverted: true },
    { x: 68, y: 72, inverted: true },
    { x: 32, y: 95, inverted: true },
    { x: 68, y: 95, inverted: true },
  ],
};

function useSubmissionCountdown(clock: ClockProjection | null): number | null {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (clock === null || clock.actionDeadline === null) return;
    const update = () => setNow(performance.now());
    const interval = window.setInterval(update, 250);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [clock]);
  return clock === null
    ? null
    : submissionTimeRemaining(
        clock.actionDeadline,
        clock,
        Math.max(now, clock.performanceNowAtReceipt),
      );
}

/** The full table only rerenders when the window closes, not on every clock tick. */
function useSubmissionWindow(clock: ClockProjection | null, applySafetyMargin = true): boolean {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (clock === null || clock.actionDeadline === null) return;
    const update = () => setNow(performance.now());
    const remaining = submissionTimeRemaining(
      clock.actionDeadline,
      applySafetyMargin ? clock : { ...clock, safetyMarginMs: 0 },
      performance.now(),
    )!;
    const timer =
      clock.roundTripMs !== null && remaining > 0
        ? window.setTimeout(update, Math.ceil(remaining))
        : null;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [clock, applySafetyMargin]);
  // Derive from the current authority; copying every incoming clock into state
  // creates synchronous effect update chains during a snapshot burst.
  return hasSubmissionTime(
    clock,
    applySafetyMargin,
    Math.max(now, clock?.performanceNowAtReceipt ?? now),
  );
}

function hasSubmissionTime(
  clock: ClockProjection | null,
  applySafetyMargin = true,
  now = performance.now(),
): boolean {
  return (
    clock !== null &&
    (clock.actionDeadline === null ||
      (clock.roundTripMs !== null &&
        clock.actionDeadline -
          estimatedServerNow(clock, now) -
          (applySafetyMargin ? clock.safetyMarginMs : 0) >
          0))
  );
}

function ClockStatus({
  hasActor,
  clock,
}: {
  readonly hasActor: boolean;
  readonly clock: ClockProjection | null;
}) {
  const remaining = useSubmissionCountdown(clock);
  const actionDeadline = clock?.actionDeadline ?? null;
  const timeBankMs = clock?.timeBankRemainingMs ?? 0;
  const calibrating = hasActor && actionDeadline !== null && clock?.roundTripMs === null;
  const insufficient = hasActor && !calibrating && actionDeadline !== null && remaining === 0;
  return (
    <>
      <p className="text-xs text-[#40563d] sm:text-sm">
        {calibrating
          ? message("table.clockCalibrating")
          : remaining === null
            ? message(hasActor && actionDeadline === null ? "table.unlimitedTime" : "table.waiting")
            : `${message("table.remainingTime")}：${formatMessage("table.timeBankValue", { seconds: Math.ceil(remaining / 1000) })} · ${message("table.timeBank")}：${formatMessage("table.timeBankValue", { seconds: Math.ceil(timeBankMs / 1000) })}`}
      </p>
      <span
        className={calibrating || (hasActor && actionDeadline === null) ? "sr-only" : undefined}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {calibrating
          ? message("table.clockCalibrating")
          : insufficient
            ? message("table.timeInsufficient")
            : hasActor && actionDeadline === null
              ? message("table.unlimitedTime")
              : clock?.roundTripMs !== null && (clock?.roundTripMs ?? 0) >= 300
                ? formatMessage("table.networkSlow", {
                    milliseconds: Math.round(clock!.roundTripMs!),
                  })
                : ""}
      </span>
    </>
  );
}
function ViewerTurnTimerBar({
  active,
  clock,
  actionTime,
}: {
  readonly active: boolean;
  readonly clock: ClockProjection | null;
  readonly actionTime: number | "UNLIMITED" | null;
}) {
  const remaining = useSubmissionCountdown(active ? clock : null);
  if (!active || clock === null || clock.actionDeadline === null) return null;
  const totalMs = typeof actionTime === "number" ? actionTime * 1000 : 30_000;
  const ratio =
    remaining === null ? 1 : Math.max(0, Math.min(1, remaining / Math.max(totalMs, remaining)));
  const urgent = ratio <= 0.25;
  return (
    <span aria-hidden="true" data-viewer-timer-bar className="rr-viewer-timer-track">
      <span
        data-urgent={urgent}
        style={{ transform: `scaleX(${ratio.toFixed(3)})` }}
        className="rr-viewer-timer-fill"
      />
    </span>
  );
}

function ConnectionStatus({
  connectionState,
  syncing,
}: {
  readonly connectionState: string;
  readonly syncing: boolean;
}) {
  const healthy = connectionState === "CONNECTED" && !syncing;
  const fullText = syncing
    ? message("table.syncing")
    : connectionState === "CONNECTED"
      ? message("table.connectionConnected")
      : connectionState === "STOPPED"
        ? message("table.connectionReplaced")
        : connectionState === "CONNECTING" || connectionState === "AUTHENTICATING"
          ? message("table.connectionConnecting")
          : message("table.connectionDisconnected");
  const shortAlertText = syncing
    ? message("table.header.syncingShort")
    : message("table.header.reconnectingShort");
  return (
    <p
      role="status"
      aria-live="polite"
      data-conn-healthy={healthy}
      title={fullText}
      className={`rr-conn-pill ${healthy ? "rr-conn-pill-healthy" : "rr-conn-pill-alert"}`}
    >
      <span aria-hidden="true" className="rr-conn-dot" />
      {!healthy && (
        <span aria-hidden="true" className="rr-conn-alert-label">
          {shortAlertText}
        </span>
      )}
      <span className="sr-only">{fullText}</span>
    </p>
  );
}
function PresentationOverlay({
  overlay,
  boardCards,
  game,
  tableElement,
  deckElement,
}: {
  readonly overlay: PresentationOverlayState;
  readonly boardCards: readonly Card[];
  readonly game: GameSnapshot;
  readonly tableElement: HTMLDivElement | null;
  readonly deckElement: HTMLDivElement | null;
}) {
  const geometry = useOverlayGeometry(tableElement, deckElement);
  const event = overlay.event;
  if (overlay.kind === "BOARD")
    return (
      <span className="sr-only" role="status">
        {message("table.animationBoard")}
      </span>
    );
  if (event.type === "PLAYER_REVEALED")
    return (
      <ShowdownShowcase
        cards={event.payload.cards}
        boardCards={boardCards}
        bestFiveCards={overlay.bestFiveCards}
        playerName={publicPlayerName(game, event.payload.playerId)}
        rankName={publicHandRankName(event.payload.handRank)}
      />
    );
  if (event.type === "POT_AWARDED") {
    const pot = geometry?.pots[event.payload.potIndex] ?? geometry?.pot;
    return (
      <>
        <div
          className="pointer-events-none absolute inset-x-3 top-[66%] z-40 flex justify-center"
          role="status"
        >
          <section
            className="table-pot-award max-w-full rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-center text-xs text-amber-950 shadow-lg"
            aria-label={potName(event.payload.potIndex)}
          >
            <p className="font-semibold">
              {potName(event.payload.potIndex)} · {event.payload.potAmount}
            </p>
            {event.payload.winningHandRank !== null && (
              <p>{publicHandRankName(event.payload.winningHandRank)}</p>
            )}
            {event.payload.awards.map((award) => (
              <p key={award.playerId}>
                {formatMessage("table.feedback.award", {
                  name: publicPlayerName(game, award.playerId),
                  amount: award.amount,
                })}
              </p>
            ))}
          </section>
        </div>
        {pot != null &&
          event.payload.awards.map((award) => {
            const seat = game.players.find((player) => player.playerId === award.playerId)?.seat;
            const destination = seat === undefined ? undefined : geometry?.seatChips[seat];
            return destination === undefined ? null : (
              <ChipsFlight
                from={pot}
                to={destination}
                durationMs={Math.max(0, overlay.durationMs - animationTimings.winner)}
                delayMs={animationTimings.winner}
                amount={award.amount}
                key={award.playerId}
              />
            );
          })}
      </>
    );
  }
  if (event.type === "TOURNAMENT_FINISHED")
    return (
      <div
        className="pointer-events-none absolute inset-0 z-40 grid place-items-center px-3"
        role="status"
      >
        <p className="table-finish rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-center text-sm font-semibold text-amber-950 shadow-xl">
          {event.payload.winnerPlayerId === null
            ? message("table.feedback.noChampion")
            : formatMessage("table.feedback.champion", {
                name: publicPlayerName(game, event.payload.winnerPlayerId),
              })}
        </p>
      </div>
    );
  // Per-card overlays are decorative; public outcomes have a static accessible
  // summary. A deal never queues dozens of live-region announcements.
  if (geometry === null) return null;
  if (event.type === "DEAL_HOLE_CARD") {
    const target =
      geometry.holeSlots[`${event.payload.seat}:${event.payload.cardIndex}`] ??
      geometry.seatCards[event.payload.seat];
    return target === undefined || geometry.deck === null ? null : (
      <HoleCardDealFlight
        eventKey={`${game.handId}:${event.payload.playerId}:${event.payload.cardIndex}`}
        from={geometry.deck}
        to={target}
        finalHoleCardDeal={overlay.finalHoleCardDeal}
        variant={event.payload.playerId === game.viewer.playerId ? "hole" : "seat"}
      />
    );
  }
  if (event.type === "BURN_CARD")
    return geometry.deck === null || geometry.muck === null ? null : (
      <BackCardFlight
        from={geometry.deck}
        to={geometry.muck}
        durationMs={overlay.durationMs}
        kind="burn"
      />
    );
  if (event.type === "PLAYER_FOLDED") {
    const from = geometry.seatCards[event.payload.seat];
    return from === undefined || geometry.muck === null ? null : (
      <BackCardFlight from={from} to={geometry.muck} durationMs={overlay.durationMs} kind="fold" />
    );
  }
  if (event.type === "PLAYER_CHECKED") {
    const seat = geometry.seatChips[event.payload.seat];
    return seat === undefined ? null : (
      <span
        className="table-check absolute z-40 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-emerald-100 text-lg font-bold text-emerald-950"
        style={
          {
            left: seat.x,
            top: seat.y,
            "--feedback-duration": `${overlay.durationMs}ms`,
          } as CSSProperties
        }
        aria-hidden="true"
      >
        ✓
      </span>
    );
  }
  if (
    event.type === "BLIND_POSTED" ||
    event.type === "PLAYER_CALLED" ||
    event.type === "PLAYER_BET" ||
    event.type === "PLAYER_RAISED" ||
    event.type === "PLAYER_ALL_IN" ||
    event.type === "UNCALLED_BET_RETURNED"
  ) {
    const seat = geometry.seatChips[event.payload.seat];
    if (seat === undefined || geometry.pot === null || event.payload.amount === 0) return null;
    const returned = event.type === "UNCALLED_BET_RETURNED";
    return (
      <ChipsFlight
        from={returned ? geometry.pot : seat}
        to={returned ? seat : geometry.pot}
        durationMs={overlay.durationMs}
        amount={event.payload.amount}
      />
    );
  }
  return null;
}

type OverlayGeometry = {
  readonly deck: Point | null;
  readonly muck: Point | null;
  readonly pot: Point | null;
  readonly pots: Readonly<Record<number, Point>>;
  readonly seatChips: Readonly<Record<number, Point>>;
  readonly seatCards: Readonly<Record<number, Point>>;
  readonly holeSlots: Readonly<Record<string, Point>>;
};

function useOverlayGeometry(
  tableElement: HTMLDivElement | null,
  deckElement: HTMLDivElement | null,
): OverlayGeometry | null {
  const [geometry, setGeometry] = useState<OverlayGeometry | null>(null);
  useLayoutEffect(() => {
    if (tableElement === null) return;
    const table = tableElement.getBoundingClientRect();
    const border = { x: tableElement.clientLeft, y: tableElement.clientTop };
    const centre = (element: Element | null): Point | null =>
      element === null ? null : relativeCenter(table, element.getBoundingClientRect(), border);
    const seatChips: Record<number, Point> = {};
    const seatCards: Record<number, Point> = {};
    const holeSlots: Record<string, Point> = {};
    const pots: Record<number, Point> = {};
    tableElement.querySelectorAll<HTMLElement>("[data-seat]").forEach((seat) => {
      const seatIndex = Number(seat.dataset.seat);
      const chips = centre(seat.querySelector("[data-seat-chips]"));
      const cards = centre(seat.querySelector("[data-seat-cards]"));
      if (chips !== null) seatChips[seatIndex] = chips;
      if (cards !== null) seatCards[seatIndex] = cards;
      seat.querySelectorAll<HTMLElement>("[data-hole-slot]").forEach((slot) => {
        const position = centre(slot);
        if (position !== null) holeSlots[`${seatIndex}:${slot.dataset.holeSlot}`] = position;
      });
    });
    tableElement.querySelectorAll<HTMLElement>("[data-pot-index]").forEach((pot) => {
      const position = centre(pot);
      if (position !== null) pots[Number(pot.dataset.potIndex)] = position;
    });
    // A single pre-paint DOM measurement is required to launch at the real
    // source; deferred state would flash a frame at a guessed position.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGeometry({
      deck: centre(deckElement),
      muck: centre(tableElement.querySelector("[data-muck]")),
      pot: centre(tableElement.querySelector("[data-pot-total]")),
      pots,
      seatChips,
      seatCards,
      holeSlots,
    });
  }, [tableElement, deckElement]);
  return geometry;
}

function flightStyle(from: Point, to: Point, durationMs: number, delayMs = 0): CSSProperties {
  const { origin, delta } = feedbackFlight(from, to);
  return {
    left: origin.x,
    top: origin.y,
    "--flight-x": `${delta.x}px`,
    "--flight-y": `${delta.y}px`,
    "--feedback-duration": `${durationMs}ms`,
    "--feedback-delay": `${delayMs}ms`,
  } as CSSProperties;
}

function ChipsFlight({
  from,
  to,
  durationMs,
  delayMs = 0,
  amount,
}: {
  readonly from: Point;
  readonly to: Point;
  readonly durationMs: number;
  readonly delayMs?: number;
  readonly amount: number;
}) {
  return (
    <span
      className="table-chips-flight pointer-events-none absolute z-40 flex items-center gap-1"
      style={flightStyle(from, to, durationMs, delayMs)}
      aria-hidden="true"
    >
      <span className="relative block h-5 w-5 rounded-full border-[3px] border-dashed border-amber-100 bg-amber-700 shadow-[2px_3px_0_#92400e,-2px_-2px_0_#fde68a]" />
      <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 shadow-sm">
        {amount}
      </span>
    </span>
  );
}

function BackCardFlight({
  from,
  to,
  durationMs,
  kind,
}: {
  readonly from: Point;
  readonly to: Point;
  readonly durationMs: number;
  readonly kind: "burn" | "fold";
}) {
  return (
    <span
      className={`table-back-flight table-${kind}-flight pointer-events-none absolute z-40`}
      style={flightStyle(from, to, durationMs)}
      aria-hidden="true"
    >
      <CardBack variant="seat" />
    </span>
  );
}

function DealerDeck({
  onElement,
}: {
  readonly onElement: (element: HTMLDivElement | null) => void;
}) {
  return (
    <div
      ref={onElement}
      className="table-deck pointer-events-none absolute left-4 top-1 z-40 h-14 w-10 sm:left-6 sm:top-2 sm:h-16 sm:w-11"
      aria-label={message("table.deck")}
    >
      <span className="absolute inset-0 translate-x-2 translate-y-2 rotate-[5deg] rounded-[0.45rem] border border-[#dce5c9]/40 bg-[#24462f] shadow-[0_3px_7px_rgba(15,23,42,0.24)]" />
      <span className="absolute inset-0 translate-x-1 translate-y-1 rotate-[2deg] rounded-[0.45rem] border border-[#dce5c9]/60 bg-[#2b5036] shadow-[0_3px_7px_rgba(15,23,42,0.24)]" />
      <CardBack variant="seat" className="!absolute inset-0 !h-full !w-full" />
      <span className="absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap rounded-full bg-slate-900/80 px-2 py-0.5 text-[9px] font-semibold text-white shadow-sm sm:text-[10px]">
        {message("table.deck")}
      </span>
    </div>
  );
}

function HoleCardDealFlight({
  eventKey,
  from,
  to,
  finalHoleCardDeal,
  variant,
}: {
  readonly eventKey: string;
  readonly from: Point;
  readonly to: Point;
  readonly finalHoleCardDeal: boolean;
  readonly variant: "hole" | "seat";
}) {
  const { delta } = feedbackFlight(from, to);
  const lift = Math.min(46, Math.max(20, Math.hypot(delta.x, delta.y) * 0.06));
  return (
    <div className="pointer-events-none absolute inset-0 z-40" aria-hidden="true">
      <span
        data-deal-event-key={eventKey}
        className={`hole-deal-flight absolute block ${cardDimensions(variant)} ${finalHoleCardDeal ? "hole-deal-flight-final" : ""}`}
        style={
          {
            "--hole-origin-x": `${from.x}px`,
            "--hole-origin-y": `${from.y}px`,
            "--hole-delta-x": `${delta.x}px`,
            "--hole-delta-y": `${delta.y}px`,
            "--hole-mid-x": `${delta.x * 0.58}px`,
            "--hole-mid-y": `${delta.y * 0.58 - lift}px`,
            "--hole-deal-duration": `${animationTimings.deal}ms`,
          } as CSSProperties
        }
      >
        <span className="relative block h-full w-full">
          <CardBack variant={variant} className="!absolute inset-0" />
        </span>
      </span>
    </div>
  );
}

function ShowdownShowcase({
  cards,
  boardCards,
  bestFiveCards,
  playerName,
  rankName,
}: {
  readonly cards: readonly Card[];
  readonly boardCards: readonly Card[];
  readonly bestFiveCards: readonly Card[];
  readonly playerName: string;
  readonly rankName: string;
}) {
  const candidates = [...cards, ...boardCards];
  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 grid place-items-center px-2"
      aria-live="polite"
    >
      <section
        className="showdown-showcase grid max-w-full justify-items-center gap-2 rounded-2xl border border-amber-200/70 bg-slate-950/90 p-3 shadow-2xl sm:p-4"
        aria-label={message("table.bestFiveServer")}
      >
        <p className="text-center text-xs font-semibold text-amber-100">
          {formatMessage("table.showdownCombining", { name: playerName })}
        </p>
        <div className="flex max-w-full flex-wrap justify-center gap-1.5">
          {candidates.map((card, index) => (
            <span
              className={
                isProjectedBestCard(bestFiveCards, card)
                  ? "showdown-source-card"
                  : "showdown-source-card showdown-discard-card"
              }
              style={
                {
                  "--showdown-delay": `${index * visualTimings.showdownSourceStagger}ms`,
                } as CSSProperties
              }
              key={`candidate-${card.rank}-${card.suit}-${index}`}
            >
              <CardFace card={card} variant="seat" />
            </span>
          ))}
        </div>
        <p className="showdown-best-label text-center text-sm font-semibold text-amber-200">
          {formatMessage("table.feedback.rank", { rank: rankName })}
        </p>
        <p className="showdown-best-label text-center text-[11px] text-amber-100">
          {message("table.bestFiveServer")}
        </p>
        <div className="flex gap-1">
          {bestFiveCards.map((card, index) => (
            <span
              className="showdown-best-card"
              style={
                {
                  "--best-delay": `${visualTimings.showdownBestDelay + index * visualTimings.showdownBestStagger}ms`,
                } as CSSProperties
              }
              key={`best-${card.rank}-${card.suit}-${index}`}
            >
              <CardFace
                card={card}
                variant="seat"
                className="ring-2 ring-amber-300 shadow-[0_0_18px_rgba(252,211,77,0.7)]"
              />
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

function HandOutcomeSummary({
  events,
  game,
}: {
  readonly events: readonly OutcomeEvent[];
  readonly game: GameSnapshot;
}) {
  if (events.length === 0) return null;
  return (
    <section
      data-outcome-hand-id={game.handId ?? undefined}
      className="mx-auto grid w-full max-w-3xl gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm"
      aria-labelledby="hand-outcome-heading"
    >
      <h2 id="hand-outcome-heading" className="text-sm font-semibold text-emerald-950">
        {message("table.feedback.handOutcome")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {events.map((event) =>
          event.type === "PLAYER_REVEALED" ? (
            <div className="rounded-xl bg-slate-50 p-3" key={`reveal:${event.payload.playerId}`}>
              <p className="mb-2 text-xs font-semibold text-slate-800">
                {publicPlayerName(game, event.payload.playerId)} ·{" "}
                {publicHandRankName(event.payload.handRank)}
              </p>
              <div className="flex gap-1" aria-label={message("table.bestFiveServer")}>
                {event.payload.handRank.bestFiveCards.map((card) => (
                  <CardFace card={card} variant="seat" key={`${card.rank}:${card.suit}`} />
                ))}
              </div>
            </div>
          ) : (
            <div
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
              key={`pot:${event.payload.potIndex}`}
            >
              <h3 className="font-semibold">
                {potName(event.payload.potIndex)} · {event.payload.potAmount}
              </h3>
              <ul className="mt-1 space-y-1">
                {event.payload.awards.map((award) => (
                  <li key={award.playerId}>
                    {formatMessage("table.feedback.award", {
                      name: publicPlayerName(game, award.playerId),
                      amount: award.amount,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </div>
    </section>
  );
}

function isProjectedBestCard(bestFiveCards: readonly Card[], candidate: Card): boolean {
  return bestFiveCards.some((card) => card.rank === candidate.rank && card.suit === candidate.suit);
}
function RankingSummary({ game }: { readonly game: GameSnapshot }) {
  const players = new Map(game.players.map((player) => [player.playerId, player.displayName]));
  return (
    <section
      aria-labelledby="rankings-heading"
      className="mx-auto w-full max-w-xl rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
    >
      <h2 id="rankings-heading" className="font-semibold">
        {message("table.tournamentFinished")}
      </h2>
      <ol className="mt-2 list-decimal pl-5">
        {game.rankings.map((ranking) => (
          <li key={ranking.playerId}>
            {players.get(ranking.playerId) ?? message("table.player")} ·{" "}
            {formatMessage("table.rank", { position: ranking.placement.from })}
          </li>
        ))}
      </ol>
    </section>
  );
}
type ButtonTone = "neutral" | "fold" | "call" | "bet" | "allIn";
function ActionButton({
  label,
  onClick,
  disabled = false,
  ariaLabel,
  tone = "neutral",
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly tone?: ButtonTone;
}) {
  return (
    <button
      aria-label={ariaLabel}
      className={`${actionButtonClass} ${buttonToneClass[tone]}`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
function TableFrame({
  children,
  reducedMotion = false,
  layout,
}: {
  readonly children: ReactNode;
  readonly reducedMotion?: boolean;
  readonly layout?: TableLayout;
}) {
  return (
    <main
      data-reduced-motion={reducedMotion}
      data-table-layout={layout}
      style={tableMotionStyle}
      className="rr-table-page table-controls mx-auto flex w-full max-w-[1440px] flex-col gap-1.5 overflow-hidden p-2 text-slate-900 sm:gap-2 sm:px-5 sm:py-3"
    >
      {children}
    </main>
  );
}
const tableMotionStyle = {
  "--board-flight-duration": `${visualTimings.boardFlight}ms`,
  "--board-flip-duration": `${visualTimings.boardFlip}ms`,
  "--board-flip-delay": `${visualTimings.boardFlipDelay}ms`,
  "--showdown-source-duration": `${visualTimings.showdownSource}ms`,
  "--showdown-discard-duration": `${visualTimings.showdownDiscard}ms`,
  "--showdown-discard-delay": `${visualTimings.showdownDiscardDelay}ms`,
  "--showdown-best-duration": `${visualTimings.showdownBest}ms`,
  "--showdown-label-duration": `${visualTimings.showdownLabel}ms`,
  "--showdown-label-delay": `${visualTimings.showdownLabelDelay}ms`,
  "--winner-duration": `${animationTimings.winner}ms`,
  "--hard-forward-duration": `${animationTimings.hardForwardFade}ms`,
  "--control-feedback-duration": `${visualTimings.controlFeedback}ms`,
} as CSSProperties;
function resolveHandNumber(game: GameSnapshot, events: readonly AppliedHandEvent[]): number | null {
  if (game.handNumber !== undefined) return game.handNumber;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const entry = events[index];
    if (entry?.event.type === "HAND_STARTED") return entry.event.payload.handNumber;
  }
  if (game.handId !== null) {
    const match = /(\d+)$/.exec(game.handId);
    if (match !== null) {
      const parsed = Number(match[1]);
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}
function formatBigBlinds(stack: number, bigBlind: number): string {
  if (bigBlind <= 0) return "";
  const ratio = stack / bigBlind;
  const formatted =
    ratio >= 1000
      ? Math.round(ratio).toLocaleString("zh-CN")
      : ratio.toFixed(1).replace(/\.0$/, "");
  return formatMessage("table.bigBlindCount", { count: formatted });
}
function actorName(game: GameSnapshot): string | null {
  return (
    game.players.find((player) => player.playerId === game.currentActorPlayerId)?.displayName ??
    null
  );
}
function ownPokerStatus(
  room: ReturnType<typeof useProjectionState>["room"],
  playerId: string,
): "ACTIVE" | "EXIT_PENDING" | "WITHDRAWN" | "ELIMINATED" | null {
  return room?.players.find((player) => player.playerId === playerId)?.pokerStatus ?? null;
}
function cardSuit(card: Card): string {
  return card.suit === "CLUBS"
    ? "♣"
    : card.suit === "DIAMONDS"
      ? "♦"
      : card.suit === "HEARTS"
        ? "♥"
        : "♠";
}
function phaseName(phase: GameSnapshot["handPhase"]): string {
  switch (phase) {
    case "PREFLOP":
      return message("table.phases.PREFLOP");
    case "FLOP":
      return message("table.phases.FLOP");
    case "TURN":
      return message("table.phases.TURN");
    case "RIVER":
      return message("table.phases.RIVER");
    case "HAND_END":
      return message("table.phases.HAND_END");
    default:
      return "—";
  }
}
function cardName(card: Card): string {
  return `${suitName(card.suit)} ${card.rank}`;
}
function suitName(suit: Card["suit"]): string {
  switch (suit) {
    case "CLUBS":
      return message("table.suits.CLUBS");
    case "DIAMONDS":
      return message("table.suits.DIAMONDS");
    case "HEARTS":
      return message("table.suits.HEARTS");
    case "SPADES":
      return message("table.suits.SPADES");
  }
}
const tableSeatPositions = [
  { left: "50%", top: "0%", betLeft: "62%", betTop: "13%" },
  { left: "76%", top: "8%", betLeft: "71%", betTop: "26%" },
  { left: "98%", top: "33%", betLeft: "84%", betTop: "34%" },
  { left: "98%", top: "67%", betLeft: "84%", betTop: "66%" },
  { left: "76%", top: "92%", betLeft: "72%", betTop: "68%" },
  { left: "50%", top: "100%", betLeft: "63%", betTop: "78%" },
  { left: "24%", top: "92%", betLeft: "28%", betTop: "68%" },
  { left: "2%", top: "67%", betLeft: "16%", betTop: "66%" },
  { left: "2%", top: "33%", betLeft: "16%", betTop: "34%" },
  { left: "24%", top: "8%", betLeft: "29%", betTop: "26%" },
] as const;
const buttonClass = "rr-button";
const actionButtonClass = "rr-action";
const buttonToneClass: Record<ButtonTone, string> = {
  neutral: "rr-action-neutral",
  fold: "rr-action-fold",
  call: "rr-action-call",
  bet: "rr-action-bet",
  allIn: "rr-action-allin",
};
const seatBadgeTone: Record<SeatBadge, string> = {
  D: "bg-slate-950",
  SB: "bg-sky-700",
  BB: "bg-amber-700",
};
const seatBadgeLabel: Record<SeatBadge, MessageKey> = {
  D: "table.badges.dealer",
  SB: "table.badges.smallBlind",
  BB: "table.badges.bigBlind",
};

function seatPosition(slot: number): CSSProperties {
  const position = tableSeatPositions[slot] ?? tableSeatPositions[0]!;
  return {
    "--seat-left": position.left,
    "--seat-top": position.top,
    "--bet-left": position.betLeft,
    "--bet-top": position.betTop,
  } as CSSProperties;
}
function subscribeNever(): () => void {
  return () => undefined;
}
function getTableHeadingSlot(): HTMLElement | null {
  return document.getElementById("table-heading-slot");
}
function getTableActionsSlot(): HTMLElement | null {
  return document.getElementById("table-actions-slot");
}
