import { useEffect, useState } from 'react'
import { useGame } from './store/gameStore'
import { useRoomSync } from './hooks/useRoom'
import { rpc } from './lib/supabase'
import type { MyPhaseState } from './lib/types'
import LandingPage from './components/LandingPage'
import Lobby from './components/Lobby'
import RoleReveal from './components/RoleReveal'
import NightPhase from './components/NightPhase'
import DayPhase from './components/DayPhase'
import GameOver from './components/GameOver'
import EventBanner from './components/EventBanner'

export default function App() {
  useRoomSync()
  const session = useGame((s) => s.session)
  const room = useGame((s) => s.room)
  const [me, setMe] = useState<MyPhaseState | null>(null)
  const [roleAck, setRoleAck] = useState(false)

  // Ambil state privat saya tiap kali fase berubah
  useEffect(() => {
    if (!session || !room || room.status === 'lobby' || room.status === 'ended') {
      setMe(null)
      return
    }
    let alive = true
    rpc<MyPhaseState>('get_my_phase_state', {
      p_player_id: session.player_id,
      p_secret: session.secret,
    })
      .then((d) => alive && setMe(d))
      .catch(() => {})
    return () => { alive = false }
  }, [session?.player_id, room?.status, room?.sub_phase, room?.phase_number])

  // Reset "sudah lihat role" tiap game baru
  useEffect(() => {
    if (room?.status === 'lobby') setRoleAck(false)
  }, [room?.status])

  if (!session) return <LandingPage />
  if (!room) {
    return (
      <div className="sky-night flex min-h-dvh items-center justify-center">
        <p className="pulse-soft font-display text-2xl text-night-400">Menghubungkan...</p>
      </div>
    )
  }

  let screen
  if (room.status === 'lobby') screen = <Lobby />
  else if (room.status === 'ended') screen = <GameOver />
  else if (!roleAck) screen = <RoleReveal onAck={() => setRoleAck(true)} />
  else if (room.status === 'night') screen = <NightPhase me={me} refreshMe={() => refreshMe(setMe)} />
  else screen = <DayPhase me={me} refreshMe={() => refreshMe(setMe)} />

  return (
    <>
      <EventBanner />
      {screen}
    </>
  )
}

async function refreshMe(setMe: (m: MyPhaseState | null) => void) {
  const session = useGame.getState().session
  if (!session) return
  try {
    const d = await rpc<MyPhaseState>('get_my_phase_state', {
      p_player_id: session.player_id,
      p_secret: session.secret,
    })
    setMe(d)
  } catch { /* abaikan */ }
}
