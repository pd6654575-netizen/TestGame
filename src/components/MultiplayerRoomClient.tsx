"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface RoomPlayer {
  userId: string;
  name: string;
  avatar: string;
  seat: number;
  alive: boolean;
  isHost: boolean;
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
    roleInfo: { icon: string; faction: string; summary: string; nightAction: string | null } | null;
    faction: string | null;
    alive: boolean;
    isHost: boolean;
    mayorExtraVotes: number;
    mayorSavedThisRound: boolean;
    doctorCharges: number;
    seerCharges: number;
    judgeUsed: boolean;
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
  room: { code: string; title: string; status: string; playerCount: number; maxPlayers: number };
}

export function MultiplayerRoomClient({ code }: { code: string }) {
  const router = useRouter();
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [notMember, setNotMember] = useState<NotMemberSnapshot["room"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chatText, setChatText] = useState("");
  const [pendingVoteUserId, setPendingVoteUserId] = useState<string | null>(null);
  const [selectedNightTarget, setSelectedNightTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localSec, setLocalSec] = useState(0);
  const feedRef = useRef<HTMLDivElement>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(`/api/multiplayer/rooms/${code}`, { cache: "no-store" });
      if (res.status === 404) {
        setError("Room tidak ditemukan atau sudah dibubarkan.");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.notMember) {
        setNotMember(data.room);
        setSnap(null);
      } else {
        setNotMember(null);
        setSnap(data);
        setLocalSec(data.room.remainingSec);
      }
    } catch {
      // ignore transient network errors
    }
  }, [code]);

  useEffect(() => {
    fetchState();
    const poll = setInterval(fetchState, 1600);
    const tick = setInterval(() => setLocalSec((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [fetchState]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [snap?.messages.length]);

  useEffect(() => {
    setPendingVoteUserId(null);
    setSelectedNightTarget(null);
  }, [snap?.room.phase, snap?.room.round]);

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
      await fetchState();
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
        <h2 style={{ color: "var(--gold-bright)", marginTop: "0.6rem" }}>{notMember.title}</h2>
        <p style={{ color: "var(--muted)", fontSize: "0.88rem", margin: "0.5rem 0 1.25rem" }}>
          👥 {notMember.playerCount}/{notMember.maxPlayers} Pemain • Status: {notMember.status}
        </p>
        {error && <div className="wk-alert wk-alert-error" style={{ marginBottom: "0.8rem" }}>{error}</div>}
        <div style={{ display: "flex", gap: "0.65rem", justifyContent: "center" }}>
          <button type="button" className="wk-btn wk-btn-gold" disabled={busy || notMember.status !== "WAITING"} onClick={handleJoin}>
            {notMember.status === "WAITING" ? "▶ Gabung Room" : "Permainan Sedang Berjalan"}
          </button>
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

  const hasJudgeTrial = room.judgeDefendants.length >= 2;
  const canChat = room.status !== "PLAYING" || (me.alive && room.phase !== "NIGHT");
  const canVoteNow = room.status === "PLAYING" && room.phase === "VOTE" && me.alive && !me.myHasMainVoted;
  const canSkip = canVoteNow && !hasJudgeTrial;
  const canMayorSave =
    canVoteNow && me.role === "Mayor" && !hasJudgeTrial && me.myExtraVoteCount === 0;
  const canMayorExtra =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    me.alive &&
    me.role === "Mayor" &&
    !me.myIsSkipped &&
    me.mayorExtraVotes > 0;
  const canJudgeAct =
    room.status === "PLAYING" &&
    room.phase === "VOTE" &&
    me.alive &&
    me.role === "Judge" &&
    !me.judgeUsed &&
    room.judgeDefendants.length < 2;
  const hasNightSkill =
    room.status === "PLAYING" &&
    room.phase === "NIGHT" &&
    me.alive &&
    Boolean(me.roleInfo?.nightAction) &&
    (me.role !== "Doctor" || me.doctorCharges > 0) &&
    (me.role !== "Seer" || me.seerCharges > 0);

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
            <span className="wk-badge">👥 {players.filter((p) => p.alive).length}/{players.length} Hidup</span>
          </div>
          <h2 style={{ color: "var(--gold-bright)", fontSize: "1.2rem", marginTop: "0.35rem" }}>{room.title}</h2>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {room.status === "PLAYING" && (
            <div style={{ textAlign: "center", padding: "0.35rem 0.9rem", borderRadius: 10, background: "rgba(11,13,19,0.7)", border: "1px solid rgba(255,217,114,0.45)" }}>
              <div style={{ fontSize: "0.68rem", color: "var(--muted)" }}>SISA WAKTU</div>
              <strong style={{ fontSize: "1.3rem", color: localSec <= 5 ? "#fb7185" : "var(--gold-bright)" }}>
                {localSec}s
              </strong>
            </div>
          )}
          <button type="button" className="wk-btn wk-btn-outline wk-btn-sm" onClick={handleLeave} disabled={busy}>
            🚪 Keluar
          </button>
        </div>
      </div>

      {error && <div className="wk-alert wk-alert-error">{error}</div>}

      {/* Waiting lobby controls */}
      {room.status === "WAITING" && (
        <div className="wk-panel" style={{ padding: "1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", borderColor: "rgba(224,179,65,0.45)" }}>
          <div>
            <strong style={{ color: "var(--gold-bright)" }}>Bagikan kode room <code>{room.code}</code> ke temanmu!</strong>
            <div style={{ fontSize: "0.84rem", color: "var(--muted)", marginTop: "0.2rem" }}>
              Minimal 4 pemain asli untuk memulai (saat ini {players.length}/{room.maxPlayers}).
            </div>
          </div>
          {me.isHost ? (
            <button
              type="button"
              className="wk-btn wk-btn-gold"
              disabled={busy || players.length < 4}
              onClick={handleStart}
            >
              {players.length < 4 ? `⏳ Butuh ${4 - players.length} Pemain Lagi` : "▶ Mulai Permainan"}
            </button>
          ) : (
            <span className="wk-badge">Menunggu host memulai...</span>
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
            Hadiah EXP &amp; Gold otomatis dihitung dan disimpan ke Neon DB oleh server.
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
              {me.role === "Seer" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  🧿 Sisa Ramalan: <strong style={{ color: "var(--cyan)" }}>{me.seerCharges}/3</strong>
                </div>
              )}
              {me.role === "Judge" && (
                <div className="wk-feature-card" style={{ padding: "0.65rem", fontSize: "0.8rem" }}>
                  ⚖️ Sidang 2 Terdakwa: <strong>{me.judgeUsed ? "Sudah dipakai" : "1x Siap"}</strong>
                </div>
              )}
              {hasNightSkill && (
                <div style={{ fontSize: "0.78rem", color: me.myActionTargetUserId ? "#86efac" : "var(--gold-bright)" }}>
                  {me.myActionTargetUserId
                    ? "✅ Aksi malam sudah terkunci!"
                    : `🌙 Pilih target di daftar pemain untuk ${me.roleInfo.nightAction === "REVIVE" ? "dihidupkan" : me.roleInfo.nightAction === "INSPECT" ? "diramal" : me.roleInfo.nightAction === "SHOOT" ? "ditembak" : "dibunuh"}.`}
                </div>
              )}
            </>
          ) : (
            <p style={{ color: "var(--muted)", fontSize: "0.84rem" }}>
              Peran akan dibagikan secara acak dan rahasia oleh server saat host memulai permainan.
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
              const eligibleNightTarget =
                hasNightSkill &&
                !me.myActionTargetUserId &&
                (me.role === "Doctor"
                  ? !p.alive
                  : me.role === "Killer"
                    ? p.alive && !isMe && p.faction !== "Killer"
                    : p.alive && !isMe);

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
                    background: selectedNightTarget === p.userId || pendingVoteUserId === p.userId ? "rgba(224,179,65,0.18)" : "rgba(11,13,19,0.6)",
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
                      {!p.alive && <span className="wk-badge" style={{ fontSize: "0.62rem", color: "#fda4af" }}>GUGUR</span>}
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
                    {eligibleNightTarget && (
                      <button
                        type="button"
                        className="wk-btn wk-btn-gold wk-btn-sm"
                        style={{ padding: "0.28rem 0.55rem", fontSize: "0.72rem" }}
                        disabled={busy}
                        onClick={() => handleNightAction(p.userId)}
                      >
                        {me.role === "Doctor" ? "💉" : me.role === "Seer" ? "🧿" : "🎯"} Pilih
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
