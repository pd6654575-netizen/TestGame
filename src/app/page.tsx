import Link from "next/link";
import { auth } from "@/lib/auth/server";
import { SignOutButton } from "@/components/SignOutButton";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { data: session } = await auth.getSession();
  const user = session?.user;

  return (
    <main className="wk-shell">
      <header
        style={{
          borderBottom: "1px solid var(--line)",
          background: "rgba(11,13,19,0.85)",
          backdropFilter: "blur(8px)",
        }}
      >
        <div
          className="wk-container"
          style={{
            paddingTop: "0.95rem",
            paddingBottom: "0.95rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <span style={{ fontSize: "1.4rem" }}>🎭</span>
            <strong style={{ color: "var(--gold-bright)", fontSize: "1.05rem" }}>
              Who&apos;s Killer
            </strong>
            <span className="wk-badge">NEXT.JS + NEON</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
            {user ? (
              <>
                <span className="wk-badge wk-badge-emerald">
                  ● {user.name || user.email}
                </span>
                <Link href="/play" className="wk-btn wk-btn-gold wk-btn-sm">
                  ▶ Masuk Arena
                </Link>
                <SignOutButton />
              </>
            ) : (
              <>
                <Link href="/auth/sign-in" className="wk-btn wk-btn-outline wk-btn-sm">
                  Masuk
                </Link>
                <Link href="/auth/sign-up" className="wk-btn wk-btn-gold wk-btn-sm">
                  Daftar Gratis
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="wk-container" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: "1.75rem" }}>
        <section className="wk-panel" style={{ textAlign: "center", padding: "2.4rem 1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            <span className="wk-badge wk-badge-gold">66 PERAN UNIK</span>
            <span className="wk-badge">19 SKIN PERAN</span>
            <span className="wk-badge wk-badge-emerald">☁️ CLOUD SAVE NEON DB</span>
          </div>
          <h1 className="wk-title">Who&apos;s Killer — Edisi Cloud</h1>
          <p className="wk-subtitle" style={{ maxWidth: "640px", margin: "0.8rem auto 1.6rem" }}>
            Game deduksi sosial lengkap dengan mode <strong>Classic</strong>, <strong>Ranked</strong>, dan <strong>Custom Latihan</strong>.
            Kini berjalan di <strong>Next.js</strong> dengan login aman <strong>Neon Auth</strong> dan penyimpanan progres otomatis ke <strong>Lakebase Postgres</strong>.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            {user ? (
              <>
                <Link href="/play" className="wk-btn wk-btn-gold">
                  ▶ Mode Solo (66 Peran AI)
                </Link>
                <Link href="/multiplayer" className="wk-btn wk-btn-outline">
                  🌐 Multiplayer Asli (Online)
                </Link>
              </>
            ) : (
              <>
                <Link href="/auth/sign-up" className="wk-btn wk-btn-gold">
                  Daftar &amp; Main Sekarang
                </Link>
                <Link href="/auth/sign-in" className="wk-btn wk-btn-outline">
                  Sudah Punya Akun? Masuk
                </Link>
              </>
            )}
          </div>
        </section>

        <section className="wk-grid-3">
          <div className="wk-feature-card">
            <h3 style={{ color: "var(--gold-bright)", marginBottom: "0.35rem" }}>
              🔐 Login Aman (Neon Auth)
            </h3>
            <p style={{ fontSize: "0.86rem", color: "var(--muted)", lineHeight: 1.55 }}>
              Autentikasi berbasis Better Auth terkelola dengan cookie sesi terenkripsi dan proteksi route server-side.
            </p>
          </div>
          <div className="wk-feature-card">
            <h3 style={{ color: "var(--cyan)", marginBottom: "0.35rem" }}>
              🗄️ Cloud Save Postgres
            </h3>
            <p style={{ fontSize: "0.86rem", color: "var(--muted)", lineHeight: 1.55 }}>
              Profil, EXP, Gold, RP Ranked, skin, pengaturan, save match, dan riwayat 30 pertandingan tersimpan aman di Neon.
            </p>
          </div>
          <div className="wk-feature-card">
            <h3 style={{ color: "#86efac", marginBottom: "0.35rem" }}>
              🛡️ Ekonomi Anti-Manipulasi
            </h3>
            <p style={{ fontSize: "0.86rem", color: "var(--muted)", lineHeight: 1.55 }}>
              Harga 19 skin serta hadiah EXP/Gold/RP dihitung &amp; divalidasi di server Next.js dengan transaksi database atomik.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
