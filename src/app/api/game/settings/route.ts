import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { playerSettings } from "@/lib/db/schema";
import {
  ALLOWED_DAY_SECS,
  ALLOWED_NIGHT_SECS,
  ALLOWED_VOTE_SECS,
} from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

const settingsPatchSchema = z.object({
  sound: z.boolean(),
  volume: z.number().int().min(10).max(100),
  nightSec: z.number().int().refine((v) => (ALLOWED_NIGHT_SECS as readonly number[]).includes(v)),
  daySec: z.number().int().refine((v) => (ALLOWED_DAY_SECS as readonly number[]).includes(v)),
  voteSec: z.number().int().refine((v) => (ALLOWED_VOTE_SECS as readonly number[]).includes(v)),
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

  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Pengaturan tidak valid." }, { status: 400 });
  }

  await getOrCreatePlayerState(session.user.id, session.user.name);

  await db
    .update(playerSettings)
    .set({
      sound: parsed.data.sound,
      volume: parsed.data.volume,
      nightSec: parsed.data.nightSec,
      daySec: parsed.data.daySec,
      voteSec: parsed.data.voteSec,
      updatedAt: new Date(),
    })
    .where(eq(playerSettings.userId, session.user.id));

  return NextResponse.json({ ok: true, cfg: parsed.data });
}
