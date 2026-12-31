import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { getOrCreatePlayerState } from "@/lib/game/server-state";
import { normalizeRoomCode } from "@/lib/multiplayer/engine";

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
  if (!code) {
    return NextResponse.json({ error: "Kode room tidak valid." }, { status: 400 });
  }

  const playerState = await getOrCreatePlayerState(session.user.id, session.user.name);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return { status: 404 as const, error: "Room tidak ditemukan." };

    const existing = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, session.user.id)))
      .limit(1);

    if (existing.length > 0) {
      return { status: 200 as const, code: room.code };
    }

    if (Array.isArray(room.kickedUserIds) && room.kickedUserIds.includes(session.user.id)) {
      return {
        status: 403 as const,
        error: "Kamu telah dikeluarkan dari room ini oleh host dan tidak dapat masuk kembali.",
      };
    }

    if (room.status !== "WAITING") {
      return { status: 409 as const, error: "Permainan sudah dimulai atau berakhir." };
    }

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    if (players.length >= room.maxPlayers) {
      return { status: 409 as const, error: "Room sudah penuh." };
    }

    const nextSeat = players.length > 0 ? players[players.length - 1].seat + 1 : 0;
    await tx.insert(mpRoomPlayers).values({
      roomId: room.id,
      userId: session.user.id,
      name: playerState.account.name,
      avatar: playerState.account.avatar,
      seat: nextSeat,
      isHost: false,
      alive: true,
    });

    await tx.update(mpRooms).set({ stateVersion: room.stateVersion + 1, updatedAt: new Date() }).where(eq(mpRooms.id, room.id));
    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: "🎭",
      kind: "SYS",
      body: `${playerState.account.avatar} ${playerState.account.name} bergabung ke room.`,
    });

    return { status: 200 as const, code: room.code };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, code: result.code });
}
