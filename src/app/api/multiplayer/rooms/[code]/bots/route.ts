import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { normalizeRoomCode, pickRandomBotProfile } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const botSchema = z.object({
  action: z.enum(["ADD", "REMOVE", "SET"]),
  count: z.number().int().min(0).max(16).optional(),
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

  const parsed = botSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Perintah bot tidak valid." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room) return { status: 404 as const, error: "Room tidak ditemukan." };
    if (room.hostUserId !== session.user.id) {
      return { status: 403 as const, error: "Hanya host yang dapat mengatur bot." };
    }
    if (room.status !== "WAITING") {
      return { status: 409 as const, error: "Bot hanya bisa diatur sebelum permainan dimulai." };
    }

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    const humans = players.filter((p) => !p.isBot);
    const bots = players.filter((p) => p.isBot);
    const maxBots = Math.max(0, room.maxPlayers - humans.length);

    let desiredBots = bots.length;
    if (parsed.data.action === "ADD") {
      desiredBots = Math.min(maxBots, bots.length + (parsed.data.count ?? 1));
    } else if (parsed.data.action === "REMOVE") {
      desiredBots = Math.max(0, bots.length - (parsed.data.count ?? 1));
    } else if (parsed.data.action === "SET") {
      desiredBots = Math.max(0, Math.min(maxBots, parsed.data.count ?? 0));
    }

    if (desiredBots > bots.length) {
      const toAdd = desiredBots - bots.length;
      const existingNames = new Set(players.map((p) => p.name));
      let nextSeat = players.length > 0 ? players[players.length - 1].seat + 1 : 0;

      for (let i = 0; i < toAdd; i++) {
        const prof = pickRandomBotProfile(existingNames, bots.length + i);
        existingNames.add(prof.name);
        await tx.insert(mpRoomPlayers).values({
          roomId: room.id,
          userId: `bot_${code}_${crypto.randomUUID().slice(0, 8)}`,
          name: prof.name,
          avatar: prof.avatar,
          seat: nextSeat++,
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
        senderAvatar: "🤖",
        kind: "SYS",
        body: `Host menambahkan ${toAdd} Bot. Total pemain sekarang: ${humans.length + desiredBots}/${room.maxPlayers} (${humans.length} Asli + ${desiredBots} Bot).`,
      });
    } else if (desiredBots < bots.length) {
      const toRemove = bots.length - desiredBots;
      const victims = bots.slice(-toRemove);
      for (const v of victims) {
        await tx.delete(mpRoomPlayers).where(eq(mpRoomPlayers.id, v.id));
      }

      await tx.insert(mpRoomMessages).values({
        roomId: room.id,
        round: 0,
        phase: "LOBBY",
        senderName: "Sistem",
        senderAvatar: "🤖",
        kind: "SYS",
        body: `Host mengurangi ${toRemove} Bot. Total pemain sekarang: ${humans.length + desiredBots}/${room.maxPlayers} (${humans.length} Asli + ${desiredBots} Bot).`,
      });
    }

    await tx
      .update(mpRooms)
      .set({ stateVersion: room.stateVersion + 1, updatedAt: new Date() })
      .where(eq(mpRooms.id, room.id));

    return { status: 200 as const, botCount: desiredBots, totalPlayers: humans.length + desiredBots };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, botCount: result.botCount, totalPlayers: result.totalPlayers });
}
