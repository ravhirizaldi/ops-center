import { useEffect, useState, useSyncExternalStore } from 'react'
import { onlineManager, useIsMutating } from '@tanstack/react-query'
import { Button } from 'antd'
import { RotateCw } from 'lucide-react'
import { client, drafts, useDraftPending } from './store'
import './release.css'

export function ReleaseNotice() {
  const [ready, setReady] = useState(false)
  const online = useSyncExternalStore(onlineManager.subscribe, () => navigator.onLine)
  const dirty = useDraftPending()
  const saving = useIsMutating() > 0
  useEffect(() => {
    if (ready) return
    const controller = new AbortController()
    async function check() {
      if (document.hidden || !navigator.onLine) return
      try {
        const response = await fetch('/release.json', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) return
        const { release } = await response.json()
        if (typeof release === 'string' && release && release !== import.meta.env.VITE_RELEASE)
          setReady(true)
      } catch {
        // Retry on the next tick or when the tab returns.
      }
    }
    void check()
    const timer = window.setInterval(check, 120_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [ready])
  if (!ready) return null
  return (
    <aside className="releaseNotice" aria-label="Orbitail update">
      <span className="releasePlanet" aria-hidden="true">
        <img src="/orbi.svg" alt="" />
      </span>
      <span role="status">
        <strong>Orbitail update ready</strong>
        <small>
          {!online
            ? 'Reconnect to update'
            : saving
              ? 'Saving changes…'
              : dirty
                ? 'Save your changes first'
                : 'Reload this tab to update'}
        </small>
      </span>
      <Button
        shape="round"
        disabled={!online || dirty || saving}
        icon={<RotateCw size={15} />}
        onClick={() => {
          if (navigator.onLine && !drafts.size && !client.isMutating()) location.reload()
        }}
      >
        Update now
      </Button>
    </aside>
  )
}
