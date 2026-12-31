export type MpFaction = "Human" | "Killer" | "Neutral";

export type MpNightActionType =
  | "KILL"
  | "REVIVE"
  | "SHOOT"
  | "INSPECT"
  | "SHIELD"
  | "BLOCK"
  | "ALERT"
  | "VEST"
  | "DRAGON";

export interface MpRoleDef {
  name: MpRole;
  icon: string;
  faction: MpFaction;
  summary: string;
  nightAction: MpNightActionType | null;
  targetMode: "NONE" | "ALIVE_OTHER" | "ALIVE_ANY" | "ALIVE_NON_KILLER" | "DEAD_UN_CLEANED" | "SELF";
  /** Lower number executes earlier at night */
  priority: number;
  chargesLabel?: string;
}

export type MpRole =
  // Human (9)
  | "Warga"
  | "Doctor"
  | "Sheriff"
  | "Seer"
  | "Mayor"
  | "Judge"
  | "Guardian"
  | "Police"
  | "Veteran"
  // Killer (5)
  | "Killer"
  | "Ninja"
  | "Shadow"
  | "Janitor"
  | "Starzi"
  // Neutral (5)
  | "Jester"
  | "Survivor"
  | "Serial Killer"
  | "Dragon Master"
  | "Executioner";

export const MP_MIN_REAL_PLAYERS = 2;
export const MP_MIN_TOTAL_PLAYERS = 3;
export const MP_MAX_PLAYERS = 16;

export const MP_BOT_AVATARS = ["🤖", "🦾", "🧠", "👾", "🛰️", "⚙️", "🎮", "🔮"];
export const MP_BOT_NAMES = [
  "Bot_Raka",
  "Bot_Sinta",
  "Bot_Bima",
  "Bot_Dina",
  "Bot_Ardi",
  "Bot_Nisa",
  "Bot_Fajar",
  "Bot_Tia",
  "Bot_Kiko",
  "Bot_Laras",
  "Bot_Reza",
  "Bot_Mona",
  "Bot_Galih",
  "Bot_Vina",
  "Bot_Hadi",
  "Bot_Citra",
];

export const MP_ROLE_INFO: Record<MpRole, MpRoleDef> = {
  // --- HUMAN (9) ---
  Warga: {
    name: "Warga",
    icon: "🧑",
    faction: "Human",
    summary: "Tidak memiliki skill malam. Andalkan diskusi siang dan voting untuk menemukan Killer.",
    nightAction: null,
    targetMode: "NONE",
    priority: 99,
  },
  Doctor: {
    name: "Doctor",
    icon: "💉",
    faction: "Human",
    summary: "Hidupkan 1 pemain yang gugur (2x pakai). Notifikasi kebangkitan bersifat privat hanya untuk target & Doctor.",
    nightAction: "REVIVE",
    targetMode: "DEAD_UN_CLEANED",
    priority: 40,
    chargesLabel: "2x Revive",
  },
  Sheriff: {
    name: "Sheriff",
    icon: "🤠",
    faction: "Human",
    summary: "Tembak 1 pemain di malam hari. Jika bukan Human target gugur; jika menembak Human maka Sheriff gugur.",
    nightAction: "SHOOT",
    targetMode: "ALIVE_OTHER",
    priority: 50,
  },
  Seer: {
    name: "Seer",
    icon: "🧿",
    faction: "Human",
    summary: "Ramal fraksi 1 pemain hidup di malam hari (3x pakai). Hasil bersifat privat.",
    nightAction: "INSPECT",
    targetMode: "ALIVE_OTHER",
    priority: 25,
    chargesLabel: "3x Ramal",
  },
  Mayor: {
    name: "Mayor",
    icon: "🎖️",
    faction: "Human",
    summary: "Mulai dengan 2 vote ekstra (bisa dipakai berkali-kali saat voting). Tersedia tombol Simpan Vote (+1, dihitung Skip Vote).",
    nightAction: null,
    targetMode: "NONE",
    priority: 99,
  },
  Judge: {
    name: "Judge",
    icon: "⚖️",
    faction: "Human",
    summary: "1x per game saat voting, pilih 2 terdakwa agar semua pemain hanya bisa memilih keduanya (Skip dikunci).",
    nightAction: null,
    targetMode: "NONE",
    priority: 99,
  },
  Guardian: {
    name: "Guardian",
    icon: "🛡️",
    faction: "Human",
    summary: "Beri perisai 1x serang kepada diri sendiri atau 1 pemain hidup di malam hari (gagal menahan serangan Ninja).",
    nightAction: "SHIELD",
    targetMode: "ALIVE_ANY",
    priority: 20,
  },
  Police: {
    name: "Police",
    icon: "🚓",
    faction: "Human",
    summary: "Blokir 1 pemain di malam hari agar tidak dapat menggunakan skill malam pada ronde tersebut.",
    nightAction: "BLOCK",
    targetMode: "ALIVE_OTHER",
    priority: 10,
  },
  Veteran: {
    name: "Veteran",
    icon: "🪖",
    faction: "Human",
    summary: "Aktifkan Siaga (3x pakai) di malam hari untuk membunuh siapa pun yang mengarahkan skill padamu malam itu.",
    nightAction: "ALERT",
    targetMode: "SELF",
    priority: 15,
    chargesLabel: "3x Siaga",
  },

  // --- KILLER (5) ---
  Killer: {
    name: "Killer",
    icon: "🔪",
    faction: "Killer",
    summary: "Bunuh 1 pemain non-Killer setiap malam. Menang jika Killer menyamai atau melebihi pemain lain.",
    nightAction: "KILL",
    targetMode: "ALIVE_NON_KILLER",
    priority: 60,
  },
  Ninja: {
    name: "Ninja",
    icon: "🥷",
    faction: "Killer",
    summary: "Serangan 3x lipat yang mampu menembus perisai Guardian, Survivor, maupun Dragon Master.",
    nightAction: "KILL",
    targetMode: "ALIVE_NON_KILLER",
    priority: 60,
  },
  Shadow: {
    name: "Shadow",
    icon: "👤",
    faction: "Killer",
    summary: "Bunuh 1 pemain setiap malam dan sembunyikan identitas peran & fraksi korban di pengumuman kematian.",
    nightAction: "KILL",
    targetMode: "ALIVE_NON_KILLER",
    priority: 60,
  },
  Janitor: {
    name: "Janitor",
    icon: "🧹",
    faction: "Killer",
    summary: "Bunuh 1 pemain dan bersihkan jasadnya sehingga tidak dapat dihidupkan kembali oleh Doctor.",
    nightAction: "KILL",
    targetMode: "ALIVE_NON_KILLER",
    priority: 60,
  },
  Starzi: {
    name: "Starzi",
    icon: "⭐",
    faction: "Killer",
    summary: "Bunuh 1 pemain setiap malam sekaligus diam-diam mengintip fraksi 1 pemain acak yang masih hidup.",
    nightAction: "KILL",
    targetMode: "ALIVE_NON_KILLER",
    priority: 60,
  },

  // --- NEUTRAL (5) ---
  Jester: {
    name: "Jester",
    icon: "🤡",
    faction: "Neutral",
    summary: "Menang sendiri jika berhasil membuat pemain lain mem-voting dirimu keluar pada fase voting.",
    nightAction: null,
    targetMode: "NONE",
    priority: 99,
  },
  Survivor: {
    name: "Survivor",
    icon: "🎒",
    faction: "Neutral",
    summary: "Gunakan rompi perisai (3x pakai) di malam hari. Menang bersama pemenang akhir jika tetap hidup!",
    nightAction: "VEST",
    targetMode: "SELF",
    priority: 20,
    chargesLabel: "3x Rompi",
  },
  "Serial Killer": {
    name: "Serial Killer",
    icon: "🩸",
    faction: "Neutral",
    summary: "Bunuh 1 pemain setiap malam (prioritas tinggi). Menang sendiri jika tidak ada Killer dan tersisa maks 1 non-SK.",
    nightAction: "KILL",
    targetMode: "ALIVE_OTHER",
    priority: 30,
  },
  "Dragon Master": {
    name: "Dragon Master",
    icon: "🐉",
    faction: "Neutral",
    summary: "Flip koin tiap malam: 50% Kepala Naga (serang 1 target, peluang 50% +5% tiap gagal, tercepat!) atau 50% Perisai (tangkis 1 serangan). Menang sendiri.",
    nightAction: "DRAGON",
    targetMode: "ALIVE_OTHER",
    priority: 22,
  },
  Executioner: {
    name: "Executioner",
    icon: "🪓",
    faction: "Neutral",
    summary: "Bunuh 1 pemain tiap malam. Bunuh Target Peran spesifik untuk menang! Salah target: peluang selamat 90% (-15% tiap salah). Target berganti jika gugur duluan.",
    nightAction: "KILL",
    targetMode: "ALIVE_OTHER",
    priority: 55,
  },
};

export const MP_ALL_ROLES: MpRole[] = Object.keys(MP_ROLE_INFO) as MpRole[];
export const MP_HUMAN_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Human");
export const MP_KILLER_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Killer");
export const MP_NEUTRAL_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Neutral");

export function isValidMpRole(val: string): val is MpRole {
  return Object.prototype.hasOwnProperty.call(MP_ROLE_INFO, val);
}

export function sanitizeEnabledRoles(input?: string[] | null): MpRole[] {
  if (!input || !Array.isArray(input) || input.length === 0) {
    return [...MP_ALL_ROLES];
  }
  const unique = Array.from(new Set(input.filter(isValidMpRole)));
  return unique.length > 0 ? unique : [...MP_ALL_ROLES];
}

export interface BalancedComposition {
  total: number;
  killers: number;
  neutrals: number;
  humans: number;
  killerPool: MpRole[];
  neutralPool: MpRole[];
  humanPool: MpRole[];
}

export function getRecommendedQuotas(total: number, hasNeutrals: boolean): { killers: number; neutrals: number; humans: number } {
  const n = Math.max(MP_MIN_TOTAL_PLAYERS, Math.min(MP_MAX_PLAYERS, total));
  let killers = 1;
  if (n >= 12) killers = 3;
  else if (n >= 8) killers = 2;

  let neutrals = 0;
  if (hasNeutrals) {
    if (n >= 15) neutrals = 3;
    else if (n >= 10) neutrals = 2;
    else if (n >= 5) neutrals = 1;
  }

  // Ensure Human always has healthy majority so game doesn't end instantly
  const maxKillers = Math.max(1, Math.floor((n - 1) / 2));
  killers = Math.min(killers, maxKillers);
  const maxNeutrals = Math.max(0, n - killers - Math.max(2, killers + 1));
  neutrals = Math.min(neutrals, maxNeutrals);
  const humans = Math.max(1, n - killers - neutrals);
  return { killers, neutrals, humans };
}

export function computeBalancedComposition(
  total: number,
  enabledRolesInput?: string[] | null,
  targetKillers?: number | null,
  targetNeutrals?: number | null
): BalancedComposition {
  const n = Math.max(MP_MIN_TOTAL_PLAYERS, Math.min(MP_MAX_PLAYERS, total));
  const enabled = sanitizeEnabledRoles(enabledRolesInput);

  const humanPool = enabled.filter((r) => MP_ROLE_INFO[r].faction === "Human");
  const killerPool = enabled.filter((r) => MP_ROLE_INFO[r].faction === "Killer");
  const neutralPool = enabled.filter((r) => MP_ROLE_INFO[r].faction === "Neutral");

  // Fallbacks if caller passed malformed empty faction
  const safeKillerPool: MpRole[] = killerPool.length > 0 ? killerPool : ["Killer"];
  const safeHumanPool: MpRole[] = humanPool.length > 0 ? humanPool : ["Warga"];

  const rec = getRecommendedQuotas(n, neutralPool.length > 0);
  const maxSafeKillers = Math.max(1, Math.floor((n - 1) / 2));

  let killers =
    typeof targetKillers === "number" && Number.isFinite(targetKillers)
      ? Math.max(1, Math.min(maxSafeKillers, Math.floor(targetKillers)))
      : rec.killers;

  let neutrals = 0;
  if (neutralPool.length > 0) {
    const maxSafeNeutrals = Math.max(0, n - killers - 1);
    neutrals =
      typeof targetNeutrals === "number" && Number.isFinite(targetNeutrals)
        ? Math.max(0, Math.min(maxSafeNeutrals, Math.min(neutralPool.length, Math.floor(targetNeutrals))))
        : Math.min(rec.neutrals, neutralPool.length);
  }

  // Re-verify human count >= killers + 1 if possible so Killer doesn't win instantly on round 0
  if (n - killers - neutrals <= killers && neutrals > 0) {
    const reduceBy = Math.min(neutrals, killers + 1 - (n - killers - neutrals));
    neutrals -= reduceBy;
  }
  if (n - killers - neutrals <= killers && killers > 1) {
    killers = Math.max(1, Math.floor((n - neutrals - 1) / 2));
  }

  const humans = Math.max(1, n - killers - neutrals);

  return {
    total: n,
    killers,
    neutrals,
    humans,
    killerPool: safeKillerPool,
    neutralPool,
    humanPool: safeHumanPool,
  };
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function assignBalancedRoles(
  total: number,
  enabledRolesInput?: string[] | null,
  targetKillers?: number | null,
  targetNeutrals?: number | null
): MpRole[] {
  const comp = computeBalancedComposition(total, enabledRolesInput, targetKillers, targetNeutrals);
  const picked: MpRole[] = [];

  // 1. Killers — prefer unique enabled Killer roles; if more killers than unique pool, duplicate "Killer" or first enabled
  const shuffledKillers = shuffleArr(comp.killerPool);
  for (let i = 0; i < comp.killers; i++) {
    if (i < shuffledKillers.length) {
      picked.push(shuffledKillers[i]);
    } else {
      picked.push(comp.killerPool.includes("Killer") ? "Killer" : shuffledKillers[i % shuffledKillers.length]);
    }
  }

  // 2. Neutrals — unique enabled Neutral roles
  const shuffledNeutrals = shuffleArr(comp.neutralPool);
  for (let i = 0; i < comp.neutrals; i++) {
    picked.push(shuffledNeutrals[i]);
  }

  // 3. Humans — pick unique special Human roles first; fill remainder with Warga if enabled, else cycle enabled Human roles
  const hasWarga = comp.humanPool.includes("Warga");
  const specialHumans = shuffleArr(comp.humanPool.filter((r) => r !== "Warga"));
  const humanPicked: MpRole[] = [];

  // Leave at least 0..1 Warga for balance in larger games if Warga is enabled
  const reserveWarga = hasWarga && comp.humans >= 4 ? Math.max(1, Math.floor(comp.humans - specialHumans.length)) : 0;
  const maxSpecials = Math.max(0, comp.humans - reserveWarga);

  for (let i = 0; i < Math.min(specialHumans.length, maxSpecials); i++) {
    humanPicked.push(specialHumans[i]);
  }

  while (humanPicked.length < comp.humans) {
    if (hasWarga) {
      humanPicked.push("Warga");
    } else {
      const pool = shuffleArr(comp.humanPool);
      humanPicked.push(pool[0]);
    }
  }

  picked.push(...humanPicked);
  return shuffleArr(picked.slice(0, comp.total));
}

export function validateRoleSelection(enabledRolesInput: string[]): { ok: true; roles: MpRole[] } | { ok: false; error: string } {
  const unique = Array.from(new Set(enabledRolesInput.filter(isValidMpRole)));
  const humans = unique.filter((r) => MP_ROLE_INFO[r].faction === "Human");
  const killers = unique.filter((r) => MP_ROLE_INFO[r].faction === "Killer");

  if (killers.length === 0) {
    return { ok: false, error: "Minimal 1 peran fraksi Killer harus diaktifkan." };
  }
  if (humans.length === 0) {
    return { ok: false, error: "Minimal 1 peran fraksi Human harus diaktifkan." };
  }
  return { ok: true, roles: unique };
}
