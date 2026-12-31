import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import {
  MP_MIN_PLAYERS,
  MP_ROLE_INFO,
  assignRolesForCount,
  normalizeRoomCode,
} from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return { status: 404 as const, error: "Room tidak ditemukan." };
    if (room.hostUserId !== session.user.id) {
      return { status: 403 as const, error: "Hanya host yang dapat memulai permainan." };
    }
    if (room.status !== "WAITING") {
      return { status: 409 as const, error: "Permainan sudah berjalan." };
    }

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    if (players.length < MP_MIN_PLAYERS) {
      return {
        status: 400 as const,
        error: `Minimal ${MP_MIN_PLAYERS} pemain asli untuk memulai room (saat ini ${players.length}).`,
      };
    }

    const roles = assignRolesForCount(players.length);
    for (let i = 0; i < players.length; i++) {
      const role = roles[i];
      const info = MP_ROLE_INFO[role];
      await tx
        .update(mpRoomPlayers)
        .set({
          role,
          faction: info.faction,
          alive: true,
          voteImmune: false,
          mayorExtraVotes: role === "Mayor" ? 2 : 0,
          mayorSavedRound: -1,
          doctorCharges: role === "Doctor" ? 2 : 0,
          seerCharges: role === "Seer" ? 3 : 0,
          judgeUsed: false,
          won: null,
        })
        .where(eq(mpRoomPlayers.id, players[i].id));

      await tx.insert(mpRoomMessages).values({
        roomId: room.id,
        round: 1,
        phase: "NIGHT",
        senderName: "Sistem",
        senderAvatar: "🔒",
        kind: "PRIVATE",
        recipientUserId: players[i].userId,
        body: `Peran kamu adalah ${info.icon} ${role} (Fraksi ${info.faction}). ${info.summary}`,
      });
    }

    const now = new Date();
    const nightEndsAt = new Date(now.getTime() + room.nightSec * 1000);
    await tx
      .update(mpRooms)
      .set({
        status: "PLAYING",
        phase: "NIGHT",
        round: 1,
        phaseEndsAt: nightEndsAt,
        judgeDefendants: [],
        stateVersion: room.stateVersion + 1,
        updatedAt: now,
      })
      .where(eq(mpRooms.id, room.id));

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 1,
      phase: "NIGHT",
      senderName: "Sistem",
      senderAvatar: "🌙",
      kind: "SYS",
      body: `🌙 Permainan dimulai (${players.length} pemain asli)! Malam ke-1 dimulai (${room.nightSec} detik).`,
    });

    return { status: 200 as const };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
