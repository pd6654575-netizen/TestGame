"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

const MAX_NAME_LEN = 16;

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Nama pemain wajib diisi.");
      return;
    }
    if (cleanName.length > MAX_NAME_LEN) {
      setError(`Nama pemain maksimal ${MAX_NAME_LEN} karakter.`);
      return;
    }
    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }

    setLoading(true);
    try {
      const { error: signUpErr } = await authClient.signUp.email({
        name: cleanName,
        email: email.trim(),
        password,
      });
      if (signUpErr) {
        setError(signUpErr.message || "Gagal mendaftarkan akun.");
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
          <h1 style={{ fontSize: "1.55rem", color: "var(--gold-bright)" }}>Buat Akun Baru</h1>
          <p style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "0.25rem" }}>
            Simpan progres game kamu dengan aman di cloud Neon DB.
          </p>
        </div>

        {error && <div className="wk-alert wk-alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="wk-field">
            <label className="wk-label" htmlFor="signup-name">
              Nama Pemain (Maks. {MAX_NAME_LEN} karakter)
            </label>
            <input
              id="signup-name"
              className="wk-input"
              type="text"
              required
              maxLength={MAX_NAME_LEN}
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, MAX_NAME_LEN))}
              placeholder="Player_01"
            />
            <span style={{ fontSize: "0.74rem", color: "var(--muted)", textAlign: "right" }}>
              {name.length} / {MAX_NAME_LEN} karakter
            </span>
          </div>

          <div className="wk-field">
            <label className="wk-label" htmlFor="signup-email">Email</label>
            <input
              id="signup-email"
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
            <label className="wk-label" htmlFor="signup-password">Password (Min. 8 karakter)</label>
            <input
              id="signup-password"
              className="wk-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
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
            {loading ? "Mendaftarkan..." : "Daftar & Main"}
          </button>
        </form>

        <div style={{ marginTop: "1.1rem", textAlign: "center", fontSize: "0.84rem", color: "var(--muted)" }}>
          Sudah punya akun?{" "}
          <Link href="/auth/sign-in" style={{ color: "var(--gold-bright)", fontWeight: 700 }}>
            Masuk di sini
          </Link>
        </div>
      </div>
    </main>
  );
}
