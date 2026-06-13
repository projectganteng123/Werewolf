import { create } from 'zustand'
import type { GameEvent, Player, Room, Session } from '../lib/types'

const SESSION_KEY = 'ww_session_v1'

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

interface GameStore {
  session: Session | null
  room: Room | null
  players: Player[]
  events: GameEvent[]
  banner: GameEvent | null
  setSession: (s: Session | null) => void
  setRoom: (r: Room | null) => void
  setPlayers: (p: Player[]) => void
  setEvents: (e: GameEvent[]) => void
  pushEvent: (e: GameEvent) => void
  dismissBanner: () => void
  reset: () => void
}

export const useGame = create<GameStore>((set, get) => ({
  session: loadSession(),
  room: null,
  players: [],
  events: [],
  banner: null,

  setSession: (s) => {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(SESSION_KEY)
    set({ session: s })
  },
  setRoom: (room) => set({ room }),
  setPlayers: (players) =>
    set({ players: [...players].sort((a, b) => a.joined_at.localeCompare(b.joined_at)) }),
  setEvents: (events) =>
    set({ events: [...events].sort((a, b) => a.created_at.localeCompare(b.created_at)) }),
  pushEvent: (e) => {
    if (get().events.some((x) => x.id === e.id)) return
    set({ events: [...get().events, e], banner: e })
  },
  dismissBanner: () => set({ banner: null }),
  reset: () => {
    localStorage.removeItem(SESSION_KEY)
    set({ session: null, room: null, players: [], events: [], banner: null })
  },
}))
