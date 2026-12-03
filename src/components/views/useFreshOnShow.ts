'use client'

/**
 * Spec 034 (R7): pages visited in the last minute open from the browser's memory (next.config.ts
 * staleTimes). If anything changed since that copy was built — its change number differs from the latest
 * one the notification pulse reported — the page refreshes once, at once, instead of showing old data.
 */
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { latestVersion } from '@/lib/change-client'

const refreshedFor = new WeakSet<object>()

export function useFreshOnShow(data: { changeVersion?: string | null }) {
  const router = useRouter()
  useEffect(() => {
    const built = data.changeVersion
    if (built == null || refreshedFor.has(data)) return
    const check = (v: string | null | undefined) => {
      if (v == null || v === built || refreshedFor.has(data)) return
      refreshedFor.add(data)
      router.refresh()
    }
    check(latestVersion())
    // Or at the next pulse, when none was heard yet.
    const on = (e: Event) => check((e as CustomEvent<string | null>).detail)
    window.addEventListener('momentum:changes', on, { once: true })
    return () => window.removeEventListener('momentum:changes', on)
  }, [data, router])
}
