"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth/client";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleRequestReset(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const { error: reqErr } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (reqErr) {
        setError(reqErr.message || "Gagal mengirim tautan reset password.");
        return;
      }
      setMessage("Jika email terdaftar, tautan reset password telah dikirim ke kotak masukmu.");
    } catch {
      setError("Gagal terhubung ke server autentikasi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (newPassword.length < 8) {
      setError("Password baru minimal 8 karakter.");
      return;
    }
    setLoading(true);
    try {
      const { error: resetErr } = await authClient.resetPassword({
        token: token!,
        newPassword,
      });
      if (resetErr) {
        setError(resetErr.message || "Token tidak valid atau sudah kedaluwarsa.");
        return;
      }
      setMessage("Password berhasil diperbarui! Silakan masuk dengan password barumu.");
    } catch {
      setError("Gagal mereset password.");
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
          <h1 style={{ fontSize: "1.45rem", color: "var(--gold-bright)" }}>Reset Password</h1>
          <p style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "0.25rem" }}>
            {token
              ? "Masukkan password baru untuk akunmu."
              : "Masukkan email akunmu untuk menerima tautan reset password."}
          </p>
        </div>

        {error && <div className="wk-alert wk-alert-error">{error}</div>}
        {message && <div className="wk-alert wk-alert-success">{message}</div>}

        {token ? (
          <form onSubmit={handleConfirmReset}>
            <div className="wk-field">
              <label className="wk-label" htmlFor="reset-pass">Password Baru (Min. 8 karakter)</label>
              <input
                id="reset-pass"
                className="wk-input"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <button type="submit" className="wk-btn wk-btn-gold" style={{ width: "100%" }} disabled={loading}>
              {loading ? "Menyimpan..." : "Simpan Password Baru"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRequestReset}>
            <div className="wk-field">
              <label className="wk-label" htmlFor="reset-email">Email</label>
              <input
                id="reset-email"
                className="wk-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
              />
            </div>
            <button type="submit" className="wk-btn wk-btn-gold" style={{ width: "100%" }} disabled={loading}>
              {loading ? "Mengirim..." : "Kirim Tautan Reset"}
            </button>
          </form>
        )}

        <div style={{ marginTop: "1.1rem", textAlign: "center", fontSize: "0.84rem" }}>
          <Link href="/auth/sign-in" style={{ color: "var(--cyan)" }}>
            ← Kembali ke halaman Masuk
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="wk-auth-wrap"><div className="wk-panel wk-auth-card">Memuat...</div></main>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
