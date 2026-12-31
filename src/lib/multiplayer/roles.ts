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
  | "Warga"
  | "Mayor"
  | "Sheriff"
  | "Warden"
  | "Seer"
  | "Doctor"
  | "Witch"
  | "Spy"
  | "Agent"
  | "Nezha"
  | "Hero"
  | "Baiter"
  | "Veteran"
  | "Samurai"
  | "Engineer"
  | "Judge"
  | "Guardian"
  | "Angel"
  | "King"
  | "Queen"
  | "Police"
  | "Alchemist"
  | "Dictator"
  | "Swapper"
  | "Hunter"
  | "Detective"
  | "Investigator"
  | "Hanami"
  | "Jack"
  | "Killer"
  | "Corruptor"
  | "Imitator"
  | "Flashbang"
  | "Bunglon"
  | "Shadow"
  | "Nathanael"
  | "Dementor"
  | "Keichiro"
  | "Starzi"
  | "Lilith"
  | "Julius"
  | "Oyen"
  | "Warlock"
  | "Ninja"
  | "Colector"
  | "Necromancer"
  | "Janitor"
  | "Dragon Master"
  | "Hypnotist"
  | "Kaiju"
  | "Jester"
  | "Survivor"
  | "Arsonist"
  | "Traitor"
  | "Phantom"
  | "Ghoul"
  | "Pedro"
  | "Lawyer"
  | "Executioner"
  | "Amnesiac"
  | "Kaitou"
  | "Serial Killer"
  | "Cupid"
  | "Bee"
  | "Bomber"
  | "Gambler";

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
  Warga: { name: "Warga", icon: "🧑", faction: "Human", summary: "Tidak memiliki skill apapun. Mengandalkan analisis diskusi dan voting.", nightAction: null, targetMode: "NONE", priority: 99 },
  Mayor: { name: "Mayor", icon: "🎖️", faction: "Human", summary: "Di awal permainan Mayor memiliki 2 vote tambahan; saat Mayor memiliki banyak vote maka Mayor dapat memberikan banyak vote berkali-kali dalam 1 sesi voting sampai habis. Khusus Mayor, saat voting juga tersedia tombol Simpan Vote di samping kanan Skip Vote untuk menambah +1 vote tambahan (dihitung sebagai Skip Vote).", nightAction: null, targetMode: "NONE", priority: 99 },
  Sheriff: { name: "Sheriff", icon: "🤠", faction: "Human", summary: "Menembak 1 pemain setiap malam. Jika tembakan benar (bukan Human) maka target tereliminasi, tapi jika menembak Human maka Sheriff tereliminasi.", nightAction: "SHOOT", targetMode: "ALIVE_OTHER", priority: 50 },
  Warden: { name: "Warden", icon: "⛓️", faction: "Human", summary: "Mengunci 1 pemain ke dalam kurungan saat siang hari (pemain dikurung tidak dapat menggunakan skill apapun). Warden dapat memilih menghukum atau membebaskannya jika Warden menghukum warga maka skill Warden hilang; jika Warden mati maka pemain dikurung dibebaskan.", nightAction: "BLOCK", targetMode: "ALIVE_OTHER", priority: 12 },
  Seer: { name: "Seer", icon: "🧿", faction: "Human", summary: "Meramal 1 pemain setiap malam (3x pakai), hanya mengetahui fraksi pemain tanpa mengetahui peran asli.", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 25, chargesLabel: "3x Ramal" },
  Doctor: { name: "Doctor", icon: "💉", faction: "Human", summary: "Dapat menghidupkan 1 pemain kapanpun (Malam, Siang, maupun Voting) dengan batas 2x pakai.", nightAction: "REVIVE", targetMode: "DEAD_UN_CLEANED", priority: 40, chargesLabel: "2x Revive" },
  Witch: { name: "Witch", icon: "🧪", faction: "Human", summary: "Memiliki 2 ramuan untuk menyembuhkan 1 pemain atau meracuni 1 pemain.", nightAction: "WITCH", targetMode: "ALIVE_ANY", priority: 35, chargesLabel: "2x Ramuan" },
  Spy: { name: "Spy", icon: "🕶️", faction: "Human", summary: "Tampilan Spy dilihat sebagai Killer dan nama Killer random di semua Killer dan dapat dibunuh oleh Killer, sebagai gantinya Spy dapat 1x pakai membunuh pemain dengan peluang berhasil 20% serta identitas terungkap di semua pemain.", nightAction: "SPY_KILL", targetMode: "ALIVE_OTHER", priority: 56, chargesLabel: "1x Bunuh (20%)" },
  Agent: { name: "Agent", icon: "🗂️", faction: "Human", summary: "Selesaikan 3 Tugas di siang hari. Setelah menyelesaikan, salah satu Killer (60%) atau Netral (40%) akan terungkap di siang hari dan diperlihatkan ke semua pemain saat diskusi, serta mendapatkan shield setiap menyelesaikan 1 tugas.", nightAction: "TASK", targetMode: "SELF", priority: 26, chargesLabel: "3x Tugas" },
  Nezha: { name: "Nezha", icon: "🔥", faction: "Human", summary: "Skill aktif saat Nezha tervoting keluar: Nezha dapat memilih membakar pemain yang voting terbanyak pada dirinya (atau batalkan), dan Nezha sendiri akan mati terbakar juga.", nightAction: null, targetMode: "NONE", priority: 99 },
  Hero: { name: "Hero", icon: "🦸", faction: "Human", summary: "Mengetahui tersisa berapa Human saat tersisa 8 pemain, kebal serangan apapun saat tersisa 6 pemain, kebal serangan hilang tapi dapat membunuh 1 pemain saat tersisa 4 pemain. Skill tidak aktif saat tersisa 10 pemain.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 48 },
  Baiter: { name: "Baiter", icon: "🪤", faction: "Human", summary: "Gunakan Skill Bait (3x pakai) di malam hari untuk menjebak pemain yang menggunakan skill pada dirinya sehingga Baiter tereliminasi, sementara pelaku terjebak (tidak bisa pakai skill & voting selama 2 malam) dan terungkap ke semua pemain. Bisa menjebak lebih dari 1 pemain.", nightAction: "ALERT", targetMode: "SELF", priority: 15, chargesLabel: "3x Jebak" },
  Veteran: { name: "Veteran", icon: "🎖️", faction: "Human", summary: "Saat skill aktif, membunuh siapapun yang menggunakan skill pada Veteran dan dapat menggunakan 3x pakai.", nightAction: "ALERT", targetMode: "SELF", priority: 15, chargesLabel: "3x Siaga" },
  Samurai: { name: "Samurai", icon: "⚔️", faction: "Human", summary: "Menggunakan skill 'Tangkis' dapat menangkis serangan apapun selama semalam, setiap berhasil menangkis mendapatkan 1 Point Parry. Kumpulkan 3 Point Parry untuk menangkis semua serangan apapun kepada semua pemain termasuk diri sendiri. Jika berhasil menangkis, tidak memasuki cooldown; jika gagal menangkis, cooldown 60 detik.", nightAction: "ALERT", targetMode: "SELF", priority: 14 },
  Engineer: { name: "Engineer", icon: "🔧", faction: "Human", summary: "Memperbaiki sistem saat terjadi error sehingga kembali normal seperti biasa (perbaiki sistem digunakan 2x pakai). Gunakan ventilasi selama 15 detik untuk menyembunyikan diri sendiri guna menghindari serangan dan cooldown 1 malam.", nightAction: "VEST", targetMode: "SELF", priority: 20, chargesLabel: "2x Ventilasi" },
  Judge: { name: "Judge", icon: "⚖️", faction: "Human", summary: "Memilih 2 pemain secara berurutan sebagai terdakwa saat voting; semua pemain hanya bisa voting 2 terdakwa dan tidak dapat melakukan skip. Judge tidak dapat dijadikan terdakwa. Tampilan berubah setelah memilih 2 pemain dan menampilkan 2 terdakwa yang harus divoting. Skill hanya bisa dipakai 1x pakai setiap permainan.", nightAction: null, targetMode: "NONE", priority: 99 },
  Guardian: { name: "Guardian", icon: "🛡️", faction: "Human", summary: "Memberikan perisai sekali serang kepada diri sendiri atau pemain lain hingga voting berakhir dan dapat diberikan lagi. Jika Guardian mati maka perisai hilang.", nightAction: "SHIELD", targetMode: "ALIVE_ANY", priority: 20 },
  Angel: { name: "Angel", icon: "👼", faction: "Human", summary: "Aktif setelah Angel tereliminasi: dapat melindungi 1 pemain hidup dengan shield permanen yang bertahan sampai akhir permainan, dan dapat memberikan shield lagi setelah shield hancur.", nightAction: "SHIELD", targetMode: "ALIVE_OTHER", priority: 20 },
  King: { name: "King", icon: "👑", faction: "Human", summary: "Menjadikan 2 pemain sebagai kesatria secara berurutan di siang hari. Jika nyawa raja terancam maka kesatria mati terlebih dahulu melindungi raja, selain itu kesatria memiliki 1 voting tambahan permanen sampai permainan berakhir.", nightAction: "SHIELD", targetMode: "ALIVE_OTHER", priority: 21, chargesLabel: "2x Kesatria" },
  Queen: { name: "Queen", icon: "👸", faction: "Human", summary: "Memberikan hak khusus kebal voting kepada diri sendiri atau pemain lain selama semalam (3x pakai).", nightAction: "IMMUNE", targetMode: "ALIVE_ANY", priority: 21, chargesLabel: "3x Kebal Vote" },
  Police: { name: "Police", icon: "🚓", faction: "Human", summary: "Memblokir 1 pemain agar tidak dapat menggunakan skill apapun atau aktivitas saat malam hari tersebut.", nightAction: "BLOCK", targetMode: "ALIVE_OTHER", priority: 10 },
  Alchemist: { name: "Alchemist", icon: "⚗️", faction: "Human", summary: "Meracik 3x pakai ramuan untuk membatalkan efek apapun kepada diri sendiri atau pemain lain seperti minyak, kurungan, hak khusus, kesatria, dan lain-lain.", nightAction: "CLEANSE", targetMode: "ALIVE_ANY", priority: 18, chargesLabel: "3x Ramuan" },
  Dictator: { name: "Dictator", icon: "🏛️", faction: "Human", summary: "Voting 1 pemain dengan menggunakan 1x pakai hak khusus; semua pemain tidak dapat voting dan hanya Dictator yang voting 1 pemain. Dictator mendapatkan perisai setelah menggunakan skill.", nightAction: null, targetMode: "NONE", priority: 99 },
  Swapper: { name: "Swapper", icon: "🔄", faction: "Human", summary: "Setelah voting selesai, Swapper diberi waktu 15 detik untuk memindahkan voting di antara 2 pemain atau abaikan serta memperlihatkan hasil voting semua pemain (2x pakai).", nightAction: null, targetMode: "NONE", priority: 99 },
  Hunter: { name: "Hunter", icon: "🏹", faction: "Human", summary: "Setelah Hunter mati, Hunter diberi waktu 20 detik untuk menembak 1 pemain. Hunter tidak bisa menembak jika diracuni.", nightAction: "SHOOT", targetMode: "ALIVE_OTHER", priority: 52, chargesLabel: "1x Balas" },
  Detective: { name: "Detective", icon: "🕵️", faction: "Human", summary: "Mengamati 1 pemain setiap malam dan mengidentifikasi 1 mayat di siang hari; mayat akan teridentifikasi setelah menunggu 2 malam dan hasilnya menunjukkan korban dibunuh oleh sang pelaku maka Detective dapat mengungkapkan 1 pemain sebagai Killer/Netral kepada semua pemain (maksimal 2 mayat).", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 25, chargesLabel: "3x Amati" },
  Investigator: { name: "Investigator", icon: "📋", faction: "Human", summary: "Membuka dan mencatat buku kejadian pembunuhan, bukti, korban dan pelaku dicurigai. Semua pemain dapat melihat buku Investigator ketika ada peran Investigator dalam permainan.", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 25 },
  Hanami: { name: "Hanami", icon: "🌸", faction: "Human", summary: "Memundurkan waktu secara paksa selama 20 detik, skill ini siap kapanpun. Setelah menggunakan skill akan memasuki cooldown 35 detik (dibatasi 3x pakai).", nightAction: null, targetMode: "NONE", priority: 99 },
  Jack: { name: "Jack", icon: "🎲", faction: "Human", summary: "Dapat menebak 1 peran pemain setiap malam (dari daftar peran Killer dan Netral yang ada di match) dengan peluang selamat 70%; jika tebakan benar maka pemain tereliminasi, tapi jika salah maka Jack tereliminasi.", nightAction: "GAMBLE", targetMode: "ALIVE_OTHER", priority: 54 },
  Killer: { name: "Killer", icon: "🔪", faction: "Killer", summary: "Membunuh 1 pemain setiap malam.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Corruptor: { name: "Corruptor", icon: "👾", faction: "Killer", summary: "Membunuh 1 pemain setiap malam atau membuat semua tampilan pemain non-Killer menjadi Glitch layar kapan saja serta terkena Silence tidak dapat menggunakan skill selama 5 detik; setelah menggunakan skill memasuki Cooldown 60 detik dan siap pakai kapanpun.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Imitator: { name: "Imitator", icon: "🪆", faction: "Killer", summary: "Membunuh 1 pemain setiap malam sekaligus mengubah pemain yang dibunuh menjadi Boneka Pemain hidup selama 35 detik, berbicara seperti boneka memberikan clue palsu saat diskusi tapi tidak bisa voting. Boneka Pemain mati jadi mayat setelah divoting atau terkena skill pemain lain (tanpa notifikasi kematian saat diubah menjadi boneka). Cooldown 60 detik.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Flashbang: { name: "Flashbang", icon: "💥", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dan melemparkan flashbang selama 5 detik untuk membutakan semua pemain dengan layar full putih bersinar dan terkena efek silence tidak dapat menggunakan skill selama 3 detik setelah efek flashbang berakhir kecuali Killer; setelah menggunakan skill flashbang akan mengalami Cooldown 60 detik.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Bunglon: { name: "Bunglon", icon: "🦎", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dan dapat menghilang selama 15 detik untuk menghindari serangan maupun voting (skill siap digunakan). Gunakan Camouflage selama 15 detik dengan cooldown 45 detik; tampilan diri sendiri hilang sementara.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Shadow: { name: "Shadow", icon: "👤", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dan gunakan 3x pakai Shadow Cloud setelah voting berakhir (efek Shadow Cloud berakhir saat diskusi). Shadow Cloud membuat sebagian tampilan layar pemain menjadi gelap dan mengubah nama pemain menjadi Shadow.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Nathanael: { name: "Nathanael", icon: "🌑", faction: "Killer", summary: "Membunuh 1 pemain setiap malam ATAU menggunakan skill 3x pakai di malam hari (membuat semua pemain menjadi anonim termasuk chat dan mengunci skill non-Killer hingga malam berikutnya berakhir, dengan efek visual & suara khusus).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Dementor: { name: "Dementor", icon: "👻", faction: "Killer", summary: "Dapat membunuh 1 pemain setiap malam, merasuki 1x pakai kepada mayat untuk bangkit kembali dan skill aktif setelah tereliminasi (tanpa notifikasi publik); setelah bangkit, Dementor hanya dapat membunuh 1x pakai di malam hari.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Keichiro: { name: "Keichiro", icon: "🎯", faction: "Killer", summary: "Dapat membunuh 1 pemain setiap malam ATAU menebak 1 peran pemain (dari daftar peran yang ada di match) dengan peluang 75% selamat jika salah menebak; tebakan benar target tereliminasi, jika salah Keichiro tereliminasi.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Starzi: { name: "Starzi", icon: "⭐", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dan menghentikan diskusi dan voting secara paksa serta mengetahui 1 peran pemain secara acak. Skill aktif di siang hari (3x pakai; pemakaian ke-3 mengungkap identitas Starzi).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Lilith: { name: "Lilith", icon: "🦇", faction: "Killer", summary: "Membunuh 1 pemain setiap malam ATAU merekrut 1 pemain (hanya 1x rekrut) menjadi Familiar Lilith (membunuh tiap malam peluang berhasil 10% dan ada kemungkinan gagal, mati bersama Lilith, tidak bisa voting tapi kebal voting dan terlihat semua pemain).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Julius: { name: "Julius", icon: "👁️", faction: "Killer", summary: "Membunuh 1 pemain setiap malam sekaligus mendapatkan 1x pakai skill dari pemain yang dibunuh Julius (aktif sesuai fase: Malam/Siang/Voting/Kapan Saja). Skill yang tidak dapat dipakai Julius: Warga, Mayor, Jester, Phantom, Angel, Investigator, Dementor, Executioner, Oyen, Lawyer, Kaitou, Cupid, Bee, Lilith, Imitator, Necromancer, Hypnotist, Kaiju, Agent, Gambler, dan Julius.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Oyen: { name: "Oyen", icon: "🐈", faction: "Killer", summary: "Membunuh 1 pemain setiap malam dengan target peran acak dan berganti setiap target mati (hanya mengetahui peran target). Jika membunuh peran target dengan benar, mendapatkan peluang 45% membunuh 2 pemain berurutan dengan waktu 20 detik tambahan; jika salah membunuh target, peluang berkurang 5% hingga batas maksimal 10% dan tidak dapat berkurang lagi.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Warlock: { name: "Warlock", icon: "🔮", faction: "Killer", summary: "Dapat menggunakan skill dalam kondisi apapun: membunuh 1 pemain setiap malam ATAU menandai 1 pemain di malam hari lalu kendalikan 1 pemain kapan saja selama 15 detik, pemain dikendalikan tidak dapat menggunakan skill atau chat. Saat Warlock mengendalikan 1 pemain untuk membunuh 1 pemain lain atau menggunakan skill pemain dikendalikan tapi tidak semua skill bisa digunakan pada siang atau malam hari dan hanya bisa digunakan tergantung situasi.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Ninja: { name: "Ninja", icon: "🥷", faction: "Killer", summary: "Membunuh 1 pemain dengan 3x serangan sekaligus sehingga menghancurkan perisai.", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Colector: { name: "Colector", icon: "💰", faction: "Killer", summary: "Membunuh 1 pemain setiap malam ATAU menandai 1 pemain setiap malam dan mengaktifkan Tagihan Serakah (anonim 10 detik: target tertandai harus membunuh 1 pemain atau tereliminasi).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Necromancer: { name: "Necromancer", icon: "⚰️", faction: "Killer", summary: "Membunuh 1 pemain setiap malam ATAU hanya membangkitkan 1x Killer yang sudah tereliminasi dan akan bangkit setelah malam berikutnya (notifikasi terlihat semua pemain saat Killer bangkit dan identitas terbongkar).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  Janitor: { name: "Janitor", icon: "🧹", faction: "Killer", summary: "Membunuh 1 pemain setiap malam (tidak dapat membunuh saat masih ada rekan Killer hidup) ATAU membersihkan 1 mayat baru mati diberi waktu 15 detik setelah malam berakhir sehingga tidak dapat dihidupkan Doctor, dimakan Ghoul, diidentifikasi Detective, serta menghilangkan identitas mayat (Cooldown 1 malam setelah membersihkan mayat).", nightAction: "KILL", targetMode: "ALIVE_NON_KILLER", priority: 60 },
  "Dragon Master": { name: "Dragon Master", icon: "🐉", faction: "Neutral", summary: "Flip koin setiap malam untuk memilih: jika Kepala Naga (peluang 50%) maka dapat menyerang 1x pemain dengan peluang 50% berhasil dan ada kemungkinan gagal; jika perisai (peluang 50%) mendapatkan perisai 1x serang untuk menangkis serangan. Serangan Dragon Master lebih cepat dari siapapun, setiap 1 kegagalan peluang menyerang akan menaikkan 5% keberhasilan menembak dan akan direset ulang setelah berhasil. Menang sendiri dengan menyingkirkan semua pemain.", nightAction: "DRAGON", targetMode: "ALIVE_OTHER", priority: 22 },
  Hypnotist: { name: "Hypnotist", icon: "🌀", faction: "Neutral", summary: "Membunuh 1 pemain setiap malam ATAU merekrut 1x pemain diam-diam untuk dijadikan sebagai Minion (Minion dapat membunuh 1 pemain setiap malam tapi tidak dapat menggunakan skill peran sebelumnya). Serangan Hypnotist/Minion tidak cepat ataupun lambat; Hypnotist & Minion menang bersama.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 45 },
  Kaiju: { name: "Kaiju", icon: "🦖", faction: "Neutral", summary: "Singkirkan semua pemain atau tersisa 1 Human untuk menang. Menghancurkan 1 kota di malam hari dan siang hari (+1 Evolution Point, tidak berlaku saat voting). Kumpulkan 5 Evolution Point untuk membuka tombol Titan Kaiju dan membunuh 3 pemain berurutan.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 42 },
  Jester: { name: "Jester", icon: "🤡", faction: "Neutral", summary: "Menang setelah divoting keluar (jika mati di malam hari tidak dihitung menang). Dapat mengamati 1 pemain setiap malam untuk mengetahui aktivitasnya (2x pakai).", nightAction: "INSPECT", targetMode: "ALIVE_OTHER", priority: 28, chargesLabel: "2x Amati" },
  Survivor: { name: "Survivor", icon: "🎒", faction: "Neutral", summary: "Bertahan hidup hingga akhir permainan; dapat menggunakan 3x perisai berurutan untuk menghindari serangan setiap malam.", nightAction: "VEST", targetMode: "SELF", priority: 20, chargesLabel: "3x Rompi" },
  Arsonist: { name: "Arsonist", icon: "🛢️", faction: "Neutral", summary: "Memberikan 1 minyak kepada 1 pemain berurutan setiap malam dan diskusi, dapat membakar seluruh pemain jika sudah diberi minyak kepada semua pemain hidup untuk menang. Skill membakar aktif setelah memberikan semua pemain minyak.", nightAction: "DOUSE", targetMode: "ALIVE_OTHER", priority: 38 },
  Traitor: { name: "Traitor", icon: "🎭", faction: "Neutral", summary: "Membunuh 1x pemain di malam hari untuk berpihak ke Killer meskipun mati, atau tidak membunuh sama sekali untuk berpihak ke Human meskipun mati.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 58 },
  Phantom: { name: "Phantom", icon: "🌫️", faction: "Neutral", summary: "Selesaikan 3x tugas setiap malam lalu mati dengan cara apapun untuk menang (kalah jika mati sebelum menyelesaikan tugas).", nightAction: "TASK", targetMode: "SELF", priority: 27, chargesLabel: "3x Tugas" },
  Ghoul: { name: "Ghoul", icon: "🧟", faction: "Neutral", summary: "Makan 3 mayat berurutan setiap malam untuk menang; setiap makan memberikan notifikasi sisa mayat serta peluang 15% mendapatkan perisai 1x serang.", nightAction: "EAT", targetMode: "DEAD_UN_CLEANED", priority: 41, chargesLabel: "3 Mayat" },
  Pedro: { name: "Pedro", icon: "🐊", faction: "Neutral", summary: "Menelan 1 pemain hidup setiap malam; pemain ditelan tidak dapat menggunakan skill/chat/voting namun terlihat semua pemain dan mati dicerna malam berikutnya. Menang saat tersisa 1 Human dan Pedro. Jika Pedro mati saat sedang menelan pemain, maka pemain ditelan akan terbebas setelah Pedro tereliminasi.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 32 },
  Lawyer: { name: "Lawyer", icon: "💼", faction: "Neutral", summary: "Nama Client hanya terlihat oleh Lawyer (Client tidak melihat siapa Lawyer). Beri perisai kepada diri sendiri atau Client di malam hari; setiap kali shield pecah karena serangan mendapatkan +1 Law Point. Kumpulkan 3 Law Point untuk menjadi True Law (dapat membunuh 1 pemain setiap malam & menang bersama Client).", nightAction: "SHIELD", targetMode: "ALIVE_ANY", priority: 21 },
  Executioner: { name: "Executioner", icon: "🪓", faction: "Neutral", summary: "Membunuh 1 pemain setiap malam; bunuh target Peran spesifik untuk menang, namun jika salah membunuh target Peran maka Executioner tereliminasi tapi dengan peluang selamat 90% dan jika salah, peluang berkurang 15% setiap kesalahan. Pemain salah target Executioner tidak akan mati, hanya target Executioner yang mati setelah dibunuh Executioner. Target bisa berubah jika target yang ingin dibunuh tereliminasi duluan.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 55 },
  Amnesiac: { name: "Amnesiac", icon: "❓", faction: "Neutral", summary: "Tandai 1 pemain di siang hari dan jika pemain itu mati maka Amnesiac akan mengambil skill dan kondisi menang dari mayat, jika pemain itu tidak mati maka Amnesiac tandai ulang 1 pemain di siang hari.", nightAction: "COPY", targetMode: "DEAD_UN_CLEANED", priority: 70 },
  Kaitou: { name: "Kaitou", icon: "🎩", faction: "Neutral", summary: "Mencuri 1x peran pemain (skill & kondisi menang menjadi milikmu) dan target tertukar menjadi Kaitou. Kaitou tidak bisa menang dan akan mati jika mencuri peran Killer. Setelah permainan berakhir, samping peran Kaitou curi ada 'ex Kaitou' dan samping korban ada 'ex peran dicuri'.", nightAction: "SWAP", targetMode: "ALIVE_OTHER", priority: 16, chargesLabel: "1x Curi" },
  "Serial Killer": { name: "Serial Killer", icon: "🩸", faction: "Neutral", summary: "Membunuh 1 pemain setiap malam dengan prioritas tertinggi. Menang saat jumlah seimbang sama 1 Human dan tidak ada Killer tersisa.", nightAction: "KILL", targetMode: "ALIVE_OTHER", priority: 30 },
  Cupid: { name: "Cupid", icon: "💘", faction: "Neutral", summary: "Memilih 2 pemain berurutan menjadi pasangan; Cupid menang bersama pasangan menang, mati bersama jika salah satu mati (kecuali Cupid). Cooldown memilih pasangan 30 detik; pemain dijadikan pasangan terlihat pada pemain dijadikan pasangan setelah Cupid menjadikan 2 pasangan dengan notifikasi tersembunyi. Cupid hanya menjadikan 2 pemain jadi pasangan, jika salah satu pasangan mati sebelum dijadikan pasangan maka skill Cupid direset.", nightAction: "LINK", targetMode: "ALIVE_OTHER", priority: 23, chargesLabel: "2 Pasangan" },
  Bee: { name: "Bee", icon: "🐝", faction: "Neutral", summary: "Merasuki 1 pemain; setelah merasuki, Bee tidak terlihat di tampilan permainan (muncul notifikasi) hingga pemain dirasuki mati. Setelah merasuki, Bee memberikan buff 1x voting tambahan dan shield 1x serang (3x pakai) serta menang bersama pemain yang dirasuki.", nightAction: "POSSESS", targetMode: "ALIVE_OTHER", priority: 24, chargesLabel: "1x Rasuki" },
  Bomber: { name: "Bomber", icon: "💣", faction: "Neutral", summary: "Taruh bom 1x pakai setiap diskusi dan dapat taruh bom kembali ke pemain lain; skill meledakkan pemain aktif setelah menaruh bom pada 1 pemain.", nightAction: "BOMB", targetMode: "ALIVE_OTHER", priority: 36 },
  Gambler: { name: "Gambler", icon: "🎰", faction: "Neutral", summary: "Menebak 1x peran pemain setiap malam (dari daftar peran yang ada di match) sampai berhasil menebak 2 peran pemain dengan peluang selamat 80%; tebakan benar target tereliminasi, jika salah Gambler tereliminasi.", nightAction: "GAMBLE", targetMode: "ALIVE_OTHER", priority: 53 },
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
