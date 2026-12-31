import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { playerProfiles } from "@/lib/db/schema";
import {
  MAX_EXP,
  SKIN_CATALOG,
  computeLevelFromExp,
  getRedeemReward,
  sanitizeOwnedSkins,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

export const dynamic = "force-dynamic";

const redeemSchema = z.object({
  code: z.string().trim().min(2).max(40),
});

export async function POST(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  const parsed = redeemSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Masukkan kode redeem yang valid." }, { status: 400 });
  }

  const reward = getRedeemReward(parsed.data.code);
  if (!reward) {
    return NextResponse.json({ error: "Kode redeem tidak valid atau sudah kedaluwarsa." }, { status: 404 });
  }

  await getOrCreatePlayerState(session.user.id, session.user.name);

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT user_id FROM player_profiles WHERE user_id = ${session.user.id} FOR UPDATE`
    );

    const [profile] = await tx
      .select()
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, session.user.id))
      .limit(1);

    if (!profile) {
      return { status: 404 as const, error: "Profil pemain tidak ditemukan." };
    }

    const usedCodes = Array.isArray(profile.redeemedCodes) ? [...profile.redeemedCodes] : [];
    if (usedCodes.includes(reward.code)) {
      return {
        status: 409 as const,
        error: "Kode redeem ini sudah pernah digunakan pada akun kamu.",
      };
    }

    const ownedSkins = sanitizeOwnedSkins(profile.ownedSkins);

    if (reward.kind === "RANDOM_SKIN") {
      const allSkinIds = Object.keys(SKIN_CATALOG);
      const unowned = allSkinIds.filter((id) => !ownedSkins.includes(id));
      if (unowned.length === 0) {
        return {
          status: 409 as const,
          error: "Kamu sudah memiliki semua Skin Shop!",
        };
      }
      const pickedId = unowned[Math.floor(Math.random() * unowned.length)];
      const pickedMeta = SKIN_CATALOG[pickedId];
      const nextOwned = [...ownedSkins, pickedId];
      usedCodes.push(reward.code);

      await tx
        .update(playerProfiles)
        .set({
          ownedSkins: nextOwned,
          redeemedCodes: usedCodes,
          updatedAt: new Date(),
        })
        .where(eq(playerProfiles.userId, session.user.id));

      return {
        status: 200 as const,
        reward: {
          kind: "RANDOM_SKIN" as const,
          code: reward.code,
          skinId: pickedId,
          skinRole: pickedMeta.role,
          expGain: 0,
          goldGain: 0,
        },
        account: {
          exp: profile.exp,
          level: profile.level,
          gold: profile.gold,
          ownedSkins: nextOwned,
          redeemedCodes: usedCodes,
        },
      };
    }

    const prevExp = Math.min(MAX_EXP, Math.max(0, profile.exp));
    const nextExp = Math.min(MAX_EXP, prevExp + reward.exp);
    const actualExp = nextExp - prevExp;
    const nextLevel = computeLevelFromExp(nextExp);
    const nextGold = Math.max(0, profile.gold + reward.gold);
    usedCodes.push(reward.code);

    await tx
      .update(playerProfiles)
      .set({
        exp: nextExp,
        level: nextLevel,
        gold: nextGold,
        redeemedCodes: usedCodes,
        updatedAt: new Date(),
      })
      .where(eq(playerProfiles.userId, session.user.id));

    return {
      status: 200 as const,
      reward: {
        kind: "CURRENCY" as const,
        code: reward.code,
        expGain: actualExp,
        requestedExp: reward.exp,
        goldGain: reward.gold,
      },
      account: {
        exp: nextExp,
        level: nextLevel,
        gold: nextGold,
        ownedSkins: ownedSkins,
        redeemedCodes: usedCodes,
      },
    };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { ok: true, reward: result.reward, account: result.account },
    { headers: { "Cache-Control": "no-store" } }
  );
}
