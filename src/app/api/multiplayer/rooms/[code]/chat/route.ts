import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { maybeAdvanceRoomPhase, normalizeRoomCode } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const CHAT_COOLDOWN_MS = 1000;
const chatRateMap = new Map<string, number>();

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

  // Lightweight per-user anti-spam cooldown (1s) with pruning
  const rateKey = `${code}:${session.user.id}`;
  const now = Date.now();
  const prev = chatRateMap.get(rateKey) || 0;
  if (now - prev < CHAT_COOLDOWN_MS) {
    return NextResponse.json(
      { error: "Terlalu cepat! Tunggu 1 detik sebelum mengirim pesan lagi." },
      { status: 429 }
    );
  }
  chatRateMap.set(rateKey, now);
  if (chatRateMap.size > 500) {
    for (const [k, ts] of chatRateMap.entries()) {
      if (now - ts > 60_000) chatRateMap.delete(k);
    }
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
