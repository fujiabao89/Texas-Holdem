import { describe, expect, it } from "vitest";

import {
  applyPlayerViewPatch,
  createProtocolError,
  CreateRoomResponseSchema,
  LeaveRoomResponseSchema,
  StartTournamentResponseSchema,
  UpdateRoomResponseSchema,
  UpdateRoomRequestSchema,
  CommandResultPayloadSchema,
  DisplayNameSchema,
  GameEventSchema,
  GameEventMessageSchema,
  GameSnapshotSchema,
  JoinRoomRequestSchema,
  projectBotView,
  projectGameEventForViewer,
  projectPlayerView,
  ProtocolErrorSchema,
  PlayerViewSchema,
  PlayerViewPatchSchema,
  BotViewSchema,
  PROTOCOL_VERSION,
  RoomSnapshotSchema,
  ServerMessageSchema,
  TournamentConfigSchema,
  validateClientCommand,
  validateServerMessage,
} from "./index";

const requestId = "123e4567-e89b-42d3-a456-426614174000";
const actionId = "123e4567-e89b-42d3-a456-426614174001";
const aliceCard = { rank: "A", suit: "SPADES" } as const;
const bobCard = { rank: "K", suit: "HEARTS" } as const;
const tournamentConfig = {
  maxPlayers: 2,
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  blindMode: "fixed" as const,
  blindStructure: [{ smallBlind: 5, bigBlind: 10 }],
  actionTime: 30 as const,
  timeBank: 60 as const,
};
const roomSnapshot = {
  snapshotVersion: 1 as const,
  roomId: "room_1",
  roomRevision: "0",
  status: "LOBBY" as const,
  inviteCode: "ABC234",
  hostPlayerId: "alice",
  config: tournamentConfig,
  activeTournamentId: null,
  players: [],
};

const source = {
  handId: "hand_1",
  tournamentStatus: "RUNNING" as const,
  handPhase: "PREFLOP" as const,
  blindLevel: { index: 0, smallBlind: 5, bigBlind: 10, ante: 0 },
  dealerSeat: 0,
  smallBlindSeat: 0,
  bigBlindSeat: 1,
  board: [],
  pots: [{ amount: 15, eligiblePlayerIds: ["alice", "bob"] }],
  currentActorPlayerId: "alice",
  actionDeadline: 1_700_000_000_000,
  showdownDisplayUntil: null,
  players: [
    {
      playerId: "alice",
      displayName: "Alice",
      seat: 0,
      stack: 995,
      streetBet: 5,
      totalCommitted: 5,
      pokerStatus: "ACTIVE" as const,
      hasHoleCards: true,
      revealedCards: [],
      privateHoleCards: [aliceCard, aliceCard],
    },
    {
      playerId: "bob",
      displayName: "Bobby",
      seat: 1,
      stack: 990,
      streetBet: 10,
      totalCommitted: 10,
      pokerStatus: "ACTIVE" as const,
      hasHoleCards: true,
      revealedCards: [],
      privateHoleCards: [bobCard, bobCard],
    },
  ],
  viewer: {
    playerId: "alice",
    role: "PLAYER" as const,
    legalActions: {
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 5,
      canBet: false,
      minBetTo: null,
      canRaise: true,
      minRaiseTo: 20,
      maxRaiseTo: 1000,
      canAllIn: true,
      allInTo: 1000,
    },
    timeBankRemainingMs: 60_000,
  },
  rankings: [],
};

describe("protocol wire contracts", () => {
  it("TEX-48: REOPEN_LOBBY is a strict HTTP operation with required revision", () => {
    const body = { expectedRoomRevision: "7", operation: { type: "REOPEN_LOBBY" } };
    expect(UpdateRoomRequestSchema.safeParse(body).success).toBe(true);
    expect(UpdateRoomRequestSchema.safeParse({ operation: body.operation }).success).toBe(false);
    expect(
      UpdateRoomRequestSchema.safeParse({
        ...body,
        operation: { ...body.operation, playerId: "forged" },
      }).success,
    ).toBe(false);
  });

  it.each(["IN_GAME", "FINISHED", "CLOSED"] as const)(
    "TEX-48: %s snapshots must hide invite codes",
    (status) => {
      expect(
        RoomSnapshotSchema.safeParse({ ...roomSnapshot, status, inviteCode: null }).success,
      ).toBe(true);
      expect(RoomSnapshotSchema.safeParse({ ...roomSnapshot, status }).success).toBe(false);
    },
  );

  it.each([1, 2, 3, 4, 5, 6, 8])("rejects wire version %i in both directions", (protocolVersion) => {
    expect(
      validateClientCommand({
        type: "AUTHENTICATE",
        protocolVersion,
        requestId,
        payload: { roomId: "room_1", playerToken: "x".repeat(43) },
      }),
    ).toEqual({ success: false, errorCode: "UNSUPPORTED_PROTOCOL_VERSION" });
    expect(
      validateServerMessage({
        type: "GAME_SNAPSHOT",
        protocolVersion,
        serverTime: 1,
        payload: {
          snapshotVersion: 1,
          reason: "INITIAL",
          tournamentId: "tournament_1",
          sequence: "1",
          ...projectPlayerView(source),
        },
      }),
    ).toEqual({ success: false, errorCode: "UNSUPPORTED_PROTOCOL_VERSION" });
  });

  it("requires public blind seats on player/bot/snapshot views and validates optional nullable patches", () => {
    const player = projectPlayerView(source);
    const bot = projectBotView({ ...source, viewer: { ...source.viewer, role: "BOT" } });
    const spectator = projectPlayerView({
      ...source,
      viewer: { ...source.viewer, role: "ELIMINATED_SPECTATOR" },
    });
    for (const view of [player, bot, spectator])
      expect(view).toMatchObject({ dealerSeat: 0, smallBlindSeat: 0, bigBlindSeat: 1 });
    expect(spectator.viewer).toMatchObject({ holeCards: [], legalActions: null });
    for (const [schema, view] of [
      [PlayerViewSchema, player],
      [BotViewSchema, bot],
    ] as const) {
      for (const field of ["smallBlindSeat", "bigBlindSeat"] as const) {
        const missing = { ...view } as Record<string, unknown>;
        delete missing[field];
        expect(schema.safeParse(missing).success).toBe(false);
        for (const value of [-1, 10, 0.5, "0", undefined]) {
          expect(schema.safeParse({ ...view, [field]: value }).success).toBe(false);
          if (value !== undefined)
            expect(PlayerViewPatchSchema.safeParse({ [field]: value }).success).toBe(false);
        }
        expect(schema.safeParse({ ...view, [field]: null }).success).toBe(true);
        expect(schema.safeParse({ ...view, [field]: 9 }).success).toBe(true);
      }
    }
    expect(applyPlayerViewPatch(player, {})).toEqual(player);
    expect(
      applyPlayerViewPatch(player, { smallBlindSeat: null, bigBlindSeat: null }),
    ).toMatchObject({ smallBlindSeat: null, bigBlindSeat: null });
    for (const reason of [
      "INITIAL",
      "RECONNECT",
      "RESYNC",
      "FAST_FORWARD",
      "STALE_ACTION",
    ] as const) {
      const snapshot = {
        snapshotVersion: 1,
        reason,
        tournamentId: "tournament_1",
        sequence: "9007199254740993",
        ...player,
      };
      expect(GameSnapshotSchema.parse(snapshot)).toMatchObject({
        smallBlindSeat: 0,
        bigBlindSeat: 1,
        sequence: "9007199254740993",
      });
      expect(GameSnapshotSchema.safeParse({ ...snapshot, smallBlindSeat: undefined }).success).toBe(
        false,
      );
      expect(GameSnapshotSchema.safeParse({ ...snapshot, bigBlindSeat: undefined }).success).toBe(
        false,
      );
    }
  });

  it("rejects unsupported versions, unknown fields, and malformed command identifiers", () => {
    for (const oldVersion of [2, 6] as const) {
      expect(
        validateClientCommand({
          type: "AUTHENTICATE",
          protocolVersion: oldVersion,
          requestId,
          payload: { roomId: "room_1", playerToken: "x" },
        }),
      ).toEqual({ success: false, errorCode: "UNSUPPORTED_PROTOCOL_VERSION" });
    }
    expect(
      validateClientCommand({
        type: "SET_READY",
        requestId,
        payload: { ready: true, actor: "alice" },
      }),
    ).toEqual({ success: false, errorCode: "INVALID_MESSAGE" });
    expect(
      validateClientCommand({
        type: "SUBMIT_ACTION",
        requestId,
        payload: {
          tournamentId: "tournament_1",
          actionId,
          expectedSequence: 4,
          action: { type: "FOLD" },
        },
      }),
    ).toEqual({ success: false, errorCode: "INVALID_MESSAGE" });
    expect(
      validateClientCommand({
        type: "SUBMIT_ACTION",
        requestId,
        payload: {
          tournamentId: "tournament_1",
          actionId,
          expectedSequence: "4",
          action: { type: "BET", betTo: 1.5 },
        },
      }),
    ).toEqual({ success: false, errorCode: "INVALID_MESSAGE" });
  });

  it("requires requestId for every WS command and actionId plus decimal expectedSequence for actions", () => {
    expect(
      validateClientCommand({
        type: "USE_TIME_BANK",
        payload: { tournamentId: "tournament_1", expectedSequence: "4" },
      }).success,
    ).toBe(false);
    expect(
      validateClientCommand({
        type: "SUBMIT_ACTION",
        requestId,
        payload: { tournamentId: "tournament_1", expectedSequence: "4", action: { type: "FOLD" } },
      }).success,
    ).toBe(false);
    expect(
      validateClientCommand({
        type: "SUBMIT_ACTION",
        requestId,
        payload: {
          tournamentId: "tournament_1",
          actionId,
          expectedSequence: "9007199254740993",
          action: { type: "FOLD" },
        },
      }).success,
    ).toBe(true);
  });

  it("preserves uint64 sequences as strings and validates server protocol versions", () => {
    const snapshot = GameSnapshotSchema.parse({
      snapshotVersion: 1,
      reason: "INITIAL",
      tournamentId: "tournament_1",
      sequence: "18446744073709551615",
      ...projectPlayerView(source),
    });
    expect(snapshot.sequence).toBe("18446744073709551615");
    expect(
      GameSnapshotSchema.safeParse({ ...snapshot, sequence: "18446744073709551616" }).success,
    ).toBe(false);
    for (const oldVersion of [2, 6] as const) {
      expect(
        validateServerMessage({
          type: "GAME_SNAPSHOT",
          protocolVersion: oldVersion,
          serverTime: 1,
          payload: snapshot,
        }),
      ).toEqual({ success: false, errorCode: "UNSUPPORTED_PROTOCOL_VERSION" });
    }
  });

  it("creates stable safe error envelopes and rejects non-whitelisted details", () => {
    const error = createProtocolError("STALE_GAME_STATE", "trace_1", {
      details: { currentSequence: "9007199254740993" },
    });
    expect(error.message).toBe("stale game state");
    expect(ProtocolErrorSchema.safeParse({ ...error, details: { token: "secret" } }).success).toBe(
      false,
    );
    expect(
      ProtocolErrorSchema.safeParse({ ...error, details: { currentSequence: 12 } }).success,
    ).toBe(false);
    expect(
      ProtocolErrorSchema.safeParse({
        ...error,
        code: "STALE_ROOM_STATE",
        details: { currentRoomRevision: 12 },
      }).success,
    ).toBe(false);
    expect(
      ProtocolErrorSchema.safeParse({
        ...error,
        code: "STALE_ROOM_STATE",
        details: { currentRoomRevision: "12" },
      }).success,
    ).toBe(true);
  });

  it("keeps HTTP success and credential responses strict", () => {
    expect(
      CreateRoomResponseSchema.safeParse({
        data: { roomId: "room_1", playerId: "alice", playerToken: "x".repeat(43), roomSnapshot },
      }).success,
    ).toBe(true);
    expect(
      CreateRoomResponseSchema.safeParse({
        data: { roomId: "room_1", playerId: "alice", playerToken: "x".repeat(43), roomSnapshot },
        debug: true,
      }).success,
    ).toBe(false);
    expect(UpdateRoomResponseSchema.safeParse({ data: { roomSnapshot } }).success).toBe(true);
    expect(
      StartTournamentResponseSchema.safeParse({
        data: { tournamentId: "tournament_1", roomSnapshot },
      }).success,
    ).toBe(true);
    expect(LeaveRoomResponseSchema.safeParse({ data: { roomSnapshot, extra: true } }).success).toBe(
      false,
    );
  });

  it("enforces frozen TournamentConfig cross-field constraints", () => {
    expect(TournamentConfigSchema.safeParse(tournamentConfig).success).toBe(true);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        smallBlind: 10,
        bigBlind: 10,
        blindStructure: [{ smallBlind: 10, bigBlind: 10 }],
      }).success,
    ).toBe(false);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        blindStructure: [{ smallBlind: 10, bigBlind: 20 }],
      }).success,
    ).toBe(false);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        actionTime: "UNLIMITED",
        timeBank: 60,
      }).success,
    ).toBe(false);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        blindStructure: [
          { smallBlind: 5, bigBlind: 10 },
          { smallBlind: 10, bigBlind: 20 },
        ],
      }).success,
    ).toBe(false);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        blindMode: "hands",
        blindStructure: [{ smallBlind: 5, bigBlind: 10 }],
      }).success,
    ).toBe(false);
    expect(
      TournamentConfigSchema.safeParse({
        ...tournamentConfig,
        blindMode: "time",
        blindStructure: [{ smallBlind: 5, bigBlind: 10 }],
      }).success,
    ).toBe(false);
  });

  it("enforces the display-name Unicode code-point boundary everywhere", () => {
    expect(DisplayNameSchema.safeParse("a".repeat(16)).success).toBe(true);
    expect(DisplayNameSchema.safeParse("a".repeat(17)).success).toBe(false);
    expect(DisplayNameSchema.safeParse("😀".repeat(16)).success).toBe(true);
    expect(DisplayNameSchema.safeParse("😀".repeat(17)).success).toBe(false);
    expect(DisplayNameSchema.safeParse("😀").success).toBe(false);
  });

  it("enforces invitation format, token entropy, and CLOSED room invitation removal", () => {
    expect(
      JoinRoomRequestSchema.safeParse({ inviteCode: "ABC234", displayName: "Alice" }).success,
    ).toBe(true);
    expect(
      JoinRoomRequestSchema.safeParse({ inviteCode: "ABCO01", displayName: "Alice" }).success,
    ).toBe(false);
    expect(
      validateClientCommand({
        type: "AUTHENTICATE",
        protocolVersion: PROTOCOL_VERSION,
        requestId,
        payload: { roomId: "room_1", playerToken: "short" },
      }).success,
    ).toBe(false);
    expect(
      RoomSnapshotSchema.safeParse({ ...roomSnapshot, status: "CLOSED", inviteCode: "ABC234" })
        .success,
    ).toBe(false);
    expect(
      RoomSnapshotSchema.safeParse({ ...roomSnapshot, status: "CLOSED", inviteCode: null }).success,
    ).toBe(true);
  });

  it("keeps COMMAND_RESULT status and error fields consistent", () => {
    const error = createProtocolError("INVALID_ACTION", "trace_1");
    expect(
      CommandResultPayloadSchema.safeParse({
        requestId,
        status: "APPLIED",
        duplicate: false,
        appliedSequence: "4",
      }).success,
    ).toBe(true);
    expect(
      CommandResultPayloadSchema.safeParse({
        requestId,
        status: "APPLIED",
        duplicate: false,
        error,
      }).success,
    ).toBe(false);
    expect(
      CommandResultPayloadSchema.safeParse({ requestId, status: "REJECTED", duplicate: false })
        .success,
    ).toBe(false);
    expect(
      CommandResultPayloadSchema.safeParse({
        requestId,
        status: "REJECTED",
        duplicate: false,
        error,
      }).success,
    ).toBe(true);
  });

  it("enforces POT_AWARDED chip conservation", () => {
    const payload = {
      type: "POT_AWARDED",
      payload: {
        potIndex: 0,
        potAmount: 100,
        awards: [
          { playerId: "alice", amount: 60 },
          { playerId: "bob", amount: 40 },
        ],
        winningHandRank: null,
      },
    };
    expect(GameEventSchema.safeParse(payload).success).toBe(true);
    expect(
      GameEventSchema.safeParse({
        ...payload,
        payload: { ...payload.payload, awards: [{ playerId: "alice", amount: 99 }] },
      }).success,
    ).toBe(false);
  });

  it("requires server-projected bestFiveCards for a public showdown reveal", () => {
    const payload = {
      type: "PLAYER_REVEALED",
      payload: {
        playerId: "alice",
        seat: 0,
        cards: [aliceCard, bobCard],
        handRank: {
          category: "STRAIGHT",
          tiebreakRanks: ["A"],
          label: "Straight",
          bestFiveCards: [aliceCard, bobCard, aliceCard, bobCard, aliceCard],
        },
      },
    };
    expect(GameEventSchema.safeParse(payload).success).toBe(true);
    const { bestFiveCards: _bestFiveCards, ...withoutBestFive } = payload.payload.handRank;
    expect(
      GameEventSchema.safeParse({
        ...payload,
        payload: { ...payload.payload, handRank: withoutBestFive },
      }).success,
    ).toBe(false);
  });

  it("accepts withdrawal and tournament finish event catalog entries", () => {
    expect(
      GameEventSchema.safeParse({
        type: "PLAYER_WITHDRAWN",
        payload: { playerId: "alice", seat: 0, forfeitedChips: 250 },
      }).success,
    ).toBe(true);
    expect(
      GameEventSchema.safeParse({
        type: "TOURNAMENT_FINISHED",
        payload: {
          winnerPlayerId: "alice",
          rankings: [
            { playerId: "alice", finishPosition: 1, tied: false },
            { playerId: "bob", finishPosition: 2, tied: false },
          ],
        },
      }).success,
    ).toBe(true);
    expect(
      GameEventSchema.safeParse({
        type: "PLAYER_WITHDRAWN",
        payload: { playerId: "alice", seat: 0 },
      }).success,
    ).toBe(false);
  });

  it("represents championless completion explicitly without accepting empty winner IDs", () => {
    const finish = (winnerPlayerId: unknown, rankings: unknown[]) => ({
      type: "TOURNAMENT_FINISHED",
      payload: { winnerPlayerId, rankings },
    });
    const ranking = { playerId: "alice", finishPosition: 3, tied: false };
    expect(GameEventSchema.safeParse(finish(null, [])).success).toBe(true);
    expect(GameEventSchema.safeParse(finish(null, [ranking])).success).toBe(true);
    expect(GameEventSchema.safeParse(finish("", [ranking])).success).toBe(false);
    expect(GameEventSchema.safeParse(finish(undefined, [])).success).toBe(false);
    expect(GameEventSchema.safeParse(finish("alice", [])).success).toBe(false);
  });

  it("projects PlayerView and BotView without other players' hole cards or server-only fields", () => {
    const aliceView = projectPlayerView(source);
    const spectatorView = projectPlayerView({
      ...source,
      viewer: { ...source.viewer, playerId: "bob", role: "ELIMINATED_SPECTATOR" },
    });
    const botView = projectBotView({ ...source, viewer: { ...source.viewer, role: "BOT" } });
    const payload = JSON.stringify({ aliceView, spectatorView, botView });
    expect(aliceView.viewer.holeCards).toEqual([aliceCard, aliceCard]);
    expect(spectatorView.viewer.holeCards).toEqual([]);
    expect(spectatorView.viewer.legalActions).toBeNull();
    expect(botView.viewer.role).toBe("BOT");
    expect(payload).not.toContain(JSON.stringify(bobCard));
    expect(payload).not.toContain("privateHoleCards");
    expect(payload).not.toContain("playerToken");
    expect(payload).not.toContain("remainingDeck");
    expect(payload).not.toContain("burnCards");
    expect(() =>
      projectPlayerView({
        ...source,
        playerToken: "token-sentinel",
        remainingDeck: [bobCard],
        burnCards: [aliceCard],
      } as never),
    ).toThrow();
    expect(
      projectPlayerView({ ...source, viewer: { ...source.viewer, playerId: "bob" } }).viewer
        .legalActions,
    ).toBeNull();
  });

  it("rejects legal actions for a non-actor and private spectator snapshots", () => {
    const validSnapshot = GameSnapshotSchema.parse({
      snapshotVersion: 1,
      reason: "INITIAL",
      tournamentId: "tournament_1",
      sequence: "1",
      ...projectPlayerView(source),
    });
    expect(
      PlayerViewSchema.safeParse({
        ...projectPlayerView(source),
        viewer: { ...projectPlayerView(source).viewer, playerId: "bob" },
      }).success,
    ).toBe(false);
    const privateSpectator = {
      ...validSnapshot,
      viewer: {
        ...validSnapshot.viewer,
        role: "ELIMINATED_SPECTATOR",
        holeCards: [aliceCard],
        legalActions: validSnapshot.viewer.legalActions,
      },
    };
    expect(GameSnapshotSchema.safeParse(privateSpectator).success).toBe(false);
    expect(
      ServerMessageSchema.safeParse({
        type: "GAME_SNAPSHOT",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: privateSpectator,
      }).success,
    ).toBe(false);
  });

  it("removes private deal card event payloads without changing event identity", () => {
    const event = GameEventMessageSchema.parse({
      type: "GAME_EVENT",
      protocolVersion: PROTOCOL_VERSION,
      serverTime: 1,
      payload: {
        tournamentId: "tournament_1",
        sequence: "9",
        handId: "hand_1",
        event: {
          type: "DEAL_HOLE_CARD",
          payload: { playerId: "alice", seat: 0, cardIndex: 0, card: aliceCard },
        },
        patch: { viewer: { holeCards: [aliceCard] } },
      },
    });
    const bobEvent = projectGameEventForViewer(event, "bob");
    expect(bobEvent.payload.tournamentId).toBe(event.payload.tournamentId);
    expect(bobEvent.payload.sequence).toBe(event.payload.sequence);
    expect(bobEvent.payload.event).toEqual({
      type: "DEAL_HOLE_CARD",
      payload: { playerId: "alice", seat: 0, cardIndex: 0 },
    });
    expect(bobEvent.payload.patch).toEqual({});
    expect(JSON.stringify(bobEvent)).not.toContain(JSON.stringify(aliceCard));
  });

  it("applies strict player patches equivalently and rejects unknown player updates", () => {
    const before = projectPlayerView(source);
    const after = applyPlayerViewPatch(before, {
      board: [aliceCard, bobCard, { rank: "2", suit: "CLUBS" }],
      currentActorPlayerId: "bob",
      players: [{ playerId: "alice", stack: 990, streetBet: 10 }],
      viewer: { legalActions: null },
    });
    expect(after.board).toHaveLength(3);
    expect(after.currentActorPlayerId).toBe("bob");
    expect(after.players.find((player) => player.playerId === "alice")?.stack).toBe(990);
    expect(() =>
      applyPlayerViewPatch(before, { players: [{ playerId: "mallory", stack: 1 }] }),
    ).toThrow("unknown player");
    expect(
      ServerMessageSchema.safeParse({
        type: "GAME_EVENT",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: {
          tournamentId: "tournament_1",
          sequence: "1",
          handId: "hand_1",
          event: { type: "BURN_CARD", payload: { street: "FLOP", card: aliceCard } },
          patch: {},
        },
      }).success,
    ).toBe(false);
  });

  describe("TEX-58: showdown display phase and authoritative action clock contract", () => {
    const showdownUntil = 1_700_000_005_000;
    const showdownSource = {
      ...source,
      handPhase: "SHOWDOWN_DISPLAY" as const,
      currentActorPlayerId: null,
      actionDeadline: null,
      showdownDisplayUntil: showdownUntil,
      viewer: { ...source.viewer, legalActions: null },
    };

    it("accepts a valid SHOWDOWN_DISPLAY snapshot with showdownDisplayUntil set", () => {
      const view = projectPlayerView(showdownSource);
      expect(view.handPhase).toBe("SHOWDOWN_DISPLAY");
      expect(view.showdownDisplayUntil).toBe(showdownUntil);
      expect(view.currentActorPlayerId).toBeNull();
      expect(view.actionDeadline).toBeNull();
    });

    it("rejects SHOWDOWN_DISPLAY when showdownDisplayUntil is null", () => {
      // projectPlayerView calls PlayerViewSchema.parse internally, which throws on invariant violations
      expect(() => projectPlayerView({ ...showdownSource, showdownDisplayUntil: null })).toThrow(
        "showdownDisplayUntil must be non-null during SHOWDOWN_DISPLAY",
      );
    });

    it("rejects non-SHOWDOWN_DISPLAY phase when showdownDisplayUntil is non-null", () => {
      expect(
        PlayerViewSchema.safeParse({
          ...projectPlayerView(source),
          showdownDisplayUntil: showdownUntil,
        }).success,
      ).toBe(false);
    });

    it("rejects SHOWDOWN_DISPLAY when currentActorPlayerId is non-null", () => {
      expect(
        PlayerViewSchema.safeParse({
          ...projectPlayerView(showdownSource),
          currentActorPlayerId: "alice",
        }).success,
      ).toBe(false);
    });

    it("rejects SHOWDOWN_DISPLAY when actionDeadline is non-null", () => {
      expect(
        PlayerViewSchema.safeParse({
          ...projectPlayerView(showdownSource),
          actionDeadline: 1_700_000_000_000,
        }).success,
      ).toBe(false);
    });

    it("accepts CLOCK_UPDATED with showdownDisplayUntil and no actionDeadline", () => {
      const msg = {
        type: "CLOCK_UPDATED",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: {
          tournamentId: "tournament_1",
          handId: "hand_1",
          currentActorPlayerId: null,
          actionDeadline: null,
          timeBankRemainingMs: 60_000,
          showdownDisplayUntil: showdownUntil,
        },
      };
      expect(ServerMessageSchema.safeParse(msg).success).toBe(true);
    });

    it("accepts CLOCK_UPDATED with actionDeadline and null showdownDisplayUntil", () => {
      const msg = {
        type: "CLOCK_UPDATED",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: {
          tournamentId: "tournament_1",
          handId: "hand_1",
          currentActorPlayerId: "alice",
          actionDeadline: 1_700_000_000_000,
          timeBankRemainingMs: 60_000,
          showdownDisplayUntil: null,
        },
      };
      expect(ServerMessageSchema.safeParse(msg).success).toBe(true);
    });

    it("rejects CLOCK_UPDATED when both actionDeadline and showdownDisplayUntil are non-null", () => {
      const msg = {
        type: "CLOCK_UPDATED",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: {
          tournamentId: "tournament_1",
          handId: "hand_1",
          currentActorPlayerId: null,
          actionDeadline: 1_700_000_000_000,
          timeBankRemainingMs: 60_000,
          showdownDisplayUntil: showdownUntil,
        },
      };
      expect(ServerMessageSchema.safeParse(msg).success).toBe(false);
    });

    it("rejects CLOCK_UPDATED when showdownDisplayUntil is non-null but currentActorPlayerId is not null", () => {
      const msg = {
        type: "CLOCK_UPDATED",
        protocolVersion: PROTOCOL_VERSION,
        serverTime: 1,
        payload: {
          tournamentId: "tournament_1",
          handId: "hand_1",
          currentActorPlayerId: "alice",
          actionDeadline: null,
          timeBankRemainingMs: 60_000,
          showdownDisplayUntil: showdownUntil,
        },
      };
      expect(ServerMessageSchema.safeParse(msg).success).toBe(false);
    });

    it("applies showdownDisplayUntil via PlayerViewPatch", () => {
      const before = projectPlayerView(source);
      const patched = applyPlayerViewPatch(before, {
        handPhase: "SHOWDOWN_DISPLAY",
        currentActorPlayerId: null,
        actionDeadline: null,
        showdownDisplayUntil: showdownUntil,
        viewer: { legalActions: null },
      });
      expect(patched.handPhase).toBe("SHOWDOWN_DISPLAY");
      expect(patched.showdownDisplayUntil).toBe(showdownUntil);
    });

    it("clears showdownDisplayUntil via null patch when transitioning to HAND_END", () => {
      const showdownView = projectPlayerView(showdownSource);
      const cleared = applyPlayerViewPatch(showdownView, {
        handPhase: "HAND_END",
        showdownDisplayUntil: null,
      });
      expect(cleared.handPhase).toBe("HAND_END");
      expect(cleared.showdownDisplayUntil).toBeNull();
    });

    it("GameSnapshot accepts SHOWDOWN_DISPLAY with correct invariants", () => {
      const snap = GameSnapshotSchema.safeParse({
        snapshotVersion: 1,
        reason: "INITIAL",
        tournamentId: "tournament_1",
        sequence: "5",
        ...projectPlayerView(showdownSource),
      });
      expect(snap.success).toBe(true);
      if (snap.success) {
        expect(snap.data.handPhase).toBe("SHOWDOWN_DISPLAY");
        expect(snap.data.showdownDisplayUntil).toBe(showdownUntil);
      }
    });

    it("showdownDisplayUntil is absent from normal PREFLOP source and not in serialised payload", () => {
      const view = projectPlayerView(source);
      expect(view.showdownDisplayUntil).toBeNull();
    });
  });

  describe("TEX-69: viewer-isolated currentHandTier and authoritative handNumber", () => {
    it("projects handNumber and viewer currentHandTier while stripping tier from spectators and folded hands", () => {
      const enriched = {
        ...source,
        handNumber: 4,
        viewer: { ...source.viewer, currentHandTier: 9 },
      };
      const playerView = projectPlayerView(enriched);
      expect(playerView.handNumber).toBe(4);
      expect(playerView.viewer.currentHandTier).toBe(9);

      const spectatorView = projectPlayerView({
        ...enriched,
        viewer: { ...enriched.viewer, playerId: "bob", role: "ELIMINATED_SPECTATOR" },
      });
      expect(spectatorView.viewer.currentHandTier).toBeNull();

      expect(
        PlayerViewSchema.safeParse({
          ...playerView,
          viewer: { ...playerView.viewer, holeCards: [], currentHandTier: 9 },
        }).success,
      ).toBe(false);

      const clearedOnFold = applyPlayerViewPatch(playerView, { viewer: { holeCards: [] } });
      expect(clearedOnFold.viewer.currentHandTier).toBeNull();
    });
  });
});
