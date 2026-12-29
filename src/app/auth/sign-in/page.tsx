"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { error: signInErr } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (signInErr) {
        setError(signInErr.message || "Email atau password salah.");
        return;
      }
      router.push("/play");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server autentikasi. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="wk-auth-wrap">
      <div className="wk-panel wk-auth-card">
        <div style={{ textAlign: "center", marginBottom: "1.35rem" }}>
          <Link href="/" className="wk-badge wk-badge-gold" style={{ marginBottom: "0.7rem" }}>
            🎭 WHO&apos;S KILLER
          </Link>
          <h1 style={{ fontSize: "1.55rem", color: "var(--gold-bright)" }}>Masuk ke Akun</h1>
          <p style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "0.25rem" }}>
            Lanjutkan progres, Gold, Rank, dan skin dari Neon DB.
          </p>
        </div>

        {error && <div className="wk-alert wk-alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="wk-field">
            <label className="wk-label" htmlFor="signin-email">Email</label>
            <input
              id="signin-email"
              className="wk-input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
            />
          </div>

          <div className="wk-field">
            <label className="wk-label" htmlFor="signin-password">Password</label>
            <input
              id="signin-password"
              className="wk-input"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            className="wk-btn wk-btn-gold"
            style={{ width: "100%", marginTop: "0.25rem" }}
            disabled={loading}
          >
            {loading ? "Memproses..." : "Masuk"}
          </button>
        </form>

        <div style={{ marginTop: "1.1rem", textAlign: "center", fontSize: "0.84rem", color: "var(--muted)", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
          <Link href="/auth/reset-password" style={{ color: "var(--cyan)" }}>
            Lupa password?
          </Link>
          <span>
            Belum punya akun?{" "}
            <Link href="/auth/sign-up" style={{ color: "var(--gold-bright)", fontWeight: 700 }}>
              Daftar sekarang
            </Link>
          </span>
        </div>
      </div>
    </main>
  );
}
