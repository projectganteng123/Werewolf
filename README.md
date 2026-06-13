# 🐺 Werewolf Kampung

Game Werewolf multiplayer real-time untuk **4–10 pemain** di satu lokasi. Setiap pemain membuka URL yang sama di HP masing-masing — tidak perlu host manusia, sistem yang mengatur role, fase malam/siang, pengumuman, dan kondisi menang.

**100% gratis:** Supabase free tier + Vercel free tier.

---

## Struktur Folder

```
werewolf/
├── index.html                  # Entry HTML (font + lang id)
├── package.json
├── vite.config.ts
├── tailwind.config.js          # Tema warna malam/siang
├── tsconfig.json
├── .env.example                # Template environment variable
├── supabase/
│   ├── schema.sql              # ⭐ SEMUA setup database + logika game (paste di SQL Editor)
│   └── test_game.sql           # Simulasi game penuh untuk verifikasi (opsional)
└── src/
    ├── main.tsx
    ├── App.tsx                 # Router berdasarkan status room
    ├── index.css               # Tema langit malam/siang, animasi
    ├── lib/
    │   ├── supabase.ts         # Client + helper RPC
    │   └── types.ts            # Tipe + info role (Bahasa Indonesia)
    ├── store/
    │   └── gameStore.ts        # Zustand (sesi di localStorage)
    ├── hooks/
    │   └── useRoom.ts          # Realtime + polling cadangan + timer
    └── components/
        ├── LandingPage.tsx     # Buat / masuk room
        ├── Lobby.tsx           # Daftar pemain, QR code, pengaturan admin
        ├── RoleReveal.tsx      # Lihat role privat
        ├── NightPhase.tsx      # Aksi malam per role
        ├── DayPhase.tsx        # Pengumuman pagi, diskusi, voting, aksi siang
        ├── GameOver.tsx        # Pemenang + reveal semua role
        ├── EventBanner.tsx     # Notifikasi kejadian
        └── Shared.tsx          # Timer, PlayerList, TargetPicker, Menyerah
```

---

## Cara Setup (±10 menit)

### 1. Buat project Supabase (gratis)

1. Daftar/masuk di [supabase.com](https://supabase.com) → **New Project** (pilih plan Free).
2. Tunggu project siap, lalu buka **SQL Editor** di menu kiri.
3. Salin **seluruh isi `supabase/schema.sql`** → paste → klik **Run**. Selesai — tabel, keamanan (RLS), dan seluruh logika game terpasang dalam satu kali jalan.
4. Buka **Settings → API**, catat dua nilai:
   - **Project URL** (contoh: `https://xxxx.supabase.co`)
   - **anon public key**

### 2. Jalankan lokal (opsional, untuk coba dulu)

```bash
cp .env.example .env       # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm install
npm run dev                # buka http://localhost:5173
```

Untuk tes multi-HP di jaringan lokal: `npm run dev -- --host` lalu buka IP laptop dari HP.

### 3. Deploy ke Vercel (gratis)

1. Push folder ini ke repository GitHub.
2. Masuk [vercel.com](https://vercel.com) → **Add New → Project** → import repo tadi.
3. Framework otomatis terdeteksi **Vite** (build `npm run build`, output `dist`) — biarkan default.
4. Di bagian **Environment Variables**, tambahkan:
   - `VITE_SUPABASE_URL` = Project URL Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon public key
5. Klik **Deploy**. Setelah selesai, bagikan URL-nya — pemain lain tinggal scan QR dari lobby.

---

## Cara Main Singkat

1. Satu orang klik **Buat Room**, lalu pemain lain scan QR / masukkan kode 6 karakter.
2. Admin bisa atur jumlah role sendiri, atau biarkan default (4–6 pemain → 1 werewolf, 7–10 → 2; vigilante sejumlah werewolf, jenis acak).
3. Tiap pemain melihat role-nya secara privat, lalu game berjalan otomatis: **Malam (90 dtk) → Pengumuman pagi → Diskusi (3 mnt) → Voting (90 dtk) → Malam berikutnya**, sampai ada pemenang.
4. Diskusi dan debat dilakukan langsung di dunia nyata — HP hanya untuk aksi rahasia dan voting.

---

## Keputusan Desain Penting

Spesifikasi memberi ruang interpretasi di beberapa titik. Keputusan yang diambil (demi gratis, mudah, dan adil):

1. **Logika server = Postgres functions (SECURITY DEFINER) di Supabase**, bukan Edge Functions. Cukup paste 1 file SQL, tidak perlu CLI/deploy terpisah, dan semua aksi tervalidasi di server (client tidak bisa curang).
2. **Role tersimpan di tabel terpisah (`player_private`) dengan RLS tertutup total.** Realtime hanya menyiarkan data publik (nama, hidup/mati), jadi role tidak mungkin bocor lewat network inspector. Akses role hanya lewat RPC dengan `player_id + secret` yang disimpan di localStorage tiap HP.
3. **Malam selesai cepat jika SEMUA aktor malam sudah submit** (werewolf + guardian + seeker + assassin yang masih punya aksi) — sedikit lebih ketat dari spec (yang hanya menyebut werewolf) agar guardian/seeker tidak terpotong waktunya.
4. **Beberapa werewolf memilih target berbeda** → korban dipilih acak di antara target yang disubmit.
5. **Raja vs Guardian:** eksekusi Raja adalah keputusan hukum, bukan serangan — perlindungan Guardian **tidak** menahannya. Namun perlindungan **menahan** day-kill werewolf/assassin ("serangan digagalkan!"). Eksekusi Raja langsung mengakhiri hari itu.
6. **Timer voting 90 detik** (spec tidak menentukan). Voting juga selesai cepat jika semua pemain hidup sudah memilih/abstain. Seri → tidak ada eksekusi.
7. **Sinkronisasi tahan banting di HP:** Supabase Realtime + polling cadangan 8 detik + refetch saat layar kembali aktif. Sesi tersimpan di localStorage, jadi refresh/HP terkunci tidak mengeluarkan pemain.
8. **Vote bisa diubah** selama fase voting masih berjalan. Perlindungan guardian terpakai saat submit dan berlaku malam itu + siang berikutnya.

---

## Verifikasi yang Sudah Dilakukan

- `npm run build` lulus (TypeScript + Vite, bundle ±403 KB).
- `schema.sql` dimuat bersih di PostgreSQL 16.
- `supabase/test_game.sql` mensimulasikan game penuh 5 pemain (semua role): guardian menyelamatkan korban wolf, seeker peek akurat, raja membatalkan vote, day-kill, hingga kemenangan werewolf — **semua assert lulus**.
