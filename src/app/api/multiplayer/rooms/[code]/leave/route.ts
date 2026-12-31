import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { checkWinnerAfterLeave, normalizeRoomCode } from "@/lib/multiplayer/engine";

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

  let leftMidMatch = false;
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return;

    const [leaving] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, session.user.id)))
      .limit(1);
    if (!leaving) return;

    if (room.status === "PLAYING") {
      leftMidMatch = true;
      // Mid-match leave marks player eliminated instead of corrupting roster
      await tx.update(mpRoomPlayers).set({ alive: false }).where(eq(mpRoomPlayers.id, leaving.id));
      await tx.insert(mpRoomMessages).values({
        roomId: room.id,
        round: room.round,
        phase: room.phase,
        senderName: "Sistem",
        senderAvatar: "🚪",
        kind: "ALERT",
        body: `${leaving.name} meninggalkan pertandingan.`,
      });
      // Cancel Judge trial if one of the defendants left mid-vote so Skip unlocks cleanly
      if (Array.isArray(room.judgeDefendants) && room.judgeDefendants.includes(leaving.userId)) {
        await tx
          .update(mpRooms)
          .set({ judgeDefendants: [], stateVersion: room.stateVersion + 1, updatedAt: new Date() })
          .where(eq(mpRooms.id, room.id));
        await tx.insert(mpRoomMessages).values({
          roomId: room.id,
          round: room.round,
          phase: room.phase,
          senderName: "Sistem",
          senderAvatar: "⚖️",
          kind: "ALERT",
          body: `⚖️ Sidang Judge dibatalkan karena terdakwa (${leaving.name}) meninggalkan pertandingan.`,
        });
      }
      return;
    }

    await tx.delete(mpRoomPlayers).where(eq(mpRoomPlayers.id, leaving.id));
    const remaining = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    const remainingHumans = remaining.filter((p) => !p.isBot);
    if (remainingHumans.length === 0) {
      await tx.delete(mpRooms).where(eq(mpRooms.id, room.id));
      return;
    }

    if (leaving.isHost) {
      const nextHost = remainingHumans[0];
      await tx.update(mpRoomPlayers).set({ isHost: true }).where(eq(mpRoomPlayers.id, nextHost.id));
      await tx
        .update(mpRooms)
        .set({ hostUserId: nextHost.userId, stateVersion: room.stateVersion + 1, updatedAt: new Date() })
        .where(eq(mpRooms.id, room.id));
    }

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: "🎭",
      kind: "SYS",
      body: `${leaving.name} keluar dari room.`,
    });
  });

  if (leftMidMatch) {
    await checkWinnerAfterLeave(code);
  }
  return NextResponse.json({ ok: true });
}
