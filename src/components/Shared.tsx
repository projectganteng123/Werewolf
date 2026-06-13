import { useState } from 'react'
import { useGame } from '../store/gameStore'
import { useCountdown } from '../hooks/useRoom'
import { rpc } from '../lib/supabase'
import type { Player } from '../lib/types'

export function Timer({ endAt, label, day }: { endAt: string | null; label: string; day?: boolean }) {
  const left = useCountdown(endAt)
  const m = Math.floor(left / 60)
  const s = left % 60
  return (
    <div className="text-center">
      <p className={`text-xs uppercase tracking-widest ${day ? 'text-dawn-800' : 'text-night-400'}`}>
        {label}
      </p>
      <p className={`font-mono text-4xl font-bold ${left <= 10 ? 'text-blood' : day ? 'text-dawn-900' : 'text-moon'}`}>
        {m}:{String(s).padStart(2, '0')}
      </p>
    </div>
  )
}

export function PlayerList({ day }: { day?: boolean }) {
  const { players, session } = useGame()
  return (
    <ul className="grid grid-cols-2 gap-2">
      {players.map((p) => (
        <li
          key={p.id}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            day ? 'bg-dawn-100/70' : 'bg-night-800'
          } ${!p.is_alive ? 'opacity-40 line-through' : ''}`}
        >
          <span>{p.is_alive ? '🙂' : '💀'}</span>
          <span className="truncate">
            {p.name}
            {p.id === session?.player_id && ' (kamu)'}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function TargetPicker({
  title, players, exclude, disabledIds, confirmLabel, onConfirm, onCancel, day,
}: {
  title: string
  players: Player[]
  exclude?: string[]
  disabledIds?: string[]
  confirmLabel: string
  onConfirm: (targetId: string) => Promise<void> | void
  onCancel: () => void
  day?: boolean
}) {
  const [sel, setSel] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const list = players.filter((p) => p.is_alive && !(exclude ?? []).includes(p.id))

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4">
      <div className={`${day ? 'card-day' : 'card-night'} w-full max-w-sm p-5`}>
        <h3 className={`mb-3 font-display text-2xl ${day ? 'text-dawn-900' : 'text-moon'}`}>{title}</h3>
        <div className="mb-4 flex max-h-64 flex-col gap-2 overflow-y-auto">
          {list.map((p) => {
            const disabled = (disabledIds ?? []).includes(p.id)
            return (
              <button
                key={p.id}
                disabled={disabled}
                onClick={() => setSel(p.id)}
                className={`rounded-lg px-3 py-2 text-left transition ${
                  sel === p.id
                    ? 'bg-ember text-night-950'
                    : day ? 'bg-dawn-100' : 'bg-night-800'
                } ${disabled ? 'opacity-40' : ''}`}
              >
                {p.name}{disabled ? ' · tidak bisa dipilih' : ''}
              </button>
            )
          })}
        </div>
        <div className="flex gap-2">
          <button className={day ? 'btn-ghost-day flex-1' : 'btn-ghost flex-1'} onClick={onCancel}>
            Batal
          </button>
          <button
            className="btn-danger flex-1"
            disabled={!sel || busy}
            onClick={async () => {
              if (!sel) return
              setBusy(true)
              await onConfirm(sel)
              setBusy(false)
            }}
          >
            {busy ? '...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function SurrenderButton({ day }: { day?: boolean }) {
  const session = useGame((s) => s.session)
  const [msg, setMsg] = useState('')
  const [confirming, setConfirming] = useState(false)

  async function surrender() {
    if (!session) return
    try {
      const r = await rpc<{ surrenders: number; needed: number }>('submit_action', {
        p_player_id: session.player_id,
        p_secret: session.secret,
        p_action_type: 'surrender',
        p_target_id: null,
      })
      setMsg(`Suara menyerah: ${r.surrenders}/${r.needed} dibutuhkan`)
    } catch (e) {
      setMsg((e as Error).message)
    }
    setConfirming(false)
  }

  return (
    <div className="text-center">
      {confirming ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          <span className={day ? 'text-dawn-800' : 'text-night-400'}>Yakin menyerah?</span>
          <button className="text-blood underline" onClick={() => void surrender()}>Ya</button>
          <button className={`underline ${day ? 'text-dawn-900' : 'text-night-200'}`} onClick={() => setConfirming(false)}>Tidak</button>
        </div>
      ) : (
        <button
          className={`text-xs underline ${day ? 'text-dawn-800/70' : 'text-night-400'}`}
          onClick={() => setConfirming(true)}
        >
          Menyerah (perlu mayoritas)
        </button>
      )}
      {msg && <p className={`mt-1 text-xs ${day ? 'text-dawn-800' : 'text-night-400'}`}>{msg}</p>}
    </div>
  )
}
