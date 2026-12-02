'use client'

/**
 * The cell, row-number and heading menus on the Video and Content sheets
 * (spec 013 FR-040–FR-045, T042), and their row heights.
 *
 * - Cut, Copy, Paste and Clear act on the selection, through the linked editing.
 * - Insert row starts a new clip or piece in that row's group, as "+ Clip" and
 *   "+ Piece" do: a row is a task, so it has to belong somewhere.
 * - Delete rows asks, then drops clips or archives pieces through today's API,
 *   as one step Undo can bring back.
 * - Insert column opens spec 010's add-column form; only the team's own
 *   columns can be deleted.
 * - Row heights are shared by the team (`setLinkedRowHeights`).
 */
import { useContext, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import type { CellWrite, GridCol, GridRect, MenuTarget, WriteResult, WriteWhy } from './GridCore'
import { parseClipboard, pastePlan, toGrid } from '@/lib/sheet-clipboard'
import { PopMenu, type PopItem } from '@/components/sheets/PopMenu'
import { ConfirmDialog, ResizeDialog } from '@/components/sheets/Dialogs'
import type { SheetColumnsHook } from './useSheetColumns'
import { LinkedFormatsContext } from '@/components/sheets/format/context'
import { askComment, sendFormat } from '@/components/sheets/format/bus'
import { readClipboard } from '@/components/sheets/format/EditTools'
import { MI } from './menuIcons'
import { areaRows, unionCells } from '@/lib/sheet-selection'

export interface LinkedMenuInput<R extends { key: string }> {
  rows: R[]
  cols: GridCol[]
  widths: Record<GridCol, number>
  columns: SheetColumnsHook
  /** The sheet's word for removing a row. */
  removal: 'drop' | 'archive'
  /** The task a row holds, if any. */
  taskOf(row: R): { id: string } | null
  /** Whether this member may drop or archive this row now. */
  canRemove(row: R): boolean
  /** Start a new clip or piece in this row's group (spec 029: above or below it); false when it has none. */
  insertRow(row: R, where?: 'above' | 'below'): boolean
  /** Spec 029: open a row's task in the panel (Open task, Show edit history). */
  openTask?(taskId: string, history?: boolean): void
  /** Spec 032 (B1, B4): a row's height for its wrapped or turned cells, when it has none set by hand. */
  autoHeight?(row: R): number | null
  /** Spec 029: a filter is on (Create a filter reads Remove filter). */
  filtered?: boolean
  /** Spec 029: a cell's shown text (Filter by cell value). */
  shownText?(row: R, col: GridCol): string
  /** Spec 029: link columns open their link editor (Insert link). */
  isLinkCol?(col: GridCol): boolean
  openCell?(row: R, col: GridCol, anchor: HTMLElement): void
  /** Spec 029: the column's Rename and Edit field… (the heading's own menu). */
  renameCol?(col: GridCol, anchor: HTMLElement): void
  editField?(col: GridCol, anchor: HTMLElement): void
  /** Spec 029: Hide column (the Title column stays). */
  hideCol?(col: GridCol): void
  writeCells(writes: CellWrite[], why: WriteWhy): Promise<WriteResult>
  dropRows(taskIds: string[]): Promise<void>
  onSkipped?(skipped: Partial<Record<string, number>>): void
  say(text: string): void
  /** Saved heights by task id, and how to save new ones. */
  heights?: Record<string, number>
  saveHeights?(entries: { taskId: string; height: number | null }[]): Promise<{ success: boolean }>
  /** Spec 017: every selected area, the newest last. */
  areas?(): GridRect[]
  /** Owner, 30 Nov 2026: Delete N rows (as Excel) beside Archive — which rows this member may delete, and the deleting. */
  canDelete?(row: R): boolean
  deleteRows?(rows: R[], anchor: HTMLElement): void
}

export function useLinkedMenu<R extends { key: string }>(p: LinkedMenuInput<R>) {
  const t = useTranslations('sheets')
  const ta = useTranslations('sheets.areas')
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; items: PopItem[]; anchor: HTMLElement } | null>(null)
  const [confirm, setConfirm] = useState<{ taskIds: string[] } | null>(null)
  const [resize, setResize] = useState<{ kind: 'row' | 'col'; keys: string[]; value: number } | null>(null)
  const [heights, setHeights] = useState<Record<string, number>>(p.heights ?? {})

  const focusActive = (anchor: HTMLElement) => requestAnimationFrame(() => {
    const a = document.activeElement
    if (a && a !== document.body && a.closest('[role="dialog"], [role="menu"]')) return
    anchor.closest('[data-sheet-grid]')?.querySelector<HTMLElement>('.fx-sheet-td.is-active')?.focus({ preventScroll: true })
  })

  function clipboardCommand(kind: 'copy' | 'cut', anchor: HTMLElement) {
    const cell = anchor.closest('[data-sheet-grid]')?.querySelector<HTMLElement>('.fx-sheet-td.is-active') ?? anchor
    cell.focus()
    let ok = false
    try { ok = document.execCommand(kind) } catch { ok = false }
    if (!ok) p.say(t('grid.pasteHint'))
  }
  async function menuPaste(q: GridRect, sel: GridRect[] = [q]) {
    let html = '', text = ''
    try {
      for (const it of await navigator.clipboard.read()) {
        if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text()
        if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text()
      }
    } catch {
      try { text = await navigator.clipboard.readText() } catch { p.say(t('grid.pasteHint')); return }
    }
    const g = toGrid(parseClipboard({ html, text }, new DOMParser()))
    if (!g.length) return
    if (sel.length > 1) {
      // Spec 017 FR-012: one cell fills every area; a block needs one area.
      if (g.length !== 1 || g[0].length !== 1) { p.say(ta('pasteBlock')); return }
      const res = await p.writeCells(unionCells(sel).map(({ r, c }) => ({ r, c, value: g[0][0] })), 'paste')
      if (res) p.onSkipped?.(res.skipped)
      return
    }
    const plan = pastePlan(g, q)
    const list: CellWrite[] = []
    for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) list.push({ r: q.r0 + r, c: q.c0 + c, value: plan.value(r, c) })
    const res = await p.writeCells(list, 'paste')
    if (res) p.onSkipped?.(res.skipped)
  }
  async function clear(sel: GridRect[]) {
    const list: CellWrite[] = unionCells(sel).map(({ r, c }) => ({ r, c, value: '' }))
    const res = await p.writeCells(list, 'clear')
    if (res) p.onSkipped?.(res.skipped)
  }

  function setRowHeights(keys: string[], h: number | null) {
    const ids = keys.map(k => p.rows.find(r => r.key === k)).map(r => (r ? p.taskOf(r)?.id : null)).filter((x): x is string => !!x)
    if (!ids.length) return
    const before = heights
    setHeights(hs => { const n = { ...hs }; for (const id of ids) { if (h === null) delete n[id]; else n[id] = h } return n })
    void p.saveHeights?.(ids.map(taskId => ({ taskId, height: h }))).then(r => { if (!r.success) { setHeights(before); p.say(t('err.generic')) } })
  }

  const inWorkbook = !!useContext(LinkedFormatsContext)
  function contextMenu(target: MenuTarget, at: { x: number; y: number }, anchor: HTMLElement) {
    const q = target.rect
    // Spec 017: opened inside a selection of several areas, the menu acts on all of them.
    const all = p.areas?.() ?? [q]
    const tr = target.kind === 'col' ? 0 : target.r, tc = target.kind === 'row' ? 0 : target.c
    const inside = all.length > 1 && (target.kind === 'row' ? all.some(a => tr >= a.r0 && tr <= a.r1)
      : target.kind === 'col' ? all.some(a => tc >= a.c0 && tc <= a.c1)
      : all.some(a => tr >= a.r0 && tr <= a.r1 && tc >= a.c0 && tc <= a.c1))
    const areas = inside ? all : [q]
    const one = inside ? { disabled: true, why: ta('oneArea') } : {}
    const sel = inside ? areaRows(areas).map(r => p.rows[r]).filter((r): r is R => !!r) : p.rows.slice(q.r0, q.r1 + 1)
    const removable = sel.filter(r => p.canRemove(r)).map(r => p.taskOf(r)!.id)
    const here = p.rows[target.kind === 'col' ? q.r0 : target.r]
    const cols = p.cols.slice(q.c0, q.c1 + 1)
    const col = target.kind === 'row' ? p.cols[0] : p.cols[target.kind === 'col' ? target.c : target.c]
    const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    const k = (key: string) => `${mac ? '⌘' : 'Ctrl+'}${key}`
    const no = (why: string) => ({ disabled: true, why })
    // Spec 029 (design/sheet-context-menu.html): Google Sheets' order, words and icons.
    const sub = (items: PopItem[]) => () => requestAnimationFrame(() => requestAnimationFrame(() => setMenu({ at, anchor, items })))
    const pasteMode = (mode: 'values' | 'formats') => async () => {
      const clipData = await readClipboard()
      if (!clipData || !clipData.grid.length) { p.say(t('format.edit.noClip')); return }
      sendFormat('linked', { kind: 'pasteSpecial', mode, transpose: false, grid: clipData.grid, styles: clipData.styles, keys: clipData.keys })
    }
    const clip: PopItem[] = [
      { key: 'cut', icon: MI.cut, label: t('menu.cut'), kbd: k('X'), ...one, onSelect: () => clipboardCommand('cut', anchor) },
      { key: 'copy', icon: MI.copy, label: t('menu.copy'), kbd: k('C'), onSelect: () => clipboardCommand('copy', anchor) },
      { key: 'paste', icon: MI.paste, label: t('menu.paste'), kbd: k('V'), onSelect: () => void menuPaste(q, areas) },
    ]
    const pasteSpecial: PopItem = { key: 'pasteSpecial', icon: MI.paste, label: t('menu.pasteSpecial'), sub: true, ...(inWorkbook ? one : no(t('menu.inWorkbook'))),
      onSelect: sub([
        { key: 'pasteValues', label: t('menu.pasteValues'), kbd: mac ? '⌘⇧V' : 'Ctrl+Shift+V', onSelect: () => void pasteMode('values')() },
        { key: 'pasteFormats', label: t('menu.pasteFormats'), kbd: mac ? '⌘⌥V' : 'Ctrl+Alt+V', onSelect: () => void pasteMode('formats')() },
      ]) }
    const task = here ? p.taskOf(here) : null
    const insertAbove: PopItem = { key: 'insertRow', icon: MI.plus, label: t('menu.insert1RowAbove'), ...one, onSelect: () => { if (here && !p.insertRow(here, 'above')) p.say(t('err.generic')) } }
    const insertBelow: PopItem = { key: 'insertRowBelow', icon: MI.plus, label: t('menu.insert1RowBelow'), ...one, onSelect: () => { if (here && !p.insertRow(here, 'below')) p.say(t('err.generic')) } }
    const removeRows: PopItem = {
      key: 'deleteRow', icon: MI.archive,
      label: p.removal === 'drop' ? t('menu.dropRows', { n: removable.length || sel.length }) : t('menu.archiveRows', { n: removable.length || sel.length }),
      ...(removable.length ? {} : no(t('menu.cantRemove'))),
      onSelect: () => setConfirm({ taskIds: removable }),
    }
    const deletableRows = p.deleteRows ? sel.filter(r => p.canDelete?.(r) ?? false) : []
    const deleteRows: PopItem[] = p.deleteRows ? [{
      key: 'deleteRows', icon: MI.bin, label: t('menu.deleteRow', { n: deletableRows.length || sel.length }),
      ...(deletableRows.length ? {} : no(t('menu.cantDelete'))),
      onSelect: () => p.deleteRows!(deletableRows, anchor),
    }] : []
    const insertCols: PopItem[] = [
      { key: 'insertColLeft', icon: MI.plus, label: t('menu.insertColLeft'), ...(col === 'title' ? no(t('menu.titleFirst')) : one), onSelect: () => p.columns.grid.insertColumn('before', col, anchor) },
      { key: 'insertColRight', icon: MI.plus, label: t('menu.insertColRight'), ...one, onSelect: () => p.columns.grid.insertColumn('after', cols[cols.length - 1] ?? col, anchor) },
    ]
    const deletable = !inside && cols.length === 1 && p.columns.grid.canDelete(cols[0])
    const deleteCol: PopItem = { key: 'deleteCol', icon: MI.bin, label: t('menu.deleteCol', { n: cols.length }),
      ...(deletable ? {} : no(cols.length > 1 ? t('menu.oneColumn') : t('menu.pipelineCol'))),
      onSelect: () => p.columns.grid.deleteColumn(cols[0], anchor) }
    const resizeRow: PopItem = { key: 'resizeRow', icon: MI.rowH, label: t('menu.resizeRow'),
      ...(sel.some(r => p.taskOf(r)) ? {} : no(t('menu.noTask'))),
      onSelect: () => setResize({ kind: 'row', keys: sel.map(r => r.key), value: (here && p.taskOf(here) && heights[p.taskOf(here)!.id]) || 24 }) }
    const hideCol: PopItem[] = p.hideCol && target.kind === 'col' ? [{ key: 'hideCol', icon: MI.hide, label: t('menu.hideCol'),
      ...(col === 'title' ? no(t('menu.titleStays')) : {}), onSelect: () => p.hideCol!(col) }] : []
    const resizeCol: PopItem = { key: 'resizeCol', icon: MI.colW, label: t('menu.resizeCol'),
      onSelect: () => setResize({ kind: 'col', keys: cols, value: p.widths[cols[0]] ?? 120 }) }
    const clearItem = (label: string): PopItem => ({ key: 'clear', icon: MI.clear, label, kbd: 'Delete', onSelect: () => void clear(areas) })
    const createFilter: PopItem = ({ key: 'createFilter', icon: MI.filter, label: p.filtered ? t('menu.removeFilter') : t('menu.createFilter'), ...(inWorkbook ? {} : no(t('menu.inWorkbook'))), onSelect: () => sendFormat('linked', { kind: 'filter', op: 'toggle' }) })
    const shown = here && p.shownText ? p.shownText(here, col).trim() : ''
    const filterBy: PopItem[] = p.shownText && inWorkbook ? [{ key: 'filterByValue', icon: MI.filter, label: t('menu.filterByValue'), ...(shown ? {} : no(t('menu.emptyCell'))),
      onSelect: () => sendFormat('linked', { kind: 'filterCol', col: String(col), f: { values: [shown] } }) }] : []
    const taskLines: PopItem[] = task && p.openTask ? [
      { key: 'openTask', icon: MI.open, label: t('menu.openTask'), onSelect: () => p.openTask!(task.id) },
      { key: 'history', icon: MI.history, label: t('menu.editHistory'), onSelect: () => p.openTask!(task.id, true) },
    ] : []
    const linkLine: PopItem[] = here && p.isLinkCol?.(col) && p.openCell ? [{ key: 'insertLink', icon: MI.link, label: t('menu.insertLink'), kbd: k('K'), onSelect: () => p.openCell!(here, col, anchor) }] : []
    const commentLine: PopItem[] = inWorkbook && target.kind === 'cell' ? [{ key: 'comment', icon: MI.comment, label: t('menu.comment'), kbd: mac ? '⌘⌥M' : 'Ctrl+Alt+M', onSelect: () => askComment() }] : []
    const more: PopItem = { key: 'more', icon: MI.more, label: t('menu.moreCell'), sub: true,
      onSelect: sub([clearItem(t('menu.clear')), resizeRow, resizeCol]) }
    const sortLines: PopItem[] = inWorkbook ? [
      { key: 'sortAsc', icon: MI.sortAsc, label: t('menu.sortAsc'), ...one, onSelect: () => sendFormat('linked', { kind: 'sort', keys: [{ col: String(col), dir: 'asc' }], header: false }) },
      { key: 'sortDesc', icon: MI.sortDesc, label: t('menu.sortDesc'), ...one, onSelect: () => sendFormat('linked', { kind: 'sort', keys: [{ col: String(col), dir: 'desc' }], header: false }) },
    ] : []
    const colOwn: PopItem[] = [
      ...(p.renameCol ? [{ key: 'renameCol', icon: MI.rename, label: t('menu.renameCol'), onSelect: () => p.renameCol!(col, anchor) } as PopItem] : []),
      ...(p.editField ? [{ key: 'editField', icon: MI.field, label: t('menu.editField'), onSelect: () => p.editField!(col, anchor) } as PopItem] : []),
    ]
    const sep = (key: string): PopItem => ({ kind: 'sep', key })
    const group = (key: string, list: PopItem[]) => (list.length ? [sep(key), ...list] : [])
    const items: PopItem[] = target.kind === 'row'
      ? [...clip, pasteSpecial, sep('s1'), insertAbove, insertBelow, sep('s2'), ...deleteRows, clearItem(t('menu.clearRow')), removeRows, resizeRow, ...group('s3', taskLines.slice(0, 1))]
      : target.kind === 'col'
        ? [...clip, sep('s1'), ...insertCols, sep('s2'), deleteCol, clearItem(t('menu.clearCol')), ...hideCol, resizeCol, ...group('s3', [createFilter, ...sortLines]), ...group('s4', colOwn)]
        : [...clip, pasteSpecial, sep('s1'), insertAbove, ...insertCols, sep('s2'), ...deleteRows, deleteCol, removeRows,
           ...group('s3', [createFilter, ...filterBy]), ...group('s4', taskLines), ...group('s5', [...linkLine, ...commentLine]), sep('s6'), more]
    setMenu({ at, items, anchor })
  }

  const node: ReactNode = (
    <>
      {menu && <PopMenu at={menu.at} items={menu.items} label={t('tabMenu.label')} attr="data-cell-menu"
                        onClose={() => { const a = menu.anchor; setMenu(null); focusActive(a) }} />}
      {confirm && (
        <ConfirmDialog danger attr="data-drop-rows"
                       title={p.removal === 'drop' ? t('menu.deleteRowsTitle', { n: confirm.taskIds.length }) : t('menu.archiveRowsTitle', { n: confirm.taskIds.length })}
                       body={p.removal === 'drop' ? t('menu.deleteRowsNote') : t('menu.archiveRowsNote')}
                       ok={p.removal === 'drop' ? t('menu.drop') : t('menu.archive')} cancel={t('deleteSheet.cancel')}
                       onCancel={() => setConfirm(null)}
                       onOk={() => { const ids = confirm.taskIds; setConfirm(null); void p.dropRows(ids) }} />
      )}
      {resize && (
        <ResizeDialog kind={resize.kind} value={resize.value} onCancel={() => setResize(null)}
                      onOk={v => {
                        if (resize.kind === 'row') setRowHeights(resize.keys, v)
                        else for (const c of resize.keys) p.columns.grid.onResize(c, v ?? 120)
                        setResize(null)
                      }} />
      )}
    </>
  )

  return {
    contextMenu,
    node,
    rowHeight: (row: R) => { const id = p.taskOf(row)?.id; return (id && heights[id]) || p.autoHeight?.(row) || null },
    onRowResize: (row: R, h: number | null) => setRowHeights([row.key], h),
  }
}
