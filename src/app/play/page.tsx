import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { SignOutButton } from "@/components/SignOutButton";
import { AppInstallBridge } from "@/components/AppInstallBridge";

export const dynamic = "force-dynamic";

export default async function PlayPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column", background: "#0b0d13" }}>
      <header className="wk-play-bar">
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", minWidth: 0 }}>
          <Link href="/" style={{ fontWeight: 900, color: "var(--gold-bright)", whiteSpace: "nowrap" }}>
            🎭 Who&apos;s Killer
          </Link>
          <span className="wk-badge wk-badge-emerald" style={{ whiteSpace: "nowrap" }}>
            ☁️ Cloud Sync: Neon DB
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", minWidth: 0 }}>
          <Link href="/multiplayer" className="wk-btn wk-btn-outline wk-btn-sm" style={{ whiteSpace: "nowrap" }}>
            🌐 Multiplayer
          </Link>
          <span
            style={{
              color: "var(--muted)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: "220px",
            }}
            title={session.user.email}
          >
            {session.user.email}
          </span>
          <SignOutButton />
        </div>
      </header>
      <AppInstallBridge />
      <iframe
        src="/api/game/app"
        title="Who's Killer Arena"
        className="wk-play-frame"
      />
    </div>
  );
}
