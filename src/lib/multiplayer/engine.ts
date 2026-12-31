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
  MP_CLASSIC_ROLES,
  MP_MAX_PLAYERS,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MP_ROLE_INFO,
  MpFaction,
  MpNightActionType,
  MpRole,
  assignBalancedRoles,
  computeBalancedComposition,
  sanitizeEnabledRoles,
} from "@/lib/multiplayer/roles";

export {
  MP_ALL_ROLES,
  MP_BOT_AVATARS,
  MP_BOT_NAMES,
  MP_CLASSIC_ROLES,
  MP_MAX_PLAYERS,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MP_ROLE_INFO,
  assignBalancedRoles,
  computeBalancedComposition,
  sanitizeEnabledRoles,
};
export type { MpFaction, MpNightActionType, MpRole };

export const MP_MIN_PLAYERS = MP_MIN_REAL_PLAYERS;

export interface VoteResultEntry {
  userId: string;
  name: string;
  avatar: string;
  votes: number;
  isTop: boolean;
}

export interface VoteResultSummary {
  round: number;
  outcome: "ELIMINATED" | "SKIPPED" | "TIE" | "IMMUNE";
  victimUserId: string | null;
  victimName: string | null;
  victimRole: string | null;
  victimFaction: string | null;
  skipVotes: number;
  topVotes: number;
  entries: VoteResultEntry[];
  message: string;
  createdAt: string;
}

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

export function pickExecutionerTargetRole(
  players: Array<{ userId: string; alive: boolean; role: string | null }>,
  execUserId: string
): string | null {
  const candidates = players.filter((p) => p.alive && p.userId !== execUserId && p.role);
  if (candidates.length === 0) return null;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  return pick.role || null;
}

function randomPick<T>(arr: T[]): T | null {
  if (arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function getExtra(p: { extraState: Record<string, unknown> | null | undefined }): Record<string, unknown> {
  return p.extraState && typeof p.extraState === "object" ? { ...p.extraState } : {};
}

function numExtra(p: { extraState: Record<string, unknown> | null | undefined }, key: string, fallback = 0): number {
  const val = getExtra(p)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function arrExtra(p: { extraState: Record<string, unknown> | null | undefined }, key: string): string[] {
  const val = getExtra(p)[key];
  return Array.isArray(val) ? val.filter((x): x is string => typeof x === "string") : [];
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

  const baseWonMap = new Map<string, boolean>();
  for (const p of players) {
    const survivorWon = p.role === "Survivor" && p.alive;
    const traitorWon =
      p.role === "Traitor" &&
      (Boolean(getExtra(p).traitorKilled) ? winningFaction === "Killer" : winningFaction === "Human");
    const baseWon = soloWinnerUserId
      ? p.userId === soloWinnerUserId || survivorWon
      : p.faction === winningFaction || survivorWon || traitorWon;
    baseWonMap.set(p.userId, baseWon);
  }

  // Revamped Cupid win rules:
  // - Human + Human => Cupid wins with Human faction
  // - Killer + Killer => Cupid wins with Killer faction
  // - Mixed factions => Cupid + both lovers win together (even if one of the 3 died!)
  const cupidForcedWinners = new Set<string>();
  const playerById = new Map(players.map((x) => [x.userId, x]));
  for (const cupid of players) {
    if (cupid.role !== "Cupid") continue;
    const lovers = arrExtra(cupid, "lovers");
    if (lovers.length !== 2) continue;
    const l1 = playerById.get(lovers[0]);
    const l2 = playerById.get(lovers[1]);
    if (!l1 || !l2) continue;

    if (l1.faction === "Human" && l2.faction === "Human") {
      if (soloWinnerUserId === null && winningFaction === "Human") {
        cupidForcedWinners.add(cupid.userId);
      }
    } else if (l1.faction === "Killer" && l2.faction === "Killer") {
      if (soloWinnerUserId === null && winningFaction === "Killer") {
        cupidForcedWinners.add(cupid.userId);
      }
    } else if (l1.faction !== l2.faction) {
      const trioWon =
        soloWinnerUserId === cupid.userId ||
        soloWinnerUserId === l1.userId ||
        soloWinnerUserId === l2.userId ||
        Boolean(baseWonMap.get(l1.userId)) ||
        Boolean(baseWonMap.get(l2.userId));
      if (trioWon) {
        cupidForcedWinners.add(cupid.userId);
        cupidForcedWinners.add(l1.userId);
        cupidForcedWinners.add(l2.userId);
      }
    }
  }

  for (const p of players) {
    let won = (baseWonMap.get(p.userId) ?? false) || cupidForcedWinners.has(p.userId);
    // Bee wins alongside the player they possessed!
    if (p.role === "Bee") {
      const pid = getExtra(p).possessedId;
      if (typeof pid === "string" && (baseWonMap.get(pid) || cupidForcedWinners.has(pid))) {
        won = true;
      }
    }

    await tx.update(mpRoomPlayers).set({ won }).where(eq(mpRoomPlayers.id, p.id));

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
  const aliveKaiju = alive.filter((p) => p.role === "Kaiju");
  const alivePedro = alive.filter((p) => p.role === "Pedro");
  const soloThreats = [...aliveSK, ...aliveDM, ...aliveKaiju, ...alivePedro];

  if (alive.length === 0) {
    await grantRewardsAndEndTx(tx, room, players, "Neutral", "Semua pemain gugur — permainan berakhir seri!");
    return true;
  }

  // Revamped Cupid solo win: last standing alone
  const aliveCupids = alive.filter((p) => p.role === "Cupid");
  if (aliveCupids.length === 1 && alive.length === 1) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Neutral",
      `💘 Cupid (${aliveCupids[0].name}) menjadi satu-satunya pemain tersisa dan menang sendiri!`,
      aliveCupids[0].userId
    );
    return true;
  }

  // Revamped Cupid mixed-faction trio win: only Cupid & its 2 lovers remain alive
  for (const cupid of players) {
    if (cupid.role !== "Cupid") continue;
    const lovers = arrExtra(cupid, "lovers");
    if (lovers.length !== 2) continue;
    const l1 = players.find((x) => x.userId === lovers[0]);
    const l2 = players.find((x) => x.userId === lovers[1]);
    if (!l1 || !l2 || l1.faction === l2.faction) continue;
    const trioSet = new Set([cupid.userId, l1.userId, l2.userId]);
    if (alive.length > 0 && alive.every((x) => trioSet.has(x.userId))) {
      await grantRewardsAndEndTx(
        tx,
        room,
        players,
        "Neutral",
        `💘 Cupid (${cupid.name}) & pasangan beda fraksi (${l1.name} & ${l2.name}) menang bertiga bersama!`,
        cupid.userId
      );
      return true;
    }
  }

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

  for (const threat of [
    { list: aliveSK, label: "🩸 Serial Killer" },
    { list: aliveKaiju, label: "🦖 Kaiju" },
    { list: alivePedro, label: "🐊 Pedro" },
  ]) {
    if (aliveKillers.length === 0 && threat.list.length === 1 && soloThreats.length === 1 && alive.length <= 2) {
      await grantRewardsAndEndTx(
        tx,
        room,
        players,
        "Neutral",
        `${threat.label} (${threat.list[0].name}) menguasai arena dan menang sendiri!`,
        threat.list[0].userId
      );
      return true;
    }
  }

  if (aliveKillers.length === 0 && soloThreats.length === 0) {
    await grantRewardsAndEndTx(
      tx,
      room,
      players,
      "Human",
      "Seluruh ancaman telah disingkirkan — Fraksi Human menang bersama!"
    );
    return true;
  }

  const aliveNonKillers = alive.filter((p) => p.faction !== "Killer");
  if (aliveKillers.length > 0 && soloThreats.length === 0 && aliveNonKillers.length <= aliveKillers.length) {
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

export function getInitialChargesForRole(role: string) {
  return {
    mayorExtraVotes: role === "Mayor" ? 2 : 0,
    doctorCharges: role === "Doctor" ? 2 : 0,
    seerCharges: role === "Seer" ? 3 : role === "Jester" ? 2 : 0,
    shieldCharges: role === "Veteran" || role === "Survivor" ? 3 : 0,
    judgeUsed: false,
  };
}

function applyInheritedRoleState(
  p: PlayerRow,
  newRole: string,
  newFaction: MpFaction,
  allPlayers: PlayerRow[]
) {
  const charges = getInitialChargesForRole(newRole);
  p.role = newRole;
  p.faction = newFaction;
  p.mayorExtraVotes = charges.mayorExtraVotes;
  p.doctorCharges = charges.doctorCharges;
  p.seerCharges = charges.seerCharges;
  p.shieldCharges = charges.shieldCharges;
  p.judgeUsed = false;
  p.execMistakes = 0;
  p.execTargetRole =
    newRole === "Executioner"
      ? pickExecutionerTargetRole(allPlayers, p.userId)
      : null;
  p.extraState = {};
}

export async function checkWinnerAfterLeave(code: string): Promise<void> {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return;
  await db.transaction(async (tx) => {
    const locked = await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${cleanCode} FOR UPDATE`);
    if (locked.rows.length === 0) return;
    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, cleanCode)).limit(1);
    if (!room || room.status !== "PLAYING") return;
    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));
    await checkStandardWinnerTx(tx, room, players);
  });
}

export function playerCanActAtNight(p: PlayerRow, allPlayers: PlayerRow[]): boolean {
  if (!p.role) return false;
  // Post-death active skills: Angel (shield), Dementor (1x self-revive), & Hunter (1x revenge shot)
  if (!p.alive) {
    if (p.role === "Angel") return allPlayers.some((x) => x.alive);
    if (p.role === "Dementor") {
      return !Boolean(getExtra(p).dementorRevived) && allPlayers.some((x) => !x.alive && !x.cleaned && x.userId !== p.userId);
    }
    if (p.role === "Hunter") {
      return p.shieldCharges > 0 && allPlayers.some((x) => x.alive);
    }
    return false;
  }
  // Hunter only shoots after death (not while alive)
  if (p.role === "Hunter") return false;
  // Hero only unlocks kill at <= 4 living players
  if (p.role === "Hero") {
    return allPlayers.filter((x) => x.alive).length <= 4;
  }
  // Trapped by Baiter cannot act at night
  if (numExtra(p, "trappedRounds", 0) > 0) return false;
  // Revived Dementor has 1 final kill only
  if (p.role === "Dementor" && Boolean(getExtra(p).dementorRevived) && Boolean(getExtra(p).dementorKillUsed)) {
    return false;
  }
  const def = MP_ROLE_INFO[p.role as MpRole];
  if (!def || !def.nightAction) return false;
  if (p.role === "Doctor") return p.doctorCharges > 0 && allPlayers.some((x) => !x.alive && !x.cleaned);
  if (p.role === "Seer" || p.role === "Detective") return p.seerCharges > 0;
  if (p.role === "Jester") return p.seerCharges > 0;
  if (p.role === "Veteran" || p.role === "Survivor" || p.role === "Baiter" || p.role === "Engineer" || p.role === "Queen" || p.role === "Alchemist" || p.role === "Witch" || p.role === "King" || p.role === "Hunter") {
    return p.shieldCharges > 0;
  }
  if (p.role === "Spy" || p.role === "Kaitou" || p.role === "Bee") {
    return numExtra(p, "usesLeft", 1) > 0;
  }
  if (p.role === "Agent" || p.role === "Phantom") {
    return numExtra(p, "tasksDone", 0) < 3;
  }
  if (p.role === "Ghoul" || p.role === "Amnesiac") {
    return allPlayers.some((x) => !x.alive && !x.cleaned);
  }
  if (p.role === "Cupid") {
    return arrExtra(p, "lovers").length < 2;
  }
  return true;
}

function getBotNightActionForPlayer(bot: PlayerRow, players: PlayerRow[]): { actionType: MpNightActionType; targetUserId: string } | null {
  if (!playerCanActAtNight(bot, players) || !bot.role) return null;
  const def = MP_ROLE_INFO[bot.role as MpRole];
  if (!def || !def.nightAction) return null;

  const aliveAny = players.filter((p) => p.alive);
  const aliveOthers = players.filter((p) => p.alive && p.userId !== bot.userId);
  const aliveNonKillers = aliveOthers.filter((p) => p.faction !== "Killer");
  const deadRevivable = players.filter((p) => !p.alive && !p.cleaned && p.userId !== bot.userId);

  // Post-death Bot Angel, Bot Dementor, & Bot Hunter actions
  if (!bot.alive) {
    if (bot.role === "Angel") {
      const t = randomPick(aliveOthers);
      return t ? { actionType: "SHIELD", targetUserId: t.userId } : null;
    }
    if (bot.role === "Dementor" && !Boolean(getExtra(bot).dementorRevived)) {
      const t = randomPick(deadRevivable);
      return t ? { actionType: "POSSESS", targetUserId: t.userId } : null;
    }
    if (bot.role === "Hunter" && bot.shieldCharges > 0) {
      const t = randomPick(aliveOthers);
      return t ? { actionType: "SHOOT", targetUserId: t.userId } : null;
    }
    return null;
  }

  if (def.targetMode === "SELF") {
    if (bot.role !== "Agent" && bot.role !== "Phantom" && Math.random() > 0.55) return null;
    return { actionType: def.nightAction, targetUserId: bot.userId };
  }
  if (def.targetMode === "DEAD_UN_CLEANED") {
    const t = randomPick(deadRevivable);
    return t ? { actionType: def.nightAction, targetUserId: t.userId } : null;
  }
  if (def.targetMode === "ALIVE_NON_KILLER") {
    const t = randomPick(aliveNonKillers);
    return t ? { actionType: def.nightAction, targetUserId: t.userId } : null;
  }
  if (def.targetMode === "ALIVE_ANY") {
    const t = randomPick(aliveAny);
    return t ? { actionType: def.nightAction, targetUserId: t.userId } : null;
  }
  if (def.targetMode === "ALIVE_OTHER") {
    if ((bot.role === "Sheriff" || bot.role === "Spy") && Math.random() > 0.55) return null;
    const t = randomPick(aliveOthers);
    return t ? { actionType: def.nightAction, targetUserId: t.userId } : null;
  }
  return null;
}

async function runBotNightActionsTx(tx: DbTx, room: RoomRow, players: PlayerRow[]) {
  const existing = await tx
    .select({ actorUserId: mpRoomActions.actorUserId })
    .from(mpRoomActions)
    .where(and(eq(mpRoomActions.roomId, room.id), eq(mpRoomActions.round, room.round)));
  const actedSet = new Set(existing.map((a) => a.actorUserId));

  for (const p of players) {
    const canPostDeathBot = !p.alive && (p.role === "Angel" || p.role === "Dementor" || p.role === "Hunter");
    if (!p.isBot || (!p.alive && !canPostDeathBot) || actedSet.has(p.userId)) continue;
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
            `Jangan asal tuduh dulu ya, kita lihat hasil voting sebelumnya dulu.`,
            fallen
              ? `Gugurnya ${fallen} bikin situasi makin panas. Aku curiga ke ${suspect}.`
              : `Tenang dulu, belum banyak bukti malam ini. Bagaimana pendapat kalian soal ${suspect}?`,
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
              `Cek hasil voting sebelumnya di atas, kita analisis bareng-bareng.`,
            ];

    await tx.insert(mpRoomMessages).values({
      roomId: room.id,
      round: room.round,
      phase: "DAY",
      senderUserId: bot.userId,
      senderName: bot.name,
      senderAvatar: bot.avatar,
      kind: "CHAT",
      recipientUserId: null,
      body: randomPick(templates) || "Aku menyimak diskusi dulu.",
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
    // Players trapped by Baiter cannot vote
    if (numExtra(bot, "trappedRounds", 0) > 0) continue;

    let candidates = players.filter((p) => p.alive && p.userId !== bot.userId);
    if (defs.length >= 2) {
      candidates = players.filter((p) => p.alive && defs.includes(p.userId));
    } else if (bot.faction === "Killer") {
      const nonKillers = candidates.filter((p) => p.faction !== "Killer");
      if (nonKillers.length > 0) candidates = nonKillers;
    }

    const shouldSkip = defs.length < 2 && (candidates.length === 0 || Math.random() < 0.25);
    const target = shouldSkip ? null : randomPick(candidates);

    // Bot Mayor uses Simpan Vote (+1) or spends extra votes smartly
    if (bot.role === "Mayor") {
      if (shouldSkip && defs.length < 2 && Math.random() < 0.4) {
        const nextExtra = bot.mayorExtraVotes + 1;
        await tx
          .update(mpRoomPlayers)
          .set({ mayorExtraVotes: nextExtra, mayorSavedRound: room.round })
          .where(eq(mpRoomPlayers.id, bot.id));
        await tx.insert(mpRoomVotes).values({
          roomId: room.id,
          round: room.round,
          voterUserId: bot.userId,
          targetUserId: null,
          weight: 1,
          isExtra: false,
          isSaveVote: true,
        });
        continue;
      }
      if (target && bot.mayorExtraVotes > 0 && Math.random() < 0.5) {
        await tx
          .update(mpRoomPlayers)
          .set({ mayorExtraVotes: bot.mayorExtraVotes - 1 })
          .where(eq(mpRoomPlayers.id, bot.id));
        await tx.insert(mpRoomVotes).values({
          roomId: room.id,
          round: room.round,
          voterUserId: bot.userId,
          targetUserId: target.userId,
          weight: 1,
          isExtra: true,
          isSaveVote: false,
        });
      }
    }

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
  const newlyTrappedIds = new Set<string>();
  const alertIds = new Set<string>();
  const tempShieldIds = new Set<string>();
  const deaths: Array<{ victim: PlayerRow; reason: string; hiddenRole?: boolean; cleaned?: boolean }> = [];
  let soloWinner: { player: PlayerRow; summary: string } | null = null;

  // Reset per-round vote immunity (Queen refreshes it at night)
  for (const p of players) p.voteImmune = false;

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

    // Phantom win condition: completes 3 tasks then dies!
    if (victim.role === "Phantom" && numExtra(victim, "tasksDone", 0) >= 3 && !soloWinner) {
      soloWinner = {
        player: victim,
        summary: `🌫️ Phantom (${victim.name}) menyelesaikan 3 tugas lalu gugur — menang sendiri!`,
      };
    }
  };

  const saveExtra = (p: PlayerRow, patch: Record<string, unknown>) => {
    p.extraState = { ...getExtra(p), ...patch };
  };

  // 1. Police / Warden block (priority 10-12)
  for (const act of actions) {
    if (act.actionType !== "BLOCK") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || !target || !target.alive) continue;
    blockedIds.add(target.userId);
    if (!target.isBot) {
      await postSystemMessage(tx, room, `${actor.role === "Warden" ? "⛓️" : "🚓"} [Privat] Aktivitas malammu diblokir oleh ${actor.role}!`, "PRIVATE", target.userId);
    }
    if (!actor.isBot) {
      await postSystemMessage(tx, room, `${actor.role === "Warden" ? "⛓️" : "🚓"} Kamu mengunci/memblokir ${target.name} malam ini.`, "PRIVATE", actor.userId);
    }
  }

  // 2. Veteran / Baiter / Samurai alerts (priority 14-15)
  for (const act of actions) {
    if (act.actionType !== "ALERT") continue;
    const actor = playerMap.get(act.actorUserId);
    if (!actor || !actor.alive || blockedIds.has(actor.userId)) continue;
    if (actor.role === "Veteran" || actor.role === "Baiter") {
      if (actor.shieldCharges <= 0) continue;
      actor.shieldCharges -= 1;
    }
    alertIds.add(actor.userId);
    tempShieldIds.add(actor.userId);
  }

  // Decrement Baiter trap timers at start of night resolution (after blocking this night's action)
  for (const p of players) {
    if (numExtra(p, "trappedRounds", 0) > 0) {
      blockedIds.add(p.userId);
    }
  }

  // Hero scaling by total living players (info at <=8, immune at <=6, kill unlocked at <=4)
  const aliveTotalAtNightStart = players.filter((p) => p.alive).length;
  for (const h of players) {
    if (!h.alive || h.role !== "Hero") continue;
    if (aliveTotalAtNightStart <= 8 && aliveTotalAtNightStart > 6 && !h.isBot) {
      const remHumans = players.filter((x) => x.alive && x.faction === "Human").length;
      await postSystemMessage(tx, room, `🦸 [Info Hero] Saat ini tersisa ${remHumans} pemain Fraksi Human yang hidup.`, "PRIVATE", h.userId);
    } else if (aliveTotalAtNightStart <= 6 && aliveTotalAtNightStart > 4) {
      tempShieldIds.add(h.userId);
      if (!h.isBot) {
        await postSystemMessage(tx, room, `🦸 [Hero] Kekebalan serangan aktif malam ini (tersisa ${aliveTotalAtNightStart} pemain).`, "PRIVATE", h.userId);
      }
    }
  }

  // Post-death Angel shield, Dementor silent self-revive, & Hunter revenge shot
  for (const act of actions) {
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || actor.alive || !target) continue;

    if (actor.role === "Angel" && act.actionType === "SHIELD" && target.alive) {
      target.hasShield = true;
      if (!target.isBot) {
        await postSystemMessage(tx, room, "👼 [Privat] Angel memberimu perisai permanen 1x serang!", "PRIVATE", target.userId);
      }
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `👼 Perisai Angel berhasil diberikan kepada ${target.name}.`, "PRIVATE", actor.userId);
      }
    } else if (actor.role === "Dementor" && act.actionType === "POSSESS" && !target.alive && !target.cleaned && target.userId !== actor.userId) {
      if (Boolean(getExtra(actor).dementorRevived)) continue;
      actor.alive = true;
      saveExtra(actor, { dementorRevived: true, dementorKillUsed: false });
      target.cleaned = true;
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `👻 [Privat] Kamu merasuki jasad ${target.name} dan bangkit kembali (tanpa notifikasi publik). Kamu hanya dapat membunuh 1x malam!`, "PRIVATE", actor.userId);
      }
    } else if (actor.role === "Hunter" && act.actionType === "SHOOT" && target.alive && actor.shieldCharges > 0) {
      actor.shieldCharges -= 1;
      if (!isProtectedByShield(target, false)) {
        markDeath(target, "tembakan balas dendam Hunter");
      }
      await postSystemMessage(tx, room, `🏹 Hunter (${actor.name}) melepaskan tembakan balas dendam ke ${target.name}!`, "ALERT");
    }
  }

  // Counter-attackers hitting alerted Veteran/Baiter/Samurai
  for (const act of actions) {
    if (act.actionType === "ALERT" || act.actionType === "VEST" || act.actionType === "BLOCK" || act.actionType === "CLEANSE" || act.actionType === "IMMUNE") continue;
    if (!alertIds.has(act.targetUserId)) continue;
    const actor = playerMap.get(act.actorUserId);
    const defender = playerMap.get(act.targetUserId);
    if (!actor || !defender || !actor.alive || actor.userId === defender.userId || blockedIds.has(actor.userId)) continue;
    if (defender.role === "Veteran") {
      markDeath(actor, "jebakan Siaga Veteran");
    } else if (defender.role === "Baiter") {
      // Baiter sacrifices self & traps attacker for 2 full rounds (no night skill & no vote) + public reveal
      saveExtra(actor, { trappedRounds: 2 });
      newlyTrappedIds.add(actor.userId);
      markDeath(defender, `jebakan Baiter yang menangkap ${actor.name}`);
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `🪤 Kamu terjebak Baiter (${defender.name})! Skill & voting dikunci selama 2 ronde.`, "PRIVATE", actor.userId);
      }
      await postSystemMessage(tx, room, `🪤 ${actor.name} tertangkap basah menarget Baiter (${defender.name}) dan terkunci 2 ronde!`, "ALERT");
    } else if (defender.role === "Samurai") {
      const parry = numExtra(defender, "parryPoints", 0) + 1;
      if (parry >= 3) {
        saveExtra(defender, { parryPoints: 0 });
        for (const ally of players) {
          if (ally.alive) tempShieldIds.add(ally.userId);
        }
        await postSystemMessage(tx, room, `⚔️🔥 Samurai (${defender.name}) mengumpulkan 3 Point Parry! Seluruh pemain terlindungi dari serangan malam ini!`, "ALERT");
      } else {
        saveExtra(defender, { parryPoints: parry });
        if (!defender.isBot) {
          await postSystemMessage(tx, room, `⚔️ Tangkis berhasil! Point Parry: ${parry}/3.`, "PRIVATE", defender.userId);
        }
      }
    }
  }

  // 3. Kaitou swap (priority 16)
  for (const act of actions) {
    if (act.actionType !== "SWAP") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Kaitou" || !target || !target.alive || blockedIds.has(actor.userId)) continue;
    if (numExtra(actor, "usesLeft", 1) <= 0) continue;
    saveExtra(actor, { usesLeft: 0 });
    if (target.faction === "Killer") {
      markDeath(actor, "mencoba mencuri peran Killer (Kaitou)");
    } else {
      const stolenRole = target.role as MpRole;
      const stolenFaction = target.faction as MpFaction;
      applyInheritedRoleState(target, "Kaitou", "Neutral", players);
      saveExtra(target, { usesLeft: 0 });
      applyInheritedRoleState(actor, stolenRole, stolenFaction, players);
      if (!actor.isBot) {
        const extraNote = actor.execTargetRole ? ` Target Peranmu: ${actor.execTargetRole}.` : "";
        await postSystemMessage(tx, room, `🎩 Berhasil mencuri peran ${stolenRole} dari ${target.name}!${extraNote}`, "PRIVATE", actor.userId);
      }
      if (!target.isBot) {
        await postSystemMessage(tx, room, `🎩 Peranmu telah dicuri Kaitou! Kini kamu menjadi Kaitou.`, "PRIVATE", target.userId);
      }
    }
  }

  // 4. Alchemist cleanse, Guardian/Angel/King/Lawyer shield, Queen vote immune, Survivor/Engineer vest
  for (const act of actions) {
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || blockedIds.has(actor.userId)) continue;

    if (act.actionType === "CLEANSE" && target && target.alive && actor.shieldCharges > 0) {
      actor.shieldCharges -= 1;
      tempShieldIds.add(target.userId);
      if (!target.isBot) {
        await postSystemMessage(tx, room, "⚗️ [Privat] Ramuan Alchemist membersihkan efek negatif & melindungimu malam ini!", "PRIVATE", target.userId);
      }
    } else if (act.actionType === "IMMUNE" && target && target.alive && actor.shieldCharges > 0) {
      actor.shieldCharges -= 1;
      target.voteImmune = true;
      await postSystemMessage(
        tx,
        room,
        `👑🌹 Titah Kebal Ratu aktif! Seorang pemain mendapat perlindungan kebal voting hari ini.`,
        "SYS"
      );
      if (!target.isBot) {
        await postSystemMessage(tx, room, "👸 [Privat] Queen memberimu hak Kebal Voting untuk sesi voting berikutnya!", "PRIVATE", target.userId);
      }
    } else if (act.actionType === "SHIELD" && target && target.alive) {
      if (actor.role === "King" && actor.shieldCharges <= 0) continue;
      if (actor.role === "King") actor.shieldCharges -= 1;
      tempShieldIds.add(target.userId);
      if (!target.isBot && target.userId !== actor.userId) {
        await postSystemMessage(tx, room, `🛡️ [Privat] Kamu dilindungi perisai ${actor.role} malam ini.`, "PRIVATE", target.userId);
      }
    } else if (act.actionType === "VEST" && actor.shieldCharges > 0) {
      actor.shieldCharges -= 1;
      tempShieldIds.add(actor.userId);
    }
  }

  // 5. Bee possess, Cupid link, Agent/Phantom tasks, Arsonist douse, Bomber bomb
  for (const act of actions) {
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || blockedIds.has(actor.userId)) continue;

    if (act.actionType === "POSSESS" && target && target.alive && numExtra(actor, "usesLeft", 1) > 0) {
      saveExtra(actor, { usesLeft: 0, possessedId: target.userId });
      tempShieldIds.add(target.userId);
      await postSystemMessage(tx, room, `🐝 Seekor Bee telah merasuki seorang pemain dan memberinya perisai!`, "SYS");
    } else if (act.actionType === "LINK" && target && target.alive) {
      const lovers = arrExtra(actor, "lovers");
      if (lovers.length < 2 && !lovers.includes(target.userId)) {
        lovers.push(target.userId);
        saveExtra(actor, { lovers });
        if (!actor.isBot) {
          await postSystemMessage(tx, room, `💘 ${target.name} ditandai sebagai pasangan (${lovers.length}/2).`, "PRIVATE", actor.userId);
        }
        // Notify both lovers privately once pair is complete
        if (lovers.length === 2) {
          const l1 = playerMap.get(lovers[0]);
          const l2 = playerMap.get(lovers[1]);
          if (l1 && !l1.isBot && l2) {
            await postSystemMessage(tx, room, `💘 [Privat] Kamu telah dipasangkan Cupid dengan ${l2.name}! Jika salah satu gugur, pasanganmu ikut gugur.`, "PRIVATE", l1.userId);
          }
          if (l2 && !l2.isBot && l1) {
            await postSystemMessage(tx, room, `💘 [Privat] Kamu telah dipasangkan Cupid dengan ${l1.name}! Jika salah satu gugur, pasanganmu ikut gugur.`, "PRIVATE", l2.userId);
          }
        }
      }
    } else if (act.actionType === "TASK") {
      const tasks = numExtra(actor, "tasksDone", 0) + 1;
      saveExtra(actor, { tasksDone: tasks });
      tempShieldIds.add(actor.userId);
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `📋 Tugas selesai (${tasks}/3)! Kamu mendapat perisai malam ini.`, "PRIVATE", actor.userId);
      }
      if (actor.role === "Agent" && tasks >= 3) {
        const threat = randomPick(players.filter((p) => p.alive && p.faction !== "Human"));
        if (threat) {
          await postSystemMessage(tx, room, `🗂️ [Agent] Setelah 3 tugas selesai, terungkap bahwa ${threat.name} berasal dari Fraksi ${threat.faction}!`, "ALERT");
        }
      }
    } else if (act.actionType === "DOUSE" && target && target.alive) {
      const doused = Array.from(new Set([...arrExtra(actor, "dousedIds"), target.userId]));
      saveExtra(actor, { dousedIds: doused });
      const aliveTargets = players.filter((p) => p.alive && p.userId !== actor.userId);
      if (aliveTargets.length > 0 && aliveTargets.every((p) => doused.includes(p.userId))) {
        for (const v of aliveTargets) markDeath(v, "kobaran api Arsonist");
        soloWinner = {
          player: actor,
          summary: `🛢️ Arsonist (${actor.name}) membakar seluruh pemain yang tersisa dan menang sendiri!`,
        };
      } else if (!actor.isBot) {
        await postSystemMessage(tx, room, `🛢️ ${target.name} telah disiram minyak (${doused.length}/${aliveTargets.length}).`, "PRIVATE", actor.userId);
      }
    } else if (act.actionType === "BOMB" && target && target.alive) {
      const prevBomb = getExtra(actor).bombedId;
      if (typeof prevBomb === "string" && prevBomb !== target.userId) {
        const bv = playerMap.get(prevBomb);
        if (bv && bv.alive && !isProtectedByShield(bv, false)) markDeath(bv, "ledakan bom Bomber");
      }
      saveExtra(actor, { bombedId: target.userId });
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `💣 Bom dipasang pada ${target.name}. Malam berikutnya bom akan meledak saat kamu berpindah target!`, "PRIVATE", actor.userId);
      }
    }
  }

  // 6. Dragon Master coin flip (fastest attack, priority 22)
  for (const act of actions) {
    if (act.actionType !== "DRAGON") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Dragon Master" || blockedIds.has(actor.userId)) continue;
    const isHead = Math.random() < 0.5;
    if (!isHead) {
      actor.hasShield = true;
      if (!actor.isBot) {
        await postSystemMessage(tx, room, "🐉🪙 Flip Koin: PERISAI! Kamu mendapat perisai 1x serang.", "PRIVATE", actor.userId);
      }
      continue;
    }
    if (!target || !target.alive) continue;
    const chance = Math.min(100, 50 + actor.dragonStreak * 5);
    if (Math.random() * 100 < chance) {
      actor.dragonStreak = 0;
      if (!isProtectedByShield(target, false)) {
        markDeath(target, "cakaran Dragon Master");
        if (!actor.isBot) await postSystemMessage(tx, room, `🐉🪙 KEPALA NAGA (${chance}%) — berhasil menyingkirkan ${target.name}!`, "PRIVATE", actor.userId);
      } else if (!actor.isBot) {
        await postSystemMessage(tx, room, `🐉🪙 KEPALA NAGA (${chance}%) — tertahan perisai ${target.name}!`, "PRIVATE", actor.userId);
      }
    } else {
      actor.dragonStreak += 1;
      if (!actor.isBot) {
        await postSystemMessage(tx, room, `🐉🪙 KEPALA NAGA (${chance}%) — meleset! Peluang naik ke ${Math.min(100, 50 + actor.dragonStreak * 5)}%.`, "PRIVATE", actor.userId);
      }
    }
  }

  // 7. Inspections (Seer, Detective, Investigator, Jester)
  for (const act of actions) {
    if (act.actionType !== "INSPECT") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || !target || blockedIds.has(actor.userId)) continue;
    if (actor.role === "Seer" || actor.role === "Detective" || actor.role === "Jester") {
      if (actor.seerCharges <= 0) continue;
      actor.seerCharges -= 1;
    }
    if (!actor.isBot) {
      await postSystemMessage(
        tx,
        room,
        `${MP_ROLE_INFO[actor.role as MpRole]?.icon || "🔍"} [Intel ${actor.role}] ${target.name} berasal dari Fraksi ${target.faction}.`,
        "PRIVATE",
        actor.userId
      );
    }
  }

  // 8. Witch potion (50% heal/shield, 50% poison)
  for (const act of actions) {
    if (act.actionType !== "WITCH") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Witch" || actor.shieldCharges <= 0 || !target || !target.alive || blockedIds.has(actor.userId)) continue;
    actor.shieldCharges -= 1;
    if (target.userId === actor.userId || target.faction === "Human") {
      tempShieldIds.add(target.userId);
      if (!actor.isBot) await postSystemMessage(tx, room, `🧪 Ramuan pelindung diberikan pada ${target.name}.`, "PRIVATE", actor.userId);
    } else if (!isProtectedByShield(target, false)) {
      markDeath(target, "racun Witch");
    }
  }

  // 9. Doctor revive & Ghoul eat corpse (priority 40-41)
  for (const act of actions) {
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || !target || target.alive || target.cleaned || blockedIds.has(actor.userId)) continue;

    if (act.actionType === "REVIVE" && actor.role === "Doctor" && actor.doctorCharges > 0) {
      actor.doctorCharges -= 1;
      target.alive = true;
      if (!target.isBot) await postSystemMessage(tx, room, "💉 [Privat] Kamu telah dihidupkan kembali oleh Doctor!", "PRIVATE", target.userId);
      if (!actor.isBot) await postSystemMessage(tx, room, `💉 Berhasil menghidupkan ${target.name} (notifikasi hanya terlihat oleh target).`, "PRIVATE", actor.userId);
    } else if (act.actionType === "EAT" && actor.role === "Ghoul") {
      const eaten = numExtra(actor, "ghoulEaten", 0) + 1;
      saveExtra(actor, { ghoulEaten: eaten });
      target.cleaned = true;
      if (Math.random() < 0.15) actor.hasShield = true;
      await postSystemMessage(tx, room, `🧟 Ghoul memakan mayat! Sisa yang dibutuhkan: ${Math.max(0, 3 - eaten)} mayat.`, "ALERT");
      if (eaten >= 3 && !soloWinner) {
        soloWinner = {
          player: actor,
          summary: `🧟 Ghoul (${actor.name}) telah memakan 3 mayat dan menang sendiri!`,
        };
      }
    }
  }

  // 10. Spy 1x kill (20%), Jack/Gambler guess kill, Sheriff/Hunter shot
  for (const act of actions) {
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || !target || !target.alive || blockedIds.has(actor.userId)) continue;

    if (act.actionType === "SPY_KILL" && actor.role === "Spy" && numExtra(actor, "usesLeft", 1) > 0) {
      saveExtra(actor, { usesLeft: 0 });
      if (Math.random() < 0.2) {
        markDeath(target, "serangan rahasia Spy");
      }
      await postSystemMessage(tx, room, `🕶️ Identitas Spy terungkap: ${actor.name}!`, "ALERT");
    } else if (act.actionType === "GAMBLE") {
      const okChance = actor.role === "Gambler" ? 0.8 : 0.7;
      if (Math.random() < okChance) {
        if (!isProtectedByShield(target, false)) markDeath(target, `tebakan tepat ${actor.role}`);
      } else {
        markDeath(actor, `tebakan meleset (${actor.role})`);
      }
    } else if (act.actionType === "SHOOT") {
      if (target.faction !== "Human") {
        if (!isProtectedByShield(target, false)) markDeath(target, `tembakan ${actor.role}`);
      } else {
        markDeath(actor, `salah menembak sesama Human (${actor.role})`);
      }
    }
  }

  // 11. Neutral kills (Serial Killer, Kaiju, Pedro, Hypnotist, Traitor, Hero, Executioner)
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.faction === "Killer" || !target || !target.alive || blockedIds.has(actor.userId)) continue;

    if (actor.role === "Executioner") {
      if (!isProtectedByShield(target, false)) {
        markDeath(target, "eksekusi Executioner");
        if (actor.execTargetRole && target.role === actor.execTargetRole) {
          // User rule: Executioner ALWAYS takes priority over Phantom if Executioner killed their exact target role!
          soloWinner = {
            player: actor,
            summary: `🪓 Executioner (${actor.name}) berhasil mengeksekusi target peran ${actor.execTargetRole} dan menang sendiri!`,
          };
        } else {
          const surviveChance = Math.max(15, 90 - actor.execMistakes * 15);
          actor.execMistakes += 1;
          if (Math.random() * 100 >= surviveChance) {
            markDeath(actor, "salah mengeksekusi target peran (Executioner)");
          } else if (!actor.isBot) {
            await postSystemMessage(tx, room, `🪓 Salah target peran! Kamu selamat (${surviveChance}%). Peluang berikutnya: ${Math.max(15, 90 - actor.execMistakes * 15)}%.`, "PRIVATE", actor.userId);
          }
        }
      }
    } else if (actor.role === "Traitor") {
      saveExtra(actor, { traitorKilled: true });
      actor.faction = "Killer";
      if (!isProtectedByShield(target, false)) markDeath(target, "pengkhianatan Traitor");
    } else {
      if (!isProtectedByShield(target, false)) {
        markDeath(target, `serangan ${actor.role}`);
      }
    }
  }

  // 12. Killer faction kills (all 18 Killer roles)
  for (const act of actions) {
    if (act.actionType !== "KILL") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.faction !== "Killer" || !target || !target.alive || target.faction === "Killer" || blockedIds.has(actor.userId)) continue;

    // Consume revived Dementor's 1-time kill even if blocked by shield
    if (actor.role === "Dementor" && Boolean(getExtra(actor).dementorRevived)) {
      saveExtra(actor, { dementorKillUsed: true });
    }

    const pierce = actor.role === "Ninja";
    if (isProtectedByShield(target, pierce)) {
      if (!actor.isBot) await postSystemMessage(tx, room, `🛡️ Seranganmu pada ${target.name} tertahan perisai!`, "PRIVATE", actor.userId);
      continue;
    }

    markDeath(target, `serangan malam ${actor.role === "Killer" ? "Killer" : actor.role}`, {
      hiddenRole: actor.role === "Shadow",
      cleaned: actor.role === "Janitor",
    });

    if (actor.role === "Starzi" && !actor.isBot) {
      const peek = randomPick(players.filter((p) => p.alive && p.userId !== actor.userId));
      if (peek) await postSystemMessage(tx, room, `⭐ [Intel Starzi] ${peek.name} berasal dari Fraksi ${peek.faction}.`, "PRIVATE", actor.userId);
    } else if (actor.role === "Corruptor") {
      await postSystemMessage(tx, room, `👾 [GLITCH] Layar sempat terganggu oleh serangan Corruptor!`, "ALERT");
    } else if (actor.role === "Flashbang") {
      await postSystemMessage(tx, room, `💥 [FLASHBANG] Cahaya menyilaukan menyambar saat malam!`, "ALERT");
    } else if (actor.role === "Imitator") {
      await postSystemMessage(tx, room, `🪆 Aura boneka Imitator menyelimuti malam ini.`, "SYS");
    } else if (actor.role === "Bunglon") {
      // 1-night camouflage shield with 1-night cooldown (not permanent shield every kill!)
      const lastCamoRound = numExtra(actor, "lastCamoRound", -99);
      if (room.round - lastCamoRound >= 2) {
        tempShieldIds.add(actor.userId);
        saveExtra(actor, { lastCamoRound: room.round });
      }
    }
  }

  // 13. Amnesiac copy dead player's role (priority 70) — inherits proper charges & target role
  for (const act of actions) {
    if (act.actionType !== "COPY") continue;
    const actor = playerMap.get(act.actorUserId);
    const target = playerMap.get(act.targetUserId);
    if (!actor || !actor.alive || actor.role !== "Amnesiac" || !target || target.alive || target.cleaned || !target.role) continue;
    applyInheritedRoleState(actor, target.role as MpRole, target.faction as MpFaction, players);
    if (!actor.isBot) {
      const extraNote = actor.execTargetRole ? ` Target Peranmu: ${actor.execTargetRole}.` : "";
      await postSystemMessage(tx, room, `❓ Kamu kini mewarisi peran ${target.role} (${target.faction})!${extraNote}`, "PRIVATE", actor.userId);
    }
  }

  // Propagate Cupid lover deaths & reset incomplete Cupid 1st pick if that target died
  const deadSet = new Set(deaths.map((d) => d.victim.userId));
  for (const cupid of players) {
    if (cupid.role !== "Cupid") continue;
    const lovers = arrExtra(cupid, "lovers");
    if (lovers.length === 1 && deadSet.has(lovers[0])) {
      saveExtra(cupid, { lovers: [] });
      if (!cupid.isBot) {
        await postSystemMessage(tx, room, "💘🔄 [Skill Cupid Direset] Pasangan #1 gugur sebelum pasangan #2 dipilih. Kamu dapat memilih ulang!", "PRIVATE", cupid.userId);
      }
      continue;
    }
    if (lovers.length !== 2) continue;
    const [aId, bId] = lovers;
    const aDied = deadSet.has(aId);
    const bDied = deadSet.has(bId);
    if (aDied && !bDied) {
      const b = playerMap.get(bId);
      if (b && b.alive) {
        markDeath(b, "ikatan cinta Cupid (pasangannya gugur)");
        deadSet.add(b.userId);
      }
    } else if (bDied && !aDied) {
      const a = playerMap.get(aId);
      if (a && a.alive) {
        markDeath(a, "ikatan cinta Cupid (pasangannya gugur)");
        deadSet.add(a.userId);
      }
    }
  }

  // Decrement Baiter trappedRounds counter after night passes (skip newly trapped players tonight!)
  for (const p of players) {
    if (newlyTrappedIds.has(p.userId)) continue;
    const tr = numExtra(p, "trappedRounds", 0);
    if (tr > 0) saveExtra(p, { trappedRounds: Math.max(0, tr - 1) });
  }

  // Persist all mutated players
  for (const p of players) {
    await tx
      .update(mpRoomPlayers)
      .set({
        alive: p.alive,
        role: p.role,
        faction: p.faction,
        hasShield: p.hasShield,
        voteImmune: p.voteImmune,
        cleaned: p.cleaned,
        mayorExtraVotes: p.mayorExtraVotes,
        doctorCharges: p.doctorCharges,
        seerCharges: p.seerCharges,
        shieldCharges: p.shieldCharges,
        judgeUsed: p.judgeUsed,
        dragonStreak: p.dragonStreak,
        execTargetRole: p.execTargetRole,
        execMistakes: p.execMistakes,
        extraState: getExtra(p),
      })
      .where(eq(mpRoomPlayers.id, p.id));
  }

  if (deaths.length === 0) {
    await postSystemMessage(tx, room, `☀️ Malam ke-${room.round} berlalu tenang — tidak ada korban jiwa.`, "SYS");
  } else {
    for (const d of deaths) {
      const roleReveal = d.cleaned
        ? "Jasad dibersihkan — Peran disembunyikan"
        : d.hiddenRole
          ? "Peran disembunyikan Shadow"
          : `Peran: ${d.victim.role} • ${d.victim.faction}`;
      await postSystemMessage(tx, room, `💀 ${d.victim.name} gugur akibat ${d.reason}. (${roleReveal})`, "ALERT");
    }
  }

  if (soloWinner) {
    await grantRewardsAndEndTx(tx, room, players, "Neutral", soloWinner.summary, soloWinner.player.userId);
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

  // Bee passive bonus: possessed player's non-skip votes carry +1 bonus weight!
  const beePossessedIds = new Set<string>();
  for (const p of players) {
    if (p.role === "Bee") {
      const pid = getExtra(p).possessedId;
      if (typeof pid === "string") beePossessedIds.add(pid);
    }
  }

  for (const v of votes) {
    const bonus = v.targetUserId !== null && !v.isExtra && beePossessedIds.has(v.voterUserId) ? 1 : 0;
    if (v.targetUserId === null) {
      skipVotes += Math.max(1, v.weight);
    } else {
      const target = playerMap.get(v.targetUserId);
      if (target && target.alive) {
        counts.set(v.targetUserId, (counts.get(v.targetUserId) || 0) + Math.max(1, v.weight) + bonus);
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

  const skipWon = topUserId === null || topVotes === 0 || skipVotes > topVotes;
  const entries: VoteResultEntry[] = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([uid, c]) => {
      const p = playerMap.get(uid);
      return {
        userId: uid,
        name: p?.name || "Pemain",
        avatar: p?.avatar || "🎭",
        votes: c,
        isTop: !skipWon && c === topVotes && topVotes > 0,
      };
    });

  const tallyParts = entries.map((e) => `${e.name}: ${e.votes}`);
  if (skipVotes > 0) tallyParts.push(`Skip Vote: ${skipVotes}`);
  const tallyText = tallyParts.length > 0 ? ` (${tallyParts.join(" • ")})` : "";

  let summaryObj: VoteResultSummary;

  if (skipWon) {
    const msg = `Skip Vote terbanyak (${skipVotes} suara vs tertinggi ${topVotes})${tallyText} — tidak ada pemain tereliminasi.`;
    summaryObj = {
      round: room.round,
      outcome: "SKIPPED",
      victimUserId: null,
      victimName: null,
      victimRole: null,
      victimFaction: null,
      skipVotes,
      topVotes,
      entries,
      message: msg,
      createdAt: new Date().toISOString(),
    };
    await postSystemMessage(tx, room, `⏭️ ${msg}`, "VOTE");
  } else if (tie || skipVotes === topVotes || topUserId === null) {
    const msg = `Hasil voting seri${tallyText} — tidak ada pemain tereliminasi.`;
    summaryObj = {
      round: room.round,
      outcome: "TIE",
      victimUserId: null,
      victimName: null,
      victimRole: null,
      victimFaction: null,
      skipVotes,
      topVotes,
      entries,
      message: msg,
      createdAt: new Date().toISOString(),
    };
    await postSystemMessage(tx, room, `⚖️ ${msg}`, "VOTE");
  } else {
    const victim = playerMap.get(topUserId)!;
    if (victim.voteImmune) {
      const msg = `${victim.name} mendapat suara terbanyak (${topVotes}), tetapi kebal voting (Titah Ratu)!`;
      summaryObj = {
        round: room.round,
        outcome: "IMMUNE",
        victimUserId: victim.userId,
        victimName: victim.name,
        victimRole: null,
        victimFaction: null,
        skipVotes,
        topVotes,
        entries,
        message: msg,
        createdAt: new Date().toISOString(),
      };
      await postSystemMessage(tx, room, `👑 ${msg}`, "ALERT");
    } else {
      victim.alive = false;
      await tx.update(mpRoomPlayers).set({ alive: false }).where(eq(mpRoomPlayers.id, victim.id));

      const msg = `${victim.name} ter-voting keluar dengan ${topVotes} suara${tallyText}. (Peran: ${victim.role} • ${victim.faction})`;
      summaryObj = {
        round: room.round,
        outcome: "ELIMINATED",
        victimUserId: victim.userId,
        victimName: victim.name,
        victimRole: victim.role,
        victimFaction: victim.faction,
        skipVotes,
        topVotes,
        entries,
        message: msg,
        createdAt: new Date().toISOString(),
      };
      await postSystemMessage(tx, room, `⚖️ ${msg}`, "ALERT");

      // Nezha revenge burn: burns the living voter with most votes against Nezha!
      if (victim.role === "Nezha") {
        const voterCounts = new Map<string, number>();
        for (const v of votes) {
          if (v.targetUserId !== victim.userId) continue;
          const voter = playerMap.get(v.voterUserId);
          if (!voter || !voter.alive || voter.userId === victim.userId) continue;
          voterCounts.set(voter.userId, (voterCounts.get(voter.userId) || 0) + Math.max(1, v.weight));
        }
        const topVoterEntry = [...voterCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        if (topVoterEntry) {
          const burned = playerMap.get(topVoterEntry[0]);
          if (burned && burned.alive) {
            burned.alive = false;
            await tx.update(mpRoomPlayers).set({ alive: false }).where(eq(mpRoomPlayers.id, burned.id));
            await postSystemMessage(tx, room, `🔥 Balas dendam Nezha! ${burned.name} ikut terbakar bersama ${victim.name} (Peran: ${burned.role} • ${burned.faction}).`, "ALERT");
          }
        }
      }

      // Cupid lovers death link & incomplete-pick reset on vote elimination
      for (const cupid of players) {
        if (cupid.role !== "Cupid") continue;
        const lovers = arrExtra(cupid, "lovers");
        if (lovers.length === 1 && lovers[0] === victim.userId) {
          cupid.extraState = { ...getExtra(cupid), lovers: [] };
          await tx.update(mpRoomPlayers).set({ extraState: getExtra(cupid) }).where(eq(mpRoomPlayers.id, cupid.id));
          if (!cupid.isBot) {
            await postSystemMessage(tx, room, "💘🔄 [Skill Cupid Direset] Pasangan #1 ter-voting sebelum pasangan #2 dipilih. Kamu dapat memilih ulang!", "PRIVATE", cupid.userId);
          }
          continue;
        }
        if (lovers.length !== 2 || !lovers.includes(victim.userId)) continue;
        const partnerId = lovers[0] === victim.userId ? lovers[1] : lovers[0];
        const partner = playerMap.get(partnerId);
        if (partner && partner.alive) {
          partner.alive = false;
          await tx.update(mpRoomPlayers).set({ alive: false }).where(eq(mpRoomPlayers.id, partner.id));
          await postSystemMessage(tx, room, `💘 ${partner.name} gugur menyusul pasangan Cupid (${victim.name})! (Peran: ${partner.role} • ${partner.faction})`, "ALERT");
        }
      }

      if (victim.role === "Jester") {
        await tx
          .update(mpRooms)
          .set({ lastVoteResult: summaryObj as unknown as Record<string, unknown> })
          .where(eq(mpRooms.id, room.id));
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

      if (victim.role === "Phantom" && numExtra(victim, "tasksDone", 0) >= 3) {
        await tx
          .update(mpRooms)
          .set({ lastVoteResult: summaryObj as unknown as Record<string, unknown> })
          .where(eq(mpRooms.id, room.id));
        await grantRewardsAndEndTx(
          tx,
          room,
          players,
          "Neutral",
          `🌫️ Phantom (${victim.name}) menyelesaikan 3 tugas lalu ter-voting keluar — menang sendiri!`,
          victim.userId
        );
        return;
      }
    }
  }

  await tx
    .update(mpRooms)
    .set({ lastVoteResult: summaryObj as unknown as Record<string, unknown> })
    .where(eq(mpRooms.id, room.id));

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

export async function maybeAdvanceRoomPhase(code: string, forceEarlyCheck = false): Promise<boolean> {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return false;

  // Fast read-only pre-check avoids opening a FOR UPDATE transaction on every idle poll
  if (!forceEarlyCheck) {
    const [probe] = await db
      .select({
        status: mpRooms.status,
        phase: mpRooms.phase,
        phaseEndsAt: mpRooms.phaseEndsAt,
        nightSec: mpRooms.nightSec,
      })
      .from(mpRooms)
      .where(eq(mpRooms.code, cleanCode))
      .limit(1);

    if (!probe || probe.status !== "PLAYING" || !probe.phaseEndsAt) return false;
    const now = Date.now();
    const expired = now >= probe.phaseEndsAt.getTime();
    const mightAutoSkipNight =
      probe.phase === "NIGHT" && now - (probe.phaseEndsAt.getTime() - probe.nightSec * 1000) >= 4000;
    if (!expired && !mightAutoSkipNight) return false;
  }

  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`SELECT id FROM mp_rooms WHERE code = ${cleanCode} FOR UPDATE`);
    if (locked.rows.length === 0) return false;

    const [room] = await tx.select().from(mpRooms).where(eq(mpRooms.code, cleanCode)).limit(1);
    if (!room || room.status !== "PLAYING" || !room.phaseEndsAt) return false;

    const players = await tx
      .select()
      .from(mpRoomPlayers)
      .where(eq(mpRoomPlayers.roomId, room.id))
      .orderBy(asc(mpRoomPlayers.seat));

    const now = Date.now();
    const expired = now >= room.phaseEndsAt.getTime();
    let shouldAdvance = expired;

    // Auto-skip night cleanly after 4s if NO living/post-death real human has a night action
    if (!shouldAdvance && room.phase === "NIGHT") {
      const eligibleHumans = players.filter((p) => !p.isBot && playerCanActAtNight(p, players));
      if (eligibleHumans.length === 0) {
        const elapsedMs = now - (room.phaseEndsAt.getTime() - room.nightSec * 1000);
        if (forceEarlyCheck || elapsedMs >= 4000) {
          shouldAdvance = true;
        }
      }
    }

    if (!shouldAdvance && forceEarlyCheck) {
      if (room.phase === "NIGHT") {
        const eligibleHumans = players.filter((p) => !p.isBot && playerCanActAtNight(p, players));
        if (eligibleHumans.length === 0) {
          shouldAdvance = true;
        } else {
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
        const aliveHumans = players.filter((p) => !p.isBot && p.alive && numExtra(p, "trappedRounds", 0) === 0);
        const votes = await tx
          .select({ voterUserId: mpRoomVotes.voterUserId, isExtra: mpRoomVotes.isExtra, targetUserId: mpRoomVotes.targetUserId })
          .from(mpRoomVotes)
          .where(and(eq(mpRoomVotes.roomId, room.id), eq(mpRoomVotes.round, room.round)));
        const votedMain = new Set(votes.filter((v) => !v.isExtra).map((v) => v.voterUserId));
        const skippedSet = new Set(votes.filter((v) => !v.isExtra && v.targetUserId === null).map((v) => v.voterUserId));
        // Wait if a living real Mayor still has extra votes to spend and didn't Skip/Save!
        const mayorStillHasExtras = aliveHumans.some(
          (p) => p.role === "Mayor" && p.mayorExtraVotes > 0 && !skippedSet.has(p.userId)
        );
        if (!mayorStillHasExtras && aliveHumans.length > 0 && aliveHumans.every((p) => votedMain.has(p.userId))) {
          shouldAdvance = true;
        }
      }
    }

    if (!shouldAdvance) return false;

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
    return true;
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
        isPrivate: room.isPrivate,
        isKicked: Array.isArray(room.kickedUserIds) && room.kickedUserIds.includes(userId),
      },
    };
  }

  // Fetch messages, myAction, and myVotes in parallel for lower snapshot latency
  const [messages, actionRows, myVotes] = await Promise.all([
    db
      .select()
      .from(mpRoomMessages)
      .where(
        and(
          eq(mpRoomMessages.roomId, room.id),
          or(isNull(mpRoomMessages.recipientUserId), eq(mpRoomMessages.recipientUserId, userId))
        )
      )
      .orderBy(desc(mpRoomMessages.id))
      .limit(60),
    db
      .select()
      .from(mpRoomActions)
      .where(
        and(
          eq(mpRoomActions.roomId, room.id),
          eq(mpRoomActions.round, room.round),
          eq(mpRoomActions.actorUserId, userId)
        )
      )
      .limit(1),
    db
      .select()
      .from(mpRoomVotes)
      .where(
        and(
          eq(mpRoomVotes.roomId, room.id),
          eq(mpRoomVotes.round, room.round),
          eq(mpRoomVotes.voterUserId, userId)
        )
      ),
  ]);
  const myAction = actionRows[0];

  const isEnded = room.status === "ENDED";
  const canSeeRole = (p: PlayerRow) => {
    if (isEnded) return true;
    if (p.userId === userId) return true;
    if (!p.alive && !p.cleaned) return true;
    // Spy appears as Killer to Killers!
    if (me.faction === "Killer" && (p.faction === "Killer" || p.role === "Spy")) return true;
    return false;
  };

  const serverNow = Date.now();
  const remainingSec = room.phaseEndsAt
    ? Math.max(0, Math.ceil((room.phaseEndsAt.getTime() - serverNow) / 1000))
    : 0;

  const enabledRoles = sanitizeEnabledRoles(room.enabledRoles);
  const humanCount = players.filter((p) => !p.isBot).length;
  const botCount = players.filter((p) => p.isBot).length;

  return {
    notMember: false as const,
    serverNow,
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
      isPrivate: room.isPrivate,
      humanCount,
      botCount,
      enabledRoles,
      targetKillers: room.targetKillers,
      targetNeutrals: room.targetNeutrals,
      lastVoteResult: (room.lastVoteResult as VoteResultSummary | null) ?? null,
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
      voteImmune: me.voteImmune,
      dragonStreak: me.dragonStreak,
      execTargetRole: me.role === "Executioner" ? me.execTargetRole : null,
      execMistakes: me.execMistakes,
      judgeUsed: me.judgeUsed,
      canActTonight: playerCanActAtNight(me, players),
      extraState: getExtra(me),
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
      role: canSeeRole(p) ? (me.faction === "Killer" && p.role === "Spy" && !isEnded && p.alive ? "Killer" : p.role) : null,
      faction: canSeeRole(p) ? (me.faction === "Killer" && p.role === "Spy" && !isEnded && p.alive ? "Killer" : p.faction) : null,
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
