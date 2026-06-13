import { useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'

const ROLE_LABELS: Record<string, string> = {
  werewolf: '🐺 Werewolf',
  guardian: '🛡️ Guardian',
  seeker: '🔮 Seeker',
  assassin: '🗡️ Assassin',
  raja: '👑 Raja',
}

export default function Lobby() {
  const { session, players, reset } = useGame()
  const me = players.find((p) => p.id === session?.player_id)
  const isAdmin = !!me?.is_admin
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [custom, setCustom] = useState(false)
  const [counts, setCounts] = useState<Record<string, number>>({
    werewolf: 1, guardian: 0, seeker: 0, assassin: 0, raja: 0,
  })

  const joinUrl = useMemo(
    () => `${window.location.origin}${window.location.pathname}?code=${session?.code ?? ''}`,
    [session?.code],
  )

  const total = players.length
  const special = Object.values(counts).reduce((a, b) => a + b, 0)
  const villagers = total - special
  const canStart = total >= 4 && total <= 10 && (!custom || (villagers >= 0 && counts.werewolf >= 1))

  async function start() {
    if (!session) return
    setError('')
    setBusy(true)
    try {
      await rpc('start_game', {
        p_player_id: session.player_id,
        p_secret: session.secret,
        p_settings: custom ? counts : {},
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function bump(role: string, d: number) {
    setCounts((c) => {
      const max = role === 'raja' ? 1 : role === 'werewolf' ? 3 : 4
      const min = role === 'werewolf' ? 1 : 0
      return { ...c, [role]: Math.min(max, Math.max(min, (c[role] ?? 0) + d)) }
    })
  }

  return (
    <div className="sky-night min-h-dvh px-5 py-8">
      <div className="relative z-10 mx-auto flex max-w-sm flex-col gap-5">
        <header className="text-center">
          <p className="text-sm uppercase tracking-widest text-night-400">Kode Room</p>
          <p className="font-mono text-5xl font-bold tracking-[0.25em] text-moon">
            {session?.code}
          </p>
        </header>

        <div className="card-night flex flex-col items-center gap-3 p-5">
          <div className="rounded-xl bg-moon p-3">
            <QRCodeSVG value={joinUrl} size={148} bgColor="#E8E4D8" fgColor="#0B0F22" />
          </div>
          <p className="text-center text-sm text-night-400">
            Pindai untuk bergabung, atau bagikan kode di atas
          </p>
        </div>

        <section className="card-night p-5">
          <h2 className="mb-3 font-display text-2xl text-moon">
            Pemain <span className="text-ember">{total}</span>/10
          </h2>
          <ul className="flex flex-col gap-2">
            {players.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg bg-night-800 px-3 py-2">
                <span>
                  {p.name}
                  {p.id === session?.player_id && <span className="text-night-400"> (kamu)</span>}
                </span>
                {p.is_admin && <span className="text-xs text-ember">ADMIN</span>}
              </li>
            ))}
          </ul>
          {total < 4 && (
            <p className="mt-3 text-sm text-night-400">Butuh minimal 4 pemain untuk mulai.</p>
          )}
        </section>

        {isAdmin && (
          <section className="card-night p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-2xl text-moon">Pengaturan Role</h2>
              <button
                className="text-sm text-ember underline"
                onClick={() => setCustom((v) => !v)}
              >
                {custom ? 'Pakai default' : 'Atur sendiri'}
              </button>
            </div>

            {!custom ? (
              <p className="text-sm text-night-400">
                Default: {total <= 6 ? '1 Werewolf + 1 Vigilante acak' : '2 Werewolf + 2 Vigilante acak'},
                sisanya Warga Desa.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {Object.keys(ROLE_LABELS).map((role) => (
                  <div key={role} className="flex items-center justify-between rounded-lg bg-night-800 px-3 py-2">
                    <span>{ROLE_LABELS[role]}</span>
                    <div className="flex items-center gap-3">
                      <button className="btn-ghost !px-3 !py-1" onClick={() => bump(role, -1)}>−</button>
                      <span className="w-5 text-center font-mono">{counts[role]}</span>
                      <button className="btn-ghost !px-3 !py-1" onClick={() => bump(role, 1)}>+</button>
                    </div>
                  </div>
                ))}
                <p className={`text-sm ${villagers < 0 ? 'text-blood' : 'text-night-400'}`}>
                  Warga Desa: {Math.max(villagers, 0)}
                  {villagers < 0 && ' — role melebihi jumlah pemain!'}
                </p>
              </div>
            )}

            {error && <p className="mt-2 text-sm text-blood">{error}</p>}
            <button
              className="btn-primary mt-4 w-full text-lg"
              disabled={!canStart || busy}
              onClick={() => void start()}
            >
              {busy ? 'Memulai...' : 'Mulai Game'}
            </button>
          </section>
        )}

        {!isAdmin && (
          <p className="pulse-soft text-center text-night-400">Menunggu admin memulai game...</p>
        )}

        <button className="text-sm text-night-400 underline" onClick={reset}>
          Keluar room
        </button>
      </div>
    </div>
  )
}
