'use client'

/**
 * Spec 036 (T009): a page's board data, from the server or from the workspace copy.
 *
 * - The page came with its tasks (no copy on this device yet): they are used as they are, and once the page
 *   is idle the copy is fetched, so the next pages come without tasks.
 * - The page came as a marker (the browser holds a copy): the page is built from the copy, exactly as the
 *   server would build it (src/lib/workspace/assemble.ts), and rebuilt whenever the copy changes. A copy at
 *   another key than the page is brought up to date. While the copy is read back from storage the page
 *   shows its outline; if the copy can't be used, the page is loaded from the server instead.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import type { BoardData } from './types'
import type { CopyPage } from '@/lib/workspace/server'
import { assembleBoard } from '@/lib/workspace/assemble'
import { latestVersion } from '@/lib/change-client'
import { copyState, giveUpCopy, onCopyChange, readCopy, startCopy, syncCopy } from '@/lib/workspace/client'

export type PageData = BoardData | CopyPage

export const isCopyPage = (d: PageData): d is CopyPage => (d as CopyPage).copyPage === 1

const getRev = () => copyState()?.rev ?? 0
const built = new Map<string, BoardData>()

export function useBoardFromCopy(data: PageData): BoardData | null {
  const router = useRouter()
  const rev = useSyncExternalStore(onCopyChange, getRev, () => 0)
  const copyPage = isCopyPage(data) ? data : null
  const member = copyPage ? copyPage.member : (data as BoardData).currentUser?.id
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!member) return
    if (!copyPage) { startCopy(member); return }
    let gone = false
    void readCopy(member, copyPage.release).then(s => {
      if (gone) return
      if (!s) {
        // No usable copy after all: load this page with its tasks.
        giveUpCopy()
        setFailed(true)
        router.refresh()
        return
      }
      if (s.at !== copyPage.at) void syncCopy(member)
    })
    return () => { gone = true }
  }, [copyPage, member, router])

  // What useFreshOnShow does for server pages: if the pulse already reports a later change number than the
  // copy's — now, or at the next pulse — bring the copy up to date once. Later changes reach the page through
  // the board's own refresh (held while someone types).
  useEffect(() => {
    if (!copyPage || !member) return
    // The number already heard is checked now; the next pulse is checked once, whatever it says (the board
    // counts from that pulse on).
    let done = false
    const behind = (v: string | null | undefined) => {
      const s = copyState()
      return v != null && !!s && s.member === member && v !== s.at.split('|')[0]
    }
    if (behind(latestVersion())) { done = true; void syncCopy(member) }
    const on = (e: Event) => {
      if (done) return
      done = true
      if (behind((e as CustomEvent<string | null>).detail)) void syncCopy(member)
    }
    window.addEventListener('momentum:changes', on)
    return () => { done = true; window.removeEventListener('momentum:changes', on) }
  }, [copyPage, member])

  return useMemo(() => {
    if (!copyPage) return data as BoardData
    void rev
    const s = copyState()
    if (failed || !s || s.member !== copyPage.member || s.release !== copyPage.release) return null
    const key = `${s.rev}|${JSON.stringify(copyPage.scope)}|${String(copyPage.today)}`
    let d = built.get(key)
    if (!d) {
      // The change number stays out: the copy keeps itself fresh, so useFreshOnShow has nothing to do.
      d = assembleBoard(s.copy, copyPage.scope, s.member, { today: copyPage.today, changeVersion: null }) as unknown as BoardData
      if (built.size > 12) built.clear()
      built.set(key, d)
    }
    return d
  }, [copyPage, data, rev, failed])
}
