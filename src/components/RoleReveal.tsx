import { useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import { GAME_RULES, ROLE_INFO, type Role } from '../lib/types'

export default function RoleReveal({ onAck }: { onAck: () => void }) {
  const session = useGame((s) => s.session)
  const [role, setRole] = useState<Role | null>(null)
  const [showRules, setShowRules] = useState(false)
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
    <div className="sky-night flex min-h-dvh items-center justify-center px-6 py-10">
      <div className="relative z-10 w-full max-w-sm">
        {!role ? (
          <div className="text-center">
            <p className="mb-2 font-display text-3xl text-moon">Permainan dimulai</p>
            <p className="mb-8 text-night-400">
              Pastikan tidak ada yang melihat layarmu, lalu tekan tombol di bawah.
            </p>
            <button className="btn-primary w-full text-lg" onClick={() => void reveal()}>
              Lihat Rolemu
            </button>
            {error && <p className="mt-3 text-sm text-blood">{error}</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Kartu role */}
            <div className="card-night p-6 text-center">
              <p className="text-6xl">{info!.emoji}</p>
              <h1 className="mt-2 font-display text-5xl text-moon">{info!.nama}</h1>
              <p className="mb-3 mt-1 text-sm uppercase tracking-widest text-ember">{info!.tim}</p>
              <p className="text-night-200">{info!.ringkas}</p>
            </div>

            {/* Kemampuan */}
            <div className="card-night p-5 text-left">
              <h2 className="mb-2 font-display text-xl text-moon">Kemampuanmu</h2>
              <ul className="flex flex-col gap-2">
                {info!.kemampuan.map((k, i) => (
                  <li key={i} className="flex gap-2 text-sm leading-relaxed text-night-200">
                    <span className="text-ember">&rsaquo;</span>
                    <span>{k}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Tujuan */}
            <div className="card-night border border-ember/30 p-5 text-left">
              <h2 className="mb-1 font-display text-xl text-moon">🎯 Tujuanmu</h2>
              <p className="text-sm leading-relaxed text-night-200">{info!.tujuan}</p>
            </div>

            {/* Aturan main (bisa dibuka-tutup) */}
            <div className="card-night p-5 text-left">
              <button
                className="flex w-full items-center justify-between font-display text-xl text-moon"
                onClick={() => setShowRules((v) => !v)}
              >
                <span>📜 Aturan Main</span>
                <span className="text-ember">{showRules ? '−' : '+'}</span>
              </button>
              {showRules ? (
                <ul className="mt-3 flex flex-col gap-3">
                  {GAME_RULES.map((r, i) => (
                    <li key={i}>
                      <p className="text-sm font-semibold text-ember">{r.judul}</p>
                      <p className="text-sm leading-relaxed text-night-200">{r.isi}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-night-400">
                  Pemain baru? Ketuk untuk membaca cara bermain lengkap.
                </p>
              )}
            </div>

            <button className="btn-primary w-full text-lg" onClick={onAck}>
              Saya Mengerti, Mulai!
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
