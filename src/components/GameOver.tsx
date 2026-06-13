import { useEffect, useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import { ROLE_INFO, type Role } from '../lib/types'

interface Result {
  winner: 'village' | 'werewolf' | 'none'
  players: { name: string; role: Role; is_alive: boolean }[]
}

export default function GameOver() {
  const { session, room, reset } = useGame()
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!room) return
    void rpc<Result>('get_game_result', { p_room_id: room.id })
      .then(setResult)
      .catch(() => {})
  }, [room?.id])

  async function playAgain() {
    if (!session) return
    setBusy(true)
    setError('')
    try {
      await rpc('restart_game', { p_player_id: session.player_id, p_secret: session.secret })
      // Room kembali ke 'lobby' lewat realtime → App otomatis menampilkan Lobby.
      // Tidak perlu reset sesi; semua pemain tetap di room yang sama.
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const winner = result?.winner ?? room?.winner
  const headline =
    winner === 'village' ? { t: 'Desa Menang!', e: '🌾', d: 'Semua serigala telah dimusnahkan.' } :
    winner === 'werewolf' ? { t: 'Serigala Menang!', e: '🐺', d: 'Desa telah jatuh ke dalam kegelapan.' } :
    { t: 'Permainan Berakhir', e: '🏳️', d: 'Diakhiri atas kesepakatan bersama.' }

  return (
    <div className="sky-night min-h-dvh px-5 py-10">
      <div className="relative z-10 mx-auto flex max-w-sm flex-col gap-6 text-center">
        <p className="text-6xl">{headline.e}</p>
        <h1 className="font-display text-5xl text-moon">{headline.t}</h1>
        <p className="text-night-400">{headline.d}</p>

        <section className="card-night p-5 text-left">
          <h2 className="mb-3 font-display text-2xl text-moon">Identitas Terungkap</h2>
          {!result ? (
            <p className="pulse-soft text-night-400">Memuat...</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {result.players.map((p, i) => (
                <li key={i} className="flex items-center justify-between rounded-lg bg-night-800 px-3 py-2">
                  <span className={p.is_alive ? '' : 'opacity-60 line-through'}>
                    {p.is_alive ? '🙂' : '💀'} {p.name}
                  </span>
                  <span className="text-sm text-ember">
                    {ROLE_INFO[p.role].emoji} {ROLE_INFO[p.role].nama}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && <p className="text-sm text-blood">{error}</p>}

        <button className="btn-primary text-lg" disabled={busy} onClick={() => void playAgain()}>
          {busy ? 'Menyiapkan room...' : '🔄 Main Lagi (room sama)'}
        </button>
        <p className="-mt-3 text-xs text-night-400">
          Semua pemain kembali ke lobby room ini. Admin bisa langsung memulai ronde baru.
        </p>
        <button className="text-sm text-night-400 underline" onClick={reset}>
          Keluar room
        </button>
      </div>
    </div>
  )
}
