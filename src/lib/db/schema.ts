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
