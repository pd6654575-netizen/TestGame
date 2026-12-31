import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { mpRoomMessages, mpRoomPlayers, mpRooms, mpRoomVotes } from "@/lib/db/schema";
import { maybeAdvanceRoomPhase, normalizeRoomCode } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

const voteSchema = z.object({
  mode: z.enum(["VOTE", "SKIP", "MAYOR_EXTRA", "MAYOR_SAVE"]),
  targetUserId: z.string().min(1).max(128).nullable().optional(),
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

  const parsed = voteSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload vote tidak valid." }, { status: 400 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);

  await maybeAdvanceRoomPhase(code, false);

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${code} FOR UPDATE`);
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, code)).limit(1);
    if (!room || room.status !== "PLAYING" || room.phase !== "VOTE") {
      return { status: 409 as const, error: "Voting tidak sedang aktif." };
    }
    if (room.phaseEndsAt && Date.now() >= room.phaseEndsAt.getTime()) {
      return { status: 409 as const, error: "Waktu voting sudah berakhir. Memuat hasil..." };
    }

    const [me] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, session.user.id)))
      .limit(1);
    if (!me || !me.alive) {
      return { status: 403 as const, error: "Kamu tidak dapat melakukan voting." };
    }
    const extraObj = me.extraState && typeof me.extraState === "object" ? me.extraState : {};
    if (typeof extraObj.trappedRounds === "number" && extraObj.trappedRounds > 0) {
      return { status: 403 as const, error: "Kamu terjebak Baiter dan tidak dapat voting pada ronde ini!" };
    }

    const defs = Array.isArray(room.judgeDefendants) ? room.judgeDefendants : [];
    const existingVotes = await tx
      .select()
      .from(mpRoomVotes)
      .where(
        and(
          eq(mpRoomVotes.roomId, room.id),
          eq(mpRoomVotes.round, room.round),
          eq(mpRoomVotes.voterUserId, me.userId)
        )
      );

    const hasMain = existingVotes.some((v) => !v.isExtra);
    const hasSkipped = existingVotes.some((v) => !v.isExtra && v.targetUserId === null);
    const hasExtra = existingVotes.some((v) => v.isExtra);

    if (parsed.data.mode === "MAYOR_SAVE") {
      if (me.role !== "Mayor") return { status: 403 as const, error: "Hanya Mayor yang punya Simpan Vote." };
      if (defs.length >= 2) return { status: 409 as const, error: "Tidak dapat Simpan Vote saat sidang Judge." };
      if (hasMain || hasExtra) return { status: 409 as const, error: "Kamu sudah mengirim voting pada ronde ini." };

      const nextExtra = me.mayorExtraVotes + 1;
      await tx
        .update(mpRoomPlayers)
        .set({ mayorExtraVotes: nextExtra, mayorSavedRound: room.round })
        .where(eq(mpRoomPlayers.id, me.id));

      await tx.insert(mpRoomVotes).values({
        roomId: room.id,
        round: room.round,
        voterUserId: me.userId,
        targetUserId: null,
        weight: 1,
        isExtra: false,
        isSaveVote: true,
      });

      await tx.insert(mpRoomMessages).values({
        roomId: room.id,
        round: room.round,
        phase: "VOTE",
        senderName: "Sistem",
        senderAvatar: "🎖️",
        kind: "PRIVATE",
        recipientUserId: me.userId,
        body: `📥 Simpan Vote (+1) berhasil! Dihitung sebagai Skip Vote ronde ini. Total vote tambahanmu sekarang: ${nextExtra}x.`,
      });
      return { status: 200 as const };
    }

    if (parsed.data.mode === "SKIP") {
      if (defs.length >= 2) return { status: 409 as const, error: "Skip Vote dikunci selama sidang Judge." };
      if (hasMain) return { status: 409 as const, error: "Kamu sudah mengirim keputusan voting pada ronde ini." };

      await tx.insert(mpRoomVotes).values({
        roomId: room.id,
        round: room.round,
        voterUserId: me.userId,
        targetUserId: null,
        weight: 1,
        isExtra: false,
        isSaveVote: false,
      });
      return { status: 200 as const };
    }

    const targetId = parsed.data.targetUserId;
    if (!targetId) return { status: 400 as const, error: "Pilih target voting." };

    const [target] = await tx
      .select()
      .from(mpRoomPlayers)
      .where(and(eq(mpRoomPlayers.roomId, room.id), eq(mpRoomPlayers.userId, targetId)))
      .limit(1);
    if (!target || !target.alive) {
      return { status: 400 as const, error: "Target voting harus pemain yang masih hidup." };
    }
    if (defs.length >= 2 && !defs.includes(target.userId)) {
      return { status: 409 as const, error: "Judge menetapkan terdakwa! Hanya boleh voting 2 terdakwa." };
    }

    if (parsed.data.mode === "MAYOR_EXTRA") {
      if (me.role !== "Mayor") return { status: 403 as const, error: "Hanya Mayor yang punya vote tambahan." };
      if (hasSkipped) return { status: 409 as const, error: "Tidak dapat memakai vote tambahan setelah Skip/Simpan Vote." };
      if (me.mayorExtraVotes <= 0) return { status: 409 as const, error: "Vote tambahan Mayor sudah habis (0)." };

      await tx
        .update(mpRoomPlayers)
        .set({ mayorExtraVotes: me.mayorExtraVotes - 1 })
        .where(eq(mpRoomPlayers.id, me.id));

      await tx.insert(mpRoomVotes).values({
        roomId: room.id,
        round: room.round,
        voterUserId: me.userId,
        targetUserId: target.userId,
        weight: 1,
        isExtra: true,
        isSaveVote: false,
      });

      await tx.insert(mpRoomMessages).values({
        roomId: room.id,
        round: room.round,
        phase: "VOTE",
        senderName: "Sistem",
        senderAvatar: "🎖️",
        kind: "PRIVATE",
        recipientUserId: me.userId,
        body: `🎖️ +1 Vote Tambahan Mayor diberikan pada ${target.name} (sisa ${me.mayorExtraVotes - 1}x).`,
      });
      return { status: 200 as const };
    }

    // Normal main vote
    if (hasMain) return { status: 409 as const, error: "Kamu sudah mengirim vote utama pada ronde ini." };
    await tx.insert(mpRoomVotes).values({
      roomId: room.id,
      round: room.round,
      voterUserId: me.userId,
      targetUserId: target.userId,
      weight: 1,
      isExtra: false,
      isSaveVote: false,
    });
    return { status: 200 as const };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await maybeAdvanceRoomPhase(code, true);
  return NextResponse.json({ ok: true });
}
