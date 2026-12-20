'use client'

/**
 * The Content and Video sheets' own settings (spec 015 FR-070–FR-075): their
 * formatting, conditional formatting rules, and a sort and filter that live
 * in the sheet, never on the board.
 *
 * Loaded once per sheet. Sort and filter work inside each group (a theme's
 * pieces, a video's clips stay under it), so the rows the grid shows are
 * arranged here, before the grid and the editing hooks see them.
 */
import { createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { useTranslations } from 'next-intl'
import type { ColFilter, ConditionalRule, FilterArea, GroupBy, SheetFormatRecord, SheetTaskMap, SortKey } from '@/types/index'
import { LinkedFormatsContext } from '@/components/sheets/format/context'
import { indexFormats, resolveStyle, type FormatIndex } from '@/lib/sheet-format'
import { arrangeGroups, evalRules, type RuleLook } from '@/lib/sheet-rules'
import type { GridCol } from './GridCore'

/** The words a rendered cell shows (a status pill's label, a member's name), for sort and filter. */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).filter(Boolean).join(' ')
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode; 'aria-hidden'?: boolean | string; className?: string }
    if (props['aria-hidden'] === true || props['aria-hidden'] === 'true' || /\bsr-only\b/.test(props.className ?? '')) return ''
    return nodeText(props.children)
  }
  return ''
}

/**
 * Spec 037 (US4, FR-012): a saved Sheet view's sort rules, as each task's place (0 first). The sheet orders its
 * rows by it inside each group when it has no column sort of its own.
 */
export const TaskRankContext = createContext<((taskId: string) => number | undefined) | null>(null)
const RANK_COL = '__rank'
const RANK_KEYS: SortKey[] = [{ col: RANK_COL, dir: 'asc' }]

export interface LinkedView {
  sort?: SortKey[]; filter?: Record<string, ColFilter>; filterArea?: FilterArea | null
  /** Spec 019 stage 2: how rows are grouped (none = the sheet's default), and this sheet's words. */
  groupBy?: GroupBy | null; words?: SheetTaskMap['words']; show?: SheetTaskMap['show']
  /** The Video sheet: custom column key → the board field it follows. */
  colFields?: Record<string, string>
}

export interface LinkedStore {
  enabled: boolean
  formats: SheetFormatRecord[]
  setFormats: Dispatch<SetStateAction<SheetFormatRecord[]>>
  index: FormatIndex
  rules: ConditionalRule[]
  view: LinkedView
  /** Show the new settings at once and save them; on a refusal, put the old ones back. */
  saveView(after: LinkedView): Promise<boolean>
  saveRules(after: ConditionalRule[]): Promise<boolean>
  /**
   * Spec 037 (US4): the sheet's sort is each person's own change until Save view (the ClickUp way); the
   * shape SaveViewButton takes. Absent until the sheet is loaded.
   */
  sortState?: SheetSortState
}

export interface SheetSortState {
  dirty: boolean; maySave: boolean; personal: false
  save(): Promise<{ success: boolean }>
  revert(): Promise<{ success: boolean }>
}
const sameSort = (a?: SortKey[] | null, b?: SortKey[] | null) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

export function useLinkedView<R extends { key: string }>(p: {
  enabled: boolean
  sheetKey: 'linked_content' | 'linked_video' | `tasks:${string}`
  rows: R[]
  /** A row's part in a group: sorted and filtered (item), kept under its item (child), or left in place (fixed). */
  kind(row: R): 'item' | 'child' | 'fixed'
  taskOf(row: R): string | null
  textValue(row: R, col: GridCol): string
  say(text: string): void
}) {
  const t = useTranslations('sheets.format')
  const api = useContext(LinkedFormatsContext)
  const rank = useContext(TaskRankContext)
  const enabled = p.enabled && !!api
  const apiRef = useRef(api)
  apiRef.current = api
  const ref = useRef(p)
  ref.current = p
  const [formats, setFormats] = useState<SheetFormatRecord[]>([])
  const [rules, setRules] = useState<ConditionalRule[]>([])
  const [stored, setView] = useState<LinkedView>({})
  // The sort saved on the sheet (everyone's), this person's own change to it, and the sheet's id and rights.
  const [mySort, setMySort] = useState<SortKey[] | null>(null)
  const [sheet, setSheet] = useState<{ id: string; maySave: boolean } | null>(null)
  const view = useMemo<LinkedView>(() => (mySort ? { ...stored, sort: mySort } : stored), [stored, mySort])
  const viewRef = useRef(view)
  viewRef.current = view
  const rulesRef = useRef(rules)
  rulesRef.current = rules

  useEffect(() => {
    if (!enabled) return
    let live = true
    void apiRef.current?.loadLinkedSheetExtras(p.sheetKey).then(r => {
      if (!live || !r.success) return
      setFormats(r.extras.formats)
      setRules(r.extras.rules ?? [])
      const v = r.extras.view
      // A sheet sort per person only where the page can keep it (not in the labs' stubbed API).
      if (r.sortView && apiRef.current?.saveSheetSort) { setSheet({ id: r.sheetId, maySave: r.sortView.maySave }); setMySort(r.sortView.unsaved) }
      setView({ sort: v.sort, filter: v.filter, filterArea: v.filterArea ?? null, groupBy: v.groupBy ?? null, words: v.words, show: v.show, colFields: (v as { colFields?: Record<string, string> }).colFields })
    })
    return () => { live = false }
  }, [enabled, p.sheetKey])

  const index = useMemo(() => indexFormats(formats), [formats])

  const storedRef = useRef(stored)
  storedRef.current = stored
  const sheetRef = useRef(sheet)
  sheetRef.current = sheet
  const saveView = useCallback(async (after: LinkedView) => {
    const before = viewRef.current
    // Spec 037 (US4): a new sort is this person's own change, kept on the server until Save view.
    const sh = sheetRef.current
    if (sh && !sameSort(after.sort, before.sort)) {
      const next = sameSort(after.sort, storedRef.current.sort) ? null : (after.sort ?? [])
      setMySort(next)
      const r = await apiRef.current?.saveSheetSort?.(sh.id, next)
      if (!r?.success) { setMySort(before.sort && !sameSort(before.sort, storedRef.current.sort) ? before.sort : null); ref.current.say(t('err.generic')); return false }
      const { sort: _a, ...restAfter } = after, { sort: _b, ...restBefore } = before
      if (JSON.stringify(restAfter) === JSON.stringify(restBefore)) return true
      after = { ...after, sort: storedRef.current.sort }
    }
    const beforeStored = storedRef.current
    setView(sh ? { ...after, sort: storedRef.current.sort } : after)
    const res = apiRef.current
      ? await apiRef.current.applyLinkedFormats(ref.current.sheetKey, { view: {
          sort: after.sort ?? null, filter: after.filter ?? null, filterArea: after.filterArea ?? null,
          groupBy: after.groupBy ?? null, words: after.words ?? null, show: after.show ?? null, colFields: after.colFields ?? null,
        } })
      : { success: false as const, error: 'generic' }
    if (!res.success) { setView(beforeStored); ref.current.say(t('err.generic')); return false }
    return true
  }, [t])
  const sortState = useMemo<SheetSortState | undefined>(() => {
    if (!sheet) return undefined
    return {
      dirty: !!mySort, maySave: sheet.maySave, personal: false,
      save: async () => {
        const sort = mySort ?? []
        const r = await apiRef.current?.saveSheetSortForAll?.(sheet.id, sort)
        if (r?.success) { setView(v => ({ ...v, sort })); setMySort(null) }
        return { success: !!r?.success }
      },
      revert: async () => {
        const r = await apiRef.current?.saveSheetSort?.(sheet.id, null)
        if (r?.success) setMySort(null)
        return { success: !!r?.success }
      },
    }
  }, [sheet, mySort])
  const saveRules = useCallback(async (after: ConditionalRule[]) => {
    const before = rulesRef.current
    setRules(after)
    const now = new Set(after.map(r => r.id))
    const was = new Map(before.map(r => [r.id, JSON.stringify(r)]))
    const res = apiRef.current
      ? await apiRef.current.applyLinkedFormats(ref.current.sheetKey, { rules: { put: after.filter(r => was.get(r.id) !== JSON.stringify(r)), remove: before.filter(r => !now.has(r.id)).map(r => r.id) } })
      : { success: false as const, error: 'generic' }
    if (!res.success) { setRules(before); ref.current.say(t(`err.${'error' in res && res.error === 'too_many_rules' ? 'too_many_rules' : 'generic'}`)); return false }
    return true
  }, [t])

  // Sort and filter inside each group (FR-075); the board's own order is untouched.
  const sortKeys = view.sort?.length ? view.sort : rank ? RANK_KEYS : view.sort
  const cellOf = useCallback((row: R, col: string) => {
    const cur = ref.current
    const task = cur.taskOf(row)
    if (col === RANK_COL) return { text: task ? String(rank?.(task) ?? '') : '', style: null }
    return { text: cur.textValue(row, col), style: task ? resolveStyle(index, task, col) : null }
  }, [index, rank])
  const rows = useMemo(() => {
    if (!enabled) return p.rows
    return arrangeGroups(p.rows, ref.current.kind, sortKeys, view.filter, cellOf)
  }, [enabled, p.rows, sortKeys, view.filter, cellOf]) // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Owner, 13 Dec 2026: the sort again, over rows the sheet has grouped another way (Group by None, Stage,
   * Assignee, Type), so it runs across the new groups and not inside the themes they came from. No filter:
   * `rows` is filtered already.
   */
  const resort = useCallback((list: R[]) => (enabled && sortKeys?.length ? arrangeGroups(list, ref.current.kind, sortKeys, undefined, cellOf) : list),
    [enabled, sortKeys, cellOf]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Conditional formatting over the task rows on screen, keyed `taskId|col`. */
  const ruleLooks = useMemo(() => {
    if (!enabled || !rules.length) return new Map<string, RuleLook>()
    const cur = ref.current
    const byTask = new Map<string, R>()
    for (const r of rows) { const task = cur.taskOf(r); if (task && !byTask.has(task)) byTask.set(task, r) }
    const cols = [...new Set(rules.flatMap(r => r.range.cols))]
    return evalRules(rules, [...byTask.keys()], cols, (task, col) => { const row = byTask.get(task); return row ? cur.textValue(row, col) : '' })
  }, [enabled, rules, rows])

  const store: LinkedStore = { enabled, formats, setFormats, index, rules, view, saveView, saveRules, sortState }
  return { store, rows, ruleLooks, resort }
}
