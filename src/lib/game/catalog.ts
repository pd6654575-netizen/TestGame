export const MAX_EXP = 1000;
export const MAX_PLAYER_NAME_LENGTH = 16;
export const MAX_MATCH_HISTORY = 30;

export const ALLOWED_AVATARS = ["🎭", "🕵️", "👑", "🃏", "🐺", "⚡", "🔥"] as const;
export const ALLOWED_MODES = ["CLASSIC", "RANKED", "LATIHAN"] as const;
export const ALLOWED_FACTIONS = ["Human", "Killer", "Neutral"] as const;
export const ALLOWED_NIGHT_SECS = [15, 25, 35] as const;
export const ALLOWED_DAY_SECS = [25, 40, 60] as const;
export const ALLOWED_VOTE_SECS = [15, 20, 30] as const;

export const ALL_ROLE_NAMES = new Set<string>([
  "Warga", "Mayor", "Sheriff", "Warden", "Seer", "Doctor", "Witch", "Spy", "Agent", "Nezha",
  "Hero", "Baiter", "Veteran", "Samurai", "Engineer", "Judge", "Guardian", "Angel", "King",
  "Queen", "Police", "Alchemist", "Dictator", "Swapper", "Hunter", "Detective", "Investigator",
  "Hanami", "Jack", "Killer", "Corruptor", "Imitator", "Flashbang", "Bunglon", "Shadow",
  "Nathanael", "Dementor", "Keichiro", "Starzi", "Lilith", "Julius", "Oyen", "Warlock",
  "Ninja", "Colector", "Necromancer", "Janitor", "Dragon Master", "Hypnotist", "Kaiju",
  "Jester", "Survivor", "Arsonist", "Traitor", "Phantom", "Ghoul", "Pedro", "Lawyer",
  "Executioner", "Amnesiac", "Kaitou", "Serial Killer", "Cupid", "Bee", "Bomber", "Gambler",
]);

export const SKIN_CATALOG: Record<string, { role: string; price: number }> = {
  nathanael_crimson_eclipse: { role: "Nathanael", price: 1399 },
  starzi_astral_supernova: { role: "Starzi", price: 1299 },
  hanami_sakura_chronos: { role: "Hanami", price: 1299 },
  jack_fate_coin: { role: "Jack", price: 1199 },
  corruptor_system_override: { role: "Corruptor", price: 1299 },
  traitor_phantom_betrayer: { role: "Traitor", price: 1199 },
  detective_edogawa_conan: { role: "Detective", price: 1099 },
  kaitou_kid_phantom_thief: { role: "Kaitou", price: 1099 },
  dragon_imperial_glock18: { role: "Dragon Master", price: 2099 },
  survivor_aegis_tactical: { role: "Survivor", price: 999 },
  king_sovereign_golden: { role: "King", price: 1199 },
  queen_empress_rose: { role: "Queen", price: 1199 },
  swapper_arcane_switch_card: { role: "Swapper", price: 1099 },
  veteran_heavy_rifle: { role: "Veteran", price: 1099 },
  sheriff_golden_revolver: { role: "Sheriff", price: 899 },
  samurai_crimson_katana: { role: "Samurai", price: 1099 },
  pedro_abyssal_jaws: { role: "Pedro", price: 1099 },
  hypnotist_void_spiral: { role: "Hypnotist", price: 1099 },
  hunter_double_shotgun: { role: "Hunter", price: 1099 },
};

export function normalizeRoleName(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (s === "Assasin") return "Ninja";
  if (s === "Psychic") return "Seer";
  if (s === "RANDOM" || ALL_ROLE_NAMES.has(s)) return s;
  return "RANDOM";
}

export function computeLevelFromExp(exp: number): number {
  const clamped = Math.min(MAX_EXP, Math.max(0, Math.floor(exp)));
  return Math.min(10, Math.floor(clamped / 100) + 1);
}

export function computeMatchRewards(mode: "CLASSIC" | "RANKED" | "LATIHAN", won: boolean) {
  let expGain = won ? 150 : 50;
  let goldGain = won ? 100 : 0;
  let rpChange = 0;

  if (mode === "RANKED") {
    if (won) {
      expGain += 50;
      goldGain += 50;
      rpChange = 25;
    } else {
      rpChange = -15;
    }
  }

  return { expGain, goldGain, rpChange };
}

export function sanitizeOwnedSkins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((s): s is string => typeof s === "string" && s in SKIN_CATALOG))];
}

export type RedeemRewardConfig =
  | { kind: "CURRENCY"; exp: number; gold: number }
  | { kind: "RANDOM_SKIN" };

export const REDEEM_REWARD = {
  exp: 100,
  gold: 100000,
} as const;

export const DEFAULT_REDEEM_CODES: Record<string, RedeemRewardConfig> = {
  WHOKILLER2026: { kind: "CURRENCY", exp: 100, gold: 100000 },
  WHOKILLER2027: { kind: "CURRENCY", exp: 100, gold: 999999 },
  AYOMAINWHOKILLER: { kind: "RANDOM_SKIN" },
};

export function getRedeemReward(rawCode: string): ({ code: string } & RedeemRewardConfig) | null {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;

  if (Object.prototype.hasOwnProperty.call(DEFAULT_REDEEM_CODES, code)) {
    return { code, ...DEFAULT_REDEEM_CODES[code] };
  }

  const extraEnv = process.env.REDEEM_CODES || "";
  if (extraEnv) {
    const extras = extraEnv
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (extras.includes(code)) {
      return { code, kind: "CURRENCY", ...REDEEM_REWARD };
    }
  }

  return null;
}

export function sanitizeEquippedSkins(raw: unknown, ownedSkins: string[]): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const ownedSet = new Set(ownedSkins);
  const out: Record<string, string> = {};
  for (const [role, skinId] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof skinId === "string" && ownedSet.has(skinId) && SKIN_CATALOG[skinId]?.role === role) {
      out[role] = skinId;
    }
  }
  return out;
}
