import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getOrCreatePlayerState } from "@/lib/game/server-state";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await getOrCreatePlayerState(session.user.id, session.user.name);
  return NextResponse.json(
    {
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      },
      ...state,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
