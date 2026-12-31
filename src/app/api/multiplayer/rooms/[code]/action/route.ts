import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomActions, mpRoomMessages, mpRoomPlayers, mpRooms } from "@/lib/db/schema";
import { maybeAdvanceRoomPhase, normalizeRoomCode } from "@/lib/multiplayer/engine";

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

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room || room.status !== "PLAYING") {
      return { status: 409 as const, error: "Pertandingan tidak sedang aktif." };
    }

    const [me] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, session.user.id)))
      .limit(1);
    if (!me || !me.alive) {
      return { status: 403 as const, error: "Kamu tidak dapat memakai skill." };
    }

    const [target] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, parsed.data.targetUserId)))
      .limit(1);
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
        const [d1] = await tx.select({ name: mpRoomPlayers.name }).from(mpRoomPlayers).where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, defs[0]))).limit(1);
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

    // Night action
    if (room.phase !== "NIGHT") {
      return { status: 409 as const, error: "Skill malam hanya aktif saat Fase Malam." };
    }

    let actionType: string | null = null;
    if (me.faction === "Killer") {
      if (!target.alive || target.userId === me.userId || target.faction === "Killer") {
        return { status: 400 as const, error: "Pilih pemain hidup non-Killer sebagai target." };
      }
      actionType = "KILL";
    } else if (me.role === "Serial Killer" || me.role === "Executioner") {
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain sebagai target." };
      }
      actionType = "KILL";
    } else if (me.role === "Dragon Master") {
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain untuk target flip koin Naga." };
      }
      actionType = "DRAGON";
    } else if (me.role === "Sheriff") {
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain sebagai target tembak." };
      }
      actionType = "SHOOT";
    } else if (me.role === "Seer") {
      if (me.seerCharges <= 0) return { status: 409 as const, error: "Ramalan Seer sudah habis (0/3)." };
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain untuk diramal." };
      }
      actionType = "INSPECT";
    } else if (me.role === "Doctor") {
      if (me.doctorCharges <= 0) return { status: 409 as const, error: "Skill Doctor sudah habis (0/2)." };
      if (target.alive) return { status: 400 as const, error: "Doctor hanya dapat menghidupkan pemain yang sudah gugur." };
      if (target.cleaned) return { status: 400 as const, error: "Jasad ini sudah dibersihkan Janitor dan tidak bisa dihidupkan." };
      actionType = "REVIVE";
    } else if (me.role === "Guardian") {
      if (!target.alive) return { status: 400 as const, error: "Pilih pemain hidup untuk diberi perisai." };
      actionType = "SHIELD";
    } else if (me.role === "Police") {
      if (!target.alive || target.userId === me.userId) {
        return { status: 400 as const, error: "Pilih pemain hidup lain untuk diblokir." };
      }
      actionType = "BLOCK";
    } else if (me.role === "Veteran") {
      if (me.shieldCharges <= 0) return { status: 409 as const, error: "Siaga Veteran sudah habis (0/3)." };
      if (target.userId !== me.userId) return { status: 400 as const, error: "Skill Siaga Veteran hanya menargetkan diri sendiri." };
      actionType = "ALERT";
    } else if (me.role === "Survivor") {
      if (me.shieldCharges <= 0) return { status: 409 as const, error: "Rompi Survivor sudah habis (0/3)." };
      if (target.userId !== me.userId) return { status: 400 as const, error: "Rompi Survivor hanya menargetkan diri sendiri." };
      actionType = "VEST";
    } else {
      return { status: 403 as const, error: "Peranmu tidak memiliki aksi malam." };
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
      actionType,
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
