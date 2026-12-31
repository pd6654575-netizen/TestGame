import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { ALLOWED_DAY_SECS, ALLOWED_NIGHT_SECS, ALLOWED_VOTE_SECS } from "@/lib/game/catalog";
import { getOrCreatePlayerState } from "@/lib/game/server-state";
import {
  MP_MAX_PLAYERS,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  generateRoomCode,
  pickRandomBotProfile,
} from "@/lib/multiplayer/engine";
import { validateRoleSelection } from "@/lib/multiplayer/roles";

export const dynamic = "force-dynamic";

const createRoomSchema = z.object({
  title: z.string().trim().min(2).max(40).optional(),
  maxPlayers: z.number().int().min(MP_MIN_TOTAL_PLAYERS).max(MP_MAX_PLAYERS).default(10),
  botCount: z.number().int().min(0).max(MP_MAX_PLAYERS - 1).default(0),
  isPrivate: z.boolean().default(false),
  nightSec: z.number().int().refine((v) => (ALLOWED_NIGHT_SECS as readonly number[]).includes(v)).default(25),
  daySec: z.number().int().refine((v) => (ALLOWED_DAY_SECS as readonly number[]).includes(v)).default(40),
  voteSec: z.number().int().refine((v) => (ALLOWED_VOTE_SECS as readonly number[]).includes(v)).default(20),
  enabledRoles: z.array(z.string().min(1).max(40)).min(2).max(80).optional(),
  targetKillers: z.number().int().min(1).max(7).nullable().optional(),
  targetNeutrals: z.number().int().min(0).max(5).nullable().optional(),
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
      humanCount: sql<number>`(SELECT count(*)::int FROM mp_room_players WHERE mp_room_players.room_id = ${mpRooms.id} AND mp_room_players.is_bot = false)`,
      botCount: sql<number>`(SELECT count(*)::int FROM mp_room_players WHERE mp_room_players.room_id = ${mpRooms.id} AND mp_room_players.is_bot = true)`,
    })
    .from(mpRooms)
    .where(and(eq(mpRooms.status, "WAITING"), eq(mpRooms.isPrivate, false)))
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

  let enabledRoles: string[] = [];
  if (parsed.data.enabledRoles && parsed.data.enabledRoles.length > 0) {
    const check = validateRoleSelection(parsed.data.enabledRoles);
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    enabledRoles = check.roles;
  }

  const playerState = await getOrCreatePlayerState(session.user.id, session.user.name);
  const title = parsed.data.title || `Room ${playerState.account.name}`;
  const clampedBots = Math.min(parsed.data.botCount, Math.max(0, parsed.data.maxPlayers - 1));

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
        isPrivate: parsed.data.isPrivate,
        enabledRoles,
        targetKillers: parsed.data.targetKillers ?? null,
        targetNeutrals: parsed.data.targetNeutrals ?? null,
      })
      .returning();

    await tx.insert(mpRoomPlayers).values({
      roomId: room.id,
      userId: session.user.id,
      name: playerState.account.name,
      avatar: playerState.account.avatar,
      seat: 0,
      isHost: true,
      isBot: false,
      alive: true,
    });

    const usedNames = new Set<string>([playerState.account.name]);
    for (let i = 0; i < clampedBots; i++) {
      const botProf = pickRandomBotProfile(usedNames, i);
      usedNames.add(botProf.name);
      await tx.insert(mpRoomPlayers).values({
        roomId: room.id,
        userId: `bot_${createdCode}_${crypto.randomUUID().slice(0, 8)}`,
        name: botProf.name,
        avatar: botProf.avatar,
        seat: i + 1,
        isHost: false,
        isBot: true,
        alive: true,
      });
    }

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: 0,
      phase: "LOBBY",
      senderName: "Sistem",
      senderAvatar: "🎭",
      kind: "SYS",
      body: `Room ${createdCode} dibuat oleh ${playerState.account.name} (${clampedBots} Bot). Bagikan kode ${createdCode} agar pemain lain dapat bergabung (minimal ${MP_MIN_REAL_PLAYERS} pemain asli & total ${MP_MIN_TOTAL_PLAYERS} pemain).`,
    });
  });

  return NextResponse.json({ ok: true, code: createdCode }, { status: 201 });
}
