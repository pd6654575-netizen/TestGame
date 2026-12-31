import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomActions, mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import {
  MP_ROLE_INFO,
  MpRole,
  maybeAdvanceRoomPhase,
  normalizeRoomCode,
  playerCanActAtNight,
} from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  targetUserId: z.string().min(1).max(128),
  kind: z.enum(["NIGHT", "JUDGE"]).default("NIGHT"),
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

  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  // Advance expired phase immediately before checking action eligibility
  await maybeAdvanceRoomPhase(code, false);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room || room.status !== "PLAYING") {
      return { status: 409 as const, error: "Pertandingan tidak sedang aktif." };
    }
    if (room.phaseEndsAt && Date.now() >= room.phaseEndsAt.getTime()) {
      return { status: 409 as const, error: "Waktu fase sudah habis. Memuat fase berikutnya..." };
    }

    const allPlayers = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id));

    const me = allPlayers.find((p) => p.userId === session.user.id);
    if (!me) {
      return { status: 403 as const, error: "Kamu bukan anggota room ini." };
    }
    const canPostDeathNight =
      parsed.data.kind === "NIGHT" && (me.role === "Angel" || me.role === "Dementor");
    if (!me.alive && !canPostDeathNight) {
      return { status: 403 as const, error: "Kamu tidak dapat memakai skill saat sudah gugur." };
    }

    const target = allPlayers.find((p) => p.userId === parsed.data.targetUserId);
    if (!target) {
      return { status: 404 as const, error: "Target tidak ditemukan." };
    }

    if (parsed.data.kind === "JUDGE") {
      if (room.phase !== "VOTE") return { status: 409 as const, error: "Skill Judge hanya aktif saat Voting." };
      if (me.role !== "Judge") return { status: 403 as const, error: "Hanya Judge yang dapat menetapkan terdakwa." };
      if (me.judgeUsed) return { status: 409 as const, error: "Skill Judge hanya dapat dipakai 1x per permainan." };
      if (!target.alive) return { status: 400 as const, error: "Terdakwa harus pemain yang masih hidup." };
      if (target.userId === me.userId) return { status: 400 as const, error: "Judge tidak dapat dijadikan terdakwa." };

      const defs = Array.isArray(room.judgeDefendants) ? [...room.judgeDefendants] : [];
      if (defs.length >= 2) return { status: 409 as const, error: "Sudah ada 2 terdakwa." };
      if (defs.includes(target.userId)) return { status: 400 as const, error: "Pemain ini sudah menjadi terdakwa." };
      defs.push(target.userId);

      await tx.update(mpRooms).set({ judgeDefendants: defs, stateVersion: room.stateVersion + 1, updatedAt: new Date() }).where(eq(mpRooms.id, room.id));
      if (defs.length >= 2) {
        await tx.update(mpRoomPlayers).set({ judgeUsed: true }).where(eq(mpRoomPlayers.id, me.id));
        const d1 = allPlayers.find((p) => p.userId === defs[0]);
        await tx.insert(mpRoomMessages).values({
          roomId: room.id,
          round: room.round,
          phase: "VOTE",
          senderName: "Sistem",
          senderAvatar: "⚖️",
          kind: "ALERT",
          body: `⚖️ SIDANG JUDGE DIMULAI! Terdakwa: ${d1?.name || "?"} & ${target.name}. Semua pemain hanya bisa memilih 1 dari 2 terdakwa (Skip dikunci).`,
        });
      } else {
        await tx.insert(mpRoomMessages).values({
          roomId: room.id,
          round: room.round,
          phase: "VOTE",
          senderName: "Sistem",
          senderAvatar: "⚖️",
          kind: "ALERT",
          body: `⚖️ Judge menetapkan ${target.name} sebagai Terdakwa #1. Pilih 1 terdakwa lagi!`,
        });
      }
      return { status: 200 as const };
    }

    // Night action (single-source-of-truth across all 66 roles)
    if (room.phase !== "NIGHT") {
      return { status: 409 as const, error: "Skill malam hanya aktif saat Fase Malam." };
    }

    // Post-death Dementor self-revive overrides normal Killer targetMode
    if (!me.alive && me.role === "Dementor") {
      if (target.alive || target.cleaned || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih jasad pemain lain yang belum dibersihkan untuk dirasuki." };
      }
      const existingDead = await tx
        .select()
        .from(mpRoomActions)
        .where(
          and(
            eq(mpRoomActions.roomId, room.id),
            eq(mpRoomActions.round, room.round),
            eq(mpRoomActions.actorUserId, me.userId)
          )
        )
        .limit(1);
      if (existingDead.length > 0) {
        return { status: 409 as const, error: "Aksi malam kamu sudah terkunci pada ronde ini." };
      }
      await tx.insert(mpRoomActions).values({
        roomId: room.id,
        round: room.round,
        actorUserId: me.userId,
        actionType: "POSSESS",
        targetUserId: target.userId,
      });
      return { status: 200 as const };
    }

    if (me.role === "Angel" && me.alive) {
      return { status: 403 as const, error: "Skill Angel hanya aktif setelah tereliminasi." };
    }

    const roleDef = me.role ? MP_ROLE_INFO[me.role as MpRole] : null;
    if (!roleDef || !roleDef.nightAction) {
      return { status: 403 as const, error: "Peranmu tidak memiliki aksi malam." };
    }
    if (!playerCanActAtNight(me, allPlayers)) {
      return { status: 409 as const, error: "Skill malam tidak tersedia atau sudah habis." };
    }

    if (roleDef.targetMode === "DEAD_UN_CLEANED") {
      if (target.alive) return { status: 400 as const, error: "Pilih pemain yang sudah gugur." };
      if (target.cleaned) return { status: 400 as const, error: "Jasad ini sudah dibersihkan dan tidak bisa dipilih." };
    } else if (roleDef.targetMode === "ALIVE_NON_KILLER") {
      if (!target.alive || target.userId === me.userId || target.faction === "Killer") {
        return { status: 400 as const, error: "Pilih pemain hidup non-Killer sebagai target." };
      }
    } else if (roleDef.targetMode === "ALIVE_OTHER") {
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain sebagai target." };
      }
    } else if (roleDef.targetMode === "ALIVE_ANY") {
      if (!target.alive) return { status: 400 as const, error: "Pilih pemain yang masih hidup." };
    } else if (roleDef.targetMode === "SELF") {
      if (target.userId !== me.userId) return { status: 400 as const, error: "Skill ini hanya menargetkan diri sendiri." };
    }

    const existing = await tx
      .select()
      .from(mpRoomActions)
      .where(
        and(
          eq(mpRoomActions.roomId, room.id),
          eq(mpRoomActions.round, room.round),
          eq(mpRoomActions.actorUserId, me.userId)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      return { status: 409 as const, error: "Aksi malam kamu sudah terkunci pada ronde ini." };
    }

    await tx.insert(mpRoomActions).values({
      roomId: room.id,
      round: room.round,
      actorUserId: me.userId,
      actionType: roleDef.nightAction,
      targetUserId: target.userId,
    });

    return { status: 200 as const };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await maybeAdvanceRoomPhase(code, true);
  return NextResponse.json({ ok: true });
}
