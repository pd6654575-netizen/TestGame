import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { matchHistory, playerProfiles, savedMatches } from "@/lib/db/schema";
import {
  ALL_ROLE_NAMES,
  ALLOWED_FACTIONS,
  ALLOWED_MODES,
  MAX_EXP,
  computeLevelFromExp,
  computeMatchRewards,
  normalizeRoleName,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

const MATCH_RESULT_COOLDOWN_MS = 15_000;
const lastSubmitByUser = new Map<string, number>();

function checkSubmitCooldown(userId: string): boolean {
  const now = Date.now();
  if (lastSubmitByUser.size > 500) {
    for (const [k, ts] of lastSubmitByUser) {
      if (now - ts >= MATCH_RESULT_COOLDOWN_MS) lastSubmitByUser.delete(k);
    }
  }
  const prev = lastSubmitByUser.get(userId);
  if (prev !== undefined && now - prev < MATCH_RESULT_COOLDOWN_MS) {
    return false;
  }
  lastSubmitByUser.set(userId, now);
  return true;
}

const matchResultSchema = z.object({
  mode: z.enum(ALLOWED_MODES),
  won: z.boolean(),
  role: z.string().trim().min(1).max(48),
  faction: z.enum(ALLOWED_FACTIONS),
  rounds: z.number().int().min(1).max(200),
  playerCount: z.number().int().min(2).max(20),
  dateStr: z.string().trim().min(1).max(48).optional(),
});

export async function POST(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkSubmitCooldown(session.user.id)) {
    return NextResponse.json(
      { error: "Terlalu cepat mengirim hasil pertandingan. Tunggu beberapa detik." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  const parsed = matchResultSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data hasil pertandingan tidak valid." }, { status: 400 });
  }

  const { mode, won, faction, rounds, playerCount } = parsed.data;
  const role = normalizeRoleName(parsed.data.role);
  if (role === "RANDOM" || !ALL_ROLE_NAMES.has(role)) {
    return NextResponse.json({ error: "Nama peran tidak dikenali." }, { status: 400 });
  }
  const now = new Date();
  const dateStr =
    parsed.data.dateStr ||
    now.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) +
      " " +
      now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  // Rewards computed strictly on the server
  const rewards = computeMatchRewards(mode, won);
  const rpText =
    mode === "RANKED"
      ? rewards.rpChange >= 0
        ? `+${rewards.rpChange} RP`
        : `${rewards.rpChange} RP`
      : "Non-Ranked";

  await getOrCreatePlayerState(session.user.id, session.user.name);

  let actualExpAdded = 0;
  await db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, session.user.id))
      .limit(1);

    const prevExp = Math.min(MAX_EXP, Math.max(0, profile.exp));
    const nextExp = Math.min(MAX_EXP, prevExp + rewards.expGain);
    actualExpAdded = nextExp - prevExp;
    const nextLevel = computeLevelFromExp(nextExp);
    const nextGold = Math.max(0, profile.gold + rewards.goldGain);
    const nextRp = Math.max(0, profile.rp + rewards.rpChange);

    await tx
      .update(playerProfiles)
      .set({
        played: profile.played + 1,
        won: profile.won + (won ? 1 : 0),
        exp: nextExp,
        level: nextLevel,
        gold: nextGold,
        rp: nextRp,
        updatedAt: new Date(),
      })
      .where(eq(playerProfiles.userId, session.user.id));

    await tx.insert(matchHistory).values({
      userId: session.user.id,
      won,
      mode,
      role,
      faction,
      rounds,
      playerCount,
      rpChange: rewards.rpChange,
      rpText,
      expGain: actualExpAdded,
      goldGain: rewards.goldGain,
      dateStr,
    });

    await tx.delete(savedMatches).where(eq(savedMatches.userId, session.user.id));
  });

  const state = await getOrCreatePlayerState(session.user.id, session.user.name);
  return NextResponse.json({
    ok: true,
    rewards: {
      actualExpAdded,
      goldGain: rewards.goldGain,
      rpChange: rewards.rpChange,
      rpText,
    },
    account: state.account,
  });
}
