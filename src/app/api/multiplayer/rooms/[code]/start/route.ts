import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import {
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MP_ROLE_INFO,
  assignBalancedRoles,
  normalizeRoomCode,
  pickExecutionerTargetRole,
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

    const humans = players.filter((p) => !p.isBot);
    const bots = players.filter((p) => p.isBot);

    if (humans.length < MP_MIN_REAL_PLAYERS) {
      return {
        status: 400 as const,
        error: `Minimal ${MP_MIN_REAL_PLAYERS} pemain asli untuk memulai room (saat ini ${humans.length} pemain asli).`,
      };
    }

    if (players.length < MP_MIN_TOTAL_PLAYERS) {
      return {
        status: 400 as const,
        error: `Total pemain minimal ${MP_MIN_TOTAL_PLAYERS} (saat ini ${players.length}). Tambahkan Bot terlebih dahulu agar peran seimbang!`,
      };
    }

    const roles = assignBalancedRoles(
      players.length,
      room.enabledRoles,
      room.targetKillers,
      room.targetNeutrals
    );

    const assignedPlayers = players.map((p, idx) => ({
      ...p,
      assignedRole: roles[idx],
      assignedFaction: MP_ROLE_INFO[roles[idx]].faction,
    }));

    const humanCountRole = assignedPlayers.filter((x) => x.assignedFaction === "Human").length;
    const killerCountRole = assignedPlayers.filter((x) => x.assignedFaction === "Killer").length;
    const neutralCountRole = assignedPlayers.filter((x) => x.assignedFaction === "Neutral").length;

    for (const p of assignedPlayers) {
      const role = p.assignedRole;
      const info = MP_ROLE_INFO[role];
      const execTargetRole =
        role === "Executioner"
          ? pickExecutionerTargetRole(
              assignedPlayers.map((x) => ({ userId: x.userId, alive: true, role: x.assignedRole })),
              p.userId
            )
          : null;

      await tx
        .update(mpRoomPlayers)
        .set({
          role,
          faction: info.faction,
          alive: true,
          voteImmune: false,
          hasShield: false,
          cleaned: false,
          dragonStreak: 0,
          execTargetRole,
          execMistakes: 0,
          mayorExtraVotes: role === "Mayor" ? 2 : 0,
          mayorSavedRound: -1,
          doctorCharges: role === "Doctor" ? 2 : 0,
          seerCharges: role === "Seer" || role === "Detective" ? 3 : role === "Jester" ? 2 : 0,
          shieldCharges:
            role === "Veteran" ||
            role === "Survivor" ||
            role === "Baiter" ||
            role === "Queen" ||
            role === "Alchemist"
              ? 3
              : role === "Engineer" || role === "Witch" || role === "King"
                ? 2
                : role === "Hunter"
                  ? 1
                  : 0,
          judgeUsed: false,
          extraState: {},
          won: null,
        })
        .where(eq(mpRoomPlayers.id, p.id));

      if (!p.isBot) {
        const extraNote = execTargetRole
          ? ` Target peranmu saat ini: ${execTargetRole}.`
          : "";
        await tx.insert(mpRoomMessages).values({
          roomId: room.id,
          round: 1,
          phase: "NIGHT",
          senderName: "Sistem",
          senderAvatar: "🔒",
          kind: "PRIVATE",
          recipientUserId: p.userId,
          body: `Peran kamu adalah ${info.icon} ${role} (Fraksi ${info.faction}). ${info.summary}${extraNote}`,
        });
      }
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
      body: `🌙 Permainan dimulai (${humans.length} Asli + ${bots.length} Bot = ${players.length} Pemain)! Komposisi seimbang: ${humanCountRole} Human • ${killerCountRole} Killer • ${neutralCountRole} Netral. Malam ke-1 dimulai (${room.nightSec} detik).`,
    });

    return { status: 200 as const };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
