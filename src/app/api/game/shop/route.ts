import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { playerProfiles } from "@/lib/db/schema";
import {
  SKIN_CATALOG,
  sanitizeEquippedSkins,
  sanitizeOwnedSkins,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

const shopActionSchema = z.object({
  skinId: z.string().min(1).max(64),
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

  const parsed = shopActionSchema.safeParse(body);
  if (!parsed.success || !(parsed.data.skinId in SKIN_CATALOG)) {
    return NextResponse.json({ error: "Skin tidak ditemukan." }, { status: 404 });
  }

  const { skinId } = parsed.data;
  const skin = SKIN_CATALOG[skinId];

  await getOrCreatePlayerState(session.user.id, session.user.name);

  try {
    const action = await db.transaction(async (tx) => {
      const [profile] = await tx
        .select()
        .from(playerProfiles)
        .where(eq(playerProfiles.userId, session.user.id))
        .limit(1);

      const owned = sanitizeOwnedSkins(profile.ownedSkins);
      const equipped = sanitizeEquippedSkins(profile.equippedSkins, owned);

      if (owned.includes(skinId)) {
        if (equipped[skin.role] === skinId) {
          delete equipped[skin.role];
          await tx
            .update(playerProfiles)
            .set({ equippedSkins: equipped, updatedAt: new Date() })
            .where(eq(playerProfiles.userId, session.user.id));
          return "UNEQUIPPED";
        }
        equipped[skin.role] = skinId;
        await tx
          .update(playerProfiles)
          .set({ equippedSkins: equipped, updatedAt: new Date() })
          .where(eq(playerProfiles.userId, session.user.id));
        return "EQUIPPED";
      }

      // Server-authoritative atomic debit to prevent double-spend or client price tampering
      const nextOwned = [...owned, skinId];
      const nextEquipped = { ...equipped, [skin.role]: skinId };
      const updated = await tx
        .update(playerProfiles)
        .set({
          gold: sql`${playerProfiles.gold} - ${skin.price}`,
          ownedSkins: nextOwned,
          equippedSkins: nextEquipped,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(playerProfiles.userId, session.user.id),
            gte(playerProfiles.gold, skin.price)
          )
        )
        .returning({ userId: playerProfiles.userId });

      if (updated.length === 0) {
        return "INSUFFICIENT_GOLD";
      }
      return "PURCHASED";
    });

    if (action === "INSUFFICIENT_GOLD") {
      return NextResponse.json(
        { error: `Gold tidak cukup! Butuh ${skin.price} Gold.` },
        { status: 409 }
      );
    }

    const state = await getOrCreatePlayerState(session.user.id, session.user.name);
    return NextResponse.json({ ok: true, action, account: state.account });
  } catch {
    return NextResponse.json({ error: "Gagal memproses transaksi shop." }, { status: 500 });
  }
}
