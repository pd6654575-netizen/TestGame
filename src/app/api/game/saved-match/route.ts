import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { savedMatches } from "@/lib/db/schema";

const MAX_SAVED_MATCH_BYTES = 512 * 1024;

export async function PUT(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: "Gagal membaca body." }, { status: 400 });
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_SAVED_MATCH_BYTES) {
    return NextResponse.json({ error: "Ukuran save match terlalu besar." }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Format save match tidak valid." }, { status: 400 });
  }

  await db
    .insert(savedMatches)
    .values({
      userId: session.user.id,
      payload: payload as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: savedMatches.userId,
      set: {
        payload: payload as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await db.delete(savedMatches).where(eq(savedMatches.userId, session.user.id));
  return NextResponse.json({ ok: true });
}
