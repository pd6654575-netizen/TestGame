import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { playerProfiles } from "@/lib/db/schema";
import {
  ALLOWED_AVATARS,
  MAX_PLAYER_NAME_LENGTH,
  normalizeRoleName,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

const profilePatchSchema = z.object({
  name: z.string().trim().min(1).max(MAX_PLAYER_NAME_LENGTH).optional(),
  avatar: z.enum(ALLOWED_AVATARS).optional(),
  preferredRole: z.string().max(40).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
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

  const parsed = profilePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Input profil tidak valid (nama maks. ${MAX_PLAYER_NAME_LENGTH} karakter).` },
      { status: 400 }
    );
  }

  await getOrCreatePlayerState(session.user.id, session.user.name);

  const updates: Partial<typeof playerProfiles.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.avatar !== undefined) updates.avatar = parsed.data.avatar;
  if (parsed.data.preferredRole !== undefined) {
    updates.preferredRole = normalizeRoleName(parsed.data.preferredRole);
  }
  if (parsed.data.onboardingCompleted !== undefined) {
    updates.onboardingCompleted = parsed.data.onboardingCompleted;
  }

  await db
    .update(playerProfiles)
    .set(updates)
    .where(eq(playerProfiles.userId, session.user.id));

  const state = await getOrCreatePlayerState(session.user.id, session.user.name);
  return NextResponse.json({ ok: true, account: state.account });
}
