import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { maybeAdvanceRoomPhase, normalizeRoomCode } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const chatSchema = z.object({
  body: z.string().trim().min(1).max(260),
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

  const parsed = chatSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Pesan tidak valid (1–260 karakter)." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  await maybeAdvanceRoomPhase(code, false);

  const [room] = await db.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
  if (!room) {
    return NextResponse.json({ error: "Room tidak ditemukan." }, { status: 404 });
  }
  if (room.status === "PLAYING" && room.phaseEndsAt && Date.now() >= room.phaseEndsAt.getTime()) {
    return NextResponse.json({ error: "Waktu fase sudah berakhir." }, { status: 409 });
  }

  const [me] = await db
    .select()
    .from(mpRoomPlayers)
    .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, session.user.id)))
    .limit(1);
  if (!me) {
    return NextResponse.json({ error: "Kamu bukan anggota room ini." }, { status: 403 });
  }

  if (room.status === "PLAYING" && !me.alive) {
    return NextResponse.json({ error: "Pemain yang gugur tidak dapat mengirim chat." }, { status: 403 });
  }
  if (room.status === "PLAYING" && room.phase === "NIGHT") {
    return NextResponse.json({ error: "Chat diskusi ditutup saat Fase Malam." }, { status: 403 });
  }

  await db.insert(mpRoomMessages).values({
    roomId: room.id,
    round: room.round,
    phase: room.phase,
    senderUserId: me.userId,
    senderName: me.name,
    senderAvatar: me.avatar,
    kind: "CHAT",
    recipientUserId: null,
    body: parsed.data.body,
  });

  return NextResponse.json({ ok: true });
}
