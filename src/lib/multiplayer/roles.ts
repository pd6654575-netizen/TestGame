export type MpFaction = "Human" | "Killer" | "Neutral";

export type MpNightActionType =
  | "KILL" | "REVIVE" | "SHOOT" | "INSPECT" | "SHIELD" | "BLOCK" | "ALERT" | "VEST"
  | "DRAGON" | "WITCH" | "SPY_KILL" | "TASK" | "IMMUNE" | "CLEANSE" | "GAMBLE"
  | "DOUSE" | "EAT" | "COPY" | "SWAP" | "LINK" | "POSSESS" | "BOMB";

export interface MpRoleDef {
  name: MpRole;
  icon: string;
  faction: MpFaction;
  summary: string;
  nightAction: MpNightActionType | null;
  targetMode: "NONE" | "ALIVE_OTHER" | "ALIVE_ANY" | "ALIVE_NON_KILLER" | "DEAD_UN_CLEANED" | "SELF";
  priority: number;
  chargesLabel?: string;
}

export type MpRole =
  // Human (9)
  | "Warga"
  | "Mayor"
  | "Sheriff"
  | "Seer"
  | "Doctor"
  | "Veteran"
  | "Judge"
  | "Guardian"
  | "Police"
  // Killer (6)
  | "Killer"
  | "Shadow"
  | "Dementor"
  | "Starzi"
  | "Ninja"
  | "Janitor"
  // Neutral (5)
  | "Dragon Master"
  | "Jester"
  | "Survivor"
  | "Executioner"
  | "Cupid";

export const MP_MIN_REAL_PLAYERS = 2;
export const MP_MIN_TOTAL_PLAYERS = 3;
export const MP_MAX_PLAYERS = 16;

export const MP_BOT_AVATARS = ["🤖", "🦾", "🧠", "👾", "🛰️", "⚙️", "🎮", "🔮"];
export const MP_BOT_NAMES = [
  "Bot_Raka","Bot_Sinta","Bot_Bima","Bot_Dina","Bot_Ardi","Bot_Nisa","Bot_Fajar","Bot_Tia",
  "Bot_Kiko","Bot_Laras","Bot_Reza","Bot_Mona","Bot_Galih","Bot_Vina","Bot_Hadi","Bot_Citra"
];

export const MP_CLASSIC_ROLES: MpRole[] = [
  "Warga", "Doctor", "Sheriff", "Seer", "Mayor", "Judge", "Killer", "Jester"
];

export const MP_ROLE_INFO: Record<MpRole, MpRoleDef> = {
  // Human (9)
  Warga: { name: "Warga", icon: "🧑", faction: "Human", summary: "Tidak memiliki skill apapun. Mengandalkan analisis diskusi dan voting.", nightAction: null, targetMode: "NONE", priority: 99 },
  Mayor: { name: "Mayor", icon: "🎖️", faction: "Human", summary: "Di awal permainan Mayor memiliki 2 vote tambahan; saat Mayor memiliki banyak vote maka Mayor dapat memberikan banyak vote berkali-kali dalam 1 sesi voting sampai habis. Khusus Mayor, saat voting juga tersedia tombol Simpan Vote di samping kanan Skip Vote untuk menambah +1 vote tambahan (dihitung sebagai Skip Vote).", nightAction: null, targetMode: "NONE", priority: 99 },
  Sheriff: { name: "Sheriff", icon: "🤠", faction: "Human", summary: "Menembak 1 pemain setiap malam. Jika tembakan benar (bukan Human) maka target tereliminasi, tapi jika menembak Human maka Sheriff tereliminasi.", nightAction: "SHOOT", targetMode: "ALIVE_OTHER", priority: 50 },
  Seer: { name: "Seer", icon: "🧿", faction: "Human", summary: "Meramal 1 pemain setiap malam (3x pakai), hanya mengetahui fraksi pemain tanpa mengetahui peran asli.", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 25, chargesLabel: "3x Ramal" },
  Doctor: { name: "Doctor", icon: "💉", faction: "Human", summary: "Dapat menghidupkan 1 pemain yang gugur (2x pakai). Notifikasi kebangkitan hanya dilihat pemain yang dihidupkan & Doctor.", nightAction: "REVIVE", targetMode: "DEAD_UN_CLEANED", priority: 40, chargesLabel: "2x Revive" },
  Veteran: { name: "Veteran", icon: "🪖", faction: "Human", summary: "Saat skill aktif, membunuh siapapun yang menggunakan skill pada Veteran (3x pakai).", nightAction: "ALERT", targetMode: "SELF", priority: 15, chargesLabel: "3x Siaga" },
  Judge: { name: "Judge", icon: "⚖️", faction: "Human", summary: "Memilih 2 pemain secara berurutan sebagai terdakwa saat voting; semua pemain hanya bisa voting 2 terdakwa dan tidak dapat melakukan skip. Judge tidak dapat dijadikan terdakwa (1x pakai).", nightAction: null, targetMode: "NONE", priority: 99 },
  Guardian: { name: "Guardian", icon: "🛡️", faction: "Human", summary: "Memberikan perisai sekali serang kepada diri sendiri atau pemain lain saat malam hari.", nightAction: "SHIELD", targetMode: "ALIVE_ANY", priority: 20 },
  Police: { name: "Police", icon: "🚓", faction: "Human", summary: "Memblokir 1 pemain agar tidak dapat menggunakan skill malam pada ronde tersebut.", nightAction: "BLOCK", targetMode: "ALIVE_OTHER", priority: 10 },

  // Killer (6)
  Killer: { name: "Killer", icon: "🔪", faction: "Killer", summary: "Membunuh 1 pemain non-Killer setiap malam.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Shadow: { name: "Shadow", icon: "👤", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dan menyembunyikan identitas peran korban saat gugur.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Dementor: { name: "Dementor", icon: "👻", faction: "Killer", summary: "Membunuh 1 pemain setiap malam, dan setelah gugur dapat merasuki 1x mayat untuk bangkit kembali diam-diam (lalu hanya 1x bunuh).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Starzi: { name: "Starzi", icon: "⭐", faction: "Killer", summary: "Membunuh 1 pemain setiap malam sekaligus diam-diam mengintip fraksi 1 pemain acak yang masih hidup.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Ninja: { name: "Ninja", icon: "🥷", faction: "Killer", summary: "Membunuh 1 pemain dengan serangan 3x lipat yang mampu menembus perisai.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Janitor: { name: "Janitor", icon: "🧹", faction: "Killer", summary: "Membunuh 1 pemain dan membersihkan jasadnya sehingga tidak dapat dihidupkan kembali oleh Doctor.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },

  // Neutral (5)
  "Dragon Master": { name: "Dragon Master", icon: "🐉", faction: "Neutral", summary: "Flip koin setiap malam: Kepala Naga (50%) serang 1 pemain (peluang 50% +5% tiap gagal, tercepat!), Perisai (50%) dapat perisai 1x serang. Menang sendiri menyingkirkan semua pemain.", nightAction: "DRAGON", targetMode: "ALIVE_OTHER", priority: 22 },
  Jester: { name: "Jester", icon: "🤡", faction: "Neutral", summary: "Menang sendiri jika ter-voting keluar (tidak menang jika gugur malam). Bisa mengamati 1 pemain (2x pakai).", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 28, chargesLabel: "2x Amati" },
  Survivor: { name: "Survivor", icon: "🎒", faction: "Neutral", summary: "Bertahan hidup hingga akhir permainan dengan 3x rompi perisai malam hari untuk menang bersama pemenang akhir.", nightAction: "VEST", targetMode: "SELF", priority: 20, chargesLabel: "3x Rompi" },
  Executioner: { name: "Executioner", icon: "🪓", faction: "Neutral", summary: "Bunuh target Peran spesifik setiap malam untuk menang; salah target peluang selamat 90% (-15% tiap salah). Target berganti jika gugur duluan.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 55 },
  Cupid: { name: "Cupid", icon: "💘", faction: "Neutral", summary: "Memilih 2 pemain berurutan menjadi pasangan setiap malam; Cupid menang bersama pasangan menang atau menang tersisa sendiri, mati bersama jika salah satu mati (kecuali Cupid). Pemain dijadikan pasangan terlihat pada pemain dijadikan pasangan setelah Cupid menjadikan 2 pasangan dengan notifikasi tersembunyi. Cupid hanya maksimal menjadikan 2 pemain jadi pasangan, jika salah satu pemain mati sebelum dijadikan pasangan maka skill Cupid direset. Kondisi menang: Human+Human menang bersama Human, Killer+Killer menang bersama Killer, berbeda fraksi menang bertiga bersama pasangan meskipun salah satu gugur.", nightAction: "LINK", targetMode: "ALIVE_OTHER", priority: 23, chargesLabel: "Maks 2 Pasangan" },
};

export const MP_ALL_ROLES: MpRole[] = Object.keys(MP_ROLE_INFO) as MpRole[];
export const MP_HUMAN_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Human");
export const MP_KILLER_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Killer");
export const MP_NEUTRAL_ROLES: MpRole[] = MP_ALL_ROLES.filter((r) => MP_ROLE_INFO[r].faction === "Neutral");

export function isValidMpRole(val: string): val is MpRole {
  return Object.prototype.hasOwnProperty.call(MP_ROLE_INFO, val);
}

export function sanitizeEnabledRoles(input?: string[] | null): MpRole[] {
  if (!input || !Array.isArray(input) || input.length === 0) return [...MP_ALL_ROLES];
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
  if (n - killers - neutrals <= killers && neutrals > 0) {
    const reduceBy = Math.min(neutrals, killers + 1 - (n - killers - neutrals));
    neutrals -= reduceBy;
  }
  if (n - killers - neutrals <= killers && killers > 1) {
    killers = Math.max(1, Math.floor((n - neutrals - 1) / 2));
  }
  const humans = Math.max(1, n - killers - neutrals);
  return { total: n, killers, neutrals, humans, killerPool: safeKillerPool, neutralPool, humanPool: safeHumanPool };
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
  const shuffledKillers = shuffleArr(comp.killerPool);
  for (let i = 0; i < comp.killers; i++) {
    if (i < shuffledKillers.length) picked.push(shuffledKillers[i]);
    else picked.push(comp.killerPool.includes("Killer") ? "Killer" : shuffledKillers[i % shuffledKillers.length]);
  }
  const shuffledNeutrals = shuffleArr(comp.neutralPool);
  for (let i = 0; i < comp.neutrals; i++) picked.push(shuffledNeutrals[i]);
  const hasWarga = comp.humanPool.includes("Warga");
  const specialHumans = shuffleArr(comp.humanPool.filter((r) => r !== "Warga"));
  const humanPicked: MpRole[] = [];
  const reserveWarga = hasWarga && comp.humans >= 4 ? Math.max(1, Math.floor(comp.humans - specialHumans.length)) : 0;
  const maxSpecials = Math.max(0, comp.humans - reserveWarga);
  for (let i = 0; i < Math.min(specialHumans.length, maxSpecials); i++) humanPicked.push(specialHumans[i]);
  while (humanPicked.length < comp.humans) {
    if (hasWarga) humanPicked.push("Warga");
    else humanPicked.push(shuffleArr(comp.humanPool)[0]);
  }
  picked.push(...humanPicked);
  return shuffleArr(picked.slice(0, comp.total));
}

export function validateRoleSelection(enabledRolesInput: string[]): { ok: true; roles: MpRole[] } | { ok: false; error: string } {
  const unique = Array.from(new Set(enabledRolesInput.filter(isValidMpRole)));
  const humans = unique.filter((r) => MP_ROLE_INFO[r].faction === "Human");
  const killers = unique.filter((r) => MP_ROLE_INFO[r].faction === "Killer");
  if (killers.length === 0) return { ok: false, error: "Minimal 1 peran fraksi Killer harus diaktifkan." };
  if (humans.length === 0) return { ok: false, error: "Minimal 1 peran fraksi Human harus diaktifkan." };
  return { ok: true, roles: unique };
}
