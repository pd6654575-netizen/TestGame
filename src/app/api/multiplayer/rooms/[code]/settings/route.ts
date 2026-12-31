import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { ALLOWED_DAY_SECS, ALLOWED_NIGHT_SECS, ALLOWED_VOTE_SECS } from "@/lib/game/catalog";
import {
  MP_MAX_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  normalizeRoomCode,
} from "@/lib/multiplayer/engine";
import { validateRoleSelection } from "@/lib/multiplayer/roles";

export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  maxPlayers: z.number().int().min(MP_MIN_TOTAL_PLAYERS).max(MP_MAX_PLAYERS).optional(),
  isPrivate: z.boolean().optional(),
  nightSec: z.number().int().refine((v) => (ALLOWED_NIGHT_SECS as readonly number[]).includes(v)).optional(),
  daySec: z.number().int().refine((v) => (ALLOWED_DAY_SECS as readonly number[]).includes(v)).optional(),
  voteSec: z.number().int().refine((v) => (ALLOWED_VOTE_SECS as readonly number[]).includes(v)).optional(),
  enabledRoles: z.array(z.string().min(1).max(40)).min(2).max(80).optional(),
  targetKillers: z.number().int().min(1).max(7).nullable().optional(),
  targetNeutrals: z.number().int().min(0).max(5).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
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

  const parsed = settingsSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Pengaturan room tidak valid." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return { status: 404 as const, error: "Room tidak ditemukan." };
    if (room.hostUserId !== session.user.id) {
      return { status: 403 as const, error: "Hanya host yang dapat mengubah pengaturan room." };
    }
    if (room.status !== "WAITING") {
      return { status: 409 as const, error: "Pengaturan hanya bisa diubah sebelum permainan dimulai." };
    }

    let nextEnabledRoles = room.enabledRoles;
    if (parsed.data.enabledRoles) {
      const check = validateRoleSelection(parsed.data.enabledRoles);
      if (!check.ok) {
        return { status: 400 as const, error: check.error };
      }
      nextEnabledRoles = check.roles;
    }

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));
    const humans = players.filter((p) => !p.isBot);
    const bots = players.filter((p) => p.isBot);

    const nextMaxPlayers = parsed.data.maxPlayers ?? room.maxPlayers;
    if (nextMaxPlayers < humans.length) {
      return {
        status: 400 as const,
        error: `Kapasitas tidak boleh lebih kecil dari jumlah pemain asli (${humans.length}).`,
      };
    }

    // Trim excess bots if maxPlayers lowered below humans + bots
    const maxAllowedBots = Math.max(0, nextMaxPlayers - humans.length);
    if (bots.length > maxAllowedBots) {
      const toTrim = bots.slice(maxAllowedBots);
      for (const b of toTrim) {
        await tx.delete(mpRoomPlayers).where(eq(mpRoomPlayers.id, b.id));
      }
    }

    const nextIsPrivate = parsed.data.isPrivate !== undefined ? parsed.data.isPrivate : room.isPrivate;
    const privacyChanged = parsed.data.isPrivate !== undefined && parsed.data.isPrivate !== room.isPrivate;

    await tx
      .update(mpRooms)
      .set({
        maxPlayers: nextMaxPlayers,
        isPrivate: nextIsPrivate,
        nightSec: parsed.data.nightSec ?? room.nightSec,
        daySec: parsed.data.daySec ?? room.daySec,
        voteSec: parsed.data.voteSec ?? room.voteSec,
        enabledRoles: nextEnabledRoles,
        targetKillers:
          parsed.data.targetKillers !== undefined ? parsed.data.targetKillers : room.targetKillers,
        targetNeutrals:
          parsed.data.targetNeutrals !== undefined ? parsed.data.targetNeutrals : room.targetNeutrals,
        stateVersion: room.stateVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(mpRooms.id, room.id));

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: privacyChanged ? (nextIsPrivate ? "🔒" : "🌍") : "⚙️",
      kind: "SYS",
      body: privacyChanged
        ? `Host mengubah room menjadi ${nextIsPrivate ? "Privat (hanya via kode room)" : "Publik (tampil di daftar room terbuka)"}.`
        : `Host memperbarui pengaturan room (${nextMaxPlayers} slot • ${nextEnabledRoles.length || "Semua"} peran aktif).`,
    });

    return { status: 200 as const };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
