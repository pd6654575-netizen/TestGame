import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { buildRoomSnapshotForUser, maybeAdvanceRoomPhase } from "@/lib/multiplayer/engine";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code } = await context.params;
  await maybeAdvanceRoomPhase(code, false);

  const snapshot = await buildRoomSnapshotForUser(code, session.user.id);
  if (!snapshot) {
    return NextResponse.json({ error: "Room tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
