import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { SignOutButton } from "@/components/SignOutButton";
import { MultiplayerLobbyClient } from "@/components/MultiplayerLobbyClient";

export const dynamic = "force-dynamic";

export default async function MultiplayerPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  return (
    <main className="wk-shell">
      <header className="wk-play-bar">
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <Link href="/" style={{ fontWeight: 900, color: "var(--gold-bright)" }}>
            🎭 Who&apos;s Killer
          </Link>
          <span className="wk-badge wk-badge-emerald">🌐 Multiplayer</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
          <Link href="/play" className="wk-btn wk-btn-outline wk-btn-sm">
            🤖 Solo AI
          </Link>
          <SignOutButton />
        </div>
      </header>
      <div className="wk-container" style={{ flex: 1, paddingTop: "1.25rem", paddingBottom: "2rem" }}>
        <MultiplayerLobbyClient />
      </div>
    </main>
  );
}
