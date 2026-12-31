import {
  pgTable,
  text,
  varchar,
  integer,
  boolean,
  jsonb,
  serial,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

export const playerProfiles = pgTable("player_profiles", {
  userId: text("user_id").primaryKey(),
  name: varchar("name", { length: 16 }).notNull().default("Player_01"),
  avatar: varchar("avatar", { length: 16 }).notNull().default("🎭"),
  level: integer("level").notNull().default(1),
  exp: integer("exp").notNull().default(0),
  gold: integer("gold").notNull().default(0),
  played: integer("played").notNull().default(0),
  won: integer("won").notNull().default(0),
  rp: integer("rp").notNull().default(0),
  preferredRole: varchar("preferred_role", { length: 32 }).notNull().default("RANDOM"),
  ownedSkins: jsonb("owned_skins").$type<string[]>().notNull().default([]),
  equippedSkins: jsonb("equipped_skins").$type<Record<string, string>>().notNull().default({}),
  redeemedCodes: jsonb("redeemed_codes").$type<string[]>().notNull().default([]),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const playerSettings = pgTable("player_settings", {
  userId: text("user_id").primaryKey(),
  sound: boolean("sound").notNull().default(true),
  volume: integer("volume").notNull().default(80),
  nightSec: integer("night_sec").notNull().default(25),
  daySec: integer("day_sec").notNull().default(40),
  voteSec: integer("vote_sec").notNull().default(20),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const matchHistory = pgTable(
  "match_history",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    won: boolean("won").notNull(),
    mode: varchar("mode", { length: 16 }).notNull(),
    role: varchar("role", { length: 48 }).notNull(),
    faction: varchar("faction", { length: 16 }).notNull(),
    rounds: integer("rounds").notNull().default(1),
    playerCount: integer("player_count").notNull().default(10),
    rpChange: integer("rp_change").notNull().default(0),
    rpText: varchar("rp_text", { length: 32 }).notNull().default("Non-Ranked"),
    expGain: integer("exp_gain").notNull().default(0),
    goldGain: integer("gold_gain").notNull().default(0),
    dateStr: varchar("date_str", { length: 48 }).notNull().default("-"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("match_history_user_created_idx").on(table.userId, table.createdAt)]
);

export const savedMatches = pgTable("saved_matches", {
  userId: text("user_id").primaryKey(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ==================== MULTIPLAYER ASLI (SERVER-AUTHORITATIVE) ====================
export const mpRooms = pgTable(
  "mp_rooms",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 8 }).notNull().unique(),
    hostUserId: text("host_user_id").notNull(),
    title: varchar("title", { length: 40 }).notNull().default("Room Who's Killer"),
    status: varchar("status", { length: 16 }).notNull().default("WAITING"), // WAITING | PLAYING | ENDED
    phase: varchar("phase", { length: 16 }).notNull().default("LOBBY"), // LOBBY | NIGHT | DAY | VOTE | ENDED
    round: integer("round").notNull().default(0),
    phaseEndsAt: timestamp("phase_ends_at", { withTimezone: true }),
    nightSec: integer("night_sec").notNull().default(25),
    daySec: integer("day_sec").notNull().default(40),
    voteSec: integer("vote_sec").notNull().default(20),
    maxPlayers: integer("max_players").notNull().default(10),
    isPrivate: boolean("is_private").notNull().default(false),
    enabledRoles: jsonb("enabled_roles").$type<string[]>().notNull().default([]),
    targetKillers: integer("target_killers"),
    targetNeutrals: integer("target_neutrals"),
    lastVoteResult: jsonb("last_vote_result").$type<Record<string, unknown> | null>(),
    winningFaction: varchar("winning_faction", { length: 16 }),
    soloWinnerUserId: text("solo_winner_user_id"),
    winnerSummary: text("winner_summary"),
    judgeDefendants: jsonb("judge_defendants").$type<string[]>().notNull().default([]),
    kickedUserIds: jsonb("kicked_user_ids").$type<string[]>().notNull().default([]),
    stateVersion: integer("state_version").notNull().default(1),
    rewardsGranted: boolean("rewards_granted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("mp_rooms_status_updated_idx").on(table.status, table.updatedAt)]
);

export const mpRoomPlayers = pgTable(
  "mp_room_players",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => mpRooms.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    name: varchar("name", { length: 16 }).notNull(),
    avatar: varchar("avatar", { length: 16 }).notNull().default("🎭"),
    seat: integer("seat").notNull().default(0),
    role: varchar("role", { length: 32 }),
    faction: varchar("faction", { length: 16 }),
    alive: boolean("alive").notNull().default(true),
    isHost: boolean("is_host").notNull().default(false),
    isBot: boolean("is_bot").notNull().default(false),
    voteImmune: boolean("vote_immune").notNull().default(false),
    hasShield: boolean("has_shield").notNull().default(false),
    shieldCharges: integer("shield_charges").notNull().default(0),
    cleaned: boolean("cleaned").notNull().default(false),
    dragonStreak: integer("dragon_streak").notNull().default(0),
    execTargetRole: varchar("exec_target_role", { length: 32 }),
    execMistakes: integer("exec_mistakes").notNull().default(0),
    mayorExtraVotes: integer("mayor_extra_votes").notNull().default(0),
    mayorSavedRound: integer("mayor_saved_round").notNull().default(-1),
    doctorCharges: integer("doctor_charges").notNull().default(0),
    seerCharges: integer("seer_charges").notNull().default(0),
    judgeUsed: boolean("judge_used").notNull().default(false),
    extraState: jsonb("extra_state").$type<Record<string, unknown>>().notNull().default({}),
    won: boolean("won"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mp_room_players_room_idx").on(table.roomId, table.seat),
    index("mp_room_players_room_user_idx").on(table.roomId, table.userId),
  ]
);

export const mpRoomMessages = pgTable(
  "mp_room_messages",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => mpRooms.id, { onDelete: "cascade" }),
    round: integer("round").notNull().default(0),
    phase: varchar("phase", { length: 16 }).notNull().default("LOBBY"),
    senderUserId: text("sender_user_id"),
    senderName: varchar("sender_name", { length: 24 }).notNull().default("Sistem"),
    senderAvatar: varchar("sender_avatar", { length: 16 }).notNull().default("🎭"),
    kind: varchar("kind", { length: 16 }).notNull().default("CHAT"), // SYS | CHAT | ALERT | VOTE | PRIVATE
    recipientUserId: text("recipient_user_id"), // null = public
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mp_room_messages_room_id_idx").on(table.roomId, table.id),
    index("mp_room_messages_room_recip_id_idx").on(table.roomId, table.recipientUserId, table.id),
  ]
);

export const mpRoomActions = pgTable(
  "mp_room_actions",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => mpRooms.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    actionType: varchar("action_type", { length: 24 }).notNull(), // KILL | REVIVE | INSPECT | SHOOT
    targetUserId: text("target_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mp_room_actions_room_round_idx").on(table.roomId, table.round),
    index("mp_room_actions_room_round_actor_idx").on(table.roomId, table.round, table.actorUserId),
  ]
);

export const mpRoomVotes = pgTable(
  "mp_room_votes",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => mpRooms.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    voterUserId: text("voter_user_id").notNull(),
    targetUserId: text("target_user_id"), // null = Skip Vote
    weight: integer("weight").notNull().default(1),
    isExtra: boolean("is_extra").notNull().default(false),
    isSaveVote: boolean("is_save_vote").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mp_room_votes_room_round_idx").on(table.roomId, table.round),
    index("mp_room_votes_room_round_voter_idx").on(table.roomId, table.round, table.voterUserId),
  ]
);
