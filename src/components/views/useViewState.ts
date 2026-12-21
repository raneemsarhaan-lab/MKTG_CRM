'use client'

/**
 * Spec 037 (research R3): one view's state, the ClickUp way, for any view (Board, List, Calendar, a saved view,
 * My tasks). What shows is the person's unsaved change where they have one, otherwise the saved settings.
 * A change is kept on the server (debounced) so it follows the person to any device, until they Save view,
 * Save as new view or Revert.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { resolveView, isDirty, maySaveView, shown as shownOf, type ViewRights, type ViewRows, type ViewSettingsJson } from '@/lib/view-settings'
import { revertView, saveUnsaved, saveViewSettings } from '@/actions/view-settings'
import { saveView } from '@/actions/views'
import type { SortRule } from '@/lib/sort'
import type { ViewType } from '@/types/index'

export interface ViewStateInput {
  rows: ViewRows | undefined
  node: string
  viewKey: string
  /** The saved settings kept elsewhere (a saved view's config, a Space's default sort). */
  savedFallback?: ViewSettingsJson
  /** The person's old board sort (Member.board_sorts), read only. */
  legacyUnsavedSort?: SortRule[] | null
  rights: ViewRights
  me: { id: string; access?: string | null }
  /** For "Save as new view". */
  type: ViewType
  /** The page's own way to open a view it has just made (ViewHost reloads its tabs); otherwise the URL changes. */
  onCreated?: (viewKey: string) => Promise<void> | void
}

export function useViewState(i: ViewStateInput) {
  const router = useRouter()
  const resolved = useMemo(() => resolveView(i.rows, i.node, i.viewKey, { saved: i.savedFallback, unsavedSort: i.legacyUnsavedSort }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i.rows, i.node, i.viewKey, JSON.stringify(i.savedFallback ?? null), JSON.stringify(i.legacyUnsavedSort ?? null)])
  const [unsaved, setUnsaved] = useState<ViewSettingsJson | undefined>(resolved.unsaved)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<ViewSettingsJson | undefined>(undefined)
  // Changes sent to the server and not yet answered: a refresh that left before them must not undo them.
  const inFlight = useRef<ViewSettingsJson[]>([])
  // A refresh (after a save elsewhere, or another device) brings the stored change in, with this person's own
  // changes still on their way laid over it (spec 039: Split, then Merge at once, must not flip back to split).
  const lastResolved = useRef(resolved)
  useEffect(() => {
    if (lastResolved.current === resolved) return
    lastResolved.current = resolved
    const mine = Object.assign({}, ...inFlight.current, pending.current ?? {}) as ViewSettingsJson
    setUnsaved(Object.keys(mine).length ? { ...(resolved.unsaved ?? {}), ...mine } : resolved.unsaved)
  }, [resolved])

  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    const p = pending.current
    pending.current = undefined
    if (!p) return
    inFlight.current.push(p)
    void saveUnsaved(i.node, i.viewKey, p).finally(() => { inFlight.current = inFlight.current.filter(x => x !== p) })
  }, [i.node, i.viewKey])
  useEffect(() => () => flush(), [flush])

  /** A change: shown at once, kept for this person on the server half a second later. */
  const change = useCallback((patch: ViewSettingsJson) => {
    setUnsaved(prev => ({ ...(prev ?? {}), ...patch }))
    // Only the keys changed go to the server (it merges), so two parts of a page never undo each other.
    pending.current = { ...(pending.current ?? {}), ...patch }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }, [flush])

  const shown = useMemo(() => shownOf(resolved.saved, unsaved), [resolved.saved, unsaved])
  const dirty = useMemo(() => isDirty(resolved.saved, unsaved), [resolved.saved, unsaved])
  const maySave = maySaveView(i.rights, i.me)

  const save = useCallback(async () => {
    flush()
    const r = await saveViewSettings(i.node, i.viewKey, shown)
    if (r.success) { inFlight.current = []; setUnsaved(undefined); router.refresh() }
    return r
  }, [flush, i.node, i.viewKey, shown, router])

  const revert = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    pending.current = undefined
    inFlight.current = []
    setUnsaved(undefined)
    const r = await revertView(i.node, i.viewKey)
    router.refresh()
    return r
  }, [i.node, i.viewKey, router])

  /** Save as new view: a new saved view from what shows now; the original goes back to its saved settings. */
  const saveNew = useCallback(async (name: string, isPrivate: boolean) => {
    const config = { filters: shown.filters ?? {}, fieldFilters: shown.fieldFilters, group: shown.group ?? null, fields: shown.fields ?? null, sort: shown.sort ?? [] }
    const r = await saveView({ node: i.node, type: i.type, name, config, personal: isPrivate })
    if (!r.success) return r
    // The board's own quick filters travel as the new view's starting point for this person.
    const rest: ViewSettingsJson = {}
    if (shown.boardFilters !== undefined) rest.boardFilters = shown.boardFilters
    if (shown.scope) rest.scope = shown.scope
    if (shown.byBrand !== undefined) rest.byBrand = shown.byBrand
    if (Object.keys(rest).length) await saveUnsaved(i.node, `v:${r.id}`, rest)
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    pending.current = undefined
    setUnsaved(undefined)
    await revertView(i.node, i.viewKey)
    if (i.onCreated) await i.onCreated(`v:${r.id}`)
    else {
      const url = new URL(window.location.href)
      url.searchParams.set('view', `v:${r.id}`)
      router.push(url.pathname + url.search)
    }
    router.refresh()
    return r
  }, [shown, i.node, i.type, i.viewKey, i.onCreated, router]) // eslint-disable-line react-hooks/exhaustive-deps

  return { saved: resolved.saved, unsaved, shown, dirty, maySave, change, save, revert, saveNew, personal: i.rights.kind === 'me' }
}
export type ViewState = ReturnType<typeof useViewState>

/** The page's open view (ViewHost provides it), so the board, list and calendar inside share one state. */
export const ViewStateContext = createContext<ViewState | null>(null)
export const useHostView = () => useContext(ViewStateContext)
