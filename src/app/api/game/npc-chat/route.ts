import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { auth } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

const MAX_REQUESTS_PER_MINUTE = 30;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  if (rateLimitMap.size > 200) {
    for (const [k, v] of rateLimitMap) {
      if (now >= v.resetAt) rateLimitMap.delete(k);
    }
  }
  const entry = rateLimitMap.get(userId);
  if (!entry || now >= entry.resetAt) {
    rateLimitMap.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= MAX_REQUESTS_PER_MINUTE) {
    return false;
  }
  entry.count += 1;
  return true;
}

const requestSchema = z.object({
  type: z.enum(["discussion", "reply", "defend"]),
  mode: z.string().max(32).optional(),
  bot: z.object({
    name: z.string().trim().min(1).max(32),
    role: z.string().trim().min(1).max(40),
    faction: z.enum(["Human", "Killer", "Neutral"]),
    personality: z.string().max(120).optional(),
    isPuppet: z.boolean().optional(),
  }),
  context: z.object({
    round: z.number().int().min(1).max(200).optional(),
    lastVictimName: z.string().max(48).nullable().optional(),
    aliveNames: z.array(z.string().max(48)).max(25).optional(),
    deadNames: z.array(z.string().max(48)).max(25).optional(),
    recentChat: z
      .array(
        z.object({
          speaker: z.string().max(48),
          text: z.string().max(260),
        })
      )
      .max(12)
      .optional(),
    accuserName: z.string().max(48).nullable().optional(),
    accusedName: z.string().max(48).nullable().optional(),
    playerMessage: z.string().max(300).optional(),
    clueHint: z.string().max(240).nullable().optional(),
    killerTeammates: z.array(z.string().max(48)).max(10).optional(),
    isAnon: z.boolean().optional(),
  }),
});

function cleanModelReply(raw: string, botName: string): string {
  let out = raw.trim();
  // Remove leading markdown quotes or surrounding quotes
  out = out.replace(/^["'“”]+|["'“”]+$/g, "").trim();
  // Remove accidental "<BotName>:" prefix
  const prefixRe = new RegExp(`^\\s*\\**${botName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\**\\s*[:\\-]\\s*`, "i");
  out = out.replace(prefixRe, "").trim();
  // Flatten multiline bullets into natural single chat line
  out = out.replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
  if (out.length > 220) {
    out = out.slice(0, 217).trimEnd() + "...";
  }
  return out;
}

export async function POST(req: NextRequest) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkRateLimit(session.user.id)) {
    return NextResponse.json({ fallback: true, error: "Rate limited" }, { status: 429 });
  }

  const apiKey = process.env.NINE_ROUTER_API_KEY;
  const baseURL = process.env.NINE_ROUTER_BASE_URL || "https://35-202-175-154.sslip.io/v1";
  const model = process.env.NINE_ROUTER_MODEL || "all-models";

  if (!apiKey) {
    return NextResponse.json({ fallback: true, error: "AI key missing" }, { status: 200 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload NPC AI tidak valid." }, { status: 400 });
  }

  const { type, mode, bot, context } = parsed.data;
  const chatTranscript = (context.recentChat || [])
    .map((c) => `${c.speaker}: ${c.text}`)
    .join("\n");

  const factionStrategy = bot.isPuppet
    ? "Kamu sedang dijadikan BONEKA oleh Imitator. Bicara agak menyeramkan tapi singkat dan tuduh pemain yang tidak bersalah."
    : bot.faction === "Killer"
      ? `RAHASIA: Kamu adalah Fraksi Killer (${bot.role}). JANGAN PERNAH mengaku sebagai Killer atau membocorkan rekanmu (${(context.killerTeammates || []).join(", ") || "tidak ada"}). Berpura-puralah menjadi Warga/Human yang polos, ikut berdiskusi secara natural, dan alihkan kecurigaan ke pemain lain.`
      : bot.faction === "Neutral"
        ? bot.role === "Jester"
          ? `RAHASIA: Kamu adalah Jester. Tujuanmu memancing orang agar mem-votingmu keluar dengan cara sedikit mencurigakan tapi tetap terlihat seperti player asli (jangan bilang "gw Jester").`
          : `RAHASIA: Kamu adalah Fraksi Neutral (${bot.role}). Jaga identitasmu tetap rahasia, bersikap seperti pemain manusia yang hati-hati dan pintar membaca situasi.`
        : `Kamu adalah Fraksi Human (${bot.role}). Bantulah mencari Killer lewat diskusi yang masuk akal, tapi jangan terlalu kaku atau langsung bongkar semua info tanpa konteks.`;

  const systemPrompt = [
    `Kamu adalah "${bot.name}", seorang PEMAIN MANUSIA sungguhan di game deduksi sosial "Who's Killer" (seperti Werewolf/Town of Salem).`,
    bot.personality ? `Gaya bicara & kepribadianmu: ${bot.personality}.` : "Gaya bicara: santai, natural, khas gamer Indonesia.",
    factionStrategy,
    "ATURAN WAJIB:",
    "- Balas dalam bahasa Indonesia kasual seperti chat game beneran (boleh pakai: gw/aku, lo/kamu, kayaknya, nih, sih, kok, gas, fix, curiga, dll).",
    "- Maksimal 1 sampai 2 kalimat pendek (sekitar 8-28 kata). JANGAN bertele-tele.",
    "- JANGAN pakai daftar/bullet point, markdown tebal, tanda kutip pembungkus, atau awalan namamu sendiri.",
    "- Jangan menyebut dirimu sebagai AI, NPC, atau bot.",
    "- Hanya sebut nama pemain yang memang masih hidup di daftar pemain.",
  ].join("\n");

  const situationLines = [
    `Ronde ke-${context.round ?? 1} (Fase Diskusi Siang).`,
    context.lastVictimName ? `Korban malam tadi: ${context.lastVictimName}.` : "Tidak ada korban malam tadi.",
    context.aliveNames?.length ? `Pemain masih hidup: ${context.aliveNames.join(", ")}.` : "",
    context.deadNames?.length ? `Pemain sudah gugur: ${context.deadNames.join(", ")}.` : "",
    context.isAnon ? "Mode anonim aktif: jangan menyebut peran asli orang lain." : "",
    context.clueHint ? `Petunjuk/clue yang boleh kamu pakai secara natural (ubah bahasanya biar terdengar seperti omongan manusia): ${context.clueHint}` : "",
    chatTranscript ? `Chat diskusi terbaru:\n${chatTranscript}` : "Belum ada chat di ronde ini.",
  ].filter(Boolean);

  let taskLine = "Tulis 1 komentar diskusi natural yang sesuai situasi sekarang.";
  if (type === "reply" && context.playerMessage) {
    taskLine = `Seorang pemain baru saja mengetik: "${context.playerMessage}". Balas langsung pesan tersebut secara natural sebagai pemain lain yang ikut berdiskusi!`;
  } else if (type === "defend" || mode === "DEFEND") {
    taskLine = `${context.accuserName || "Seseorang"} baru saja mencurigaimu. Bela dirimu secara santai, natural, dan tidak terlalu defensif/kaku!`;
  } else if (mode === "VICTIM_REACT" && context.lastVictimName) {
    taskLine = `Bereaksilah terhadap gugurnya ${context.lastVictimName} malam tadi, lalu ajak diskusi singkat.`;
  } else if (mode === "GIVE_CLUE") {
    taskLine = `Bagikan analisa atau clue singkat secara natural seperti pemain asli.`;
  } else if (mode === "AGREE" && context.accusedName) {
    taskLine = `Tanggapi kecurigaan terhadap ${context.accusedName} (setuju dengan alasan singkat, atau agak ragu).`;
  }

  const userPrompt = `${situationLines.join("\n")}\n\nTugasmu sekarang: ${taskLine}`;

  try {
    const client = new OpenAI({
      baseURL,
      apiKey,
      timeout: 20_000,
      maxRetries: 0,
    });

    const stream = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.9,
      max_tokens: 120,
      stream: true,
    });

    let rawText = "";
    let usedModel = model;
    for await (const chunk of stream) {
      if (chunk.model) usedModel = chunk.model;
      const piece = chunk.choices[0]?.delta?.content ?? "";
      if (piece) {
        rawText += piece;
        if (rawText.length >= 260) break;
      }
    }

    const text = cleanModelReply(rawText, bot.name);
    if (!text) {
      return NextResponse.json({ fallback: true }, { status: 200 });
    }

    return NextResponse.json(
      { text, source: "ai", model: usedModel },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
