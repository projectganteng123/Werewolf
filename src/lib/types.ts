export type RoomStatus = 'lobby' | 'night' | 'day' | 'ended'
export type Role = 'werewolf' | 'villager' | 'guardian' | 'seeker' | 'assassin' | 'raja'

export interface Room {
  id: string
  code: string
  status: RoomStatus
  sub_phase: 'discussion' | 'voting' | null
  phase_number: number
  phase_end_at: string | null
  settings: Record<string, number>
  winner: 'village' | 'werewolf' | 'none' | null
}

export interface Player {
  id: string
  room_id: string
  name: string
  is_alive: boolean
  is_admin: boolean
  joined_at: string
}

export interface GameEvent {
  id: string
  room_id: string
  phase: string | null
  event_type: string
  message: string
  created_at: string
}

export interface Session {
  room_id: string
  code: string
  player_id: string
  secret: string
  name: string
}

export interface MyPhaseState {
  role: Role
  abilities_left: Record<string, number>
  night_acted: boolean
  has_voted: boolean
  voted_for: string | null
  last_protected: string | null
  day_killed: boolean
  raja_used: boolean
}

export interface RoleDetail {
  nama: string
  tim: string
  emoji: string
  ringkas: string
  kemampuan: string[]
  tujuan: string
}

export const ROLE_INFO: Record<Role, RoleDetail> = {
  werewolf: {
    nama: 'Werewolf', tim: 'Tim Serigala', emoji: '🐺',
    ringkas: 'Pemangsa malam yang menyamar sebagai warga biasa.',
    kemampuan: [
      'Setiap malam boleh membunuh 1 pemain (atau melewati). Korbannya anonim — paginya warga hanya tahu siapa yang mati, bukan pelakunya.',
      'Di siang hari boleh membunuh terang-terangan, tapi semua orang akan melihat KAMU yang melakukannya.',
      'Jika ada beberapa werewolf, korban malam dipilih acak di antara target yang dikirim.',
    ],
    tujuan: 'Bertahan dan jumlah werewolf hidup menyamai jumlah warga non-serigala yang hidup.',
  },
  villager: {
    nama: 'Warga Desa', tim: 'Tim Desa', emoji: '🧑‍🌾',
    ringkas: 'Tidak punya kekuatan gaib — hanya akal dan suara.',
    kemampuan: [
      'Tidak punya aksi malam.',
      'Ikut berdiskusi dan memberi suara di siang hari untuk menggantung tersangka.',
    ],
    tujuan: 'Temukan dan singkirkan semua werewolf lewat voting sebelum kalah jumlah.',
  },
  guardian: {
    nama: 'Guardian', tim: 'Tim Desa (Vigilante)', emoji: '🛡️',
    ringkas: 'Pelindung desa yang menjaga nyawa orang lain.',
    kemampuan: [
      'Setiap malam boleh melindungi 1 pemain. Perlindungan berlaku malam itu DAN siang berikutnya.',
      'Maksimal 3 kali sepanjang permainan.',
      'Tidak boleh melindungi orang yang sama dua malam berturut-turut.',
      'Perlindungan menggagalkan pembunuhan werewolf/assassin, tetapi TIDAK menahan eksekusi Raja.',
    ],
    tujuan: 'Jaga warga penting tetap hidup hingga semua werewolf tersingkir.',
  },
  seeker: {
    nama: 'Seeker', tim: 'Tim Desa (Vigilante)', emoji: '🔮',
    ringkas: 'Peramal yang bisa mengintip jati diri orang.',
    kemampuan: [
      'Di malam ganjil (malam 1, 3, 5, ...) boleh melihat role asli 1 pemain.',
      'Hasilnya rahasia — hanya kamu yang tahu. Pakai untuk mengarahkan voting siang.',
    ],
    tujuan: 'Manfaatkan informasi rahasia untuk membantu desa menjatuhkan werewolf.',
  },
  assassin: {
    nama: 'Assassin', tim: 'Tim Desa (Vigilante)', emoji: '🗡️',
    ringkas: 'Pembunuh bayaran di pihak desa — mematikan tapi terbatas.',
    kemampuan: [
      'Punya total 2 pembunuhan sepanjang permainan, dipakai malam atau siang.',
      'Pembunuhan malam terlihat seperti kematian biasa (anonim).',
      'Pembunuhan siang terang-terangan — namamu akan terlihat semua orang.',
    ],
    tujuan: 'Habisi werewolf, tapi hati-hati jangan salah bunuh sesama warga.',
  },
  raja: {
    nama: 'Raja', tim: 'Tim Desa (Vigilante)', emoji: '👑',
    ringkas: 'Penguasa rahasia dengan satu keputusan besar tiap hari.',
    kemampuan: [
      'Sekali per siang boleh memilih salah satu: langsung mengeksekusi 1 pemain tanpa voting, ATAU membatalkan hasil vote rakyat.',
      'Eksekusi Raja langsung mengakhiri hari itu dan tidak bisa dihalangi Guardian.',
      'Identitasmu rahasia sampai kamu memakai kekuasaan ini.',
    ],
    tujuan: 'Gunakan wewenangmu di saat genting untuk menyelamatkan desa.',
  },
}

// Aturan umum yang ditampilkan ke semua pemain saat reveal role
export const GAME_RULES: { judul: string; isi: string }[] = [
  {
    judul: 'Alur permainan',
    isi: 'Permainan berputar: Malam → Pagi → Siang, terus berulang sampai satu tim menang.',
  },
  {
    judul: 'Malam (90 detik)',
    isi: 'Pemain dengan kemampuan malam beraksi diam-diam lewat HP masing-masing. Malam selesai lebih cepat bila semua sudah mengirim aksi.',
  },
  {
    judul: 'Pagi',
    isi: 'Diumumkan siapa yang tewas semalam — TANPA menyebut role-nya. Kalau ada yang terselamatkan, hanya disebut "seseorang diselamatkan".',
  },
  {
    judul: 'Siang & Voting',
    isi: 'Berdiskusi terbuka lalu memberi suara untuk menggantung satu orang. Kamu sudah boleh vote sejak diskusi; hari berakhir saat semua sudah vote atau waktu habis. Boleh abstain, dan suara seri = tidak ada yang dieksekusi.',
  },
  {
    judul: 'Bunuh siang itu terlihat',
    isi: 'Pembunuhan di SIANG hari (oleh werewolf, assassin, atau Raja) dilakukan terang-terangan: semua melihat SIAPA membunuh SIAPA. Pembunuhan MALAM bersifat anonim — paginya hanya korban yang diketahui.',
  },
  {
    judul: 'Cara menang',
    isi: 'Tim Desa menang bila semua werewolf mati. Tim Serigala menang bila jumlah werewolf hidup sudah menyamai jumlah pemain non-serigala yang hidup.',
  },
  {
    judul: 'Jaga rahasia',
    isi: 'Role kamu rahasia — jangan tunjukkan layar ke siapa pun. Kalau tidak sengaja keluar, masuk lagi dengan kode room + nama yang sama persis.',
  },
]
