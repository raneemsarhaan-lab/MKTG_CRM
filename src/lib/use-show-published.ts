'use client'

/**
 * Owner, 1 Dec 2026: published tasks are hidden on the Board and the Content sheet until
 * "Show published" is on. One choice on this device, set from the page's Settings menu,
 * Display options or the sheet's Data menu; every place that shows it updates at once.
 */
import { useCallback, useEffect, useState } from 'react'

const KEY = 'momentum.showPublished'
const EVENT = 'momentum:show-published'

function read(): boolean {
  try { return window.localStorage.getItem(KEY) === '1' } catch { return false }
}

export function useShowPublished(): [boolean, (v: boolean) => void] {
  // Hidden until the browser says otherwise: read after mount, so the server's render and the browser's match.
  const [on, setOn] = useState(false)
  useEffect(() => {
    setOn(read())
    const sync = () => setOn(read())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  const set = useCallback((v: boolean) => {
    try { window.localStorage.setItem(KEY, v ? '1' : '0') } catch { /* private mode */ }
    setOn(v)
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return [on, set]
}
