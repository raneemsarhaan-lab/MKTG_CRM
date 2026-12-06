'use client'

/**
 * Spec 036 (T009): a page's board data, from the server or from the workspace copy.
 *
 * - The page came with its tasks (no copy on this device yet): they are used as they are, and once the page
 *   is idle the copy is fetched, so the next pages come without tasks.
 * - The page came as a marker (the browser holds a copy): the page is built from the copy, exactly as the
 *   server would build it (src/lib/workspace/assemble.ts), and rebuilt whenever the copy changes.
 *   The first time it is shown, it waits until the copy has been at the page's key or later (one sync at
 *   most), with the page's outline meanwhile: a page never opens on data older than the server's, because
 *   some parts (the saved sort, for one) are read only when the board mounts. Later updates show the current
 *   board while the copy catches up, as a server refresh does. If the copy can't be used, the page is loaded
 *   from the server instead. A view's first showing commits its outline first and draws the board one frame
 *   later (research R8), so a click's frame appears without waiting for the board.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import type { BoardData } from './types'
import type { CopyPage } from '@/lib/workspace/server'
import { assembleBoard } from '@/lib/workspace/assemble'
import { latestVersion } from '@/lib/change-client'
import { copyHasBeenAt, copyState, giveUpCopy, onCopyChange, readCopy, startCopy, syncCopy } from '@/lib/workspace/client'

export type PageData = BoardData | CopyPage

export const isCopyPage = (d: PageData): d is CopyPage => (d as CopyPage).copyPage === 1

const getRev = () => copyState()?.rev ?? 0

/**
 * Run `fn` once the member isn't typing and has no menu or dialog open, as the board's own refresh does.
 * Gives up after a minute: by then the router no longer reuses the page (staleTimes.dynamic).
 */
function whenIdle(fn: () => void, tries = 60) {
  const a = document.activeElement as HTMLElement | null
  const busy = (!!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) || !!document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]')
  if (!busy && document.visibilityState === 'visible') fn()
  else if (tries > 0) window.setTimeout(() => whenIdle(fn, tries - 1), 1000)
}
const built = new Map<string, BoardData>()

export function useBoardFromCopy(data: PageData): BoardData | null {
  const router = useRouter()
  const rev = useSyncExternalStore(onCopyChange, getRev, () => 0)
  const copyPage = isCopyPage(data) ? data : null
  const member = copyPage ? copyPage.member : (data as BoardData).currentUser?.id
  const [failed, setFailed] = useState(false)
  // The page (by its marker) once the copy has caught up with it, and whether this view has shown a board.
  const [caughtUp, setCaughtUp] = useState<CopyPage | null>(null)
  const shown = useRef(false)
  // Research R8: when a view first mounts from the copy, its outline is committed first (the click's frame)
  // and the board is drawn just after that frame has painted.
  const [painted, setPainted] = useState(false)
  useEffect(() => {
    if (painted || !copyPage) return
    let t = 0
    const raf = requestAnimationFrame(() => { t = window.setTimeout(() => setPainted(true), 0) })
    const fallback = window.setTimeout(() => setPainted(true), 100) // a hidden tab paints no frames
    return () => { cancelAnimationFrame(raf); window.clearTimeout(t); window.clearTimeout(fallback) }
  }, [painted, copyPage])
  const s = copyState()
  const ready = !!copyPage && !failed && !!s && s.member === copyPage.member && s.release === copyPage.release

  useEffect(() => {
    if (!member) return
    if (!copyPage) {
      // Once the copy is saved, this page is fetched again, as a marker: otherwise the router keeps it with its
      // tasks, and coming back to it draws the whole board inside the click (research R8, follow-up).
      void startCopy(member).then(saved => { if (saved) whenIdle(() => router.refresh()) })
      return
    }
    let gone = false
    void readCopy(member, copyPage.release).then(st => {
      if (gone) return
      if (!st) {
        // No usable copy after all: load this page with its tasks.
        giveUpCopy()
        setFailed(true)
        router.refresh()
        return
      }
      if (copyHasBeenAt(copyPage.at)) { setCaughtUp(copyPage); return }
      // Settled either way: on a failed sync the page shows what the copy has, rather than nothing.
      void syncCopy(member).then(() => { if (!gone) setCaughtUp(copyPage) })
    })
    return () => { gone = true }
  }, [copyPage, member, router])

  // What useFreshOnShow does for server pages: once the copy is ready, if the pulse already reports a later
  // change number than the copy's, bring it up to date; otherwise check the next pulse, once. The board
  // counts from the pulse after it mounts, and its refresh (held while someone types) brings later changes.
  useEffect(() => {
    if (!ready || !member) return
    let done = false
    const behind = (v: string | null | undefined) => {
      const st = copyState()
      return v != null && !!st && st.member === member && v !== st.at.split('|')[0]
    }
    if (behind(latestVersion())) { done = true; void syncCopy(member) }
    const on = (e: Event) => {
      if (done) return
      done = true
      if (behind((e as CustomEvent<string | null>).detail)) void syncCopy(member)
    }
    window.addEventListener('momentum:changes', on)
    return () => { done = true; window.removeEventListener('momentum:changes', on) }
  }, [copyPage, member, ready])

  const board = useMemo(() => {
    if (!copyPage) return data as BoardData
    void rev
    const st = copyState()
    if (!ready || !st) return null
    // A view already showing a board (from the server, then from the copy) is not sent back to its outline.
    if (!painted && !shown.current) return null
    // First showing: wait until the copy has caught up with this page.
    if (!shown.current && caughtUp !== copyPage && !copyHasBeenAt(copyPage.at)) return null
    const key = `${st.rev}|${JSON.stringify(copyPage.scope)}|${String(copyPage.today)}`
    let d = built.get(key)
    if (!d) {
      // The change number stays out: the copy keeps itself fresh, so useFreshOnShow has nothing to do.
      d = assembleBoard(st.copy, copyPage.scope, st.member, { today: copyPage.today, changeVersion: null }) as unknown as BoardData
      if (built.size > 12) built.clear()
      built.set(key, d)
    }
    return d
  }, [copyPage, data, rev, ready, caughtUp, painted])

  useEffect(() => { if (board) shown.current = true }, [board])
  return board
}
