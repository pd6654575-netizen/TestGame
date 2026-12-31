import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { normalizeRoomCode } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const kickSchema = z.object({
  targetUserId: z.string().min(1).max(128),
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

  const parsed = kickSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Target tidak valid." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return { status: 404 as const, error: "Room tidak ditemukan." };
    if (room.hostUserId !== session.user.id) {
      return { status: 403 as const, error: "Hanya host yang dapat mengeluarkan pemain." };
    }
    if (room.status !== "WAITING") {
      return { status: 409 as const, error: "Pemain hanya dapat ditendang sebelum permainan dimulai." };
    }
    if (parsed.data.targetUserId === session.user.id) {
      return { status: 400 as const, error: "Host tidak dapat menendang diri sendiri." };
    }

    const [target] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, parsed.data.targetUserId)))
      .limit(1);

    if (!target) {
      return { status: 404 as const, error: "Pemain tidak ditemukan di room ini." };
    }

    await tx.delete(mpRoomPlayers).where(eq(mpRoomPlayers.id, target.id));
    const nextKicked = Array.isArray(room.kickedUserIds) ? [...room.kickedUserIds] : [];
    if (!target.isBot && !nextKicked.includes(target.userId)) {
      nextKicked.push(target.userId);
    }
    await tx
      .update(mpRooms)
      .set({
        kickedUserIds: nextKicked,
        stateVersion: room.stateVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(mpRooms.id, room.id));

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: "👢",
      kind: "ALERT",
      body: `${target.name}${target.isBot ? " (Bot)" : ""} telah dikeluarkan dari room oleh host.`,
    });

    return { status: 200 as const, kickedName: target.name };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, kickedName: result.kickedName });
}
