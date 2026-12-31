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
import {
  MP_ALL_ROLES,
  MP_BOT_AVATARS,
  MP_BOT_NAMES,
  MP_MAX_PLAYERS,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MP_ROLE_INFO,
  MpFaction,
  MpRole,
  assignBalancedRoles,
  computeBalancedComposition,
  sanitizeEnabledRoles,
} from "@/lib/multiplayer/roles";

export {
  MP_ALL_ROLES,
  MP_BOT_AVATARS,
  MP_BOT_NAMES,
  MP_MAX_PLAYERS,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MP_ROLE_INFO,
  assignBalancedRoles,
  computeBalancedComposition,
  sanitizeEnabledRoles,
};
export type { MpFaction, MpRole };

// Backward-compatible alias used in older imports
export const MP_MIN_PLAYERS = MP_MIN_REAL_PLAYERS;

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

export function pickRandomBotProfile(existingNames: Set<string>, seedIdx: number): { name: string; avatar: string } {
  for (let i = 0; i < MP_BOT_NAMES.length; i++) {
    const candidate = MP_BOT_NAMES[(seedIdx + i) % MP_BOT_NAMES.length];
    if (!existingNames.has(candidate)) {
      return {
        name: candidate,
        avatar: MP_BOT_AVATARS[(seedIdx + i) % MP_BOT_AVATARS.length],
      };
    }
  }
  let suffix = 1;
  while (existingNames.has(`Bot_${suffix}`)) suffix++;
  return {
    name: `Bot_${suffix}`,
    avatar: MP_BOT_AVATARS[suffix % MP_BOT_AVATARS.length],
  };
}

export function pickExecutionerTargetRole(players: Array<{ userId: string; alive: boolean; role: string | null }>, execUserId: string): string | null {
  const candidates = players.filter((p) => p.alive && p.userId !== execUserId && p.role);
  if (candidates.length === 0) return null;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  return pick.role || null;
}

function randomPick<T>(arr: T[]): T | null {
  if (arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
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
    // Survivor wins alongside whoever wins as long as Survivor stays alive!
    const survivorWon = p.role === "Survivor" && p.alive;
    const won = soloWinnerUserId
      ? p.userId === soloWinnerUserId || survivorWon
      : p.faction === winningFaction || survivorWon;

    await tx
      .update(mpRoomPlayers)
      .set({ won })
      .where(eq(mpRoomPlayers.id, p.id));

    // Do NOT mutate profiles or match history for bots
    if (p.isBot) continue;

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
  const aliveSK = alive.filter((p) => p.role === "Serial Killer");
  const aliveDM = alive.filter((p) => p.role === "Dragon Master");

  if (alive.length === 0) {
    await grantRewardsAndEndTx(tx, room, players, "Neutral", "Semua pemain gugur — permainan berakhir seri!");
    return true;
  }

  // Dragon Master solo win: last standing
  if (aliveDM.length === 1 && alive.length === 1) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Neutral",
      `🐉 Dragon Master (${aliveDM[0].name}) berhasil menyingkirkan semua pemain dan menang sendiri!`,
      aliveDM[0].userId
    );
    return true;
  }

  // Serial Killer solo win: no Killer left and <= 1 other alive
  if (aliveKillers.length === 0 && aliveSK.length === 1 && aliveDM.length === 0 && alive.length <= 2) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Neutral",
      `🩸 Serial Killer (${aliveSK[0].name}) menguasai arena dan menang sendiri!`,
      aliveSK[0].userId
    );
    return true;
  }

  // Human win: all Killers, SK, and Dragon Master eliminated
  if (aliveKillers.length === 0 && aliveSK.length === 0 && aliveDM.length === 0) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Human",
      "Seluruh ancaman telah disingkirkan — Fraksi Human menang bersama!"
    );
    return true;
  }

  // Killer win: no SK or DM left, and Killers >= non-Killers
  const aliveNonKillers = alive.filter((p) => p.faction !== "Killer");
  if (aliveKillers.length > 0 && aliveSK.length === 0 && aliveDM.length === 0 && aliveNonKillers.length <= aliveKillers.length) {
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

async function ensureExecutionerTargetsTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  for (const p of players) {
    if (!p.alive || p.role !== "Executioner") continue;
    const stillExists =
      p.execTargetRole &&
      players.some((other) => other.alive && other.userId !== p.userId && other.role === p.execTargetRole);
    if (!stillExists) {
      const nextRole = pickExecutionerTargetRole(players, p.userId);
      if (nextRole && nextRole !== p.execTargetRole) {
        p.execTargetRole = nextRole;
        await tx
          .update(mpRoomPlayers)
          .set({ execTargetRole: nextRole })
          .where(eq(mpRoomPlayers.id, p.id));
        if (!p.isBot) {
          await postSystemMessage(
            tx,
            room,
            `🪓 [Privat] Target lama sudah gugur. Target Peran barumu adalah: ${nextRole}.`,
            "PRIVATE",
            p.userId
          );
        }
      }
    }
  }
}

function getBotNightActionForPlayer(bot: PlayerRow, players: PlayerRow[]): { actionType: string; targetUserId: string } | null {
  const role = bot.role as MpRole | null;
  if (!role || !bot.alive) return null;
  const info = MP_ROLE_INFO[role];
  if (!info || !info.nightAction) return null;

  const aliveOthers = players.filter((p) => p.alive && p.userId !== bot.userId);
  const aliveNonKillers = aliveOthers.filter((p) => p.faction !== "Killer");
  const deadRevivable = players.filter((p) => !p.alive && !p.cleaned);

  switch (role) {
    case "Doctor": {
      if (bot.doctorCharges <= 0 || deadRevivable.length === 0) return null;
      if (Math.random() > 0.72) return null;
      const target = randomPick(deadRevivable);
      return target ? { actionType: "REVIVE", targetUserId: target.userId } : null;
    }
    case "Seer": {
      if (bot.seerCharges <= 0) return null;
      const target = randomPick(aliveOthers);
      return target ? { actionType: "INSPECT", targetUserId: target.userId } : null;
    }
    case "Sheriff": {
      if (Math.random() > 0.55) return null;
      const target = randomPick(aliveOthers);
      return target ? { actionType: "SHOOT", targetUserId: target.userId } : null;
    }
    case "Guardian": {
      const aliveAny = players.filter((p) => p.alive);
      const target = randomPick(aliveAny);
      return target ? { actionType: "SHIELD", targetUserId: target.userId } : null;
    }
    case "Police": {
      const target = randomPick(aliveOthers);
      return target ? { actionType: "BLOCK", targetUserId: target.userId } : null;
    }
    case "Veteran": {
      if (bot.shieldCharges <= 0 || Math.random() > 0.45) return null;
      return { actionType: "ALERT", targetUserId: bot.userId };
    }
    case "Survivor": {
      if (bot.shieldCharges <= 0 || Math.random() > 0.55) return null;
      return { actionType: "VEST", targetUserId: bot.userId };
    }
    case "Dragon Master": {
      const target = randomPick(aliveOthers);
      return target ? { actionType: "DRAGON", targetUserId: target.userId } : null;
    }
    case "Serial Killer":
    case "Executioner": {
      const target = randomPick(aliveOthers);
      return target ? { actionType: "KILL", targetUserId: target.userId } : null;
    }
    case "Killer":
    case "Ninja":
    case "Shadow":
    case "Janitor":
    case "Starzi": {
      const target = randomPick(aliveNonKillers);
      return target ? { actionType: "KILL", targetUserId: target.userId } : null;
    }
    default:
      return null;
  }
}

async function runBotNightActionsTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const existing = await tx
    .select({ actorUserId: mpRoomActions.actorUserId })
    .from(mpRoomActions)
    .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));
  const actedSet = new Set(existing.map((a) => a.actorUserId));

  for (const p of players) {
    if (!p.isBot || !p.alive || actedSet.has(p.userId)) continue;
    const move = getBotNightActionForPlayer(p, players);
    if (!move) continue;
    await tx.insert(mpRoomActions).values({
      roomId: room.id,
      round: room.round,
      actorUserId: p.userId,
      actionType: move.actionType,
      targetUserId: move.targetUserId,
    });
  }
}

async function runBotDayChatTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const aliveBots = players.filter((p) => p.isBot && p.alive);
  if (aliveBots.length === 0) return;

  const aliveNames = players.filter((p) => p.alive).map((p) => p.name);
  const deadNames = players.filter((p) => !p.alive).map((p) => p.name);
  const speakerCount = Math.min(aliveBots.length, aliveBots.length >= 4 ? 3 : Math.min(2, aliveBots.length));
  const speakers = [...aliveBots].sort(() => Math.random() - 0.5).slice(0, speakerCount);

  for (const bot of speakers) {
    const others = aliveNames.filter((n) => n !== bot.name);
    const suspect = randomPick(others) || "seseorang";
    const fallen = randomPick(deadNames);

    const templates =
      bot.faction === "Killer"
        ? [
            `Aku masih belum yakin siapa pelakunya, tapi ${suspect} agak mencurigakan.`,
            `Jangan asal tuduh dulu ya, kita lihat siapa yang diam dari tadi.`,
            fallen
              ? `Gugurnya ${fallen} bikin situasi makin panas. Aku curiga ke ${suspect}.`
              : `Tenang dulu, belum banyak bukti malam ini. Kita tahan atau cek ${suspect}?`,
          ]
        : bot.role === "Jester"
          ? [
              `Kalau kalian bingung, vote aku saja deh biar cepat selesai!`,
              `Aku tidak punya skill malam, terserah kalian mau curiga siapa.`,
              `Kayaknya semua di sini cuma nebak-nebak saja haha.`,
            ]
          : [
              `Ada yang punya info malam tadi? Aku mencurigai ${suspect}.`,
              fallen
                ? `Turut berduka untuk ${fallen}. Siapa yang gerak-geriknya aneh?`
                : `Syukur malam tadi cukup tenang, tetap waspada di voting nanti.`,
              `Menurutku kita fokus dulu analisis chat sebelum langsung vote.`,
              `Aku merasa ${suspect} masih aman atau malah bahaya ya?`,
            ];

    const line = randomPick(templates) || "Aku menyimak diskusi dulu.";
    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: room.round,
      phase: "DAY",
      senderUserId: bot.userId,
      senderName: bot.name,
      senderAvatar: bot.avatar,
      kind: "CHAT",
      recipientUserId: null,
      body: line,
    });
  }
}

async function runBotVotesTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const existing = await tx
    .select({ voterUserId: mpRoomVotes.voterUserId, isExtra: mpRoomVotes.isExtra })
    .from(mpRoomVotes)
    .where(and(eq(mpRoomVotes.roomId, room.id), eq(mpRoomVotes.round, room.round)));
  const votedMain = new Set(existing.filter((v) => !v.isExtra).map((v) => v.voterUserId));
  const defs = Array.isArray(room.judgeDefendants) ? room.judgeDefendants : [];

  for (const bot of players) {
    if (!bot.isBot || !bot.alive || votedMain.has(bot.userId)) continue;

    let candidates = players.filter((p) => p.alive && p.userId !== bot.userId);
    if (defs.length >= 2) {
      candidates = players.filter((p) => p.alive && defs.includes(p.userId));
    } else if (bot.faction === "Killer") {
      const nonKillers = candidates.filter((p) => p.faction !== "Killer");
      if (nonKillers.length > 0) candidates = nonKillers;
    }

    // 25% chance to skip when not under Judge trial
    const shouldSkip = defs.length < 2 && (candidates.length === 0 || Math.random() < 0.25);
    const target = shouldSkip ? null : randomPick(candidates);

    await tx.insert(mpRoomVotes).values({
      roomId: room.id,
      round: room.round,
      voterUserId: bot.userId,
      targetUserId: target ? target.userId : null,
      weight: 1,
      isExtra: false,
      isSaveVote: false,
    });
  }
}

async function resolveNightTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  await runBotNightActionsTx(tx, room, players);

  const actions = await tx
    .select()
    .from(mpRoomActions)
    .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));

  const playerMap = new Map(players.map((p) => [p.userId, p]));
  const blockedIds = new Set<string>();
  const alertVeteranIds = new Set<string>();
  const tempShieldIds = new Set<string>();
  const deaths: Array<{ victim: PlayerRow; reason: string; hiddenRole?: boolean; cleaned?: boolean }> = [];
  let executionerWinner: PlayerRow | null = null;

  const isProtectedByShield = (target: PlayerRow, pierce: boolean): boolean => {
    if (pierce) return false;
    if (tempShieldIds.has(target.userId)) {
      tempShieldIds.delete(target.userId);
      return true;
    }
    if (target.hasShield) {
      target.hasShield = false;
      return true;
    }
    return false;
  };

  const markDeath = (victim: PlayerRow, reason: string, opts?: { hiddenRole?: boolean; cleaned?: boolean }) => {
    if (!victim.alive) return;
    victim.alive = false;
    if (opts?.cleaned) victim.cleaned = true;
    deaths.push({ victim, reason, hiddenRole: opts?.hiddenRole, cleaned: opts?.cleaned });
  };

  // 1. Police blocks (priority 10)
  for (const act of actions) {
    if (act.actionType !== "BLOCK") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Police" || !target || !target.alive) continue;
    blockedIds.add(target.userId);
    if (!target.isBot) {
      await postSystemMessage(tx, room, "🚓 [Privat] Aktivitas malammu diblokir oleh Police!", "PRIVATE", target.userId);
    }
    if (!actor.isBot) {
      await postSystemMessage(tx, room, `🚓 Kamu memblokir aksi malam ${target.name}.`, "PRIVATE", actor.userId);
    }
  }

  // 2. Veteran alerts (priority 15)
  for (const act of actions) {
    if (act.actionType !== "ALERT") continue;
    const actor = playerMap.get(act.actorUserId);
    if (!actor || !actor.alive || actor.role !== "Veteran" || actor.shieldCharges <= 0 || blockedIds.has(actor.userId)) continue;
    actor.shieldCharges -= 1;
    alertVeteranIds.add(actor.userId);
    await tx.update(mpRoomPlayers).set({ shieldCharges: actor.shieldCharges }).where(eq(mpRoomPlayers.id, actor.id));
  }

  // Check attackers hitting alerted Veteran (except Police block already resolved)
  for (const act of actions) {
    if (act.actionType === "ALERT" || act.actionType === "VEST" || act.actionType === "BLOCK") continue;
    if (!alertVeteranIds.has(act.targetUserId)) continue;
    const actor = playerMap.get(act.actorUserId);
    if (!actor || !actor.alive || actor.userId === act.targetUserId || blockedIds.has(actor.userId)) continue;
    markDeath(actor, "jebakan Siaga Veteran");
  }

  // 3. Guardian shields & Survivor vests (priority 20)
  for (const act of actions) {
    if (act.actionType === "SHIELD") {
      const actor = playerMap.get(act.actorUserId);
      const target = playerMap.get(act.targetUserId);
      if (!actor || !actor.alive || actor.role !== "Guardian" || !target || !target.alive || blockedIds.has(actor.userId)) continue;
      tempShieldIds.add(target.userId);
      if (!target.isBot && target.userId !== actor.userId) {
        await postSystemMessage(tx, room, "🛡️ [Privat] Kamu dilindungi perisai Guardian malam ini.", "PRIVATE", target.userId);
      }
    } else if (act.actionType === "VEST") {
      const actor = playerMap.get(act.actorUserId);
      if (!actor || !actor.alive || actor.role !== "Survivor" || actor.shieldCharges <= 0 || blockedIds.has(actor.userId)) continue;
      actor.shieldCharges -= 1;
      tempShieldIds.add(actor.userId);
      await tx.update(mpRoomPlayers).set({ shieldCharges: actor.shieldCharges }).where(eq(mpRoomPlayers.id, actor.id));
    }
  }

  // 4. Dragon Master coin flip (fastest attack, priority 22)
  for (const act of actions) {
    if (act.actionType !== "DRAGON") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Dragon Master" || blockedIds.has(actor.userId)) continue;

    const isHead = Math.random() < 0.5;
    if (!isHead) {
      actor.hasShield = true;
      await tx.update(mpRoomPlayers).set({ hasShield: true }).where(eq(mpRoomPlayers.id, actor.id));
      if (!actor.isBot) {
        await postSystemMessage(tx, room, "🐉🪙 Flip Koin: PERISAI! Kamu mendapat perisai 1x serang.", "PRIVATE", actor.userId);
      }
      continue;
    }

    if (!target || !target.alive) continue;
    const chance = Math.min(100, 50 + actor.dragonStreak * 5);
    const roll = Math.random() * 100;
    if (roll < chance) {
      actor.dragonStreak = 0;
      await tx.update(mpRoomPlayers).set({ dragonStreak: 0 }).where(eq(mpRoomPlayers.id, actor.id));
      if (isProtectedByShield(target, false)) {
        if (!actor.isBot) {
          await postSystemMessage(tx, room, `🐉🪙 Flip Koin: KEPALA NAGA (${chance}%) — seranganmu mengenai perisai ${target.name}!`, "PRIVATE", actor.userId);
        }
      } else {
        markDeath(target, "cakaran Dragon Master");
        if (!actor.isBot) {
          await postSystemMessage(tx, room, `🐉🪙 Flip Koin: KEPALA NAGA (${chance}%) — berhasil menyingkirkan ${target.name}!`, "PRIVATE", actor.userId);
        }
      }
    } else {
      actor.dragonStreak += 1;
      await tx.update(mpRoomPlayers).set({ dragonStreak: actor.dragonStreak }).where(eq(mpRoomPlayers.id, actor.id));
      if (!actor.isBot) {
        await postSystemMessage(
          tx,
          room,
          `🐉🪙 Flip Koin: KEPALA NAGA (${chance}%) — serangan meleset! Peluang berikutnya naik menjadi ${Math.min(100, 50 + actor.dragonStreak * 5)}%.`,
          "PRIVATE",
          actor.userId
        );
      }
    }
  }

  // 5. Seer inspections (priority 25)
  for (const act of actions) {
    if (act.actionType !== "INSPECT") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Seer" || actor.seerCharges <= 0 || !target || blockedIds.has(actor.userId)) continue;
    actor.seerCharges -= 1;
    await tx.update(mpRoomPlayers).set({ seerCharges: actor.seerCharges }).where(eq(mpRoomPlayers.id, actor.id));
    if (!actor.isBot) {
      await postSystemMessage(
        tx,
        room,
        `🧿 [Ramalan Seer • Sisa ${actor.seerCharges}/3] ${target.name} berasal dari Fraksi ${target.faction}.`,
        "PRIVATE",
        actor.userId
      );
    }
  }

  // 6. Serial Killer (priority 30)
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Serial Killer" || !target || !target.alive || blockedIds.has(actor.userId)) continue;
    if (!isProtectedByShield(target, false)) {
      markDeath(target, "serangan brutal Serial Killer");
    } else if (!actor.isBot) {
      await postSystemMessage(tx, room, `🛡️ Seranganmu pada ${target.name} tertahan perisai!`, "PRIVATE", actor.userId);
    }
  }

  // 7. Doctor revives (priority 40)
  for (const act of actions) {
    if (act.actionType !== "REVIVE") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Doctor" || actor.doctorCharges <= 0 || !target || target.alive || target.cleaned || blockedIds.has(actor.userId)) continue;
    actor.doctorCharges -= 1;
    target.alive = true;
    await tx.update(mpRoomPlayers).set({ doctorCharges: actor.doctorCharges }).where(eq(mpRoomPlayers.id, actor.id));
    await tx.update(mpRoomPlayers).set({ alive: true }).where(eq(mpRoomPlayers.id, target.id));
    if (!target.isBot) {
      await postSystemMessage(tx, room, "💉 [Privat] Kamu telah dihidupkan kembali oleh Doctor!", "PRIVATE", target.userId);
    }
    if (!actor.isBot) {
      await postSystemMessage(tx, room, `💉 Kamu berhasil menghidupkan ${target.name} (notifikasi hanya terlihat oleh target).`, "PRIVATE", actor.userId);
    }
  }

  // 8. Sheriff shots (priority 50)
  for (const act of actions) {
    if (act.actionType !== "SHOOT") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Sheriff" || !target || !target.alive || blockedIds.has(actor.userId)) continue;
    if (target.faction !== "Human") {
      if (!isProtectedByShield(target, false)) {
        markDeath(target, "tembakan Sheriff");
      }
    } else {
      markDeath(actor, "salah menembak sesama Human (Sheriff)");
    }
  }

  // 9. Executioner kill (priority 55)
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Executioner" || !target || !target.alive || blockedIds.has(actor.userId)) continue;

    if (!isProtectedByShield(target, false)) {
      markDeath(target, "eksekusi Executioner");
      if (actor.execTargetRole && target.role === actor.execTargetRole) {
        executionerWinner = actor;
      } else {
        const surviveChance = Math.max(15, 90 - actor.execMistakes * 15);
        actor.execMistakes += 1;
        await tx.update(mpRoomPlayers).set({ execMistakes: actor.execMistakes }).where(eq(mpRoomPlayers.id, actor.id));
        if (Math.random() * 100 >= surviveChance) {
          markDeath(actor, "salah mengeksekusi target peran (Executioner)");
        } else if (!actor.isBot) {
          await postSystemMessage(
            tx,
            room,
            `🪓 Salah target peran! Kamu selamat (${surviveChance}%). Peluang selamat berikutnya: ${Math.max(15, 90 - actor.execMistakes * 15)}%.`,
            "PRIVATE",
            actor.userId
          );
        }
      }
    }
  }

  // 10. Killer faction kills (priority 60)
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.faction !== "Killer" || !target || !target.alive || target.faction === "Killer" || blockedIds.has(actor.userId)) continue;

    const pierce = actor.role === "Ninja";
    if (isProtectedByShield(target, pierce)) {
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `🛡️ Seranganmu pada ${target.name} tertahan perisai!`, "PRIVATE", actor.userId);
      }
      continue;
    }

    markDeath(target, `serangan malam ${actor.role === "Ninja" ? "Ninja" : "Killer"}`, {
      hiddenRole: actor.role === "Shadow",
      cleaned: actor.role === "Janitor",
    });

    // Starzi passive intel: peek 1 random living non-self player's faction
    if (actor.role === "Starzi" && !actor.isBot) {
      const others = players.filter((p) => p.alive && p.userId !== actor.userId);
      const peek = randomPick(others);
      if (peek) {
        await postSystemMessage(tx, room, `⭐ [Intel Starzi] ${peek.name} berasal dari Fraksi ${peek.faction}.`, "PRIVATE", actor.userId);
      }
    }
  }

  // Persist shield & death updates
  for (const p of players) {
    await tx
      .update(mpRoomPlayers)
      .set({
        alive: p.alive,
        hasShield: p.hasShield,
        cleaned: p.cleaned,
      })
      .where(eq(mpRoomPlayers.id, p.id));
  }

  if (deaths.length === 0) {
    await postSystemMessage(tx, room, `☀️ Malam ke-${room.round} berlalu tenang — tidak ada korban jiwa.`, "SYS");
  } else {
    for (const d of deaths) {
      const roleReveal = d.cleaned
        ? "Jasad dibersihkan Janitor — Peran disembunyikan"
        : d.hiddenRole
          ? "Peran disembunyikan Shadow"
          : `Peran: ${d.victim.role} • ${d.victim.faction}`;
      await postSystemMessage(tx, room, `💀 ${d.victim.name} gugur akibat ${d.reason}. (${roleReveal})`, "ALERT");
    }
  }

  if (executionerWinner) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Neutral",
      `🪓 Executioner (${executionerWinner.name}) berhasil mengeksekusi target peran ${executionerWinner.execTargetRole} dan menang sendiri!`,
      executionerWinner.userId
    );
    return;
  }

  const ended = await checkStandardWinnerTx(tx, room, players);
  if (ended) return;

  await ensureExecutionerTargetsTx(tx, room, players);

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

  await runBotDayChatTx(tx, { ...room, phase: "DAY" }, players);
}

async function resolveVoteTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  await runBotVotesTx(tx, room, players);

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
    await postSystemMessage(tx, room, `⚖️ Hasil voting seri${tallyText} — tidak ada pemain tereliminasi.`, "VOTE");
  } else {
    const victim = playerMap.get(topUserId)!;
    victim.alive = false;
    await tx.update(mpRoomPlayers).set({ alive: false }).where(eq(mpRoomPlayers.id, victim.id));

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

  await ensureExecutionerTargetsTx(tx, room, players);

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

function playerCanActAtNight(p: PlayerRow, allPlayers: PlayerRow[]): boolean {
  if (!p.alive || !p.role) return false;
  const def = MP_ROLE_INFO[p.role as MpRole];
  if (!def || !def.nightAction) return false;
  if (p.role === "Doctor") return p.doctorCharges > 0 && allPlayers.some((x) => !x.alive && !x.cleaned);
  if (p.role === "Seer") return p.seerCharges > 0;
  if (p.role === "Veteran" || p.role === "Survivor") return p.shieldCharges > 0;
  return true;
}

export async function maybeAdvanceRoomPhase(code: string, forceEarlyCheck = false): Promise<void> {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return;

  await db.transaction(async (tx) => {
    const locked = await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${cleanCode} FOR UPDATE`);
    if (locked.rows.length === 0) return;

    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, cleanCode)).limit(1);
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
        // Early resolve as soon as all living REAL humans with night skills have submitted (bots auto-fill)
        const eligibleHumans = players.filter((p) => !p.isBot && playerCanActAtNight(p, players));
        if (eligibleHumans.length > 0) {
          const actions = await tx
            .select({ actorUserId: mpRoomActions.actorUserId })
            .from(mpRoomActions)
            .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));
          const actedSet = new Set(actions.map((a) => a.actorUserId));
          if (eligibleHumans.every((p) => actedSet.has(p.userId))) {
            shouldAdvance = true;
          }
        }
      } else if (room.phase === "VOTE") {
        // Early resolve once all living REAL humans have voted (bots auto-fill)
        const aliveHumans = players.filter((p) => !p.isBot && p.alive);
        const votes = await tx
          .select({ voterUserId: mpRoomVotes.voterUserId, isExtra: mpRoomVotes.isExtra })
          .from(mpRoomVotes)
          .where(and(eq(mpRoomVotes.roomId, room.id), eq(mpRoomVotes.round, room.round)));
        const votedMain = new Set(votes.filter((v) => !v.isExtra).map((v) => v.voterUserId));
        if (aliveHumans.length > 0 && aliveHumans.every((p) => votedMain.has(p.userId))) {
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
  const [room] = await db.select().from(mpRooms).where(eq(mpRooms.code, cleanCode)).limit(1);
  if (!room) return null;

  const players = await db
    .select()
    .from(mpRoomPlayers)
    .where(eq(mpRoomPlayers.roomId, room.id))
    .orderBy(asc(mpRoomPlayers.seat));

  const me = players.find((p) => p.userId === userId) || null;
  if (!me) {
    return {
      notMember: true as const,
      room: {
        code: room.code,
        title: room.title,
        status: room.status,
        playerCount: players.length,
        humanCount: players.filter((p) => !p.isBot).length,
        botCount: players.filter((p) => p.isBot).length,
        maxPlayers: room.maxPlayers,
      },
    };
  }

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
    .limit(90);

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
    if (!p.alive && !p.cleaned) return true;
    if (me.faction === "Killer" && p.faction === "Killer") return true;
    return false;
  };

  const remainingSec = room.phaseEndsAt
    ? Math.max(0, Math.ceil((room.phaseEndsAt.getTime() - Date.now()) / 1000))
    : 0;

  const enabledRoles = sanitizeEnabledRoles(room.enabledRoles);
  const humanCount = players.filter((p) => !p.isBot).length;
  const botCount = players.filter((p) => p.isBot).length;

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
      humanCount,
      botCount,
      enabledRoles,
      targetKillers: room.targetKillers,
      targetNeutrals: room.targetNeutrals,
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
      shieldCharges: me.shieldCharges,
      hasShield: me.hasShield,
      dragonStreak: me.dragonStreak,
      execTargetRole: me.role === "Executioner" ? me.execTargetRole : null,
      execMistakes: me.execMistakes,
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
      isBot: p.isBot,
      cleaned: p.cleaned,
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
