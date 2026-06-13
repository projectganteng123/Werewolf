import { useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import type { MyPhaseState, Role } from '../lib/types'
import { ROLE_INFO } from '../lib/types'
import { PlayerList, SurrenderButton, TargetPicker, Timer } from './Shared'

type PickerKind = 'kill' | 'protect' | 'peek' | 'assassin_kill' | null

export default function NightPhase({ me, refreshMe }: { me: MyPhaseState | null; refreshMe: () => void }) {
  const { session, room, players } = useGame()
  const [picker, setPicker] = useState<PickerKind>(null)
  const [peekResult, setPeekResult] = useState<{ name: string; role: Role } | null>(null)
  const [error, setError] = useState('')

  if (!room || !session) return null
  const meId = session.player_id
  const iAmAlive = players.find((p) => p.id === meId)?.is_alive ?? false
  const n = room.phase_number

  async function act(type: string, targetId: string | null) {
    setError('')
    try {
      const r = await rpc<Record<string, string>>('submit_action', {
        p_player_id: session!.player_id,
        p_secret: session!.secret,
        p_action_type: type,
        p_target_id: targetId,
      })
      if (type === 'peek' && r && r.peek_role) {
        setPeekResult({ name: r.peek_name, role: r.peek_role as Role })
      }
      setPicker(null)
      refreshMe()
    } catch (e) {
      setError((e as Error).message)
      setPicker(null)
    }
  }

  const role = me?.role
  const canActTonight =
    iAmAlive && me && !me.night_acted && (
      role === 'werewolf' ||
      (role === 'guardian' && (me.abilities_left.protect ?? 0) > 0) ||
      (role === 'seeker' && n % 2 === 1) ||
      (role === 'assassin' && (me.abilities_left.kills ?? 0) > 0)
    )

  return (
    <div className="sky-night min-h-dvh px-5 py-8">
      <div className="relative z-10 mx-auto flex max-w-sm flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <p className="font-display text-3xl text-moon">Malam ke-{n}</p>
            <p className="text-sm text-night-400">Desa tertidur lelap...</p>
          </div>
          <Timer endAt={room.phase_end_at} label="Fajar" />
        </header>

        <div className="moon mx-auto" aria-hidden />

        {!iAmAlive ? (
          <p className="text-center text-night-400">
            💀 Kamu sudah mati. Saksikan sisa permainan dalam diam — jangan bocorkan apa pun!
          </p>
        ) : !me ? (
          <p className="pulse-soft text-center text-night-400">Memuat...</p>
        ) : me.night_acted ? (
          <div className="card-night p-5 text-center">
            <p className="text-3xl">😴</p>
            <p className="mt-2 text-night-200">Keputusanmu sudah dicatat.</p>
            <p className="text-sm text-night-400">Menunggu pagi...</p>
          </div>
        ) : canActTonight ? (
          <div className="card-night p-5">
            <p className="mb-1 text-sm uppercase tracking-widest text-ember">
              {ROLE_INFO[role!].emoji} {ROLE_INFO[role!].nama}
            </p>
            {role === 'werewolf' && (
              <>
                <p className="mb-4 text-night-200">Pilih mangsamu malam ini, atau biarkan desa tenang.</p>
                <div className="flex gap-2">
                  <button className="btn-danger flex-1" onClick={() => setPicker('kill')}>Bunuh</button>
                  <button className="btn-ghost flex-1" onClick={() => void act('skip', null)}>Lewati</button>
                </div>
              </>
            )}
            {role === 'guardian' && (
              <>
                <p className="mb-4 text-night-200">
                  Lindungi satu orang malam ini (berlaku sampai siang besok).
                  Sisa perlindungan: <b className="text-ember">{me.abilities_left.protect}</b>
                </p>
                <div className="flex gap-2">
                  <button className="btn-primary flex-1" onClick={() => setPicker('protect')}>Lindungi</button>
                  <button className="btn-ghost flex-1" onClick={() => void act('skip', null)}>Lewati</button>
                </div>
              </>
            )}
            {role === 'seeker' && (
              <>
                <p className="mb-4 text-night-200">Malam ganjil — penglihatanmu terbuka. Lihat role asli satu pemain.</p>
                <div className="flex gap-2">
                  <button className="btn-primary flex-1" onClick={() => setPicker('peek')}>Lihat Role</button>
                  <button className="btn-ghost flex-1" onClick={() => void act('skip', null)}>Lewati</button>
                </div>
              </>
            )}
            {role === 'assassin' && (
              <>
                <p className="mb-4 text-night-200">
                  Cabut satu nyawa secara diam-diam?
                  Sisa: <b className="text-ember">{me.abilities_left.kills}</b>
                </p>
                <div className="flex gap-2">
                  <button className="btn-danger flex-1" onClick={() => setPicker('assassin_kill')}>Bunuh</button>
                  <button className="btn-ghost flex-1" onClick={() => void act('skip', null)}>Lewati</button>
                </div>
              </>
            )}
            {error && <p className="mt-3 text-sm text-blood">{error}</p>}
          </div>
        ) : (
          <div className="card-night p-5 text-center">
            <p className="pulse-soft text-3xl">🌙</p>
            <p className="mt-2 text-night-200">Menunggu pagi...</p>
            <p className="text-sm text-night-400">
              {role === 'seeker' && n % 2 === 0
                ? 'Penglihatanmu baru terbuka lagi di malam ganjil.'
                : 'Tidurlah yang nyenyak. Semoga.'}
            </p>
          </div>
        )}

        <section>
          <h3 className="mb-2 text-sm uppercase tracking-widest text-night-400">Penduduk</h3>
          <PlayerList />
        </section>

        <SurrenderButton />
      </div>

      {picker && (
        <TargetPicker
          title={
            picker === 'kill' ? 'Bunuh siapa malam ini?' :
            picker === 'protect' ? 'Lindungi siapa?' :
            picker === 'peek' ? 'Lihat role siapa?' : 'Habisi siapa?'
          }
          players={players}
          exclude={picker === 'protect' ? [] : [meId]}
          disabledIds={picker === 'protect' && me?.last_protected ? [me.last_protected] : []}
          confirmLabel={picker === 'protect' ? 'Lindungi' : picker === 'peek' ? 'Lihat' : 'Bunuh'}
          onConfirm={(t) => act(picker, t)}
          onCancel={() => setPicker(null)}
        />
      )}

      {peekResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6">
          <div className="card-night w-full max-w-sm p-6 text-center">
            <p className="text-5xl">{ROLE_INFO[peekResult.role].emoji}</p>
            <p className="mt-3 text-night-200">
              <b className="text-moon">{peekResult.name}</b> adalah{' '}
              <b className="text-ember">{ROLE_INFO[peekResult.role].nama}</b>
            </p>
            <p className="mt-1 text-xs text-night-400">Hanya kamu yang melihat ini.</p>
            <button className="btn-primary mt-5 w-full" onClick={() => setPeekResult(null)}>
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
