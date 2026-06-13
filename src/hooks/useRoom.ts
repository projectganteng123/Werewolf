import { useEffect, useRef, useState } from 'react'
import { supabase, rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import type { GameEvent, Player, Room } from '../lib/types'

/**
 * Sinkronisasi state room:
 * - Supabase Realtime untuk update instan
 * - Polling 8 detik sebagai cadangan (HP sering memutus websocket saat layar mati)
 * - Saat timer fase habis, client mana pun memanggil advance_phase (idempoten di server)
 */
export function useRoomSync() {
  const session = useGame((s) => s.session)
  const room = useGame((s) => s.room)
  const { setRoom, setPlayers, setEvents, pushEvent, reset } = useGame.getState()
  const advancing = useRef(false)

  // Ambil semua data dari server
  async function refetch(roomId: string) {
    const [r, p, e] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('players').select('*').eq('room_id', roomId),
      supabase.from('game_events').select('*').eq('room_id', roomId).order('created_at'),
    ])
    if (!r.data) {
      reset()
      return
    }
    // Sesi tidak valid lagi (mis. data terhapus): kembali ke halaman depan
    // supaya pemain bisa masuk lagi dengan kode + nama yang sama.
    const sess = useGame.getState().session
    if (sess && p.data && !p.data.some((pl) => pl.id === sess.player_id)) {
      reset()
      return
    }
    setRoom(r.data as Room)
    if (p.data) setPlayers(p.data as Player[])
    if (e.data) setEvents(e.data as GameEvent[])
  }

  // Subscribe realtime + polling
  useEffect(() => {
    if (!session) return
    const roomId = session.room_id
    void refetch(roomId)

    const channel = supabase
      .channel(`room-${roomId}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') reset()
          else setRoom(payload.new as Room)
        })
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` },
        () => {
          void supabase.from('players').select('*').eq('room_id', roomId)
            .then(({ data }) => data && setPlayers(data as Player[]))
        })
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'game_events', filter: `room_id=eq.${roomId}` },
        (payload) => pushEvent(payload.new as GameEvent))
      .subscribe()

    const poll = setInterval(() => void refetch(roomId), 8000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch(roomId)
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      void supabase.removeChannel(channel)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.room_id])

  // Timer fase: saat habis, panggil advance_phase
  useEffect(() => {
    if (!room || !room.phase_end_at || room.status === 'lobby' || room.status === 'ended') return
    const endAt = new Date(room.phase_end_at).getTime()
    const tick = async () => {
      if (Date.now() >= endAt + 500 && !advancing.current) {
        advancing.current = true
        try {
          await rpc('advance_phase', { p_room_id: room.id })
        } catch { /* client lain mungkin sudah memproses */ }
        advancing.current = false
      }
    }
    const t = setInterval(() => void tick(), 1000)
    return () => clearInterval(t)
  }, [room?.id, room?.status, room?.sub_phase, room?.phase_end_at])
}

/** Sisa detik menuju phase_end_at, update tiap detik */
export function useCountdown(endAt: string | null): number {
  const calc = () =>
    endAt ? Math.max(0, Math.ceil((new Date(endAt).getTime() - Date.now()) / 1000)) : 0
  const [left, setLeft] = useState(calc)
  useEffect(() => {
    setLeft(calc())
    const t = setInterval(() => setLeft(calc()), 500)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endAt])
  return left
}
