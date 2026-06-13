import { useEffect, useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import type { MyPhaseState } from '../lib/types'
import { PlayerList, SurrenderButton, TargetPicker, Timer } from './Shared'

type PickerKind = 'vote' | 'day_kill' | 'assassin_day_kill' | 'raja_execute' | null

export default function DayPhase({ me, refreshMe }: { me: MyPhaseState | null; refreshMe: () => void }) {
  const { session, room, players, events } = useGame()
  const [picker, setPicker] = useState<PickerKind>(null)
  const [showMorning, setShowMorning] = useState(true)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<{ voted: number; alive: number } | null>(null)

  const n = room?.phase_number ?? 0
  const voting = room?.sub_phase === 'voting'

  // Pengumuman pagi muncul lagi tiap ganti hari
  useEffect(() => { setShowMorning(true) }, [n])

  // Progres voting — dipantau sepanjang siang (vote sudah boleh sejak diskusi)
  useEffect(() => {
    if (!room || room.status !== 'day') return
    const load = () =>
      void rpc<{ voted: number; alive: number }>('get_vote_progress', { p_room_id: room.id })
        .then(setProgress).catch(() => {})
    load()
    const t = setInterval(load, 4000)
    return () => clearInterval(t)
  }, [room?.id, room?.status, room?.sub_phase, players])

  if (!room || !session) return null
  const meId = session.player_id
  const iAmAlive = players.find((p) => p.id === meId)?.is_alive ?? false
  const nightEvents = events.filter(
    (e) => e.phase === `night_${n}` && ['death', 'saved', 'quiet'].includes(e.event_type),
  )

  async function act(type: string, targetId: string | null) {
    setError('')
    try {
      await rpc('submit_action', {
        p_player_id: session!.player_id,
        p_secret: session!.secret,
        p_action_type: type,
        p_target_id: targetId,
      })
      setPicker(null)
      refreshMe()
    } catch (e) {
      setError((e as Error).message)
      setPicker(null)
    }
  }

  // ---------- Overlay pengumuman pagi ----------
  if (showMorning) {
    return (
      <div className="sky-day flex min-h-dvh items-center justify-center px-6">
        <div className="w-full max-w-sm text-center">
          <div className="sun mx-auto mb-6" aria-hidden />
          <h1 className="font-display text-4xl text-dawn-900">Pagi hari ke-{n}</h1>
          <div className="card-day mt-5 flex flex-col gap-3 p-5 text-left">
            {nightEvents.length === 0 ? (
              <p className="text-dawn-800">Semalam berlalu tenang.</p>
            ) : (
              nightEvents.map((e) => (
                <p key={e.id} className="leading-snug text-dawn-900">
                  {e.event_type === 'death' ? '🪦 ' : e.event_type === 'saved' ? '🛡️ ' : '🌙 '}
                  {e.message}
                </p>
              ))
            )}
          </div>
          <button className="btn-primary mt-6 w-full text-lg" onClick={() => setShowMorning(false)}>
            Mulai Diskusi
          </button>
        </div>
      </div>
    )
  }

  // ---------- Layar siang utama ----------
  const role = me?.role
  const canWolfKill = iAmAlive && role === 'werewolf' && me && !me.day_killed
  const canAssassinKill = iAmAlive && role === 'assassin' && me && !me.day_killed && (me.abilities_left.kills ?? 0) > 0
  const canRaja = iAmAlive && role === 'raja' && me && !me.raja_used

  return (
    <div className="sky-day min-h-dvh px-5 py-8 text-dawn-900">
      <div className="mx-auto flex max-w-sm flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <p className="font-display text-3xl">Hari ke-{n}</p>
            <p className="text-sm text-dawn-800">
              {voting ? 'Waktunya memberikan suara' : 'Diskusikan: siapa serigalanya?'}
            </p>
          </div>
          <Timer day endAt={room.phase_end_at} label={voting ? 'Voting' : 'Diskusi'} />
        </header>

        {/* Voting — tersedia sejak diskusi */}
        <section className="card-day p-5">
          <h2 className="mb-2 font-display text-2xl">Vote Eksekusi</h2>
          {!voting && (
            <p className="mb-2 rounded-lg bg-dawn-200/60 px-3 py-2 text-sm text-dawn-900">
              💡 Kamu sudah boleh vote sekarang. Hari berakhir saat semua sudah vote atau waktu habis.
            </p>
          )}
          {progress && (
            <p className="mb-3 text-sm text-dawn-800">
              {progress.voted}/{progress.alive} sudah memberikan suara
            </p>
          )}
          {!iAmAlive ? (
            <p className="text-dawn-800">Yang mati tidak punya suara.</p>
          ) : me?.has_voted ? (
            <p className="text-dawn-800">✅ Suaramu sudah dicatat. Masih bisa diubah sebelum waktu habis.</p>
          ) : (
            <p className="text-dawn-800">Pilih satu orang untuk dieksekusi, atau abstain.</p>
          )}
          {iAmAlive && (
            <div className="mt-3 flex gap-2">
              <button className="btn-danger flex-1" onClick={() => setPicker('vote')}>
                {me?.has_voted ? 'Ubah Vote' : 'Vote'}
              </button>
              <button className="btn-ghost-day flex-1" onClick={() => void act('abstain', null)}>
                Abstain
              </button>
            </div>
          )}
        </section>

        {/* Aksi siang spesial */}
        {(canWolfKill || canAssassinKill || canRaja) && (
          <section className="card-day border-2 border-blood/30 p-5">
            <h2 className="mb-3 font-display text-2xl">Aksi Rahasia</h2>
            <div className="flex flex-col gap-2">
              {canWolfKill && (
                <button className="btn-danger" onClick={() => setPicker('day_kill')}>
                  🐺 Bunuh Sekarang (terang-terangan)
                </button>
              )}
              {canAssassinKill && (
                <button className="btn-danger" onClick={() => setPicker('assassin_day_kill')}>
                  🗡️ Bunuh Sekarang (sisa {me!.abilities_left.kills})
                </button>
              )}
              {canRaja && (
                <>
                  <button className="btn-danger" onClick={() => setPicker('raja_execute')}>
                    👑 Eksekusi Raja
                  </button>
                  <button className="btn-ghost-day" onClick={() => void act('raja_cancel', null)}>
                    👑 Batalkan Vote Rakyat
                  </button>
                </>
              )}
            </div>
            <p className="mt-2 text-xs text-dawn-800">
              Hati-hati: aksi ini akan mengungkap dirimu ke semua pemain.
            </p>
          </section>
        )}

        {error && <p className="text-sm text-blood">{error}</p>}

        {!iAmAlive && (
          <p className="text-center text-dawn-800">
            💀 Kamu sudah mati. Nikmati drama dari kursi penonton.
          </p>
        )}

        <section>
          <h3 className="mb-2 text-sm uppercase tracking-widest text-dawn-800">Penduduk</h3>
          <PlayerList day />
        </section>

        <SurrenderButton day />
      </div>

      {picker && (
        <TargetPicker
          day
          title={
            picker === 'vote' ? 'Eksekusi siapa?' :
            picker === 'raja_execute' ? 'Raja menggantung siapa?' : 'Bunuh siapa?'
          }
          players={players}
          exclude={picker === 'vote' || picker === 'raja_execute' ? [] : [meId]}
          confirmLabel={picker === 'vote' ? 'Vote' : 'Eksekusi'}
          onConfirm={(t) => act(picker, t)}
          onCancel={() => setPicker(null)}
        />
      )}
    </div>
  )
}
