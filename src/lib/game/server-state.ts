import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  matchHistory,
  playerProfiles,
  playerSettings,
  savedMatches,
} from "@/lib/db/schema";
import {
  MAX_EXP,
  MAX_MATCH_HISTORY,
  MAX_PLAYER_NAME_LENGTH,
  computeLevelFromExp,
  normalizeRoleName,
  sanitizeEquippedSkins,
  sanitizeOwnedSkins,
} from "./catalog";

export interface ClientAccountDTO {
  name: string;
  avatar: string;
  level: number;
  exp: number;
  gold: number;
  ownedSkins: string[];
  equippedSkins: Record<string, string>;
  played: number;
  won: number;
  rp: number;
  preferredRole: string;
  onboardingCompleted: boolean;
  history: Array<{
    won: boolean;
    mode: string;
    role: string;
    faction: string;
    rounds: number;
    playerCount: number;
    rpChange: number;
    rpText: string;
    expGain: number;
    goldGain: number;
    dateStr: string;
  }>;
}

export interface ClientSettingsDTO {
  sound: boolean;
  volume: number;
  nightSec: number;
  daySec: number;
  voteSec: number;
}

export async function getOrCreatePlayerState(userId: string, fallbackName?: string | null) {
  const safeDefaultName =
    (fallbackName || "Player_01").trim().slice(0, MAX_PLAYER_NAME_LENGTH) || "Player_01";

  await db
    .insert(playerProfiles)
    .values({
      userId,
      name: safeDefaultName,
      avatar: "🎭",
      level: 1,
      exp: 0,
      gold: 0,
      played: 0,
      won: 0,
      rp: 0,
      preferredRole: "RANDOM",
      ownedSkins: [],
      equippedSkins: {},
      onboardingCompleted: false,
    })
    .onConflictDoNothing({ target: playerProfiles.userId });

  await db
    .insert(playerSettings)
    .values({
      userId,
      sound: true,
      volume: 80,
      nightSec: 25,
      daySec: 40,
      voteSec: 20,
    })
    .onConflictDoNothing({ target: playerSettings.userId });

  const [profile] = await db
    .select()
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1);

  const [settings] = await db
    .select()
    .from(playerSettings)
    .where(eq(playerSettings.userId, userId))
    .limit(1);

  const historyRows = await db
    .select()
    .from(matchHistory)
    .where(eq(matchHistory.userId, userId))
    .orderBy(desc(matchHistory.createdAt), desc(matchHistory.id))
    .limit(MAX_MATCH_HISTORY);

  const [savedRow] = await db
    .select({ payload: savedMatches.payload })
    .from(savedMatches)
    .where(eq(savedMatches.userId, userId))
    .limit(1);

  const ownedSkins = sanitizeOwnedSkins(profile.ownedSkins);
  const equippedSkins = sanitizeEquippedSkins(profile.equippedSkins, ownedSkins);
  const clampedExp = Math.min(MAX_EXP, Math.max(0, profile.exp));

  const account: ClientAccountDTO = {
    name: profile.name.slice(0, MAX_PLAYER_NAME_LENGTH),
    avatar: profile.avatar,
    level: computeLevelFromExp(clampedExp),
    exp: clampedExp,
    gold: Math.max(0, profile.gold),
    ownedSkins,
    equippedSkins,
    played: Math.max(0, profile.played),
    won: Math.max(0, profile.won),
    rp: Math.max(0, profile.rp),
    preferredRole: normalizeRoleName(profile.preferredRole),
    onboardingCompleted: Boolean(profile.onboardingCompleted),
    history: historyRows.map((h) => ({
      won: h.won,
      mode: h.mode,
      role: h.role,
      faction: h.faction,
      rounds: h.rounds,
      playerCount: h.playerCount,
      rpChange: h.rpChange,
      rpText: h.rpText,
      expGain: h.expGain,
      goldGain: h.goldGain,
      dateStr: h.dateStr,
    })),
  };

  const cfg: ClientSettingsDTO = {
    sound: settings.sound,
    volume: settings.volume,
    nightSec: settings.nightSec,
    daySec: settings.daySec,
    voteSec: settings.voteSec,
  };

  return {
    account,
    cfg,
    savedMatch: savedRow?.payload ?? null,
  };
}
