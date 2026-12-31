import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  matchHistory,
  mpRoomActions,
  mpRoomMessages,
  mpRoomPlayers,
  mpRooms,
  mpRoomVotes,
  playerProfiles,
} from "@/lib/db/schema";
import {
  MAX_EXP,
  computeLevelFromExp,
  computeMatchRewards,
} from "@/lib/game/catalog";

export type MpRole =
  | "Warga"
  | "Killer"
  | "Doctor"
  | "Sheriff"
  | "Seer"
  | "Mayor"
  | "Judge"
  | "Jester";

export type MpFaction = "Human" | "Killer" | "Neutral";

export const MP_MIN_PLAYERS = 4;
export const MP_MAX_PLAYERS = 16;

export const MP_ROLE_INFO: Record<
  MpRole,
  { icon: string; faction: MpFaction; summary: string; nightAction: string | null }
> = {
  Warga: {
    icon: "🧑",
    faction: "Human",
    summary: "Tidak memiliki skill malam. Andalkan diskusi siang dan voting untuk menemukan Killer.",
    nightAction: null,
  },
  Killer: {
    icon: "🔪",
    faction: "Killer",
    summary: "Bunuh 1 pemain setiap malam. Menang jika jumlah Killer menyamai atau melebihi non-Killer.",
    nightAction: "KILL",
  },
  Doctor: {
    icon: "💉",
    faction: "Human",
    summary: "Hidupkan 1 pemain yang sudah gugur (2x pakai). Notifikasi kebangkitan hanya dilihat pemain yang dihidupkan.",
    nightAction: "REVIVE",
  },
  Sheriff: {
    icon: "🤠",
    faction: "Human",
    summary: "Tembak 1 pemain tiap malam. Jika bukan Human target gugur; jika menembak Human maka Sheriff gugur.",
    nightAction: "SHOOT",
  },
  Seer: {
    icon: "🧿",
    faction: "Human",
    summary: "Ramal fraksi 1 pemain hidup di malam hari (3x pakai). Hasil bersifat privat.",
    nightAction: "INSPECT",
  },
  Mayor: {
    icon: "🎖️",
    faction: "Human",
    summary: "Mulai dengan 2 vote ekstra (bisa dipakai berkali-kali saat voting). Bisa pilih Simpan Vote (+1, dihitung Skip Vote).",
    nightAction: null,
  },
  Judge: {
    icon: "⚖️",
    faction: "Human",
    summary: "1x per game saat voting, pilih 2 terdakwa agar semua pemain hanya bisa memilih di antara keduanya (Skip dikunci).",
    nightAction: null,
  },
  Jester: {
    icon: "🤡",
    faction: "Neutral",
    summary: "Menang sendiri jika berhasil membuat pemain lain mem-voting dirimu keluar pada fase voting.",
    nightAction: null,
  },
};

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function assignRolesForCount(count: number): MpRole[] {
  const pool: MpRole[] = [];
  if (count <= 4) {
    pool.push("Killer", "Doctor", "Seer", "Warga");
  } else if (count === 5) {
    pool.push("Killer", "Doctor", "Seer", "Sheriff", "Warga");
  } else if (count === 6) {
    pool.push("Killer", "Doctor", "Seer", "Sheriff", "Mayor", "Jester");
  } else if (count <= 8) {
    pool.push("Killer", "Doctor", "Seer", "Sheriff", "Mayor", "Judge", "Jester");
    while (pool.length < count) pool.push("Warga");
  } else {
    pool.push("Killer", "Killer", "Doctor", "Seer", "Sheriff", "Mayor", "Judge", "Jester");
    while (pool.length < count) pool.push("Warga");
  }
  return shuffle(pool.slice(0, count));
}

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type RoomRow = typeof mpRooms.$inferSelect;
type PlayerRow = typeof mpRoomPlayers.$inferSelect;

async function postSystemMessage(
  tx: DbTx,
  room: Pick<RoomRow, "id" | "round" | "phase">,
  body: string,
  kind: "SYS" | "ALERT" | "VOTE" | "PRIVATE" = "SYS",
  recipientUserId: string | null = null
) {
  await tx.insert(mpRoomMessages).values({
    roomId: room.id,
    round: room.round,
    phase: room.phase,
    senderUserId: null,
    senderName: "Sistem",
    senderAvatar: kind === "PRIVATE" ? "🔒" : "🎭",
    kind,
    recipientUserId,
    body,
  });
}

async function grantRewardsAndEndTx(
  tx: DbTx,
  room: RoomRow,
  players: PlayerRow[],
  winningFaction: MpFaction,
  summary: string,
  soloWinnerUserId: string | null = null
) {
  const now = new Date();
  const dateStr =
    now.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) +
    " " +
    now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  await tx
    .update(mpRooms)
    .set({
      status: "ENDED",
      phase: "ENDED",
      phaseEndsAt: null,
      winningFaction,
      soloWinnerUserId,
      winnerSummary: summary,
      judgeDefendants: [],
      rewardsGranted: true,
      stateVersion: room.stateVersion + 1,
      updatedAt: now,
    })
    .where(eq(mpRooms.id, room.id));

  await postSystemMessage(tx, { id: room.id, round: room.round, phase: "ENDED" }, `🏆 ${summary}`, "ALERT");

  if (room.rewardsGranted) return;

  for (const p of players) {
    const won = soloWinnerUserId
      ? p.userId === soloWinnerUserId
      : p.faction === winningFaction;

    await tx
      .update(mpRoomPlayers)
      .set({ won })
      .where(eq(mpRoomPlayers.id, p.id));

    const rewards = computeMatchRewards("CLASSIC", won);
    const [profile] = await tx
      .select()
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, p.userId))
      .limit(1);

    if (profile) {
      const prevExp = Math.min(MAX_EXP, Math.max(0, profile.exp));
      const nextExp = Math.min(MAX_EXP, prevExp + rewards.expGain);
      const actualExp = nextExp - prevExp;
      await tx
        .update(playerProfiles)
        .set({
          played: profile.played + 1,
          won: profile.won + (won ? 1 : 0),
          exp: nextExp,
          level: computeLevelFromExp(nextExp),
          gold: Math.max(0, profile.gold + rewards.goldGain),
          updatedAt: now,
        })
        .where(eq(playerProfiles.userId, p.userId));

      await tx.insert(matchHistory).values({
        userId: p.userId,
        won,
        mode: "CLASSIC",
        role: p.role || "Warga",
        faction: (p.faction as MpFaction) || "Human",
        rounds: Math.max(1, room.round),
        playerCount: players.length,
        rpChange: 0,
        rpText: "Multiplayer",
        expGain: actualExp,
        goldGain: rewards.goldGain,
        dateStr,
      });
    }
  }
}

async function checkStandardWinnerTx(tx: DbTx, room: RoomRow, players: PlayerRow[]): Promise<boolean> {
  const alive = players.filter((p) => p.alive);
  const aliveKillers = alive.filter((p) => p.faction === "Killer");
  const aliveNonKillers = alive.filter((p) => p.faction !== "Killer");

  if (aliveKillers.length === 0) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Human",
      "Seluruh Killer telah disingkirkan — Fraksi Human menang bersama!"
    );
    return true;
  }

  if (aliveNonKillers.length <= aliveKillers.length) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Killer",
      "Jumlah Killer menyamai atau melebihi pemain lain — Fraksi Killer menang bersama!"
    );
    return true;
  }

  return false;
}

async function resolveNightTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const actions = await tx
    .select()
    .from(mpRoomActions)
    .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));

  const playerMap = new Map(players.map((p) => [p.userId, p]));
  const deaths: Array<{ victim: PlayerRow; reason: string }> = [];

  // 1. Seer inspections (private)
  for (const act of actions) {
    if (act.actionType !== "INSPECT") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Seer" || actor.seerCharges <= 0 || !target) continue;

    actor.seerCharges -= 1;
    await tx
      .update(mpRoomPlayers)
      .set({ seerCharges: actor.seerCharges })
      .where(eq(mpRoomPlayers.id, actor.id));
    await postSystemMessage(
      tx,
      room,
      `🧿 [Ramalan Seer • Sisa ${actor.seerCharges}/3] ${target.name} berasal dari Fraksi ${target.faction}.`,
      "PRIVATE",
      actor.userId
    );
  }

  // 2. Doctor revives (private notice ONLY to revived player!)
  for (const act of actions) {
    if (act.actionType !== "REVIVE") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Doctor" || actor.doctorCharges <= 0 || !target || target.alive) continue;

    actor.doctorCharges -= 1;
    target.alive = true;
    await tx
      .update(mpRoomPlayers)
      .set({ doctorCharges: actor.doctorCharges })
      .where(eq(mpRoomPlayers.id, actor.id));
    await tx
      .update(mpRoomPlayers)
      .set({ alive: true })
      .where(eq(mpRoomPlayers.id, target.id));
    await postSystemMessage(
      tx,
      room,
      "💉 [Privat] Kamu telah dihidupkan kembali oleh Doctor!",
      "PRIVATE",
      target.userId
    );
    await postSystemMessage(
      tx,
      room,
      `💉 Kamu berhasil menghidupkan ${target.name} (notifikasi hanya terlihat oleh target).`,
      "PRIVATE",
      actor.userId
    );
  }

  // 3. Sheriff shots
  for (const act of actions) {
    if (act.actionType !== "SHOOT") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Sheriff" || !target || !target.alive) continue;

    if (target.faction !== "Human") {
      target.alive = false;
      deaths.push({ victim: target, reason: "tembakan Sheriff" });
    } else {
      actor.alive = false;
      deaths.push({ victim: actor, reason: "salah menembak sesama Human (Sheriff)" });
    }
  }

  // 4. Killer kills
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.faction !== "Killer" || !target || !target.alive) continue;
    if (target.faction === "Killer") continue;

    target.alive = false;
    deaths.push({ victim: target, reason: "serangan malam Killer" });
  }

  for (const d of deaths) {
    await tx
      .update(mpRoomPlayers)
      .set({ alive: false })
      .where(eq(mpRoomPlayers.id, d.victim.id));
  }

  if (deaths.length === 0) {
    await postSystemMessage(tx, room, `☀️ Malam ke-${room.round} berlalu tenang — tidak ada korban jiwa.`, "SYS");
  } else {
    for (const d of deaths) {
      await postSystemMessage(
        tx,
        room,
        `💀 ${d.victim.name} gugur akibat ${d.reason}. (Peran: ${d.victim.role} • ${d.victim.faction})`,
        "ALERT"
      );
    }
  }

  const ended = await checkStandardWinnerTx(tx, room, players);
  if (ended) return;

  const now = new Date();
  const dayEndsAt = new Date(now.getTime() + room.daySec * 1000);
  await tx
    .update(mpRooms)
    .set({
      phase: "DAY",
      phaseEndsAt: dayEndsAt,
      stateVersion: room.stateVersion + 1,
      updatedAt: now,
    })
    .where(eq(mpRooms.id, room.id));

  await postSystemMessage(
    tx,
    { id: room.id, round: room.round, phase: "DAY" },
    `☀️ Diskusi Siang ke-${room.round} dimulai (${room.daySec} detik). Diskusikan kecurigaanmu di chat!`,
    "SYS"
  );
}

async function resolveVoteTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const votes = await tx
    .select()
    .from(mpRoomVotes)
    .where(and(eq(mpRoomVotes.roomId, room.id), eq(mpRoomVotes.round, room.round)));

  const playerMap = new Map(players.map((p) => [p.userId, p]));
  const counts = new Map<string, number>();
  let skipVotes = 0;

  for (const v of votes) {
    if (v.targetUserId === null) {
      skipVotes += Math.max(1, v.weight);
    } else {
      const target = playerMap.get(v.targetUserId);
      if (target && target.alive) {
        counts.set(v.targetUserId, (counts.get(v.targetUserId) || 0) + Math.max(1, v.weight));
      }
    }
  }

  let topUserId: string | null = null;
  let topVotes = 0;
  let tie = false;

  for (const [uid, c] of counts.entries()) {
    if (c > topVotes) {
      topVotes = c;
      topUserId = uid;
      tie = false;
    } else if (c === topVotes && c > 0) {
      tie = true;
    }
  }

  const tallyParts: string[] = [];
  for (const [uid, c] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    const p = playerMap.get(uid);
    if (p) tallyParts.push(`${p.name}: ${c}`);
  }
  if (skipVotes > 0) tallyParts.push(`Skip Vote: ${skipVotes}`);
  const tallyText = tallyParts.length > 0 ? ` (${tallyParts.join(" • ")})` : "";

  if (topUserId === null || topVotes === 0 || skipVotes > topVotes) {
    await postSystemMessage(
      tx,
      room,
      `⏭️ Skip Vote terbanyak (${skipVotes} suara vs tertinggi ${topVotes})${tallyText} — tidak ada pemain tereliminasi.`,
      "VOTE"
    );
  } else if (tie || skipVotes === topVotes) {
    await postSystemMessage(
      tx,
      room,
      `⚖️ Hasil voting seri${tallyText} — tidak ada pemain tereliminasi.`,
      "VOTE"
    );
  } else {
    const victim = playerMap.get(topUserId)!;
    victim.alive = false;
    await tx
      .update(mpRoomPlayers)
      .set({ alive: false })
      .where(eq(mpRoomPlayers.id, victim.id));

    await postSystemMessage(
      tx,
      room,
      `⚖️ ${victim.name} ter-voting keluar dengan ${topVotes} suara${tallyText}. (Peran: ${victim.role} • ${victim.faction})`,
      "ALERT"
    );

    if (victim.role === "Jester") {
      await grantRewardsAndEndTx(
        tx,
        room,
        players,
        "Neutral",
        `🤡 Jester (${victim.name}) berhasil ter-voting keluar dan menang sendiri!`,
        victim.userId
      );
      return;
    }
  }

  const ended = await checkStandardWinnerTx(tx, room, players);
  if (ended) return;

  const nextRound = room.round + 1;
  const now = new Date();
  const nightEndsAt = new Date(now.getTime() + room.nightSec * 1000);
  await tx
    .update(mpRooms)
    .set({
      round: nextRound,
      phase: "NIGHT",
      phaseEndsAt: nightEndsAt,
      judgeDefendants: [],
      stateVersion: room.stateVersion + 1,
      updatedAt: now,
    })
    .where(eq(mpRooms.id, room.id));

  await postSystemMessage(
    tx,
    { id: room.id, round: nextRound, phase: "NIGHT" },
    `🌙 Malam ke-${nextRound} dimulai (${room.nightSec} detik). Pemain dengan skill malam silakan pilih target.`,
    "SYS"
  );
}

export async function maybeAdvanceRoomPhase(code: string, forceEarlyCheck = false): Promise<void> {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return;

  await db.transaction(async (tx) => {
    const locked = await tx.execute(
      sql`SELECT id FROM mp_rooms WHERE code = ${cleanCode} FOR UPDATE`
    );
    if (locked.rows.length === 0) return;

    const [room] = await tx
      .select()
      .from(mpRooms)
      .where(eq(mpRooms.code, cleanCode))
      .limit(1);

    if (!room || room.status !== "PLAYING" || !room.phaseEndsAt) return;

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    const now = Date.now();
    const expired = now >= room.phaseEndsAt.getTime();
    let shouldAdvance = expired;

    if (!shouldAdvance && forceEarlyCheck) {
      if (room.phase === "NIGHT") {
        const eligibleActors = players.filter((p) => {
          if (!p.alive) return false;
          if (p.role === "Killer" || p.role === "Sheriff") return true;
          if (p.role === "Doctor" && p.doctorCharges > 0 && players.some((x) => !x.alive)) return true;
          if (p.role === "Seer" && p.seerCharges > 0) return true;
          return false;
        });
        if (eligibleActors.length > 0) {
          const actions = await tx
            .select({ actorUserId: mpRoomActions.actorUserId })
            .from(mpRoomActions)
            .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));
          const actedSet = new Set(actions.map((a) => a.actorUserId));
          if (eligibleActors.every((p) => actedSet.has(p.userId))) {
            shouldAdvance = true;
          }
        }
      } else if (room.phase === "VOTE") {
        const alivePlayers = players.filter((p) => p.alive);
        const votes = await tx
          .select({ voterUserId: mpRoomVotes.voterUserId, isExtra: mpRoomVotes.isExtra })
          .from(mpRoomVotes)
          .where(and(eq(mpRoomVotes.roomId, room.id), eq(mpRoomVotes.round, room.round)));
        const votedMain = new Set(votes.filter((v) => !v.isExtra).map((v) => v.voterUserId));
        if (alivePlayers.length > 0 && alivePlayers.every((p) => votedMain.has(p.userId))) {
          shouldAdvance = true;
        }
      }
    }

    if (!shouldAdvance) return;

    if (room.phase === "NIGHT") {
      await resolveNightTx(tx, room, players);
    } else if (room.phase === "DAY") {
      const voteEndsAt = new Date(Date.now() + room.voteSec * 1000);
      await tx
        .update(mpRooms)
        .set({
          phase: "VOTE",
          phaseEndsAt: voteEndsAt,
          judgeDefendants: [],
          stateVersion: room.stateVersion + 1,
          updatedAt: new Date(),
        })
        .where(eq(mpRooms.id, room.id));
      await postSystemMessage(
        tx,
        { id: room.id, round: room.round, phase: "VOTE" },
        `⚖️ Sesi Voting ke-${room.round} dimulai (${room.voteSec} detik). Pilih pemain untuk di-voting atau Skip Vote!`,
        "SYS"
      );
    } else if (room.phase === "VOTE") {
      await resolveVoteTx(tx, room, players);
    }
  });
}

export async function buildRoomSnapshotForUser(code: string, userId: string) {
  const cleanCode = normalizeRoomCode(code);
  const [room] = await db
    .select()
    .from(mpRooms)
    .where(eq(mpRooms.code, cleanCode))
    .limit(1);

  if (!room) return null;

  const players = await db
    .select()
    .from(mpRoomPlayers)
    .where(eq(mpRoomPlayers.roomId, room.id))
    .orderBy(asc(mpRoomPlayers.seat));

  const me = players.find((p) => p.userId === userId) || null;
  if (!me) return { notMember: true as const, room: { code: room.code, title: room.title, status: room.status, playerCount: players.length, maxPlayers: room.maxPlayers } };

  const messages = await db
    .select()
    .from(mpRoomMessages)
    .where(
      and(
        eq(mpRoomMessages.roomId, room.id),
        or(isNull(mpRoomMessages.recipientUserId), eq(mpRoomMessages.recipientUserId, userId))
      )
    )
    .orderBy(desc(mpRoomMessages.id))
    .limit(80);

  const [myAction] = await db
    .select()
    .from(mpRoomActions)
    .where(
      and(
        eq(mpRoomActions.roomId, room.id),
        eq(mpRoomActions.round, room.round),
        eq(mpRoomActions.actorUserId, userId)
      )
    )
    .limit(1);

  const myVotes = await db
    .select()
    .from(mpRoomVotes)
    .where(
      and(
        eq(mpRoomVotes.roomId, room.id),
        eq(mpRoomVotes.round, room.round),
        eq(mpRoomVotes.voterUserId, userId)
      )
    );

  const isEnded = room.status === "ENDED";
  const canSeeRole = (p: PlayerRow) => {
    if (isEnded) return true;
    if (p.userId === userId) return true;
    if (!p.alive) return true; // role revealed on elimination
    if (me.faction === "Killer" && p.faction === "Killer") return true;
    return false;
  };

  const remainingSec = room.phaseEndsAt
    ? Math.max(0, Math.ceil((room.phaseEndsAt.getTime() - Date.now()) / 1000))
    : 0;

  return {
    notMember: false as const,
    serverNow: Date.now(),
    room: {
      code: room.code,
      title: room.title,
      hostUserId: room.hostUserId,
      status: room.status,
      phase: room.phase,
      round: room.round,
      phaseEndsAt: room.phaseEndsAt ? room.phaseEndsAt.toISOString() : null,
      remainingSec,
      nightSec: room.nightSec,
      daySec: room.daySec,
      voteSec: room.voteSec,
      maxPlayers: room.maxPlayers,
      winningFaction: room.winningFaction,
      soloWinnerUserId: room.soloWinnerUserId,
      winnerSummary: room.winnerSummary,
      judgeDefendants: room.judgeDefendants || [],
      stateVersion: room.stateVersion,
    },
    me: {
      userId: me.userId,
      name: me.name,
      avatar: me.avatar,
      role: me.role as MpRole | null,
      roleInfo: me.role ? MP_ROLE_INFO[me.role as MpRole] ?? null : null,
      faction: me.faction as MpFaction | null,
      alive: me.alive,
      isHost: me.isHost,
      mayorExtraVotes: me.mayorExtraVotes,
      mayorSavedThisRound: me.mayorSavedRound === room.round,
      doctorCharges: me.doctorCharges,
      seerCharges: me.seerCharges,
      judgeUsed: me.judgeUsed,
      won: me.won,
      myActionTargetUserId: myAction?.targetUserId ?? null,
      myActionType: myAction?.actionType ?? null,
      myMainVoteTargetUserId: myVotes.find((v) => !v.isExtra)?.targetUserId ?? null,
      myHasMainVoted: myVotes.some((v) => !v.isExtra),
      myIsSkipped: myVotes.some((v) => !v.isExtra && v.targetUserId === null),
      myExtraVoteCount: myVotes.filter((v) => v.isExtra).reduce((sum, v) => sum + v.weight, 0),
    },
    players: players.map((p) => ({
      userId: p.userId,
      name: p.name,
      avatar: p.avatar,
      seat: p.seat,
      alive: p.alive,
      isHost: p.isHost,
      role: canSeeRole(p) ? p.role : null,
      faction: canSeeRole(p) ? p.faction : null,
      won: isEnded ? p.won : null,
    })),
    messages: messages.reverse().map((m) => ({
      id: m.id,
      round: m.round,
      phase: m.phase,
      senderUserId: m.senderUserId,
      senderName: m.senderName,
      senderAvatar: m.senderAvatar,
      kind: m.kind,
      isPrivate: Boolean(m.recipientUserId),
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}
