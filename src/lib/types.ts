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

export const ROLE_INFO: Record<Role, { nama: string; tim: string; emoji: string; deskripsi: string }> = {
  werewolf: {
    nama: 'Werewolf', tim: 'Tim Serigala', emoji: '🐺',
    deskripsi:
      'Setiap malam kamu boleh membunuh satu pemain (atau lewati). Di siang hari kamu bisa membunuh secara terang-terangan — tapi semua orang akan tahu kamu pelakunya. Menangkan permainan dengan menyamai jumlah penduduk desa.',
  },
  villager: {
    nama: 'Warga Desa', tim: 'Tim Desa', emoji: '🧑‍🌾',
    deskripsi:
      'Kamu tidak punya kemampuan khusus. Gunakan mata, telinga, dan suaramu di voting siang hari untuk menemukan serigala sebelum terlambat.',
  },
  guardian: {
    nama: 'Guardian', tim: 'Tim Desa (Vigilante)', emoji: '🛡️',
    deskripsi:
      'Setiap malam kamu bisa melindungi satu pemain dari pembunuhan — perlindungan berlaku malam itu DAN siang berikutnya. Maksimal 3 kali sepanjang game, dan tidak boleh orang yang sama dua kali berturut-turut.',
  },
  seeker: {
    nama: 'Seeker', tim: 'Tim Desa (Vigilante)', emoji: '🔮',
    deskripsi:
      'Di malam ganjil (malam 1, 3, 5, ...) kamu bisa melihat role asli satu pemain. Hasilnya hanya kamu yang tahu.',
  },
  assassin: {
    nama: 'Assassin', tim: 'Tim Desa (Vigilante)', emoji: '🗡️',
    deskripsi:
      'Kamu punya 2 nyawa untuk dicabut sepanjang game — malam atau siang. Pembunuhan malam terlihat seperti kematian biasa; pembunuhan siang akan menyebut namamu. Pilih targetmu dengan bijak.',
  },
  raja: {
    nama: 'Raja', tim: 'Tim Desa (Vigilante)', emoji: '👑',
    deskripsi:
      'Sekali per siang kamu bisa: langsung mengeksekusi satu pemain tanpa voting, ATAU membatalkan hasil vote rakyat. Identitasmu rahasia sampai kamu menggunakan kekuasaanmu.',
  },
}
