import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { matchHistory, playerProfiles, playerSettings, savedMatches } from "@/lib/db/schema";
import {
  ALLOWED_AVATARS,
  ALLOWED_DAY_SECS,
  ALLOWED_FACTIONS,
  ALLOWED_MODES,
  ALLOWED_NIGHT_SECS,
  ALLOWED_VOTE_SECS,
  MAX_EXP,
  MAX_MATCH_HISTORY,
  MAX_PLAYER_NAME_LENGTH,
  computeLevelFromExp,
  normalizeRoleName,
  sanitizeEquippedSkins,
  sanitizeOwnedSkins,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

const historyItemSchema = z.object({
  won: z.boolean().catch(false),
  mode: z.enum(ALLOWED_MODES).catch("CLASSIC"),
  role: z.string().max(48).catch("Warga"),
  faction: z.enum(ALLOWED_FACTIONS).catch("Human"),
  rounds: z.number().int().min(1).max(200).catch(1),
  playerCount: z.number().int().min(2).max(20).catch(10),
  rpChange: z.number().int().min(-100).max(100).catch(0),
  rpText: z.string().max(32).catch("Non-Ranked"),
  expGain: z.number().int().min(0).max(500).catch(0),
  goldGain: z.number().int().min(0).max(500).catch(0),
  dateStr: z.string().max(48).catch("-"),
});

const migrateSchema = z.object({
  force: z.boolean().optional(),
  account: z
    .object({
      name: z.string().trim().min(1).max(64),
      avatar: z.string().max(16).optional(),
      exp: z.number().int().min(0).max(MAX_EXP).optional(),
      gold: z.number().int().min(0).max(500_000).optional(),
      played: z.number().int().min(0).max(100_000).optional(),
      won: z.number().int().min(0).max(100_000).optional(),
      rp: z.number().int().min(0).max(50_000).optional(),
      preferredRole: z.string().max(40).optional(),
      ownedSkins: z.array(z.string()).optional(),
      equippedSkins: z.record(z.string(), z.string()).optional(),
      history: z.array(historyItemSchema).max(MAX_MATCH_HISTORY).optional(),
    })
    .optional(),
  cfg: z
    .object({
      sound: z.boolean().optional(),
      volume: z.number().int().min(10).max(100).optional(),
      nightSec: z.number().int().refine((v) => (ALLOWED_NIGHT_SECS as readonly number[]).includes(v)).optional(),
      daySec: z.number().int().refine((v) => (ALLOWED_DAY_SECS as readonly number[]).includes(v)).optional(),
      voteSec: z.number().int().refine((v) => (ALLOWED_VOTE_SECS as readonly number[]).includes(v)).optional(),
    })
    .optional(),
  savedMatch: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  const parsed = migrateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Format data migrasi lokal tidak valid." }, { status: 400 });
  }

  const current = await getOrCreatePlayerState(session.user.id, session.user.name);
  const isFresh =
    current.account.played === 0 &&
    current.account.gold === 0 &&
    current.account.exp === 0 &&
    current.account.ownedSkins.length === 0 &&
    current.account.history.length === 0;

  if (!isFresh && !parsed.data.force) {
    return NextResponse.json(
      {
        error: "Akun Neon sudah memiliki progres. Migrasi dilewati agar tidak menimpa data cloud.",
        skipped: true,
      },
      { status: 409 }
    );
  }

  await db.transaction(async (tx) => {
    if (parsed.data.account) {
      const a = parsed.data.account;
      const owned = sanitizeOwnedSkins(a.ownedSkins);
      const equipped = sanitizeEquippedSkins(a.equippedSkins, owned);
      const cleanExp = Math.min(MAX_EXP, Math.max(0, a.exp ?? 0));
      const cleanAvatar = (ALLOWED_AVATARS as readonly string[]).includes(a.avatar || "")
        ? (a.avatar as string)
        : "🎭";

      await tx
        .update(playerProfiles)
        .set({
          name: a.name.trim().slice(0, MAX_PLAYER_NAME_LENGTH) || "Player_01",
          avatar: cleanAvatar,
          exp: cleanExp,
          level: computeLevelFromExp(cleanExp),
          gold: Math.max(0, a.gold ?? 0),
          played: Math.max(0, a.played ?? 0),
          won: Math.max(0, a.won ?? 0),
          rp: Math.max(0, a.rp ?? 0),
          preferredRole: normalizeRoleName(a.preferredRole),
          ownedSkins: owned,
          equippedSkins: equipped,
          updatedAt: new Date(),
        })
        .where(eq(playerProfiles.userId, session.user.id));

      if (a.history && a.history.length > 0) {
        await tx.delete(matchHistory).where(eq(matchHistory.userId, session.user.id));
        const rows = a.history
          .slice(0, MAX_MATCH_HISTORY)
          .reverse()
          .map((h) => ({
            userId: session.user.id,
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
          }));
        await tx.insert(matchHistory).values(rows);
      }
    }

    if (parsed.data.cfg) {
      const c = parsed.data.cfg;
      await tx
        .update(playerSettings)
        .set({
          sound: c.sound ?? true,
          volume: c.volume ?? 80,
          nightSec: c.nightSec ?? 25,
          daySec: c.daySec ?? 40,
          voteSec: c.voteSec ?? 20,
          updatedAt: new Date(),
        })
        .where(eq(playerSettings.userId, session.user.id));
    }

    if (parsed.data.savedMatch) {
      const serialized = JSON.stringify(parsed.data.savedMatch);
      if (Buffer.byteLength(serialized, "utf8") <= 512 * 1024) {
        await tx
          .insert(savedMatches)
          .values({
            userId: session.user.id,
            payload: parsed.data.savedMatch,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: savedMatches.userId,
            set: {
              payload: parsed.data.savedMatch,
              updatedAt: new Date(),
            },
          });
      }
    }
  });

  const updated = await getOrCreatePlayerState(session.user.id, session.user.name);
  return NextResponse.json({ ok: true, ...updated });
}
