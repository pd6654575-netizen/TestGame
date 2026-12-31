"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [nightSec, setNightSec] = useState(25);
  const [daySec, setDaySec] = useState(40);
  const [voteSec, setVoteSec] = useState(20);
  const [busy, setBusy] = useState(false);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/multiplayer/rooms", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setRooms(data.rooms || []);
      setMyRooms(data.myRooms || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
    const id = setInterval(loadRooms, 4000);
    return () => clearInterval(id);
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
          nightSec,
          daySec,
          voteSec,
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
              Bermain langsung dengan pemain asli (4–16 pemain). Peran diacak &amp; diverifikasi di server Neon DB — bebas curang.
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.1rem" }}>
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
              <label className="wk-label" htmlFor="mp-max">Maks. Pemain</label>
              <select
                id="mp-max"
                className="wk-input"
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
              >
                {[4, 6, 8, 10, 12, 16].map((n) => (
                  <option key={n} value={n}>{n} Pemain</option>
                ))}
              </select>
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
              <label className="wk-label" htmlFor="mp-vote">Voting</label>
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
          </div>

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
              📜 Peran Aktif di MVP Multiplayer (8 Peran)
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.55 }}>
              🔪 <strong>Killer</strong> • 💉 <strong>Doctor</strong> (2x revive privat) • 🤠 <strong>Sheriff</strong> • 🧿 <strong>Seer</strong> (3x ramal) • 🎖️ <strong>Mayor</strong> (2 vote ekstra + Simpan Vote) • ⚖️ <strong>Judge</strong> (2 terdakwa) • 🤡 <strong>Jester</strong> • 🧑 <strong>Warga</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Daftar Room Terbuka */}
      <section className="wk-panel" style={{ padding: "1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.8rem" }}>
          <h2 style={{ color: "var(--gold-bright)", fontSize: "1.1rem" }}>🌍 Room Terbuka ({rooms.length})</h2>
          <button type="button" className="wk-btn wk-btn-outline wk-btn-sm" onClick={loadRooms}>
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
                    👥 {r.playerCount}/{r.maxPlayers} Pemain • 🌙 {r.nightSec}s • ☀️ {r.daySec}s • ⚖️ {r.voteSec}s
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
