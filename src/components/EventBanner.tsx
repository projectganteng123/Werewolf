import { useEffect } from 'react'
import { useGame } from '../store/gameStore'

const ICONS: Record<string, string> = {
  death: '🪦', saved: '🛡️', quiet: '🌙', execution: '⚖️', no_execution: '🤝',
  day_kill: '🩸', raja_execute: '👑', raja_cancel: '👑', game_over: '🏁', phase: '🔔',
}

export default function EventBanner() {
  const banner = useGame((s) => s.banner)
  const dismiss = useGame((s) => s.dismissBanner)

  useEffect(() => {
    if (!banner) return
    const t = setTimeout(dismiss, 6000)
    return () => clearTimeout(t)
  }, [banner, dismiss])

  if (!banner || banner.event_type === 'phase') return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center p-3">
      <button
        onClick={dismiss}
        className="banner-pop pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl border border-ember/50 bg-night-900/95 px-4 py-3 text-left text-night-200 shadow-2xl backdrop-blur"
      >
        <span className="text-2xl">{ICONS[banner.event_type] ?? '🔔'}</span>
        <span className="font-body leading-snug">{banner.message}</span>
      </button>
    </div>
  )
}
