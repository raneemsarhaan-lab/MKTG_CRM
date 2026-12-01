'use client'

/**
 * A blank sheet's link to board tasks (spec 016), for BlankSheet.
 *
 * - Holds nothing of its own: the mapping, rows' tasks and the tasks' values
 *   live in the sheet's extras, so undo and reload see the same thing.
 * - `applyRouted` stands in front of the sheet's `apply`: cells in mapped
 *   columns of linked rows go to their tasks through `writeTaskFields` (the
 *   board's rules), a changed Task cell re-links its row, and the rest goes
 *   to the outbox as before. Each user action is still one undo step.
 * - Opens the dialogs (Link to board, Choose a task, Add tasks, Create tasks)
 *   when the workbook's Board ▾ menu asks, and refreshes values from the
 *   board when the tab comes back and every 60 seconds (R6).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { LinkedTask, SheetDoc, SheetTaskMap, TaskField, TaskFieldResult, TaskFieldValues, WordField } from '@/types/index'
import { WORD_FIELDS } from '@/types/index'
import type { BlankChange, RowTasksChange, TaskFieldsChange } from '@/lib/sheet-undo'
import type { GridRect } from '@/components/sheet/GridCore'
import type { SheetsApi } from '../types'
import type { LinkChoices, RowTaskPlaces, TaskHit } from '@/actions/sheet-links'
import { STAGE_META } from '@/lib/stage-meta'
import { libCell, libFieldId, libInput, matchMember, matchStage, shownWord, taskIdFrom, taskLink } from '@/lib/sheet-links'
import { formatValue, parseValue } from '@/lib/task-fields'
import { colLetters } from '@/lib/sheet-selection'
import { useUIStore } from '@/store/useUIStore'
import { AddTasks, ChooseTask, CreateTasksPreview, LinkDialog, SpacePick, stageLabel, type ColInfo, type CreateRow, type TeamCol } from './LinkDialogs'

export const LINKS_OPEN = 'momentum:links-open'
export type LinksWhat = 'link' | 'add' | 'create' | 'refresh'
export const openLinks = (what: LinksWhat) => document.dispatchEvent(new CustomEvent(LINKS_OPEN, { detail: what }))
/** The open blank sheet tells the workbook's Board ▾ menu what it can offer. */
export const LINKS_STATE = 'momentum:links-state'
export interface LinksState { linked: boolean; canCreate: boolean; unlinkedSelected: number; readOnly: string | null }

export type LinksApi = Pick<SheetsApi, 'resolveTaskCells' | 'writeTaskFields' | 'refreshTaskFields' | 'taskValues' | 'searchTasks' | 'linkChoices' | 'createTasksForRows' | 'addTheme' | 'createRowTask' | 'undoRowTask' | 'rowTaskPlaces'>
type Row = { id: string; position: number; height: number | null }

/** The text a snapshot cell keeps (R7): a stage's English name; the rest as shown. */
/** The rows a row command acts on: every area's rows (spec 017), or the one block's. */
const selRows = (x: { rect(): GridRect; rows?(): number[] }) => { const list = x.rows?.(); if (list?.length) return list; const q = x.rect(); return Array.from({ length: q.r1 - q.r0 + 1 }, (_, i) => q.r0 + i) }
const snap = (f: TaskField, v: string) => (f === 'stage' ? STAGE_META[v as keyof typeof STAGE_META]?.label_en ?? v : v)

export function useTaskLinks(p: {
  doc: SheetDoc
  api: LinksApi
  ro: string | null
  vRows: Row[]
  vCols: { id: string }[]
  rowIndex: Map<string, number>
  colIndex: Map<string, number>
  value(rowId: string, colId: string): string
  apply(label: string, changes: BlankChange[]): void
  patch(fn: (doc: SheetDoc) => SheetDoc): void
  rect(): GridRect
  /** Spec 017: the selected rows across every area (several areas), ascending. */
  rows?(): number[]
  say(text: string, undo?: boolean, link?: { label: string; href: string }): void
  onNote(key: string, note: string | null): void
  /** New rows at a visible index, for Add tasks. */
  makeRows(at: number, n: number): { id: string; position: number }[]
}) {
  const t = useTranslations('sheets.links')
  const locale = useLocale()
  const ex = p.doc.extras
  const map = ex?.taskMap ?? null
  const rowTasks = ex?.rowTasks ?? {}
  const tasks = ex?.tasks ?? {}
  const ref = useRef(p)
  ref.current = p
  const [dlg, setDlg] = useState<
    | { k: 'link' }
    | { k: 'choose'; rowId: string; text: string; choices: TaskHit[] }
    | { k: 'add' }
    | { k: 'create'; rows: CreateRow[] }
    | { k: 'space'; rowId: string }
    | null>(null)
  const [choices, setChoices] = useState<LinkChoices | null>(null)
  /** Rows that matched several tasks, until they're chosen (not stored: after a reload they read as Not linked). */
  const [ambiguous, setAmbiguous] = useState<Record<string, TaskHit[]>>({})

  const loadChoices = useCallback(() => { void ref.current.api.linkChoices().then(r => { if (r.success) setChoices(r) }) }, [])
  useEffect(() => { loadChoices() }, [p.api, loadChoices])
  /** Spec 019: + Theme from the sheet; the Theme field offers it at once. Null when made, otherwise the reason. */
  async function addTheme(name: string): Promise<string | null> {
    const r = await ref.current.api.addTheme(name)
    if (!r.success) return r.error === 'may_not_edit_theme' ? t('why.not_authorized') : t('why.generic')
    loadChoices()
    return null
  }

  const mergeTasks = useCallback((more: Record<string, LinkedTask>) => {
    if (!Object.keys(more).length) return
    ref.current.patch(d => ({ ...d, extras: { ...d.extras!, tasks: { ...(d.extras?.tasks ?? {}), ...more } } }))
  }, [])

  // ── what a cell shows ──
  // Spec 028: a row's task is its own link (sheet_rows.task_id), with or without the sheet's field map.
  const taskOfRow = (rowId: string): LinkedTask | null => {
    const id = rowTasks[rowId]
    return id ? tasks[id] ?? null : null
  }
  const lib = choices?.library ?? []
  const libDef = (f: TaskField) => { const id = libFieldId(f); return id ? lib.find(x => x.id === id) ?? null : null }
  const memberName = (id: string) => choices?.people.find(x => x.id === id)?.name
  /** Spec 028: how a field's value reads (a library field's options and people by name). */
  function fieldText(f: TaskField, raw: string): string {
    const def = libDef(f)
    if (def) return formatValue(def, libInput(def.kind, raw), { locale, memberName })
    if (libFieldId(f)) return ''
    if (f === 'stage') {
      const id = matchStage(raw, (Object.keys(STAGE_META) as (keyof typeof STAGE_META)[]).map(k => ({ id: k, names: [STAGE_META[k].label_en, STAGE_META[k].label_ar] })), map?.words?.stage) ?? raw
      return shownWord(id, map?.words?.stage, map?.show, stageLabel(id, locale))
    }
    return (WORD_FIELDS as readonly string[]).includes(f) ? shownWord(raw, map?.words?.[f as WordField], map?.show, raw) : raw
  }
  /**
   * A field cell: its field and shown text. On a linked row, the task's value or "Not applicable";
   * on a plain row (spec 028), the row's own value. Null for regular cells and the headings row.
   */
  function shown(rowId: string, colId: string): { field: TaskField; text: string; raw: string; na: boolean; editable: boolean; plain?: boolean } | null {
    const f = map?.fields[colId]
    if (!f) return null
    const tk = taskOfRow(rowId)
    if (!tk) {
      if (isHeading(rowId)) return null
      const own = p.value(rowId, colId)
      // A stage kept by its English name (a snapshot after Unlink) reads as the stage.
      const raw = f === 'stage' ? matchStage(own, (Object.keys(STAGE_META) as (keyof typeof STAGE_META)[]).map(k => ({ id: k, names: [STAGE_META[k].label_en, STAGE_META[k].label_ar] })), map?.words?.stage) ?? own : own
      return { field: f, raw, text: f === 'task' ? '' : fieldText(f, own), na: false, editable: !p.ro, plain: true }
    }
    const na = !tk.applies.includes(f)
    const raw = tk.values[f] ?? ''
    // Spec 019: this sheet's words for a stage, type or priority, when it shows them.
    const text = fieldText(f, raw)
    return { field: f, raw, text: na ? t('na') : text, na, editable: f === 'task' ? false : f === 'stage' ? !tk.dropped : tk.editable && !tk.dropped }
  }
  /** The first row is the sheet's headings unless it names a task by link (or, spec 028, is linked itself). */
  const isHeading = (rowId: string, m = map) => p.doc.rows[0]?.id === rowId && !rowTasks[rowId] && !(m?.taskCol && taskIdFrom(p.value(rowId, m.taskCol)))
  /** Spec 028: a row's title — its Title field, else its Task cell, else its first regular column. */
  function rowTitle(rowId: string, m = map): string {
    const titleCol = m ? Object.entries(m.fields).find(([, f]) => f === 'title')?.[0] : undefined
    if (titleCol && p.value(rowId, titleCol).trim()) return p.value(rowId, titleCol).trim()
    if (m?.taskCol && p.value(rowId, m.taskCol).trim()) return p.value(rowId, m.taskCol).trim()
    const first = p.vCols.find(c => !m?.fields[c.id] && c.id !== m?.taskCol)
    return first ? p.value(rowId, first.id).trim() : ''
  }
  function noteOfRow(rowId: string): 'notLinked' | 'choose' | 'dropped' | null {
    if (!map || isHeading(rowId)) return null
    if (ambiguous[rowId]) return 'choose'
    const tk = taskOfRow(rowId)
    if (tk) return tk.dropped ? 'dropped' : null
    // QA 26 Nov 2026 (F29, owner): in a spreadsheet tab that uses the Link task column, every titled row
    // without a task offers Make task — its title from the column matched to Title, else the Link task cell.
    // The tab stays a spreadsheet: formatting and merged cells are untouched. Spec 028: else its first column.
    return rowTitle(rowId) ? 'notLinked' : null
  }

  // ── saving ──
  const refusalText = (r: TaskFieldResult) => t(`why.${['not_authorized', 'not_allowed_move', 'not_applicable', 'not_linked', 'bad_value', 'bad_date', 'bad_stage', 'unknown_member', 'ambiguous_member', 'dropped', 'bad_link', 'protected', 'gone', 'not_mapped'].includes(r.reason ?? '') ? r.reason : 'generic'}`)
  /** Values and snapshot cells for newly linked rows, as parts of one step. */
  function linkParts(pairs: { rowId: string; taskId: string | null }[], m: SheetTaskMap | null, vals: Record<string, LinkedTask>): BlankChange[] {
    const out: BlankChange[] = []
    const rows: RowTasksChange['rows'] = pairs.map(x => ({ rowId: x.rowId, before: rowTasks[x.rowId] ?? null, after: x.taskId })).filter(x => x.before !== x.after)
    if (rows.length) out.push({ kind: 'rowTasks', rows })
    if (m) {
      const cells: { rowId: string; colId: string; before: string; after: string }[] = []
      for (const x of pairs) {
        const tk = x.taskId ? vals[x.taskId] : null
        if (!tk) continue
        // Spec 019: the Task cell holds the task's title only (a pasted link becomes the title).
        const tc = m.taskCol ? ref.current.value(x.rowId, m.taskCol) : ''
        if (m.taskCol && tk.name && tc !== tk.name && taskIdFrom(tc)) cells.push({ rowId: x.rowId, colId: m.taskCol, before: tc, after: tk.name })
        for (const [colId, f] of Object.entries(m.fields)) {
          if (!tk.applies.includes(f)) continue
          const after = snap(f, tk.values[f] ?? ''), before = ref.current.value(x.rowId, colId)
          if (after !== before) cells.push({ rowId: x.rowId, colId, before, after })
        }
      }
      if (cells.length) out.push({ kind: 'cells', cells })
    }
    return out
  }

  /** In front of the sheet's apply: mapped cells to their tasks, Task cells re-link, the rest as before. */
  const applyRouted = useCallback(async (label: string, forward: BlankChange[]) => {
    const cur = ref.current, ex2 = cur.doc.extras, m = ex2?.taskMap ?? null
    const rt = ex2?.rowTasks ?? {}, tk = ex2?.tasks ?? {}
    if (!m && !Object.keys(rt).length) { cur.apply(label, forward); return }
    const writes: { rowId: string; field: TaskField; value: string; before: string; colId: string }[] = []
    const relink: { rowId: string; text: string }[] = []
    const fwd: BlankChange[] = []
    for (const ch of forward) {
      if (ch.kind === 'deleteRows') {
        // A deleted row takes its link with it, and undo brings both back (FR-041: never a task change).
        const linked = ch.rows.filter(r => rt[r.id]).map(r => ({ rowId: r.id, before: rt[r.id], after: null as string | null }))
        if (linked.length) fwd.push({ kind: 'rowTasks', rows: linked })
        fwd.push(ch)
        continue
      }
      if (ch.kind === 'deleteCols' && m) {
        const gone = new Set(ch.cols.map(c => c.id))
        if (m.taskCol && gone.has(m.taskCol)) fwd.push({ kind: 'taskMap', before: m, after: null })
        else if (Object.keys(m.fields).some(c => gone.has(c))) fwd.push({ kind: 'taskMap', before: m, after: { ...m, fields: Object.fromEntries(Object.entries(m.fields).filter(([c]) => !gone.has(c))) } })
        fwd.push(ch)
        continue
      }
      if (ch.kind !== 'cells' || !m) { fwd.push(ch); continue }
      const keep: typeof ch.cells = []
      for (const x of ch.cells) {
        const f = m.fields[x.colId], tid = rt[x.rowId]
        if (f && tid && tk[tid]) { writes.push({ rowId: x.rowId, field: f, value: x.after, before: tk[tid].values[f] ?? '', colId: x.colId }); continue }
        if (m.taskCol && x.colId === m.taskCol) relink.push({ rowId: x.rowId, text: x.after })
        // Spec 028: a library field on a plain row keeps the row's own value, read by the field's rules.
        const def = f ? libDef(f) : null
        if (def && x.after.trim() && cur.doc.rows[0]?.id !== x.rowId) {
          let input = libInput(def.kind, x.after)
          if (def.kind === 'person' && typeof input === 'string' && !/^[0-9a-f-]{36}$/i.test(input)) { const who = matchMember(input, choices?.people ?? []); input = typeof who === 'object' ? who.id : '' }
          const parsed = parseValue(def, input)
          if (!parsed.ok) { if (ch.cells.length === 1) cur.onNote(`${x.rowId}|${x.colId}`, t('why.bad_value')); continue }
          keep.push({ ...x, after: libCell(parsed.value) })
          continue
        }
        keep.push(x)
      }
      if (keep.length) fwd.push({ ...ch, cells: keep })
    }
    if (!writes.length && !relink.length) { if (fwd.length) cur.apply(label, fwd); return }

    const sheetId = cur.doc.id
    const extra: BlankChange[] = []
    if (relink.length) {
      const r = await cur.api.resolveTaskCells(sheetId, relink)
      if (r.success) {
        const pairs = [...r.linked.map(x => ({ rowId: x.rowId, taskId: x.taskId as string | null })), ...r.cleared.map(rowId => ({ rowId, taskId: null })), ...r.unmatched.map(x => ({ rowId: x.rowId, taskId: null })), ...r.ambiguous.map(x => ({ rowId: x.rowId, taskId: null }))]
        setAmbiguous(a => { const n = { ...a }; for (const x of relink) delete n[x.rowId]; for (const x of r.ambiguous) n[x.rowId] = x.choices.map(c => ({ ...c, dropped: false })); return n })
        mergeTasks(r.tasks)
        extra.push(...linkParts(pairs, m, r.tasks))
      }
    }
    if (writes.length && m) {
      const r = await cur.api.writeTaskFields(sheetId, writes.map(w => ({ rowId: w.rowId, field: w.field, value: w.value })), m)
      if (!r.success) { cur.say(t(`why.${r.error === 'protected' ? 'protected' : 'generic'}`)) }
      else {
        mergeTasks(r.tasks)
        const ok: TaskFieldsChange['cells'] = []
        let refused = 0
        r.results.forEach((res, i) => {
          const w = writes[i]
          if (res.ok) { if ((res.shown ?? '') !== w.before) ok.push({ rowId: w.rowId, field: w.field, before: w.before, after: res.shown ?? '' }); return }
          refused++
          if (writes.length === 1) cur.onNote(`${w.rowId}|${w.colId}`, refusalText(res))
        })
        if (ok.length) extra.push({ kind: 'taskFields', cells: ok })
        if (refused && writes.length > 1) cur.say(r.results.every(x => x.ok || x.reason === 'not_authorized') ? t('result.skipped', { n: refused }) : t('result.skippedMixed', { n: refused }))
        const cel = r.results.find(x => x.celebrate)
        if (cel) { const tid = rt[cel.rowId]; useUIStore.getState().setCelebration({ taskName: r.tasks[tid]?.name ?? '', stageLabel: cel.stageLabel ?? '' }) }
      }
    }
    if (fwd.length || extra.length) cur.apply(label, [...fwd, ...extra])
  }, [mergeTasks, t, choices]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Link to board ──
  const colInfo = (): ColInfo[] => {
    const cur = ref.current
    const first = cur.vRows[0]?.id
    const second = cur.vRows[1]?.id
    return cur.vCols.map(c => ({ id: c.id, letter: colLetters(cur.colIndex.get(c.id) ?? 0), name: first ? cur.value(first, c.id) : '', sample: second ? cur.value(second, c.id) : '' }))
  }
  async function saveLink(next: SheetTaskMap) {
    const cur = ref.current, sheetId = cur.doc.id
    // Every row's Task cell, from what is on screen (unsaved edits included).
    const tcol = next.taskCol
    // Spec 028: rows linked one by one (no Task column before) keep their task unless their new Task cell names another.
    const cells = tcol ? cur.doc.rows.map(r => ({ rowId: r.id, text: cur.value(r.id, tcol) })).filter(c => (c.text.trim() || (rowTasks[c.rowId] && map?.taskCol)) && !isHeading(c.rowId, next)) : []
    const res = cells.length ? await cur.api.resolveTaskCells(sheetId, cells) : { success: true as const, linked: [], ambiguous: [], unmatched: [], cleared: [], tasks: {} }
    if (!res.success) { cur.say(t(`why.${res.error === 'protected' ? 'protected' : 'generic'}`)); return null }
    // A row already linked to one of several same-named tasks keeps it (it was chosen; its cell holds only the title).
    const kept = res.ambiguous.filter(a => rowTasks[a.rowId] && a.choices.some(c => c.id === rowTasks[a.rowId]))
    if (kept.length) {
      res.linked.push(...kept.map(a => ({ rowId: a.rowId, taskId: rowTasks[a.rowId] })) as typeof res.linked)
      res.ambiguous = res.ambiguous.filter(a => !kept.includes(a))
    }
    const ids = res.linked.map(x => x.taskId)
    const tv = ids.length ? await cur.api.taskValues(sheetId, ids, next) : { success: true as const, tasks: {} }
    const vals = tv.success ? tv.tasks : {}
    mergeTasks(vals)
    // Rows that were linked before and aren't in this answer keep their link only if the Task column didn't change.
    const pairs = [...res.linked.map(x => ({ rowId: x.rowId, taskId: x.taskId as string | null })), ...res.cleared.map(rowId => ({ rowId, taskId: null })), ...res.unmatched.map(x => ({ rowId: x.rowId, taskId: null })), ...res.ambiguous.map(x => ({ rowId: x.rowId, taskId: null }))]
    setAmbiguous(Object.fromEntries(res.ambiguous.map(a => [a.rowId, a.choices.map(c => ({ ...c, dropped: false }))])))
    cur.apply(map ? 'changeLink' : 'link', [{ kind: 'taskMap', before: map, after: next }, ...linkParts(pairs, next, vals)])
    return { linked: res.linked.length, notFound: res.unmatched.length, toChoose: res.ambiguous.length }
  }
  function unlink() {
    if (!map) return
    const rows = Object.entries(rowTasks).map(([rowId, id]) => ({ rowId, before: id as string | null, after: null }))
    ref.current.apply('unlink', [{ kind: 'taskMap', before: map, after: null }, ...(rows.length ? [{ kind: 'rowTasks' as const, rows }] : [])])
    setAmbiguous({})
    ref.current.say(t('result.unlinkedKept'))
  }
  function review() {
    const first = Object.keys(ambiguous)[0]
    if (first) setDlg({ k: 'choose', rowId: first, text: map?.taskCol ? ref.current.value(first, map.taskCol) : rowTitle(first), choices: ambiguous[first] })
  }
  /** Choose a task for a row (several matched), or (spec 028) Link to an existing task… on a plain row. */
  async function chooseTask(rowId: string, taskId: string) {
    const cur = ref.current
    const tv = await cur.api.taskValues(cur.doc.id, [taskId], map)
    const vals = tv.success ? tv.tasks : {}
    mergeTasks(vals)
    const parts = linkParts([{ rowId, taskId }], map, vals)
    // The cell keeps the title; the row's link to this one task is what decides between same-named tasks.
    const tcol = map?.taskCol
    const title = vals[taskId]?.name ?? (tcol ? cur.value(rowId, tcol) : '')
    const before = tcol ? cur.value(rowId, tcol) : ''
    cur.apply(tcol ? 'chooseTask' : 'linkRow', [...(tcol && before !== title ? [{ kind: 'cells' as const, cells: [{ rowId, colId: tcol, before, after: title }] }] : []), ...parts])
    setAmbiguous(a => { const n = { ...a }; delete n[rowId]; return n })
  }
  async function openChoose(rowId: string) {
    const text = map?.taskCol ? ref.current.value(rowId, map.taskCol) : rowTitle(rowId)
    let list = ambiguous[rowId]
    if (!list) { const r = await ref.current.api.searchTasks(text, {}); list = r.success ? r.tasks : [] }
    setDlg({ k: 'choose', rowId, text, choices: list })
  }

  // ── spec 019: task fields from ⚙ Fields and ＋ ──
  /**
   * Show a field in a column: a new one (from ＋ or the drawer) or an existing
   * regular column (its own words matched first). `win` 'sheet' moves linked
   * tasks to the column's values; otherwise the board's values show. One step.
   */
  async function addField(field: TaskField, at: { colId: string } | { newCol: { id: string; position: number } }, opts: { win?: 'board' | 'sheet'; words?: Record<string, string[]>; heading?: string } = {}) {
    const cur = ref.current, was = cur.doc.extras?.taskMap ?? null
    // Spec 028: field columns need no link; the first one starts a field map with no Task column.
    const m: SheetTaskMap = was ?? { taskCol: null, fields: {} }
    const colId = 'colId' in at ? at.colId : at.newCol.id
    const words = opts.words && (WORD_FIELDS as readonly string[]).includes(field) ? { ...(m.words ?? {}), [field]: { ...(m.words?.[field as WordField] ?? {}), ...opts.words } } : m.words
    const next: SheetTaskMap = { ...m, fields: { ...Object.fromEntries(Object.entries(m.fields).filter(([, f]) => f !== field)), [colId]: field }, ...(words ? { words } : {}) }
    const rt = cur.doc.extras?.rowTasks ?? {}
    const ids = [...new Set(Object.values(rt))]
    const changes: BlankChange[] = []
    if ('newCol' in at) changes.push({ kind: 'insertCols', cols: [{ ...at.newCol, width: null }] })
    changes.push({ kind: 'taskMap', before: was, after: next })
    if (opts.win === 'sheet' && ids.length) {
      // The column's values go to their tasks first (the board's rules; refusals are counted).
      const writes = Object.entries(rt).map(([rowId]) => ({ rowId, field, value: cur.value(rowId, colId) })).filter(w => w.value.trim())
      if (writes.length) {
        const before = cur.doc.extras?.tasks ?? {}
        const r = await cur.api.writeTaskFields(cur.doc.id, writes, next)
        if (r.success) {
          const ok: TaskFieldsChange['cells'] = []
          r.results.forEach((res, i) => { if (res.ok) { const tid = rt[writes[i].rowId]; const was = (before[tid]?.values[field] ?? (field === 'stage' ? before[tid]?.stage : '')) ?? ''; if (was && was !== (res.shown ?? '')) ok.push({ rowId: writes[i].rowId, field, before: was, after: res.shown ?? '' }) } })
          if (ok.length) changes.push({ kind: 'taskFields', cells: ok })
          const refused = r.results.filter(x => !x.ok).length
          if (refused) cur.say(t('result.skippedMixed', { n: refused }))
        }
      }
    }
    const tv = ids.length ? await cur.api.taskValues(cur.doc.id, ids, next) : { success: true as const, tasks: {} as Record<string, LinkedTask> }
    const vals = tv.success ? tv.tasks : {}
    mergeTasks(vals)
    const cells: { rowId: string; colId: string; before: string; after: string }[] = []
    for (const [rowId, tid] of Object.entries(rt)) {
      const tk = vals[tid]
      if (!tk || !tk.applies.includes(field)) continue
      const after = snap(field, tk.values[field] ?? ''), before = cur.value(rowId, colId)
      if (after !== before) cells.push({ rowId, colId, before, after })
    }
    const first = cur.doc.rows[0]?.id
    if (opts.heading && first && isHeading(first, next) && !cur.value(first, colId)) cells.push({ rowId: first, colId, before: '', after: opts.heading })
    if (cells.length) changes.push({ kind: 'cells', cells })
    cur.apply('addField', changes)
  }
  /** A field column back to a regular column: its cells keep the text they show. */
  function removeField(colId: string) {
    const m = ref.current.doc.extras?.taskMap ?? null
    if (!m || !m.fields[colId]) return
    ref.current.apply('unmapField', [{ kind: 'taskMap', before: m, after: { ...m, fields: Object.fromEntries(Object.entries(m.fields).filter(([c]) => c !== colId)) } }])
  }
  /** This sheet's words for a field's values, and whether cells show them. */
  function setWords(field: WordField, words: Record<string, string[]>, show: 'sheet' | 'board') {
    const m = ref.current.doc.extras?.taskMap ?? null
    if (!m) return
    const all = { ...(m.words ?? {}), [field]: words }
    if (!Object.keys(words).length) delete all[field]
    ref.current.apply('words', [{ kind: 'taskMap', before: m, after: { ...m, words: all, show } }])
  }
  /** Spec 019: the first ⚙ Fields step when nothing is linked yet: which column names each row's task. */
  const askLink = () => setDlg({ k: 'link' })

  // ── Add tasks… ──
  async function addTasks(ids: string[]) {
    const cur = ref.current
    if (!map || !ids.length) return
    const titleCol = map.taskCol ?? Object.entries(map.fields).find(([, f]) => f === 'title')?.[0] ?? cur.vCols.find(c => !map.fields[c.id])?.id
    const q = cur.rect()
    const made = cur.makeRows(q.r1 + 1, ids.length)
    const tv = await cur.api.taskValues(cur.doc.id, ids, map)
    const vals = tv.success ? tv.tasks : {}
    mergeTasks(vals)
    const origin = window.location.origin
    const cells: { rowId: string; colId: string; before: string; after: string }[] = []
    made.forEach((r, i) => {
      if (titleCol) cells.push({ rowId: r.id, colId: titleCol, before: '', after: vals[ids[i]]?.name || taskLink(ids[i], origin) })
      const tk = vals[ids[i]]
      if (tk) for (const [colId, f] of Object.entries(map.fields)) if (tk.applies.includes(f) && tk.values[f]) cells.push({ rowId: r.id, colId, before: '', after: snap(f, tk.values[f] ?? '') })
    })
    cur.apply('addTasks', [
      { kind: 'insertRows', rows: made.map(r => ({ ...r, height: null })) },
      { kind: 'cells', cells },
      { kind: 'rowTasks', rows: made.map((r, i) => ({ rowId: r.id, before: null, after: ids[i] })) },
    ])
  }

  // ── Create tasks for rows… ──
  function createRows(only?: string[]): CreateRow[] {
    const cur = ref.current
    if (!map) return []
    const out: CreateRow[] = []
    const list = only ? only.map(id => cur.vRows.find(r => r.id === id)).filter((r): r is Row => !!r) : selRows(cur).map(r => cur.vRows[r])
    for (const row of list) {
      if (!row || rowTasks[row.id]) continue
      const values: TaskFieldValues = {}
      for (const [colId, f] of Object.entries(map.fields)) { if (f === 'task') continue; const v = cur.value(row.id, colId).trim(); if (v) values[f] = v }
      if (!values.title) { const tc = rowTitle(row.id); if (tc) values.title = tc }
      if (!Object.keys(values).length) continue
      out.push({ rowId: row.id, n: (cur.rowIndex.get(row.id) ?? 0) + 1, values })
    }
    return out
  }
  /** "Create task" on an unlinked row (its Task cell or its Task link cell): the same preview, for this row. */
  function createForRow(rowId: string | string[]) {
    const cur = ref.current
    if (cur.ro) { cur.say(cur.ro); return }
    if (!choices?.canCreate) { cur.say(t('menu.cantCreate')); return }
    const rows = createRows(Array.isArray(rowId) ? rowId : [rowId])
    if (rows.length) setDlg({ k: 'create', rows })
  }
  async function createTasks(rows: { rowId: string; values: TaskFieldValues }[], due: string) {
    const cur = ref.current
    if (!map) return
    const r = await cur.api.createTasksForRows(cur.doc.id, rows, { due })
    if (!r.success) { cur.say(t(`why.${r.error === 'protected' || r.error === 'not_authorized' ? r.error : 'generic'}`)); return }
    mergeTasks(r.tasks)
    const origin = window.location.origin
    const tcol = map.taskCol
    const cells = tcol ? r.created.map(c => ({ rowId: c.rowId, colId: tcol, before: cur.value(c.rowId, tcol), after: r.tasks[c.taskId]?.name || taskLink(c.taskId, origin) })).filter(c => c.before !== c.after) : []
    const parts = linkParts(r.created.map(c => ({ rowId: c.rowId, taskId: c.taskId })), map, r.tasks)
    if (r.created.length) cur.apply('createTasks', [...(cells.length ? [{ kind: 'cells' as const, cells }] : []), ...parts])
    cur.say(t('create.done', { n: r.created.length }) + (r.problems.length ? ` ${t('result.skippedMixed', { n: r.problems.length })}` : ''))
  }

  // ── spec 028: one row at a time ──
  const [places, setPlaces] = useState<RowTaskPlaces | null>(null)
  useEffect(() => {
    let live = true
    void ref.current.api.rowTaskPlaces(p.doc.id).then(r => { if (live && r.success) setPlaces(r) })
    return () => { live = false }
  }, [p.doc.id, p.api])
  /** The row's values for its task: every field column's cell, and its title. */
  function rowValues(rowId: string): TaskFieldValues {
    const cur = ref.current, m = cur.doc.extras?.taskMap ?? null
    const values: TaskFieldValues = {}
    for (const [colId, f] of Object.entries(m?.fields ?? {})) { if (f === 'task') continue; const v = cur.value(rowId, colId).trim(); if (v) values[f] = v }
    if (!values.title) { const tt = rowTitle(rowId, m); if (tt) values.title = tt }
    return values
  }
  /** Create task on one row (FR-003–FR-006): only this row is linked; undo deletes the task while it's unchanged. */
  async function makeTask(rowId: string, spaceId?: string) {
    const cur = ref.current
    if (cur.ro) { cur.say(cur.ro); return }
    if (rowTasks[rowId]) return
    const values = rowValues(rowId)
    if (!values.title) { cur.say(t('row.noTitle')); return }
    if (!spaceId && !places?.home) { setDlg({ k: 'space', rowId }); return }
    const r = await cur.api.createRowTask(cur.doc.id, rowId, values, spaceId ? { spaceId } : {})
    if (!r.success) {
      if (r.error === 'no_space') { setDlg({ k: 'space', rowId }); return }
      const known = ['no_title', 'not_allowed_in_space', 'type_not_allowed', 'already_linked', 'not_authorized', 'protected']
      cur.say(t(`row.why.${known.includes(r.error) ? r.error : 'generic'}`))
      return
    }
    mergeTasks(r.tasks)
    const tcol = cur.doc.extras?.taskMap?.taskCol
    const name = r.tasks[r.taskId]?.name ?? values.title
    const cells = tcol && !cur.value(rowId, tcol).trim() ? [{ kind: 'cells' as const, cells: [{ rowId, colId: tcol, before: '', after: name }] }] : []
    cur.apply('createTask', [...cells, { kind: 'rowTasks', rows: [{ rowId, before: null, after: r.taskId, made: r.at }] }])
    const fieldName = (f: TaskField) => { const d = libDef(f); return d ? (locale.startsWith('ar') && d.name_ar ? d.name_ar : d.name_en) : f.startsWith('col:') ? choices?.teamCols.find(c => `col:${c.id}` === f)?.name ?? f : t(`fields.${f}`) }
    const kept = r.kept.length ? ` ${t('row.kept', { list: r.kept.map(k => fieldName(k.field)).join(', ') })}` : ''
    cur.say(t('row.created', { space: r.space?.name ?? '' }) + kept, false, { label: t('row.openTask'), href: taskLink(r.taskId) })
  }
  /** Unlink one row: the task stays on the board, the row keeps the values it shows. */
  function unlinkRow(rowId: string) {
    const cur = ref.current
    if (cur.ro) { cur.say(cur.ro); return }
    const id = rowTasks[rowId]
    if (!id) return
    const m = cur.doc.extras?.taskMap ?? null, tk = tasks[id]
    // The cells keep what they showed (a stage by its id, library values as stored).
    const cells: { rowId: string; colId: string; before: string; after: string }[] = []
    if (tk && m) for (const [colId, f] of Object.entries(m.fields)) {
      if (f === 'task' || !tk.applies.includes(f)) continue
      const after = tk.values[f] ?? '', before = cur.value(rowId, colId)
      if (after !== before) cells.push({ rowId, colId, before, after })
    }
    cur.apply('unlinkRow', [...(cells.length ? [{ kind: 'cells' as const, cells }] : []), { kind: 'rowTasks', rows: [{ rowId, before: id, after: null }] }])
    cur.say(t('row.unlinked'))
  }
  /** The row menu's task items for one row (spec 028): Create task in <Space>, Link to an existing task…, Unlink. */
  function rowActions(rowId: string): { key: string; label: string; onSelect(): void }[] {
    if (isHeading(rowId)) return []
    if (rowTasks[rowId]) return [{ key: 'unlinkRow', label: t('row.unlink'), onSelect: () => unlinkRow(rowId) }]
    return [
      { key: 'createRow', label: places?.home ? t('row.createIn', { space: places.home.name }) : t('row.create'), onSelect: () => void makeTask(rowId) },
      { key: 'linkRow', label: t('row.link'), onSelect: () => void openChoose(rowId) },
    ]
  }

  // ── the workbook's Board ▾ menu ──
  const unlinkedSelected = (() => { if (!map) return 0; let n = 0; for (const r of selRows(p)) { const row = p.vRows[r]; if (row && !rowTasks[row.id]) n++ } return n })()
  const stateKey = JSON.stringify({ linked: !!map, canCreate: !!choices?.canCreate, unlinkedSelected, readOnly: p.ro })
  useEffect(() => {
    document.dispatchEvent(new CustomEvent<LinksState>(LINKS_STATE, { detail: JSON.parse(stateKey) }))
  }, [stateKey])
  useEffect(() => () => { document.dispatchEvent(new CustomEvent(LINKS_STATE, { detail: null })) }, [])
  useEffect(() => {
    const on = (e: Event) => {
      const what = (e as CustomEvent<LinksWhat>).detail
      if (ref.current.ro && what !== 'refresh') { ref.current.say(ref.current.ro); return }
      if (what === 'link') setDlg({ k: 'link' })
      else if (what === 'add') setDlg({ k: 'add' })
      else if (what === 'create') setDlg({ k: 'create', rows: createRows() })
      else void refresh(true)
    }
    document.addEventListener(LINKS_OPEN, on)
    return () => document.removeEventListener(LINKS_OPEN, on)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  // ── board changes (R6): on focus and every 60 s while visible ──
  const refresh = useCallback(async (loud = false) => {
    const cur = ref.current
    if (!cur.doc.extras?.taskMap && !Object.keys(cur.doc.extras?.rowTasks ?? {}).length) return
    const r = await cur.api.refreshTaskFields(cur.doc.id)
    if (!r.success) return
    cur.patch(d => {
      const cells = { ...d.cells }
      for (const c of r.cells) { const row = { ...(cells[c.rowId] ?? {}) }; if (c.value) row[c.colId] = c.value; else delete row[c.colId]; cells[c.rowId] = row }
      return { ...d, cells, extras: { ...d.extras!, tasks: { ...(d.extras?.tasks ?? {}), ...r.tasks }, rowTasks: r.rowTasks } }
    })
    if (loud) cur.say(t('result.refreshed'))
  }, [t])
  const anyLinked = !!map || Object.keys(rowTasks).length > 0
  useEffect(() => {
    if (!anyLinked) return
    const tick = () => { if (document.visibilityState === 'visible') void refresh() }
    const id = window.setInterval(tick, 60_000)
    const onVis = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis) }
  }, [anyLinked, refresh]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── dialogs ──
  const close = () => setDlg(null)
  let node: ReactNode = null
  if (dlg?.k === 'link') node = <LinkDialog cols={colInfo()} map={map} teamCols={choices?.teamCols ?? []} onSave={saveLink} onUnlink={unlink} onReview={review} onClose={close} />
  if (dlg?.k === 'choose') node = <ChooseTask text={dlg.text} row={(p.rowIndex.get(dlg.rowId) ?? 0) + 1} choices={dlg.choices}
    search={async q => { const r = await p.api.searchTasks(q, {}); return r.success ? r.tasks : [] }} onPick={id => void chooseTask(dlg.rowId, id)} onClose={close} />
  if (dlg?.k === 'add') node = <AddTasks below={(p.rowIndex.get(p.vRows[p.rect().r1]?.id ?? '') ?? 0) + 1} people={choices?.people ?? []} projects={choices?.projects ?? []}
    search={async (q, f) => { const r = await p.api.searchTasks(q, f); return r.success ? r.tasks : [] }} onAdd={ids => void addTasks(ids)} onClose={close} />
  if (dlg?.k === 'create') node = <CreateTasksPreview rows={dlg.rows} people={choices?.people ?? []} onCreate={createTasks} onClose={close} />
  if (dlg?.k === 'space') { const rowId = dlg.rowId; node = <SpacePick spaces={places?.spaces ?? []} onPick={id => { close(); void makeTask(rowId, id) }} onClose={close} /> }

  return { map, rowTasks, tasks, taskOfRow, shown, noteOfRow, applyRouted, openChoose, node, teamCols: choices?.teamCols ?? [], choices, addField, removeField, setWords, askLink, isHeading, createForRow, canCreate: !!choices?.canCreate, addTheme, canAddTheme: !!choices?.canAddTheme,
    library: lib, libDef, makeTask, unlinkRow, rowActions, home: places?.home ?? null }
}

/** Spec 028 (R7): undoing Create task deletes the task while it is still as it was made. */
export async function replayRowTasks(api: LinksApi, sheetId: string, change: RowTasksChange, say: (text: string) => void, tr: (k: string) => string) {
  for (const x of change.rows) {
    if (!x.made || !x.before || x.after) continue
    const r = await api.undoRowTask(sheetId, x.rowId, x.before, x.made)
    if (r.success && !r.deleted) say(tr('row.undoKept'))
  }
}

/** Undo and redo of mapped cells: the earlier values go back through the board's rules (R5). */
export async function replayTaskFields(api: LinksApi, sheetId: string, change: TaskFieldsChange, patch: (fn: (d: SheetDoc) => SheetDoc) => void, say: (text: string) => void, tr: (k: string, v?: Record<string, number>) => string) {
  const r = await api.writeTaskFields(sheetId, change.cells.map(c => ({ rowId: c.rowId, field: c.field, value: c.after })))
  if (!r.success) { say(tr('why.generic')); return }
  patch(d => ({ ...d, extras: { ...d.extras!, tasks: { ...(d.extras?.tasks ?? {}), ...r.tasks } } }))
  const refused = r.results.filter(x => !x.ok).length
  if (refused) say(tr('result.skippedMixed', { n: refused }))
}
