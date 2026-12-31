import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { ALLOWED_DAY_SECS, ALLOWED_NIGHT_SECS, ALLOWED_VOTE_SECS } from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";
import { MP_MAX_PLAYERS, MP_MIN_PLAYERS, generateRoomCode } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const createRoomSchema = z.object({
  title: z.string().trim().min(2).max(40).optional(),
  maxPlayers: z.number().int().min(MP_MIN_PLAYERS).max(MP_MAX_PLAYERS).default(10),
  nightSec: z.number().int().refine((v) => (ALLOWED_NIGHT_SECS as readonly number[]).includes(v)).default(25),
  daySec: z.number().int().refine((v) => (ALLOWED_DAY_SECS as readonly number[]).includes(v)).default(40),
  voteSec: z.number().int().refine((v) => (ALLOWED_VOTE_SECS as readonly number[]).includes(v)).default(20),
});

export async function GET() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rooms = await db
    .select({
      id: mpRooms.id,
      code: mpRooms.code,
      title: mpRooms.title,
      status: mpRooms.status,
      phase: mpRooms.phase,
      maxPlayers: mpRooms.maxPlayers,
      nightSec: mpRooms.nightSec,
      daySec: mpRooms.daySec,
      voteSec: mpRooms.voteSec,
      createdAt: mpRooms.createdAt,
      playerCount: sql<number>`(SELECT count(*)::int FROM mp_room_players WHERE mp_room_players.room_id = ${mpRooms.id})`,
    })
    .from(mpRooms)
    .where(eq(mpRooms.status, "WAITING"))
    .orderBy(desc(mpRooms.updatedAt))
    .limit(20);

  const myMemberships = await db
    .select({
      code: mpRooms.code,
      title: mpRooms.title,
      status: mpRooms.status,
      phase: mpRooms.phase,
      round: mpRooms.round,
    })
    .from(mpRoomPlayers)
    .innerJoin(mpRooms, eq(mpRooms.id, mpRoomPlayers.roomId))
    .where(
      and(
        eq(mpRoomPlayers.userId, session.user.id),
        inArray(mpRooms.status, ["WAITING", "PLAYING"])
      )
    )
    .orderBy(desc(mpRooms.updatedAt))
    .limit(3);

  return NextResponse.json(
    { rooms, myRooms: myMemberships },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = createRoomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Konfigurasi room tidak valid." }, { status: 400 });
  }

  const playerState = await getOrCreatePlayerState(session.user.id, session.user.name);
  const title = parsed.data.title || `Room ${playerState.account.name}`;

  let createdCode = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode();
    const exists = await db.select({ id: mpRooms.id }).from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (exists.length === 0) {
      createdCode = code;
      break;
    }
  }
  if (!createdCode) {
    return NextResponse.json({ error: "Gagal membuat kode room." }, { status: 500 });
  }

  await db.transaction(async (tx) => {
    const [room] = await tx
      .insert(mpRooms)
      .values({
        code: createdCode,
        hostUserId: session.user.id,
        title,
        status: "WAITING",
        phase: "LOBBY",
        round: 0,
        nightSec: parsed.data.nightSec,
        daySec: parsed.data.daySec,
        voteSec: parsed.data.voteSec,
        maxPlayers: parsed.data.maxPlayers,
      })
      .returning();

    await tx.insert(mpRoomPlayers).values({
      roomId: room.id,
      userId: session.user.id,
      name: playerState.account.name,
      avatar: playerState.account.avatar,
      seat: 0,
      isHost: true,
      alive: true,
    });

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: "🎭",
      kind: "SYS",
      body: `Room ${createdCode} dibuat oleh ${playerState.account.name}. Bagikan kode ${createdCode} agar pemain lain dapat bergabung (minimal ${MP_MIN_PLAYERS} pemain untuk mulai).`,
    });
  });

  return NextResponse.json({ ok: true, code: createdCode }, { status: 201 });
}
