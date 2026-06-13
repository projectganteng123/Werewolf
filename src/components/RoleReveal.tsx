import { useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import { ROLE_INFO, type Role } from '../lib/types'

export default function RoleReveal({ onAck }: { onAck: () => void }) {
  const session = useGame((s) => s.session)
  const [role, setRole] = useState<Role | null>(null)
  const [error, setError] = useState('')

  async function reveal() {
    if (!session) return
    try {
      const d = await rpc<{ role: Role }>('get_my_role', {
        p_player_id: session.player_id,
        p_secret: session.secret,
      })
      setRole(d.role)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const info = role ? ROLE_INFO[role] : null

  return (
    <div className="sky-night flex min-h-dvh items-center justify-center px-6">
      <div className="relative z-10 w-full max-w-sm text-center">
        {!role ? (
          <>
            <p className="mb-2 font-display text-3xl text-moon">Permainan dimulai</p>
            <p className="mb-8 text-night-400">
              Pastikan tidak ada yang melihat layarmu, lalu tekan tombol di bawah.
            </p>
            <button className="btn-primary w-full text-lg" onClick={() => void reveal()}>
              Lihat Rolemu
            </button>
            {error && <p className="mt-3 text-sm text-blood">{error}</p>}
          </>
        ) : (
          <div className="card-night p-6">
            <p className="text-6xl">{info!.emoji}</p>
            <h1 className="mt-2 font-display text-5xl text-moon">{info!.nama}</h1>
            <p className="mb-4 mt-1 text-sm uppercase tracking-widest text-ember">{info!.tim}</p>
            <p className="text-left leading-relaxed text-night-200">{info!.deskripsi}</p>
            <button className="btn-primary mt-6 w-full" onClick={onAck}>
              Mengerti
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
