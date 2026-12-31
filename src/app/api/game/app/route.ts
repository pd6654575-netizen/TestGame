import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

let cachedHtml: string | null = null;
let cachedEtag: string | null = null;

async function getGameAppPayload(): Promise<{ html: string; etag: string }> {
  if (cachedHtml && cachedEtag && process.env.NODE_ENV === "production") {
    return { html: cachedHtml, etag: cachedEtag };
  }
  const filePath = path.join(process.cwd(), "src", "server", "game-app.html");
  const html = await readFile(filePath, "utf8");
  const hash = createHash("sha1").update(html).digest("hex").slice(0, 16);
  const etag = `W/"${hash}"`;
  if (process.env.NODE_ENV === "production") {
    cachedHtml = html;
    cachedEtag = etag;
  }
  return { html, etag };
}

export async function GET(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { html, etag } = await getGameAppPayload();
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-cache",
      ETag: etag,
      "X-Frame-Options": "SAMEORIGIN",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
