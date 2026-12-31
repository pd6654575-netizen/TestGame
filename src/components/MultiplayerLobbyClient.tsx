"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MP_ALL_ROLES, MpRole } from "@/lib/multiplayer/roles";
import { MultiplayerRolePicker } from "@/components/MultiplayerRolePicker";

interface OpenRoom {
  id: number;
  code: string;
  title: string;
  status: string;
  phase: string;
  maxPlayers: number;
  nightSec: number;
  daySec: number;
  voteSec: number;
  playerCount: number;
  humanCount: number;
  botCount: number;
}

interface MyRoom {
  code: string;
  title: string;
  status: string;
  phase: string;
  round: number;
}

export function MultiplayerLobbyClient() {
  const router = useRouter();
  const [rooms, setRooms] = useState<OpenRoom[]>([]);
  const [myRooms, setMyRooms] = useState<MyRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [joinCode, setJoinCode] = useState("");
  const [title, setTitle] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [botCount, setBotCount] = useState(2);
  const [isPrivate, setIsPrivate] = useState(false);
  const [nightSec, setNightSec] = useState(25);
  const [daySec, setDaySec] = useState(40);
  const [voteSec, setVoteSec] = useState(20);
  const [enabledRoles, setEnabledRoles] = useState<MpRole[]>([...MP_ALL_ROLES]);
  const [targetKillers, setTargetKillers] = useState<number | null>(null);
  const [targetNeutrals, setTargetNeutrals] = useState<number | null>(null);
  const [showRoleSetup, setShowRoleSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);

  const loadRooms = useCallback(async (force = false) => {
    if (inFlightRef.current) return;
    if (!force && typeof document !== "undefined" && document.hidden) return;
    inFlightRef.current = true;
    try {
      const res = await fetch("/api/multiplayer/rooms", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setRooms(data.rooms || []);
      setMyRooms(data.myRooms || []);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms(true);
    const id = setInterval(() => loadRooms(false), 5000);
    const onVis = () => {
      if (!document.hidden) loadRooms(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [loadRooms]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/multiplayer/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || undefined,
          maxPlayers,
          botCount: Math.min(botCount, Math.max(0, maxPlayers - 1)),
          isPrivate,
          nightSec,
          daySec,
          voteSec,
          enabledRoles,
          targetKillers,
          targetNeutrals,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat room.");
        return;
      }
      router.push(`/multiplayer/${data.code}`);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinCode(codeToJoin: string) {
    const clean = codeToJoin.trim().toUpperCase();
    if (!clean) {
      setError("Masukkan kode room terlebih dahulu.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/multiplayer/rooms/${clean}/join`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal bergabung ke room.");
        return;
      }
      router.push(`/multiplayer/${data.code}`);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setBusy(false);
    }
  }

  const maxInitialBots = Math.max(0, maxPlayers - 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <section className="wk-panel" style={{ padding: "1.4rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <span className="wk-badge wk-badge-emerald">🌐 MULTIPLAYER ONLINE • SERVER-AUTHORITATIVE</span>
            <h1 style={{ color: "var(--gold-bright)", fontSize: "1.6rem", marginTop: "0.45rem" }}>
              Lobby Multiplayer Asli
            </h1>
            <p style={{ color: "var(--muted)", fontSize: "0.88rem", marginTop: "0.25rem" }}>
              Minimal <strong>2 pemain asli</strong> (bisa tambah/kurang <strong>Bot</strong> kapan saja di lobby) • <strong>{MP_ALL_ROLES.length} peran</strong> Human, Killer &amp; Netral bisa diatur &amp; diseimbangkan otomatis!
            </p>
          </div>
          <Link href="/play" className="wk-btn wk-btn-outline wk-btn-sm">
            🤖 Mode Solo (vs AI 66 Peran)
          </Link>
        </div>
        {error && (
          <div className="wk-alert wk-alert-error" style={{ marginTop: "0.9rem" }}>
            {error}
          </div>
        )}
      </section>

      {myRooms.length > 0 && (
        <section className="wk-panel" style={{ borderColor: "rgba(34, 197, 94, 0.45)", padding: "1.1rem 1.35rem" }}>
          <h3 style={{ color: "#86efac", fontSize: "0.95rem", marginBottom: "0.6rem" }}>
            🔄 Room Aktif Kamu
          </h3>
          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
            {myRooms.map((r) => (
              <Link
                key={r.code}
                href={`/multiplayer/${r.code}`}
                className="wk-btn wk-btn-gold wk-btn-sm"
              >
                ▶ {r.title} ({r.code}) • {r.status === "PLAYING" ? `Ronde ${r.round} (${r.phase})` : "Menunggu"}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: "1.1rem" }}>
        {/* Buat Room Baru */}
        <form onSubmit={handleCreate} className="wk-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <h2 style={{ color: "var(--gold-bright)", fontSize: "1.15rem" }}>➕ Buat Room Baru</h2>

          <div className="wk-field" style={{ marginBottom: 0 }}>
            <label className="wk-label" htmlFor="mp-title">Nama Room (Opsional)</label>
            <input
              id="mp-title"
              className="wk-input"
              maxLength={40}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Mabar Malam Minggu"
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.65rem" }}>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-max">Kapasitas Maks.</label>
              <select
                id="mp-max"
                className="wk-input"
                value={maxPlayers}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setMaxPlayers(next);
                  if (botCount > next - 1) setBotCount(Math.max(0, next - 1));
                }}
              >
                {[3, 4, 6, 8, 10, 12, 16].map((n) => (
                  <option key={n} value={n}>{n} Pemain</option>
                ))}
              </select>
            </div>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-bots">Jumlah Bot Awal</label>
              <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  onClick={() => setBotCount((b) => Math.max(0, b - 1))}
                  disabled={botCount <= 0}
                >
                  −
                </button>
                <div
                  id="mp-bots"
                  className="wk-input"
                  style={{ flex: 1, textAlign: "center", fontWeight: 800, color: "var(--cyan)" }}
                >
                  🤖 {botCount}
                </div>
                <button
                  type="button"
                  className="wk-btn wk-btn-outline wk-btn-sm"
                  onClick={() => setBotCount((b) => Math.min(maxInitialBots, b + 1))}
                  disabled={botCount >= maxInitialBots}
                >
                  +
                </button>
              </div>
            </div>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-night">Fase Malam</label>
              <select
                id="mp-night"
                className="wk-input"
                value={nightSec}
                onChange={(e) => setNightSec(Number(e.target.value))}
              >
                <option value={15}>15 Detik</option>
                <option value={25}>25 Detik</option>
                <option value={35}>35 Detik</option>
              </select>
            </div>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-day">Diskusi Siang</label>
              <select
                id="mp-day"
                className="wk-input"
                value={daySec}
                onChange={(e) => setDaySec(Number(e.target.value))}
              >
                <option value={25}>25 Detik</option>
                <option value={40}>40 Detik</option>
                <option value={60}>60 Detik</option>
              </select>
            </div>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-vote">Durasi Voting</label>
              <select
                id="mp-vote"
                className="wk-input"
                value={voteSec}
                onChange={(e) => setVoteSec(Number(e.target.value))}
              >
                <option value={15}>15 Detik</option>
                <option value={20}>20 Detik</option>
                <option value={30}>30 Detik</option>
              </select>
            </div>
            <div className="wk-field" style={{ marginBottom: 0 }}>
              <label className="wk-label" htmlFor="mp-privacy">Visibilitas Room</label>
              <select
                id="mp-privacy"
                className="wk-input"
                value={isPrivate ? "PRIVATE" : "PUBLIC"}
                onChange={(e) => setIsPrivate(e.target.value === "PRIVATE")}
              >
                <option value="PUBLIC">🌍 Publik (Tampil di Daftar)</option>
                <option value="PRIVATE">🔒 Privat (Hanya via Kode)</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            className="wk-btn wk-btn-outline wk-btn-sm"
            onClick={() => setShowRoleSetup((s) => !s)}
          >
            {showRoleSetup ? "▲ Sembunyikan Pengaturan Peran" : `⚙️ Atur Peran & Keseimbangan (${enabledRoles.length}/${MP_ALL_ROLES.length} aktif)`}
          </button>

          {showRoleSetup && (
            <MultiplayerRolePicker
              compact
              totalPlayers={maxPlayers}
              enabledRoles={enabledRoles}
              onChangeEnabledRoles={setEnabledRoles}
              targetKillers={targetKillers}
              onChangeTargetKillers={setTargetKillers}
              targetNeutrals={targetNeutrals}
              onChangeTargetNeutrals={setTargetNeutrals}
            />
          )}

          <button type="submit" className="wk-btn wk-btn-gold" disabled={busy} style={{ marginTop: "0.25rem" }}>
            {busy ? "Membuat..." : "🚀 Buat Room & Masuk"}
          </button>
        </form>

        {/* Gabung dengan Kode */}
        <div className="wk-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <h2 style={{ color: "var(--cyan)", fontSize: "1.15rem" }}>🔑 Gabung via Kode Room</h2>
          <p style={{ fontSize: "0.84rem", color: "var(--muted)", lineHeight: 1.5 }}>
            Masukkan kode 6 karakter yang dibagikan temanmu untuk langsung masuk ke room yang sama.
          </p>
          <div style={{ display: "flex", gap: "0.55rem" }}>
            <input
              className="wk-input"
              maxLength={8}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="CONTOH: AB12CD"
              style={{ flex: 1, letterSpacing: "0.1em", fontFamily: "ui-monospace, monospace" }}
            />
            <button
              type="button"
              className="wk-btn wk-btn-outline"
              disabled={busy}
              onClick={() => handleJoinCode(joinCode)}
            >
              Masuk
            </button>
          </div>

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: "0.8rem" }}>
            <div style={{ fontSize: "0.82rem", color: "var(--gold-bright)", fontWeight: 700, marginBottom: "0.35rem" }}>
              📜 Peran Multiplayer ({MP_ALL_ROLES.length} Peran Terpilih)
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.6 }}>
              <div><strong style={{ color: "#86efac" }}>Human (9):</strong> Warga, Mayor, Sheriff, Seer, Doctor, Veteran, Judge, Guardian, Police</div>
              <div><strong style={{ color: "#fda4af" }}>Killer (6):</strong> Killer, Shadow, Dementor, Starzi, Ninja, Janitor</div>
              <div><strong style={{ color: "#d8b4fe" }}>Netral (5):</strong> Dragon Master, Jester, Survivor, Executioner, Cupid</div>
            </div>
          </div>
        </div>
      </div>

      {/* Daftar Room Terbuka */}
      <section className="wk-panel" style={{ padding: "1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.8rem" }}>
          <h2 style={{ color: "var(--gold-bright)", fontSize: "1.1rem" }}>🌍 Room Terbuka ({rooms.length})</h2>
          <button type="button" className="wk-btn wk-btn-outline wk-btn-sm" onClick={() => loadRooms(true)}>
            🔄 Muat Ulang
          </button>
        </div>
        {loading ? (
          <p style={{ color: "var(--muted)", fontSize: "0.86rem" }}>Memuat daftar room...</p>
        ) : rooms.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
            Belum ada room terbuka saat ini. Buat room baru dan ajak temanmu bergabung!
          </p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "0.75rem" }}>
            {rooms.map((r) => (
              <div
                key={r.code}
                className="wk-feature-card"
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.6rem" }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
                    <strong style={{ color: "var(--gold-bright)" }}>{r.title}</strong>
                    <span className="wk-badge" style={{ fontFamily: "ui-monospace, monospace" }}>{r.code}</span>
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: "0.3rem" }}>
                    👥 {r.playerCount}/{r.maxPlayers} ({r.humanCount} Asli{r.botCount > 0 ? ` + ${r.botCount} Bot` : ""}) • 🌙 {r.nightSec}s • ☀️ {r.daySec}s • ⚖️ {r.voteSec}s
                  </div>
                </div>
                <button
                  type="button"
                  className="wk-btn wk-btn-gold wk-btn-sm"
                  disabled={busy || r.playerCount >= r.maxPlayers}
                  onClick={() => handleJoinCode(r.code)}
                >
                  {r.playerCount >= r.maxPlayers ? "Penuh" : "▶ Gabung Room"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
