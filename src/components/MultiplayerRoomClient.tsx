"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MP_ALL_ROLES,
  MP_MIN_REAL_PLAYERS,
  MP_MIN_TOTAL_PLAYERS,
  MpRole,
  computeBalancedComposition,
} from "@/lib/multiplayer/roles";
import { MultiplayerRolePicker } from "@/components/MultiplayerRolePicker";

interface RoomPlayer {
  userId: string;
  name: string;
  avatar: string;
  seat: number;
  alive: boolean;
  isHost: boolean;
  isBot: boolean;
  cleaned: boolean;
  role: string | null;
  faction: string | null;
  won: boolean | null;
}

interface RoomMessage {
  id: number;
  round: number;
  phase: string;
  senderUserId: string | null;
  senderName: string;
  senderAvatar: string;
  kind: string;
  isPrivate: boolean;
  body: string;
  createdAt: string;
}

interface VoteResultEntry {
  userId: string;
  name: string;
  avatar: string;
  votes: number;
  isTop: boolean;
}

interface VoteResultSummary {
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

interface RoomSnapshot {
  notMember: false;
  serverNow: number;
  room: {
    code: string;
    title: string;
    hostUserId: string;
    status: "WAITING" | "PLAYING" | "ENDED";
    phase: "LOBBY" | "NIGHT" | "DAY" | "VOTE" | "ENDED";
    round: number;
    phaseEndsAt: string | null;
    remainingSec: number;
    nightSec: number;
    daySec: number;
    voteSec: number;
    maxPlayers: number;
    isPrivate: boolean;
    humanCount: number;
    botCount: number;
    enabledRoles: MpRole[];
    targetKillers: number | null;
    targetNeutrals: number | null;
    lastVoteResult: VoteResultSummary | null;
    winningFaction: string | null;
    soloWinnerUserId: string | null;
    winnerSummary: string | null;
    judgeDefendants: string[];
    stateVersion: number;
  };
  me: {
    userId: string;
    name: string;
    avatar: string;
    role: string | null;
    roleInfo: {
      icon: string;
      faction: string;
      summary: string;
      nightAction: string | null;
      targetMode: string;
      chargesLabel?: string;
    } | null;
    faction: string | null;
    alive: boolean;
    isHost: boolean;
    mayorExtraVotes: number;
    mayorSavedThisRound: boolean;
    doctorCharges: number;
    seerCharges: number;
    shieldCharges: number;
    hasShield: boolean;
    voteImmune: boolean;
    dragonStreak: number;
    execTargetRole: string | null;
    execMistakes: number;
    judgeUsed: boolean;
    canActTonight: boolean;
    extraState: Record<string, unknown>;
    won: boolean | null;
    myActionTargetUserId: string | null;
    myActionType: string | null;
    myMainVoteTargetUserId: string | null;
    myHasMainVoted: boolean;
    myIsSkipped: boolean;
    myExtraVoteCount: number;
  };
  players: RoomPlayer[];
  messages: RoomMessage[];
}

interface NotMemberSnapshot {
  notMember: true;
  room: {
    code: string;
    title: string;
    status: string;
    playerCount: number;
    humanCount: number;
    botCount: number;
    maxPlayers: number;
    isPrivate: boolean;
    isKicked?: boolean;
  };
}

export function MultiplayerRoomClient({ code }: { code: string }) {
  const router = useRouter();
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [notMember, setNotMember] = useState<NotMemberSnapshot["room"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wasKicked, setWasKicked] = useState(false);
  const [chatText, setChatText] = useState("");
  const [pendingVoteUserId, setPendingVoteUserId] = useState<string | null>(null);
  const [selectedNightTarget, setSelectedNightTarget] = useState<string | null>(null);
  const [swapFirstUserId, setSwapFirstUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localSec, setLocalSec] = useState(0);
  const [phaseExpired, setPhaseExpired] = useState(false);
  const [showHostSettings, setShowHostSettings] = useState(false);

  // Draft host role/capacity/timer settings synced when opening drawer
  const [draftMaxPlayers, setDraftMaxPlayers] = useState(10);
  const [draftNightSec, setDraftNightSec] = useState(25);
  const [draftDaySec, setDraftDaySec] = useState(40);
  const [draftVoteSec, setDraftVoteSec] = useState(20);
  const [draftRoles, setDraftRoles] = useState<MpRole[]>([...MP_ALL_ROLES]);
  const [draftKillers, setDraftKillers] = useState<number | null>(null);
  const [draftNeutrals, setDraftNeutrals] = useState<number | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const clockOffsetRef = useRef<number>(0);
  const phaseEndsAtRef = useRef<number | null>(null);
  const lastAdvancePingRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const wasMemberRef = useRef<boolean>(false);
  const lastSigRef = useRef<string>("");
  const lastMsgIdRef = useRef<number>(0);
  const roomStatusRef = useRef<string>("WAITING");

  const fetchState = useCallback(async (force = false) => {
    if (inFlightRef.current) return;
    if (!force && typeof document !== "undefined" && document.hidden) return;
    inFlightRef.current = true;
    try {
      const res = await fetch(`/api/multiplayer/rooms/${code}`, { cache: "no-store" });
      if (res.status === 404) {
        setError("Room tidak ditemukan atau sudah dibubarkan.");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.notMember) {
        if (wasMemberRef.current) {
          setWasKicked(true);
          wasMemberRef.current = false;
        }
        lastSigRef.current = "";
        setNotMember(data.room);
        setSnap(null);
        phaseEndsAtRef.current = null;
      } else {
        wasMemberRef.current = true;
        setWasKicked(false);
        setNotMember(null);
        roomStatusRef.current = data.room.status;

        if (typeof data.serverNow === "number") {
          clockOffsetRef.current = data.serverNow - Date.now();
        }
        const endsMs = data.room.phaseEndsAt ? Date.parse(data.room.phaseEndsAt) : null;
        phaseEndsAtRef.current = Number.isFinite(endsMs) ? endsMs : null;

        // Avoid redundant React re-renders on unchanged polls
        const msgs = Array.isArray(data.messages) ? data.messages : [];
        const newestMsgId = msgs.length > 0 ? msgs[msgs.length - 1].id : 0;
        const sig = `${data.room.stateVersion}|${data.room.status}|${data.room.phase}|${data.room.round}|${data.room.phaseEndsAt || ""}|${newestMsgId}|${msgs.length}|${data.me?.myActionTargetUserId || ""}|${data.me?.myHasMainVoted ? 1 : 0}|${data.me?.myExtraVoteCount || 0}|${data.me?.mayorExtraVotes || 0}|${data.players?.length || 0}`;
        if (sig !== lastSigRef.current || force) {
          lastSigRef.current = sig;
          setSnap(data);
        }

        if (endsMs && data.room.status === "PLAYING") {
          const remMs = endsMs - (Date.now() + clockOffsetRef.current);
          const secVal = Math.max(0, Math.ceil(remMs / 1000));
          const expVal = remMs <= 0;
          setLocalSec((prev) => (prev === secVal ? prev : secVal));
          setPhaseExpired((prev) => (prev === expVal ? prev : expVal));
        } else {
          setLocalSec((prev) => (prev === 0 ? prev : 0));
          setPhaseExpired((prev) => (prev === false ? prev : false));
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      inFlightRef.current = false;
    }
  }, [code]);

  useEffect(() => {
    fetchState(true);
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    // Adaptive polling: faster during active PLAYING, calmer in WAITING, stop on ENDED
    const scheduleNextPoll = () => {
      if (cancelled) return;
      const st = roomStatusRef.current;
      const delay = st === "ENDED" ? 15000 : st === "PLAYING" ? 1400 : 3000;
      pollTimer = setTimeout(async () => {
        if (cancelled) return;
        await fetchState(false);
        scheduleNextPoll();
      }, delay);
    };
    scheduleNextPoll();

    // High-frequency real-time countdown synced to server phaseEndsAt
    const tick = setInterval(() => {
      const endsMs = phaseEndsAtRef.current;
      if (!endsMs) return;
      const remMs = endsMs - (Date.now() + clockOffsetRef.current);
      const nextSec = Math.max(0, Math.ceil(remMs / 1000));
      setLocalSec((prev) => (prev === nextSec ? prev : nextSec));
      if (remMs <= 0) {
        setPhaseExpired((prev) => (prev === true ? prev : true));
        const now = Date.now();
        if (now - lastAdvancePingRef.current >= 550) {
          lastAdvancePingRef.current = now;
          fetchState(true);
        }
      } else {
        setPhaseExpired((prev) => (prev === false ? prev : false));
      }
    }, 250);

    const onVis = () => {
      if (!document.hidden) fetchState(true);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchState]);

  useEffect(() => {
    const el = feedRef.current;
    const msgs = snap?.messages;
    if (!el || !msgs || msgs.length === 0) return;
    const newestId = msgs[msgs.length - 1].id;
    if (newestId === lastMsgIdRef.current) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    const isFirstLoad = lastMsgIdRef.current === 0;
    lastMsgIdRef.current = newestId;
    if (isFirstLoad || nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [snap?.messages]);

  useEffect(() => {
    setPendingVoteUserId(null);
    setSelectedNightTarget(null);
    setSwapFirstUserId(null);
  }, [snap?.room.phase, snap?.room.round]);

  function openSettingsDrawer() {
    if (!snap) return;
    setDraftMaxPlayers(snap.room.maxPlayers);
    setDraftNightSec(snap.room.nightSec);
    setDraftDaySec(snap.room.daySec);
    setDraftVoteSec(snap.room.voteSec);
    setDraftRoles([...(snap.room.enabledRoles || MP_ALL_ROLES)]);
    setDraftKillers(snap.room.targetKillers);
    setDraftNeutrals(snap.room.targetNeutrals);
    setShowHostSettings(true);
  }

  async function postJson(url: string, body?: Record<string, unknown>) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Terjadi kesalahan.");
        return false;
      }
      await fetchState(true);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin() {
    await postJson(`/api/multiplayer/rooms/${code}/join`);
  }

  async function handleLeave() {
    await postJson(`/api/multiplayer/rooms/${code}/leave`);
    router.push("/multiplayer");
  }

  async function handleStart() {
    await postJson(`/api/multiplayer/rooms/${code}/start`);
  }

  async function handleBotAction(action: "ADD" | "REMOVE") {
    await postJson(`/api/multiplayer/rooms/${code}/bots`, { action, count: 1 });
  }

  async function handleKick(targetUserId: string, targetName: string) {
    if (!window.confirm(`Keluarkan ${targetName} dari room?`)) return;
    await postJson(`/api/multiplayer/rooms/${code}/kick`, { targetUserId });
  }

  async function handleTogglePrivacy() {
    if (!snap) return;
    await postJson(`/api/multiplayer/rooms/${code}/settings`, {
      isPrivate: !snap.room.isPrivate,
    });
  }

  async function handleSaveSettings() {
    const ok = await postJson(`/api/multiplayer/rooms/${code}/settings`, {
      maxPlayers: draftMaxPlayers,
      nightSec: draftNightSec,
      daySec: draftDaySec,
      voteSec: draftVoteSec,
      enabledRoles: draftRoles,
      targetKillers: draftKillers,
      targetNeutrals: draftNeutrals,
    });
    if (ok) setShowHostSettings(false);
  }

  async function handleSendChat(e: FormEvent) {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    setChatText("");
    const ok = await postJson(`/api/multiplayer/rooms/${code}/chat`, { body: clean });
    if (!ok) setChatText(clean);
  }

  async function handleNightAction(targetUserId: string) {
    await postJson(`/api/multiplayer/rooms/${code}/action`, { kind: "NIGHT", targetUserId });
  }

  async function handleJudgePick(targetUserId: string) {
    await postJson(`/api/multiplayer/rooms/${code}/action`, { kind: "JUDGE", targetUserId });
  }

  async function handleHanamiRewind() {
    await postJson(`/api/multiplayer/rooms/${code}/action`, { kind: "HANAMI" });
  }

  async function handleDictatorPick(targetUserId: string, targetName: string) {
    if (!window.confirm(`Gunakan hak mutlak Diktator untuk mengeliminasi ${targetName}? (1x pakai)`)) return;
    await postJson(`/api/multiplayer/rooms/${code}/action`, { kind: "DICTATOR", targetUserId });
  }

  async function handleSwapperPick(targetUserId: string) {
    if (!swapFirstUserId) {
      setSwapFirstUserId(targetUserId);
      return;
    }
    if (swapFirstUserId === targetUserId) {
      setSwapFirstUserId(null);
      return;
    }
    const ok = await postJson(`/api/multiplayer/rooms/${code}/action`, {
      kind: "SWAP_VOTE",
      targetUserId: swapFirstUserId,
      secondTargetUserId: targetUserId,
    });
    if (ok) setSwapFirstUserId(null);
  }

  async function handleVote(mode: "VOTE" | "SKIP" | "MAYOR_EXTRA" | "MAYOR_SAVE", targetUserId?: string) {
    const ok = await postJson(`/api/multiplayer/rooms/${code}/vote`, {
      mode,
      targetUserId: targetUserId ?? null,
    });
    if (ok) setPendingVoteUserId(null);
  }

  function copyCode() {
    navigator.clipboard?.writeText(code.toUpperCase()).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (notMember) {
    return (
      <div className="wk-panel" style={{ maxWidth: 480, margin: "2rem auto", textAlign: "center", padding: "2rem" }}>
        <span className="wk-badge wk-badge-gold">{notMember.code}</span>
        <span className="wk-badge" style={{ marginLeft: "0.4rem", color: notMember.isPrivate ? "#fda4af" : "#86efac" }}>
          {notMember.isPrivate ? "🔒 PRIVAT" : "🌍 PUBLIK"}
        </span>
        <h2 style={{ color: "var(--gold-bright)", marginTop: "0.6rem" }}>{notMember.title}</h2>
        {(wasKicked || notMember.isKicked) && (
          <div className="wk-alert wk-alert-error" style={{ margin: "0.75rem 0" }}>
            👢 Kamu telah dikeluarkan dari room ini oleh host dan tidak dapat masuk kembali.
          </div>
        )}
        <p style={{ color: "var(--muted)", fontSize: "0.88rem", margin: "0.5rem 0 1.25rem" }}>
          👥 {notMember.playerCount}/{notMember.maxPlayers} Pemain ({notMember.humanCount} Asli{notMember.botCount > 0 ? ` + ${notMember.botCount} Bot` : ""}) • Status: {notMember.status}
        </p>
        {error && <div className="wk-alert wk-alert-error" style={{ marginBottom: "0.8rem" }}>{error}</div>}
        <div style={{ display: "flex", gap: "0.65rem", justifyContent: "center" }}>
          {!(wasKicked || notMember.isKicked) && (
            <button
              type="button"
              className="wk-btn wk-btn-gold"
              disabled={busy || notMember.status !== "WAITING" || notMember.playerCount >= notMember.maxPlayers}
              onClick={handleJoin}
            >
              {notMember.status !== "WAITING"
                ? "Permainan Sedang Berjalan"
                : notMember.playerCount >= notMember.maxPlayers
                  ? "Room Penuh"
                  : "▶ Gabung Room"}
            </button>
          )}
          <Link href="/multiplayer" className="wk-btn wk-btn-outline">Kembali</Link>
        </div>
      </div>
    );
  }

  if (!snap) {
    return (
      <div className="wk-panel" style={{ maxWidth: 480, margin: "2rem auto", textAlign: "center", padding: "2rem" }}>
        {error ? (
          <>
            <p style={{ color: "#fda4af", marginBottom: "1rem" }}>{error}</p>
            <Link href="/multiplayer" className="wk-btn wk-btn-outline">← Kembali ke Lobby</Link>
          </>
        ) : (
          <p style={{ color: "var(--muted)" }}>Memuat room {code.toUpperCase()}...</p>
        )}
      </div>
    );
  }

  const { room, me, players, messages } = snap;
  const liveComp = computeBalancedComposition(
    players.length,
    room.enabledRoles,
    room.targetKillers,
    room.targetNeutrals
  );

  const phaseLabel =
    room.phase === "NIGHT"
      ? `🌙 MALAM KE-${room.round}`
      : room.phase === "DAY"
        ? `☀️ DISKUSI SIANG KE-${room.round}`
        : room.phase === "VOTE"
          ? `⚖️ VOTING KE-${room.round}`
          : room.phase === "ENDED"
            ? "🏆 PERMAINAN BERAKHIR"
            : "⏳ MENUNGGU PEMAIN";

  const trappedRounds =
    typeof me.extraState?.trappedRounds === "number" ? me.extraState.trappedRounds : 0;
  const isTrapped = trappedRounds > 0;
  const tasksDone = typeof me.extraState?.tasksDone === "number" ? me.extraState.tasksDone : 0;
  const ghoulEaten = typeof me.extraState?.ghoulEaten === "number" ? me.extraState.ghoulEaten : 0;
  const parryPoints = typeof me.extraState?.parryPoints === "number" ? me.extraState.parryPoints : 0;
  const usesLeft = typeof me.extraState?.usesLeft === "number" ? me.extraState.usesLeft : 1;
  const hanamiUses = typeof me.extraState?.hanamiUses === "number" ? me.extraState.hanamiUses : 3;
  const swapperUses = typeof me.extraState?.swapperUses === "number" ? me.extraState.swapperUses : 2;
  const dictatorUsed = Boolean(me.extraState?.dictatorUsed);
  const isPostDeathActor =
    !me.alive && (me.role === "Angel" || me.role === "Dementor" || me.role === "Hunter");

  const hasJudgeTrial = room.judgeDefendants.length >= 2;
  const canDictatorAct =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    !phaseExpired &&
    me.alive &&
    !isTrapped &&
    me.role === "Dictator" &&
    !dictatorUsed;
  const canSwapperAct =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    !phaseExpired &&
    me.alive &&
    !isTrapped &&
    me.role === "Swapper" &&
    swapperUses > 0;
  const canChat = room.status !== "PLAYING" || (!phaseExpired && me.alive && room.phase !== "NIGHT");
  const canVoteNow =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    !phaseExpired &&
    me.alive &&
    !isTrapped &&
    !me.myHasMainVoted;
  const canSkip = canVoteNow && !hasJudgeTrial;
  const canMayorSave = canVoteNow && me.role === "Mayor" && !hasJudgeTrial && me.myExtraVoteCount === 0;
  const canMayorExtra =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    !phaseExpired &&
    me.alive &&
    !isTrapped &&
    me.role === "Mayor" &&
    !me.myIsSkipped &&
    me.mayorExtraVotes > 0;
  const canJudgeAct =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    !phaseExpired &&
    me.alive &&
    !isTrapped &&
    me.role === "Judge" &&
    !me.judgeUsed &&
    room.judgeDefendants.length < 2;

  const hasNightSkill =
    room.status === "PLAYING" &&
    room.phase === "NIGHT" &&
    !phaseExpired &&
    (me.alive || isPostDeathActor) &&
    Boolean(me.canActTonight);

  const canStartNow = room.humanCount >= MP_MIN_REAL_PLAYERS && players.length >= MP_MIN_TOTAL_PLAYERS;
  const startLabel =
    room.humanCount < MP_MIN_REAL_PLAYERS
      ? `⏳ Butuh ${MP_MIN_REAL_PLAYERS - room.humanCount} Pemain Asli`
      : players.length < MP_MIN_TOTAL_PLAYERS
        ? `⏳ Tambah ${MP_MIN_TOTAL_PLAYERS - players.length} Bot/Pemain`
        : "▶ Mulai Permainan";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {/* Header status bar */}
      <div className="wk-panel" style={{ padding: "1rem 1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="wk-badge wk-badge-gold">{phaseLabel}</span>
            <button
              type="button"
              onClick={copyCode}
              className="wk-badge"
              style={{ cursor: "pointer", fontFamily: "ui-monospace, monospace", border: "1px solid rgba(0,229,255,0.45)", color: "var(--cyan)" }}
              title="Salin kode room"
            >
              {copied ? "✅ DISALIN" : `KODE: ${room.code}`}
            </button>
            <span className="wk-badge">
              👥 {players.filter((p) => p.alive).length}/{players.length} ({room.humanCount} Asli{room.botCount > 0 ? ` + ${room.botCount} Bot` : ""})
            </span>
            <span className="wk-badge" style={{ color: room.isPrivate ? "#fda4af" : "#86efac" }}>
              {room.isPrivate ? "🔒 PRIVAT" : "🌍 PUBLIK"}
            </span>
          </div>
          <h2 style={{ color: "var(--gold-bright)", fontSize: "1.2rem", marginTop: "0.35rem" }}>{room.title}</h2>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {room.status === "PLAYING" && (
            <div style={{ textAlign: "center", padding: "0.35rem 0.9rem", borderRadius: 10, background: "rgba(11,13,19,0.7)", border: phaseExpired ? "1px solid rgba(251,113,133,0.7)" : "1px solid rgba(255,217,114,0.45)" }}>
              <div style={{ fontSize: "0.68rem", color: "var(--muted)" }}>
                {phaseExpired ? "BERLANJUT..." : "SISA WAKTU"}
              </div>
              <strong style={{ fontSize: "1.3rem", color: phaseExpired || localSec <= 5 ? "#fb7185" : "var(--gold-bright)" }}>
                {phaseExpired ? "0s ⏭" : `${localSec}s`}
              </strong>
            </div>
          )}
          <button type="button" className="wk-btn wk-btn-outline wk-btn-sm" onClick={handleLeave} disabled={busy}>
            🚪 Keluar
          </button>
        </div>
      </div>

      {error && <div className="wk-alert wk-alert-error">{error}</div>}

      {/* Prominent Voting Results Summary Banner (visible through Night, Day Discussion, & End) */}
      {room.lastVoteResult && room.status !== "WAITING" && (
        <div
          className="wk-panel"
          style={{
            padding: "0.95rem 1.2rem",
            borderColor:
              room.lastVoteResult.outcome === "ELIMINATED"
                ? "rgba(230,57,70,0.55)"
                : room.lastVoteResult.outcome === "IMMUNE"
                  ? "rgba(255,217,114,0.65)"
                  : "rgba(0,229,255,0.4)",
            background: "rgba(15, 20, 32, 0.92)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.45rem", marginBottom: "0.55rem" }}>
            <strong style={{ color: "var(--gold-bright)", fontSize: "0.95rem" }}>
              📊 Hasil Voting Ronde ke-{room.lastVoteResult.round}
              {room.phase === "DAY" ? " (Ringkasan untuk Diskusi Siang)" : ""}
            </strong>
            <span
              className="wk-badge"
              style={{
                fontSize: "0.7rem",
                color:
                  room.lastVoteResult.outcome === "ELIMINATED"
                    ? "#fda4af"
                    : room.lastVoteResult.outcome === "IMMUNE"
                      ? "var(--gold-bright)"
                      : "var(--cyan)",
              }}
            >
              {room.lastVoteResult.outcome === "ELIMINATED"
                ? `💀 ${room.lastVoteResult.victimName} Tereliminasi`
                : room.lastVoteResult.outcome === "IMMUNE"
                  ? `👑 ${room.lastVoteResult.victimName} Kebal Ratu`
                  : room.lastVoteResult.outcome === "TIE"
                    ? "⚖️ Seri — Tidak Ada Eliminasi"
                    : "⏭️ Skip Vote Terbanyak"}
            </span>
          </div>

          <div style={{ fontSize: "0.8rem", color: "#cbd5e1", marginBottom: "0.55rem" }}>
            {room.lastVoteResult.message}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
            {room.lastVoteResult.entries.map((entry) => (
              <div
                key={entry.userId}
                style={{
                  padding: "0.3rem 0.65rem",
                  borderRadius: 8,
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  background: entry.isTop && room.lastVoteResult?.outcome === "ELIMINATED"
                    ? "rgba(230,57,70,0.22)"
                    : "rgba(30,41,59,0.7)",
                  border: entry.isTop ? "1px solid rgba(255,217,114,0.65)" : "1px solid rgba(255,255,255,0.08)",
                  color: "#f8fafc",
                }}
              >
                {entry.avatar} {entry.name}: <span style={{ color: "var(--gold-bright)" }}>{entry.votes}</span>
                {entry.isTop && entry.votes > 0 && (
                  <span style={{ marginLeft: "0.35rem", fontSize: "0.62rem", color: "#fbbf24" }}>TERBANYAK</span>
                )}
              </div>
            ))}
            <div
              style={{
                padding: "0.3rem 0.65rem",
                borderRadius: 8,
                fontSize: "0.76rem",
                fontWeight: 700,
                background: room.lastVoteResult.outcome === "SKIPPED" ? "rgba(0,229,255,0.18)" : "rgba(30,41,59,0.7)",
                border: room.lastVoteResult.outcome === "SKIPPED" ? "1px solid rgba(0,229,255,0.6)" : "1px solid rgba(255,255,255,0.08)",
                color: "var(--cyan)",
              }}
            >
              ⏭️ Skip Vote: {room.lastVoteResult.skipVotes}
              {room.lastVoteResult.outcome === "SKIPPED" && (
                <span style={{ marginLeft: "0.35rem", fontSize: "0.62rem", color: "#67e8f9" }}>TERBANYAK</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Waiting lobby controls: Bots + Role Balance Settings + Start */}
      {room.status === "WAITING" && (
        <div className="wk-panel" style={{ padding: "1.15rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.9rem", borderColor: "rgba(224,179,65,0.45)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
            <div>
              <strong style={{ color: "var(--gold-bright)" }}>
                Bagikan kode <code>{room.code}</code> — minimal {MP_MIN_REAL_PLAYERS} pemain asli &amp; total {MP_MIN_TOTAL_PLAYERS}+ pemain!
              </strong>
              <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: "0.25rem", display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                <span>Saat ini: {room.humanCount} Asli + {room.botCount} Bot / {room.maxPlayers} Slot</span>
                <span className="wk-badge" style={{ color: "#86efac", fontSize: "0.68rem" }}>Human: {liveComp.humans}</span>
                <span className="wk-badge" style={{ color: "#fda4af", fontSize: "0.68rem" }}>Killer: {liveComp.killers}</span>
                <span className="wk-badge" style={{ color: "#d8b4fe", fontSize: "0.68rem" }}>Netral: {liveComp.neutrals}</span>
                <span className="wk-badge" style={{ fontSize: "0.68rem" }}>Peran: {room.enabledRoles.length}/{MP_ALL_ROLES.length}</span>
              </div>
            </div>

            {me.isHost ? (
              <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  disabled={busy || room.botCount <= 0}
                  onClick={() => handleBotAction("REMOVE")}
                  title="Kurangi 1 Bot"
                >
                  − Bot
                </button>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  disabled={busy || players.length >= room.maxPlayers}
                  onClick={() => handleBotAction("ADD")}
                  title="Tambahkan 1 Bot"
                >
                  + Bot
                </button>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  disabled={busy}
                  onClick={handleTogglePrivacy}
                  title={room.isPrivate ? "Ubah menjadi room Publik agar tampil di daftar room terbuka" : "Ubah menjadi room Privat (hanya bisa masuk lewat kode)"}
                >
                  {room.isPrivate ? "🔒 Privat → Publik" : "🌍 Publik → Privat"}
                </button>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  disabled={busy}
                  onClick={() => (showHostSettings ? setShowHostSettings(false) : openSettingsDrawer())}
                >
                  {showHostSettings ? "✖ Tutup Peran" : "⚙️ Atur Peran"}
                </button>
                <button
                  type="button"
                  className="wk-btn wk-btn-gold"
                  disabled={busy || !canStartNow}
                  onClick={handleStart}
                >
                  {startLabel}
                </button>
              </div>
            ) : (
              <span className="wk-badge">Menunggu host memulai...</span>
            )}
          </div>

          {/* Expandable Host Role & Capacity Settings */}
          {me.isHost && showHostSettings && (
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: "0.9rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  Kapasitas:
                  <select
                    className="wk-input"
                    value={draftMaxPlayers}
                    onChange={(e) => setDraftMaxPlayers(Number(e.target.value))}
                    style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.78rem" }}
                  >
                    {[3, 4, 6, 8, 10, 12, 16]
                      .filter((n) => n >= room.humanCount)
                      .map((n) => (
                        <option key={n} value={n}>{n} Pemain</option>
                      ))}
                  </select>
                </label>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  🌙 Malam:
                  <select
                    className="wk-input"
                    value={draftNightSec}
                    onChange={(e) => setDraftNightSec(Number(e.target.value))}
                    style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.78rem" }}
                  >
                    <option value={15}>15s</option>
                    <option value={25}>25s</option>
                    <option value={35}>35s</option>
                  </select>
                </label>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  ☀️ Siang:
                  <select
                    className="wk-input"
                    value={draftDaySec}
                    onChange={(e) => setDraftDaySec(Number(e.target.value))}
                    style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.78rem" }}
                  >
                    <option value={25}>25s</option>
                    <option value={40}>40s</option>
                    <option value={60}>60s</option>
                  </select>
                </label>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  ⚖️ Vote:
                  <select
                    className="wk-input"
                    value={draftVoteSec}
                    onChange={(e) => setDraftVoteSec(Number(e.target.value))}
                    style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.78rem" }}
                  >
                    <option value={15}>15s</option>
                    <option value={20}>20s</option>
                    <option value={30}>30s</option>
                  </select>
                </label>
              </div>

              <MultiplayerRolePicker
                totalPlayers={Math.max(draftMaxPlayers, players.length)}
                enabledRoles={draftRoles}
                onChangeEnabledRoles={setDraftRoles}
                targetKillers={draftKillers}
                onChangeTargetKillers={setDraftKillers}
                targetNeutrals={draftNeutrals}
                onChangeTargetNeutrals={setDraftNeutrals}
              />

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  onClick={() => setShowHostSettings(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="wk-btn wk-btn-gold wk-btn-sm"
                  disabled={busy}
                  onClick={handleSaveSettings}
                >
                  💾 Simpan Pengaturan
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* End game summary */}
      {room.status === "ENDED" && (
        <div className="wk-panel" style={{ padding: "1.35rem", textAlign: "center", borderColor: me.won ? "rgba(34,197,94,0.65)" : "rgba(230,57,70,0.55)" }}>
          <h2 style={{ color: me.won ? "#86efac" : "#fda4af", fontSize: "1.5rem" }}>
            {me.won ? "🏆 KAMU MENANG!" : "💀 KAMU KALAH"}
          </h2>
          <p style={{ color: "#e2e8f0", marginTop: "0.4rem", fontSize: "0.92rem" }}>{room.winnerSummary}</p>
          <p style={{ color: "var(--muted)", fontSize: "0.8rem", marginTop: "0.35rem" }}>
            Hadiah EXP &amp; Gold pemain asli otomatis dihitung dan disimpan ke Neon DB oleh server.
          </p>
          <div style={{ marginTop: "1rem" }}>
            <Link href="/multiplayer" className="wk-btn wk-btn-gold wk-btn-sm">
              ← Kembali ke Lobby Multiplayer
            </Link>
          </div>
        </div>
      )}

      {/* Main 3-column game arena */}
      <div className="wk-mp-grid">
        {/* Left: Private role card */}
        <aside className="wk-panel" style={{ padding: "1.1rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 700 }}>PERAN RAHASIA KAMU</div>
          {me.role && me.roleInfo ? (
            <>
              <div style={{ fontSize: "1.35rem", fontWeight: 900, color: "var(--gold-bright)" }}>
                {me.roleInfo.icon} {me.role}
              </div>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <span className="wk-badge" style={{ color: me.faction === "Killer" ? "#fda4af" : me.faction === "Human" ? "#86efac" : "#d8b4fe" }}>
                  Fraksi: {me.faction}
                </span>
                <span className="wk-badge" style={{ color: me.alive ? "#86efac" : "#fda4af" }}>
                  {me.alive ? "Hidup" : "Gugur"}
                </span>
                {me.hasShield && (
                  <span className="wk-badge" style={{ color: "var(--cyan)" }}>🛡️ Perisai</span>
                )}
                {me.voteImmune && (
                  <span className="wk-badge" style={{ color: "var(--gold-bright)" }}>👑 Kebal Voting</span>
                )}
                {isTrapped && (
                  <span className="wk-badge" style={{ color: "#fda4af" }}>🪤 Terjebak ({trappedRounds}r)</span>
                )}
              </div>
              <p style={{ fontSize: "0.82rem", color: "var(--muted)", lineHeight: 1.5 }}>{me.roleInfo.summary}</p>

              {me.role === "Mayor" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🎖️ Vote Tambahan Tersisa: <strong style={{ color: "var(--gold-bright)" }}>{me.mayorExtraVotes}x</strong>
                </div>
              )}
              {me.role === "Doctor" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  💉 Sisa Revive: <strong style={{ color: "var(--cyan)" }}>{me.doctorCharges}/2</strong>
                </div>
              )}
              {(me.role === "Seer" || me.role === "Detective" || me.role === "Jester") && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  {me.roleInfo.icon} Sisa {me.role === "Seer" ? "Ramalan" : "Amati"}:{" "}
                  <strong style={{ color: "var(--cyan)" }}>
                    {me.seerCharges}/{me.role === "Jester" ? 2 : 3}
                  </strong>
                </div>
              )}
              {(me.role === "Veteran" ||
                me.role === "Survivor" ||
                me.role === "Baiter" ||
                me.role === "Queen" ||
                me.role === "Alchemist" ||
                me.role === "Engineer" ||
                me.role === "Witch" ||
                me.role === "King" ||
                me.role === "Hunter") && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  {me.roleInfo.icon} Sisa Pemakaian:{" "}
                  <strong style={{ color: "var(--cyan)" }}>
                    {me.shieldCharges}/{me.role === "Hunter" ? 1 : me.role === "Engineer" || me.role === "Witch" || me.role === "King" ? 2 : 3}x
                  </strong>
                </div>
              )}
              {me.role === "Samurai" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  ⚔️ Point Parry: <strong style={{ color: "var(--gold-bright)" }}>{parryPoints}/3</strong>
                </div>
              )}
              {(me.role === "Agent" || me.role === "Phantom") && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  📋 Tugas Selesai: <strong style={{ color: "var(--gold-bright)" }}>{tasksDone}/3</strong>
                </div>
              )}
              {me.role === "Ghoul" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🧟 Mayat Dimakan: <strong style={{ color: "var(--gold-bright)" }}>{ghoulEaten}/3</strong>
                </div>
              )}
              {(me.role === "Spy" || me.role === "Kaitou" || me.role === "Bee") && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  {me.roleInfo.icon} Sisa Skill: <strong style={{ color: "var(--cyan)" }}>{usesLeft}x</strong>
                </div>
              )}
              {me.role === "Dementor" && !me.alive && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  👻 Rasuki Jasad untuk bangkit kembali (1x pakai, tanpa notifikasi publik).
                </div>
              )}
              {me.role === "Angel" && !me.alive && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  👼 Pilih pemain hidup di malam hari untuk diberi perisai permanen.
                </div>
              )}
              {me.role === "Hunter" && !me.alive && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🏹 Balas dendam! Pilih 1 pemain hidup di malam hari untuk ditembak ({me.shieldCharges}/1).
                </div>
              )}
              {me.role === "Hanami" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  <div className="wk-feature-card" style={{ padding: "0.6rem", fontSize: "0.8rem" }}>
                    🌸 Mundurkan Waktu (+20s): <strong style={{ color: "var(--gold-bright)" }}>{hanamiUses}/3</strong>
                  </div>
                  {room.status === "PLAYING" && me.alive && hanamiUses > 0 && !phaseExpired && (
                    <button
                      type="button"
                      className="wk-btn wk-btn-gold wk-btn-sm"
                      disabled={busy}
                      onClick={handleHanamiRewind}
                    >
                      🌸 Mundurkan Waktu +20s
                    </button>
                  )}
                </div>
              )}
              {me.role === "Dictator" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🏛️ Hak Diktator: <strong>{dictatorUsed ? "Sudah dipakai" : "1x Siap (saat Voting)"}</strong>
                </div>
              )}
              {me.role === "Swapper" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🔄 Tukar Vote: <strong style={{ color: "var(--cyan)" }}>{swapperUses}/2</strong>
                  {swapFirstUserId && <div style={{ fontSize: "0.7rem", color: "var(--gold-bright)", marginTop: "0.2rem" }}>Pilih pemain ke-2 untuk ditukar suaranya!</div>}
                </div>
              )}
              {me.role === "Dragon Master" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🐉 Peluang Serang Naga:{" "}
                  <strong style={{ color: "var(--gold-bright)" }}>
                    {Math.min(100, 50 + me.dragonStreak * 5)}%
                  </strong>
                </div>
              )}
              {me.role === "Executioner" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🪓 Target Peran: <strong style={{ color: "var(--gold-bright)" }}>{me.execTargetRole || "-"}</strong>
                  <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: "0.2rem" }}>
                    Peluang selamat jika salah: {Math.max(15, 90 - me.execMistakes * 15)}%
                  </div>
                </div>
              )}
              {me.role === "Judge" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  ⚖️ Sidang 2 Terdakwa: <strong>{me.judgeUsed ? "Sudah dipakai" : "1x Siap"}</strong>
                </div>
              )}

              {/* Self-target night button (Veteran, Survivor, Baiter, Samurai, Engineer, Agent, Phantom) */}
              {hasNightSkill && !me.myActionTargetUserId && me.roleInfo.targetMode === "SELF" && (
                <button
                  type="button"
                  className="wk-btn wk-btn-gold wk-btn-sm"
                  disabled={busy}
                  onClick={() => handleNightAction(me.userId)}
                >
                  {me.roleInfo.icon} Aktifkan Skill ({me.role})
                </button>
              )}

              {hasNightSkill && (
                <div style={{ fontSize: "0.78rem", color: me.myActionTargetUserId ? "#86efac" : "var(--gold-bright)" }}>
                  {me.myActionTargetUserId
                    ? "✅ Aksi malam sudah terkunci!"
                    : me.roleInfo.targetMode === "SELF"
                      ? "🌙 Klik tombol di atas untuk mengaktifkan skill malam."
                      : `🌙 Pilih target di daftar pemain untuk ${
                          me.roleInfo.nightAction === "REVIVE"
                            ? "dihidupkan"
                            : me.roleInfo.nightAction === "INSPECT"
                              ? "diramal"
                              : me.roleInfo.nightAction === "SHOOT"
                                ? "ditembak"
                                : me.roleInfo.nightAction === "SHIELD"
                                  ? "dilindungi"
                                  : me.roleInfo.nightAction === "BLOCK"
                                    ? "diblokir"
                                    : me.roleInfo.nightAction === "DRAGON"
                                      ? "target flip koin Naga"
                                      : "dibunuh"
                        }.`}
                </div>
              )}
            </>
          ) : (
            <p style={{ color: "var(--muted)", fontSize: "0.84rem" }}>
              Peran akan diacak dan diseimbangkan secara rahasia oleh server dari {room.enabledRoles.length} peran aktif saat host memulai permainan.
            </p>
          )}
        </aside>

        {/* Center: Live chat & system logs */}
        <section className="wk-panel" style={{ padding: "1.1rem", display: "flex", flexDirection: "column", height: 500 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem" }}>
            <strong style={{ color: "var(--gold-bright)" }}>💬 Chat &amp; Log Kejadian</strong>
            <span className="wk-badge" style={{ fontSize: "0.72rem" }}>
              {canChat ? "TERBUKA" : "TERTUTUP"}
            </span>
          </div>
          <div
            ref={feedRef}
            style={{
              flex: 1,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.45rem",
              paddingRight: "0.25rem",
            }}
          >
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: "0.5rem 0.7rem",
                  borderRadius: 10,
                  fontSize: "0.83rem",
                  lineHeight: 1.45,
                  background:
                    m.kind === "PRIVATE"
                      ? "rgba(0, 229, 255, 0.12)"
                      : m.kind === "ALERT"
                        ? "rgba(230, 57, 70, 0.16)"
                        : m.kind === "VOTE"
                          ? "rgba(224, 179, 65, 0.14)"
                          : m.kind === "SYS"
                            ? "rgba(148, 163, 184, 0.12)"
                            : "rgba(25, 31, 46, 0.9)",
                  border:
                    m.kind === "PRIVATE"
                      ? "1px solid rgba(0, 229, 255, 0.35)"
                      : m.kind === "ALERT"
                        ? "1px solid rgba(230, 57, 70, 0.35)"
                        : "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.4rem", marginBottom: "0.15rem" }}>
                  <strong style={{ fontSize: "0.77rem", color: m.kind === "PRIVATE" ? "var(--cyan)" : m.senderUserId ? "var(--gold-bright)" : "#cbd5e1" }}>
                    {m.senderAvatar} {m.senderName} {m.isPrivate ? "(Privat)" : ""}
                  </strong>
                </div>
                <div style={{ color: "#f1f5f9", wordBreak: "break-word" }}>{m.body}</div>
              </div>
            ))}
          </div>
          <form onSubmit={handleSendChat} style={{ display: "flex", gap: "0.5rem", marginTop: "0.65rem" }}>
            <input
              className="wk-input"
              maxLength={260}
              disabled={!canChat || busy}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={canChat ? "Ketik pesan diskusi..." : me.alive ? "Chat ditutup saat Malam" : "Pemain gugur tidak bisa chat"}
              style={{ flex: 1 }}
            />
            <button type="submit" className="wk-btn wk-btn-gold wk-btn-sm" disabled={!canChat || busy || !chatText.trim()}>
              Kirim
            </button>
          </form>
        </section>

        {/* Right: Roster + Inline Vote / Night Targets + Skip / Mayor Save */}
        <aside className="wk-panel" style={{ padding: "1.1rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ color: "var(--gold-bright)" }}>👥 Daftar Pemain</strong>
            {hasJudgeTrial && <span className="wk-badge" style={{ color: "#fda4af" }}>⚖️ SIDANG JUDGE</span>}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", maxHeight: 380, overflowY: "auto" }}>
            {players.map((p) => {
              const isMe = p.userId === me.userId;
              const isDefendant = room.judgeDefendants.includes(p.userId);
              const eligibleJudgeTarget = canJudgeAct && p.alive && !isMe && !isDefendant;
              const eligibleVoteTarget = canVoteNow && p.alive && (!hasJudgeTrial || isDefendant);

              const targetMode =
                !me.alive && me.role === "Dementor"
                  ? "DEAD_UN_CLEANED"
                  : !me.alive && (me.role === "Angel" || me.role === "Hunter")
                    ? "ALIVE_OTHER"
                    : me.roleInfo?.targetMode || "NONE";
              const eligibleNightTarget =
                hasNightSkill &&
                !me.myActionTargetUserId &&
                (targetMode === "DEAD_UN_CLEANED"
                  ? !p.alive && !p.cleaned && !isMe
                  : targetMode === "ALIVE_NON_KILLER"
                    ? p.alive && !isMe && p.faction !== "Killer"
                    : targetMode === "ALIVE_ANY"
                      ? p.alive
                      : targetMode === "ALIVE_OTHER"
                        ? p.alive && !isMe
                        : false);

              return (
                <div
                  key={p.userId}
                  onClick={() => {
                    if (eligibleNightTarget) setSelectedNightTarget(p.userId);
                    else if (eligibleVoteTarget) setPendingVoteUserId(p.userId);
                  }}
                  style={{
                    padding: "0.55rem 0.7rem",
                    borderRadius: 10,
                    background:
                      selectedNightTarget === p.userId || pendingVoteUserId === p.userId
                        ? "rgba(224,179,65,0.18)"
                        : "rgba(11,13,19,0.6)",
                    border: isDefendant
                      ? "1px solid rgba(230,57,70,0.65)"
                      : selectedNightTarget === p.userId || pendingVoteUserId === p.userId
                        ? "1px solid rgba(255,217,114,0.65)"
                        : "1px solid rgba(255,255,255,0.08)",
                    opacity: p.alive ? 1 : 0.62,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.5rem",
                    cursor: eligibleNightTarget || eligibleVoteTarget ? "pointer" : "default",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.avatar} {p.name}
                    </div>
                    <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap", marginTop: "0.2rem" }}>
                      {isMe && <span className="wk-badge" style={{ fontSize: "0.62rem" }}>KAMU</span>}
                      {p.isHost && <span className="wk-badge wk-badge-gold" style={{ fontSize: "0.62rem" }}>HOST</span>}
                      {p.isBot && <span className="wk-badge" style={{ fontSize: "0.62rem", color: "var(--cyan)" }}>BOT</span>}
                      {!p.alive && <span className="wk-badge" style={{ fontSize: "0.62rem", color: "#fda4af" }}>{p.cleaned ? "DIBERSIHKAN" : "GUGUR"}</span>}
                      {isDefendant && <span className="wk-badge" style={{ fontSize: "0.62rem", color: "#fda4af" }}>TERDAKWA</span>}
                      {p.role && (
                        <span className="wk-badge" style={{ fontSize: "0.62rem", color: p.faction === "Killer" ? "#fda4af" : p.faction === "Human" ? "#86efac" : "#d8b4fe" }}>
                          {p.role}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right action slot */}
                  <div style={{ display: "flex", gap: "0.3rem", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    {room.status === "WAITING" && me.isHost && !isMe && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-outline wk-btn-sm"
                        style={{ padding: "0.24rem 0.48rem", fontSize: "0.68rem", color: "#fda4af", borderColor: "rgba(230,57,70,0.45)" }}
                        disabled={busy}
                        title={`Tendang ${p.name} dari room`}
                        onClick={() => handleKick(p.userId, p.name)}
                      >
                        👢 Tendang
                      </button>
                    )}

                    {eligibleNightTarget && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-gold wk-btn-sm"
                        style={{ padding: "0.28rem 0.55rem", fontSize: "0.72rem" }}
                        disabled={busy}
                        onClick={() => handleNightAction(p.userId)}
                      >
                        {me.role === "Doctor"
                          ? "💉"
                          : me.role === "Seer"
                            ? "🧿"
                            : me.role === "Guardian"
                              ? "🛡️"
                              : me.role === "Police"
                                ? "🚓"
                                : me.role === "Dragon Master"
                                  ? "🐉"
                                  : "🎯"}{" "}
                        Pilih
                      </button>
                    )}

                    {eligibleJudgeTarget && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-outline wk-btn-sm"
                        style={{ padding: "0.28rem 0.5rem", fontSize: "0.7rem" }}
                        disabled={busy}
                        onClick={() => handleJudgePick(p.userId)}
                      >
                        ⚖️
                      </button>
                    )}

                    {canDictatorAct && p.alive && !isMe && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-gold wk-btn-sm"
                        style={{ padding: "0.28rem 0.5rem", fontSize: "0.7rem" }}
                        disabled={busy}
                        title="Hak Diktator: eliminasi langsung target (1x)"
                        onClick={() => handleDictatorPick(p.userId, p.name)}
                      >
                        🏛️
                      </button>
                    )}

                    {canSwapperAct && p.alive && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-outline wk-btn-sm"
                        style={{
                          padding: "0.28rem 0.5rem",
                          fontSize: "0.7rem",
                          borderColor: swapFirstUserId === p.userId ? "rgba(0,229,255,0.8)" : undefined,
                          color: swapFirstUserId === p.userId ? "var(--cyan)" : undefined,
                        }}
                        disabled={busy}
                        title="Swapper: tukar suara antara 2 pemain"
                        onClick={() => handleSwapperPick(p.userId)}
                      >
                        🔄
                      </button>
                    )}

                    {me.myMainVoteTargetUserId === p.userId && (
                      <span className="wk-badge wk-badge-emerald" style={{ fontSize: "0.68rem" }}>✅ Divote</span>
                    )}

                    {eligibleVoteTarget && pendingVoteUserId === p.userId && (
                      <>
                        <button
                          type="button"
                          className="wk-btn wk-btn-gold wk-btn-sm"
                          style={{ padding: "0.28rem 0.52rem", fontSize: "0.7rem" }}
                          disabled={busy}
                          onClick={() => handleVote("VOTE", p.userId)}
                        >
                          ✅ Vote
                        </button>
                        <button
                          type="button"
                          className="wk-btn wk-btn-outline wk-btn-sm"
                          style={{ padding: "0.28rem 0.45rem", fontSize: "0.7rem" }}
                          onClick={() => setPendingVoteUserId(null)}
                        >
                          ✖
                        </button>
                      </>
                    )}

                    {eligibleVoteTarget && pendingVoteUserId !== p.userId && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-outline wk-btn-sm"
                        style={{ padding: "0.28rem 0.52rem", fontSize: "0.7rem" }}
                        onClick={() => setPendingVoteUserId(p.userId)}
                      >
                        🗳️ Vote
                      </button>
                    )}

                    {canMayorExtra && p.alive && (!hasJudgeTrial || isDefendant) && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-gold wk-btn-sm"
                        style={{ padding: "0.28rem 0.45rem", fontSize: "0.68rem" }}
                        disabled={busy}
                        title="Beri +1 Vote Tambahan Mayor"
                        onClick={() => handleVote("MAYOR_EXTRA", p.userId)}
                      >
                        +1
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Skip Vote (left) + Mayor Simpan Vote (right) */}
          {room.status === "PLAYING" && room.phase === "VOTE" && (
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.25rem" }}>
              <button
                type="button"
                className="wk-btn wk-btn-outline wk-btn-sm"
                style={{ flex: 1 }}
                disabled={!canSkip || busy}
                onClick={() => handleVote("SKIP")}
              >
                {me.myIsSkipped
                  ? me.mayorSavedThisRound
                    ? "⏭️ Skip (Disimpan)"
                    : "⏭️ Skip Terkirim"
                  : hasJudgeTrial
                    ? "⚖️ Skip Dikunci"
                    : "⏭️ Skip Vote"}
              </button>
              {me.role === "Mayor" && (
                <button
                  type="button"
                  className="wk-btn wk-btn-gold wk-btn-sm"
                  style={{ flex: 1 }}
                  disabled={!canMayorSave || busy}
                  onClick={() => handleVote("MAYOR_SAVE")}
                >
                  {me.mayorSavedThisRound
                    ? `📥 Disimpan (${me.mayorExtraVotes}x)`
                    : "📥 Simpan Vote (+1)"}
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
