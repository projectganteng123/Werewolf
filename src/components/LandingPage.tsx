import { useState } from 'react'
import { rpc } from '../lib/supabase'
import { useGame } from '../store/gameStore'
import type { Session } from '../lib/types'

type Mode = 'home' | 'create' | 'join'

export default function LandingPage() {
  const setSession = useGame((s) => s.setSession)
  const codeFromUrl = new URLSearchParams(window.location.search).get('code') ?? ''
  const [mode, setMode] = useState<Mode>(codeFromUrl ? 'join' : 'home')
  const [name, setName] = useState('')
  const [code, setCode] = useState(codeFromUrl.toUpperCase())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(kind: 'create' | 'join') {
    setError('')
    setBusy(true)
    try {
      const data = kind === 'create'
        ? await rpc<Omit<Session, 'name'> & { rejoined?: boolean }>('create_room', { p_name: name })
        : await rpc<Omit<Session, 'name'> & { rejoined?: boolean }>('join_room', { p_code: code, p_name: name })
      const { rejoined, ...session } = data
      void rejoined
      setSession({ ...session, name: name.trim() })
      window.history.replaceState({}, '', window.location.pathname)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sky-night flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div className="relative z-10 w-full max-w-sm text-center">
        <div className="moon mx-auto mb-6" aria-hidden />
        <h1 className="font-display text-6xl font-semibold leading-none text-moon">
          Werewolf
        </h1>
        <p className="mb-10 mt-1 font-display text-2xl text-ember">Kampung</p>

        {mode === 'home' && (
          <div className="flex flex-col gap-3">
            <button className="btn-primary text-lg" onClick={() => setMode('create')}>
              Buat Room
            </button>
            <button className="btn-ghost text-lg" onClick={() => setMode('join')}>
              Masuk Room
            </button>
            <p className="mt-6 text-sm text-night-400">
              4–10 pemain · satu lokasi · HP masing-masing
            </p>
          </div>
        )}

        {mode !== 'home' && (
          <div className="card-night flex flex-col gap-3 p-5 text-left">
            <label className="text-sm text-night-400">Nama kamu</label>
            <input
              className="input"
              value={name}
              maxLength={16}
              placeholder="cth. Budi"
              onChange={(e) => setName(e.target.value)}
            />
            {mode === 'join' && (
              <>
                <label className="text-sm text-night-400">Kode room</label>
                <input
                  className="input font-mono uppercase tracking-[0.3em]"
                  value={code}
                  maxLength={6}
                  placeholder="ABC123"
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
                <p className="text-xs leading-relaxed text-night-400">
                  Tidak sengaja keluar? Masuk lagi pakai kode &amp; <span className="text-moon">nama yang sama persis</span> — kamu kembali dengan peran yang sama.
                </p>
              </>
            )}
            {error && <p className="text-sm text-blood">{error}</p>}
            <button
              className="btn-primary mt-1"
              disabled={busy || !name.trim() || (mode === 'join' && code.length !== 6)}
              onClick={() => void submit(mode === 'create' ? 'create' : 'join')}
            >
              {busy ? 'Sebentar...' : mode === 'create' ? 'Buat Room' : 'Masuk'}
            </button>
            <button className="text-sm text-night-400 underline" onClick={() => setMode('home')}>
              Kembali
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
