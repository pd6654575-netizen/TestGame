import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { savedMatches } from "@/lib/db/schema";

const MAX_SAVED_MATCH_BYTES = 512 * 1024;

const savedMatchSchema = z
  .object({
    mode: z.enum(["CLASSIC", "RANKED", "LATIHAN"]).optional(),
    round: z.number().int().min(1).max(200),
    phase: z.enum(["NIGHT", "DAY", "VOTE"]),
    players: z.array(z.record(z.string(), z.unknown())).min(1).max(25),
  })
  .passthrough();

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

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  const parsed = savedMatchSchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Format save match tidak valid." }, { status: 400 });
  }

  const payload = parsed.data;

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
