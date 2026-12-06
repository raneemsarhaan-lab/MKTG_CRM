'use client'

/**
 * The video sheet (spec 008): every clip of a video in one dense grid, beside
 * the board and from the same tasks.
 *
 * Redesigned (design/video-sheet-v2.html): a slim bar with Board | Sheet, + Column, ⋯
 * (Columns, Mine, Show published, Show dropped, Paste clips) and + New clip; each
 * video is a band with its clips' progress; lettered columns. Every change goes through the host's `api`, which is the board's own
 * code path, so the sheet can never do what the board would refuse.
 *
 * Sheet lab, 6 Dec 2026: brought up to the live Content sheet's behaviours (the "Frozen" list) — plain rows,
 * Insert row above / below, row drag, the hover 🗑 and Delete N rows, Owner (Reviewer), Priority, Tags, Brand
 * and date cells, link cells with the web-link check, Show published, the field library's ＋, the bulk bar's
 * Space, Archive and Delete, and the sheet's own key for saved settings. Clips stay clips: "+ Clip" and
 * "+ New clip" add clips, Paste clips is the clip counterpart of Paste plan, and a clip can't be unlinked
 * from its task (it would leave its video).
 */
import { useAddLabel } from '@/components/spaces/addLabel'
import { useMediaLinks } from '@/components/media/MediaLinks'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Priority, SheetColumnSet, StageId, Task } from '@/types/index'
import { MAX_INLINE_BYTES, MAX_UPLOAD_BYTES } from '@/lib/attachments'
import { formatBytes } from '@/components/kanban/attachments/limits'
import { nextFreeName, sameName } from '@/components/kanban/attachments/names'
import { buildRows, clipsOf } from '@/components/sheet/rows'
import { orderId, placeRows, type LineRec, type VideoDraft, type VideoRow } from './lines'
import { ViewPair } from '@/components/board/ViewPair'
import { formatLength, parseClipTime } from '@/components/sheet/time'
import { SheetGrid, type ActiveCell, type GridCol } from './SheetGrid'
import { SheetMenu, SheetPopover, type MenuItem } from '@/components/sheet/SheetMenu'
import { statusMenuItems, useStageNames } from '@/components/sheet/StatusCell'
import { editorMenuItems } from '@/components/sheet/EditorCell'
import { splitFiles, hostOf, type FilesCellState } from '@/components/sheet/FilesCell'
import { LinkPrompt } from '@/components/sheet/PublishedCell'
import { PastePreview } from '@/components/sheet/PastePreview'
import { cellsFromHtml, cellsFromText, looksLikeRows, type PastedCell } from '@/components/sheet/parse-clips'
import { FILE_RE } from '@/lib/clip-file-name'
import { useSkipText } from '@/components/sheet/skip-text'
import type { VideoSheetProps } from '@/components/sheet/types'
import { useTaskFieldColumns } from '@/components/fields/taskFieldColumns'
import { useMakeField } from '@/components/fields/useMakeField'
import { useSheetColumns } from '@/components/sheet/useSheetColumns'
import { openFields, openAddColumn, ROWS_COMMAND, type RowsCommand } from '@/components/sheets/links/FieldsPanel'
import { useShowPublished } from '@/lib/use-show-published'
import { ConfirmDialog } from '@/components/sheets/Dialogs'
import { useAddColumn } from '@/components/fields/useAddColumn'
import { setMyColumns } from '@/actions/fields'
import { isWebLink } from '@/lib/content-plan'
import { LinkTaskPick } from '@/components/content/RowDialogs'
import { readDate } from '@/components/content/ContentSheet'
import { useCardFields } from '@/components/fields/CardFields'
import { PRIORITIES, priorityColor } from '@/lib/priorities'
import { LinkedFormatsContext } from '@/components/sheets/format/context'
import type { ContentSheetProps } from '@/components/content/types'
import type { SheetApi } from '@/components/sheet/types'
import { NamePrompt } from '@/components/content/ThemeEditor'
import { BulkBar, type BulkPatch } from '@/components/kanban/BulkBar'
import { clipLink, CLIP_LINK_COLS } from './SheetGrid'
import type { LinkRole } from '@/types/index'
import { useMoveError, type MoveRefusal } from '@/components/fields/moveErrors'
import { Chip, usePhone, usePhoneView, ViewSwitch } from '@/components/sheet/PhoneCards'
import { VideoCards, isLateClip } from './VideoCards'

/** The Content sheet's link columns on the Video sheet (design/video-sheet-v4.html). */
type LinkCol = typeof CLIP_LINK_COLS[number]
const isLinkCol = (c: string): c is LinkCol => (CLIP_LINK_COLS as readonly string[]).includes(c)

type Popup =
  | { kind: 'menu'; label: string; anchor: HTMLElement; items: MenuItem[] }
  /** A link cell, or Files' "Paste a link"; `prompt`: asked after a move to Published. */
  | { kind: 'link'; anchor: HTMLElement; taskId: string; mode: 'files' | LinkCol; prompt?: boolean }
  | { kind: 'drop'; anchor: HTMLElement; task: Task }
  | { kind: 'video'; anchor: HTMLElement }
  | { kind: 'delTask'; anchor: HTMLElement; task: Task }
  | { kind: 'delRows'; anchor: HTMLElement; rows: VideoRow[] }
  | { kind: 'linkTask'; anchor: HTMLElement; rec: LineRec }
  | { kind: 'rowSpace'; anchor: HTMLElement; taskId: string }

type Res = { success: boolean; error?: string }
/** The lab host's calls beyond the board's: the Content sheet's (plain rows, links, tags, delete, Spaces). */
export interface LabVideoApi extends SheetApi {
  setPieceLink?(taskId: string, role: LinkRole, url: string): Promise<Res>
  updatePiece?(taskId: string, patch: { post_url?: string | null; published_url?: string | null; publish_date?: string | null }): Promise<Res>
  setTags?(taskId: string, tagIds: string[]): Promise<Res>
  /** A plain row under a video, beside another row or at the video's end. */
  addRow?(input: { videoId: string; title: string; anchor?: { id: string; where: 'above' | 'below' } | null }): Promise<Res & { row?: LineRec }>
  updateRow?(id: string, patch: { title?: string; date?: string | null; values?: Record<string, string | null> }): Promise<Res>
  deleteRow?(id: string): Promise<Res>
  /** A clip (its task id) or a plain row, to another video or beside another row. */
  moveRow?(id: string, to: { videoId: string; anchor?: { id: string; where: 'above' | 'below' } | null }): Promise<Res>
  /** Make task: the plain row becomes a clip of its video, in its place. */
  makeTask?(id: string): Promise<Res & { taskId?: string }>
  /** Link a task…: an existing task becomes a clip of the row's video, in the row's place. */
  linkRowTask?(id: string, taskId: string): Promise<Res>
}
export type LabVideoProps = Omit<VideoSheetProps, 'api'> & {
  api: LabVideoApi
  /** Plain rows, and each video's order of clips and plain rows. */
  lines?: LineRec[]
  order?: Record<string, string[]>
  brands?: { id: string; name: string }[]
  spaces?: { id: string; name: string; archived_at?: string | null }[]
  /** The field library (＋) and My view / Default view, as the Content sheet. */
  fieldSystem?: ContentSheetProps['fieldSystem']
}

const KNOWN_ERRORS = ['child_rows_off', 'not_authenticated', 'not_found', 'not_authorized', 'stage_not_in_pipeline', 'terminal',
  'not_a_video', 'not_a_clip', 'dropped', 'bad_link', 'bad_times', 'duplicate_file_name', 'generic']

export function VideoSheet(p: LabVideoProps) {
  const t = useTranslations('sheet')
  const tct = useTranslations('content')
  const tFieldsCol = useTranslations('content.col')
  const tPriority = useTranslations('priority')
  const sheetTags = useCardFields()?.tags
  const newClipText = useAddLabel(t('newClipButton'))
  const tHandoff = useTranslations('handoff')
  const tSp = useTranslations('spaces')
  /** Spec 022: a linked row whose tasks haven't all passed D-Check moves only from Ready For Design to F-Check. */
  const linkedLimit = (task: Task) => {
    const open = p.tasks.some(x => x.content_task_id === task.id && !!x.media_board && !x.dropped_at && !['final-check', 'ready-publish', 'scheduled', 'publish'].includes(x.status))
    const band: string[] = ['r-design', 'd-prog', 'd-check', 'final-check']
    return open ? (s: StageId) => band.includes(s) : null
  }

  const ta = useTranslations('attachments')
  const tl = useTranslations('sheets.links')
  const tp = useTranslations('phoneCards')
  const names = useStageNames()
  const me = p.me

  // ── preferences (per member, this device) ───────────────────────────────
  // One column set for everyone; Columns shows or hides the rest.
  const set: SheetColumnSet = 'sheet'
  const [showDropped, setShowDropped] = useState(true)
  // Owner, 1 Dec 2026 (as the Content sheet): published clips are hidden until Show published.
  const [showPublished, setShowPublished] = useShowPublished()
  const [mine, setMine] = useState(false)
  const lead = me.access === 'admin' || me.access === 'superuser'
  // Spec 032 (B2): saved settings under the workbook's own key for this sheet.
  const sheetKey = (useContext(LinkedFormatsContext)?.sheetKey ?? 'linked_video') as 'linked_video'
  const [more, setMore] = useState(false)
  const moreRef = useRef<HTMLDivElement | null>(null)
  const moreBtnRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    try {
      if (window.localStorage.getItem('momentum.sheet.dropped') === '0') setShowDropped(false)
    } catch { /* storage refused: defaults stand */ }
  }, [])
  useEffect(() => {
    if (!more) return
    const off = (e: PointerEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMore(false) }
    // Esc closes the panel and focus goes back to ⋯, not to the page.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const a = document.activeElement
      setMore(false)
      if (!a || a === document.body || moreRef.current?.contains(a)) moreBtnRef.current?.focus()
    }
    document.addEventListener('pointerdown', off)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc) }
  }, [more])
  function toggleDropped() {
    setShowDropped(v => {
      try { window.localStorage.setItem('momentum.sheet.dropped', v ? '0' : '1') } catch { /* private mode */ }
      return !v
    })
  }

  // ── rows ────────────────────────────────────────────────────────────────
  // Owner, 6 Dec 2026 ("like the Content sheet"): every video starts open.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  /** Grouped another way, every video shows all its clips (as the Content sheet's themes). */
  const [groupMode, setGroupMode] = useState('video')
  const noneCollapsed = useMemo(() => new Set<string>(), [])
  const [drafts, setDrafts] = useState<VideoDraft[]>([])
  const [editDraft, setEditDraft] = useState<string | null>(null)
  const shownTasks = useMemo(() => (showPublished ? p.tasks : p.tasks.filter(x => !(x.parent_task_id && x.status === 'publish'))), [p.tasks, showPublished])
  const rows: VideoRow[] = useMemo(() => placeRows(buildRows(shownTasks, {
    videoId: p.videoId, mine, showDropped, me: me.id, collapsed: groupMode === 'video' ? collapsed : noneCollapsed, drafts, query: p.query,
  }), { lines: p.lines ?? [], order: p.order ?? {}, drafts, query: p.query }), [shownTasks, p.videoId, mine, showDropped, me.id, collapsed, groupMode, noneCollapsed, drafts, p.query, p.lines, p.order])

  const [active, setActive] = useState<ActiveCell | null>(null)

  // ── phone: cards or grid (design/sheets-ux.html), as the live sheet ──────
  const phone = usePhone()
  const [phoneView, setPhoneView] = usePhoneView()
  const cards = phone && phoneView === 'cards'
  const [lateOnly, setLateOnly] = useState(false)
  const clipTasks = useMemo(() => p.tasks.filter(x => x.parent_task_id && p.tasks.some(v => v.id === x.parent_task_id && v.content_type_label === 'Video' && !v.parent_task_id)), [p.tasks])
  const lateCount = useMemo(() => {
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return clipTasks.filter(x => isLateClip(x, today)).length
  }, [clipTasks])
  const publishedCount = useMemo(() => clipTasks.filter(x => !x.dropped_at && x.status === 'publish').length, [clipTasks])
  const droppedCount = useMemo(() => clipTasks.filter(x => x.dropped_at).length, [clipTasks])
  const activeRow = active ? rows.find(r => r.key === active.key) : undefined
  const focusVideo: Task | undefined = activeRow && activeRow.kind !== 'group'
    ? (activeRow.kind === 'video' ? activeRow.task : activeRow.video)
    : rows.find(r => r.kind === 'video')?.task as Task | undefined
  const singleVideo = p.videoId ? p.tasks.find(x => x.id === p.videoId) : undefined

  // ── messages ────────────────────────────────────────────────────────────
  const [toast, setToast] = useState<{ text: string; undo?: () => void; n: number } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const say = useCallback((text: string, undo?: () => void) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast(prev => ({ text, undo, n: (prev?.n ?? 0) + 1 }))
    toastTimer.current = setTimeout(() => setToast(null), undo ? 10000 : 3000)
  }, [])
  // Spec 022 (R19): the Link task cell — a video's Design and Video tasks.
  const ml = useMediaLinks({ tasks: p.tasks, onOpenTask: id => p.onOpenTask(id), say })
  const [notes, setNotes] = useState<Record<string, string | undefined>>({})
  const onNote = useCallback((key: string, note: string | null) => {
    setNotes(prev => ({ ...prev, [key]: note ?? undefined }))
    if (note) setTimeout(() => setNotes(prev => (prev[key] === note ? { ...prev, [key]: undefined } : prev)), 4000)
  }, [])
  const tMediaErr = useTranslations('media')
  // Spec 022: a linked row's Status follows its linked tasks; these say why a move was refused.
  const MEDIA_ERRORS = ['waiting_on_media', 'follows_content', 'follows_media']
  const moveErr = useMoveError()
  /** A refusal's words; a move's whole result also names the required fields (spec 023). */
  const why = (r?: string | MoveRefusal) => {
    const known = typeof r === 'object' ? moveErr(r) : null
    if (known) return known
    const code = typeof r === 'object' ? r?.error : r
    return code && MEDIA_ERRORS.includes(code) ? tMediaErr(code as 'follows_media') : code && KNOWN_ERRORS.includes(code) ? t(`err.${code}` as 'err.generic') : code || t('err.generic')
  }

  // ── highlight a row arriving from "Open sheet" on a clip ────────────────
  const highlighted = useRef<string | null>(null)
  useEffect(() => {
    if (!p.highlightId || highlighted.current === p.highlightId) return
    const row = rows.find(r => (r.kind === 'clip' || r.kind === 'video') && r.task.id === p.highlightId)
    if (!row) return
    highlighted.current = p.highlightId
    setActive({ key: row.key, col: 'title' })
    requestAnimationFrame(() => document.querySelector(`[data-row="${row.key}"]`)?.scrollIntoView({ block: 'center' }))
  }, [p.highlightId, rows])

  const canEdit = useCallback((task: Task) =>
    task.task_owner_id === me.id || task.assignee_id === me.id || !!task.assignee_ids?.includes(me.id) || me.access === 'admin' || me.access === 'superuser',
  [me])
  /** Sheet 2b (as the Content sheet): anyone may edit a plain row. */
  const canEditLine = () => !!p.api.updateRow

  // ── shaped columns (spec 010) ───────────────────────────────────────────
  // The grid fills in the column menu's "Link to a board field…" (it knows which columns are linked).
  const menuRef = useRef<((key: string, anchor: HTMLElement) => MenuItem[]) | null>(null)
  const makeField = useMakeField('video', me.access, text => say(text))
  // Fields (25 Nov 2026), as the Content sheet: the field library's ＋, and My view / Default view.
  const fs = p.fieldSystem
  const [layoutMode, setLayoutMode] = useState<'me' | 'default'>('me')
  const fieldMenu = useRef<(key: string) => MenuItem[]>(() => [])
  const builtInName = (key: string) => (key.startsWith('f:') || key.startsWith('c:') ? '' : t(`col.${key}` as 'col.title'))
  const sheetCols = useSheetColumns({
    sheet: 'video', set, bundle: p.columns, me, members: p.members, makeField,
    defaultName: builtInName, canEdit, say, onNote,
    extraMenu: (key, anchor) => [...(menuRef.current?.(key, anchor) ?? []), ...fieldMenu.current(key)],
    personal: fs ? { viewKey: fs.viewKey, layout: fs.layouts[fs.viewKey] ?? null, mode: layoutMode, save: l => setMyColumns(fs.viewKey, l).catch(() => ({ success: false, error: 'network' })) } : undefined,
  })
  const ac = useAddColumn({
    cl: sheetCols, sheet: 'video', rowsSheet: true, space: fs?.space ?? null, spaces: fs?.spaces ?? [], promoted: fs?.promoted ?? [], library: fs?.library ?? [],
    me, api: p.columns.api, say, builtInName,
  })
  fieldMenu.current = ac.menuFor
  const addColumn = fs ? {
    ...ac,
    view: { mode: layoutMode, canDefault: lead && !!fs.space, hasOwn: sheetCols.hasOwnView, onMode: setLayoutMode, onReset: () => void sheetCols.resetToDefault() },
  } : undefined
  // Spec 023: the task fields of the videos' types (Caption, Channels…) as columns.
  const videoTasks = useMemo(() => p.tasks.filter(x => !x.dropped_at && (x.content_type_label === 'Video' || !!x.parent_task_id)), [p.tasks])
  const cl = useTaskFieldColumns(sheetCols, { tasks: videoTasks, canEdit })
  /** A column linked to a board field: the board's rules, and its words for a refusal. */
  const boardField = async (task: Task, field: string, value: string): Promise<string | null> => {
    if (!p.api.writeField) return t('err.generic')
    const r = await p.api.writeField(task.id, field, value)
    if (r.success) return null
    return r.error && tl.has(`why.${r.error}`) ? tl(`why.${r.error}`) : why(r.error)
  }
  const setType = (task: Task, label: string) =>
    void p.api.update(task.id, { content_type_label: label }).then(r => { if (!r.success) say(t('notSaved', { reason: why(r.error) })) })

  // ── popups ──────────────────────────────────────────────────────────────
  const [popup, setPopup] = useState<Popup | null>(null)
  const closePopup = useCallback((restore: boolean) => {
    setPopup(prev => {
      if (restore && prev) requestAnimationFrame(() => (prev.anchor.closest('[data-cell]') as HTMLElement | null ?? prev.anchor).focus())
      return null
    })
  }, [])

  const cellEl = (rowKey: string, col: GridCol) =>
    document.querySelector<HTMLElement>(`[data-cell="${rowKey}|${col}"]`)

  async function move(task: Task, to: StageId, anchor: HTMLElement) {
    const rowKey = anchor.closest('[data-row]')?.getAttribute('data-row') ?? ''
    const res = await p.api.move(task.id, to)
    if (!res.success) {
      const reason = why(res)
      say(t('notMoved', { reason }))
      onNote(`${rowKey}|status`, reason)
      return
    }
    say(t('moved', { name: task.name, stage: names.video(to) }))
    // FR-047: a clip moved to Published here is asked for its post link.
    if (to === 'publish' && task.parent_task_id && !task.published_url) {
      requestAnimationFrame(() => {
        const at = cellEl(rowKey, 'published') ?? cellEl(rowKey, 'status')
        if (at) setPopup({ kind: 'link', anchor: at, taskId: task.id, mode: 'published', prompt: true })
      })
    }
  }

  // ── uploads (Files cell) ────────────────────────────────────────────────
  const [filesState, setFilesState] = useState<Record<string, FilesCellState | undefined>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  const uploadFor = useRef<string | null>(null)
  const limitLabel = p.hasStorage ? ta('limitShortStorage') : ta('limitShortInline')

  async function upload(taskId: string, file: File) {
    const limit = p.hasStorage ? MAX_UPLOAD_BYTES : MAX_INLINE_BYTES
    // Size first, before a single byte is read (spec 007 FR-055, FR-042).
    if (file.size > limit) {
      setFilesState(s => ({ ...s, [taskId]: { kind: 'tooLarge', name: file.name, size: formatBytes(file.size), limit: limitLabel } }))
      say(t('files.tooLargeDetail', { size: formatBytes(file.size), limit: limitLabel }))
      return
    }
    const task = p.tasks.find(x => x.id === taskId)
    const taken = (task?.attachments ?? []).map(a => a.filename)
    // A clash keeps both, as spec 007's "Keep both" does: "cut (2).mp4".
    const name = taken.some(x => sameName(x, file.name)) ? nextFreeName(file.name, taken) : file.name
    setFilesState(s => ({ ...s, [taskId]: { kind: 'uploading', name, progress: 0 } }))
    const r = await p.api.upload(taskId)(file, name, pct =>
      setFilesState(s => ({ ...s, [taskId]: { kind: 'uploading', name, progress: pct } })))
    if (r.ok) {
      setFilesState(s => ({ ...s, [taskId]: undefined }))
      say(t('files.uploaded', { name }))
    } else {
      setFilesState(s => ({ ...s, [taskId]: { kind: 'failed', name, error: r.error, retryable: r.retryable, file } }))
      say(r.error)
    }
  }

  // ── rows: insert, plain rows, drag, delete (the Content sheet's, for clips and plain rows) ──
  const ok = (r: Res, done?: string) => { if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return false } if (done) say(done); return true }
  /** Insert row above / below: a new plain row beside a clip or another plain row. */
  function insertBeside(row: VideoRow, where: 'above' | 'below'): boolean {
    if ((row.kind !== 'clip' && row.kind !== 'line') || !p.api.addRow) return false
    const key = Math.random().toString(36).slice(2, 9)
    setDrafts(d => [...d, { key, videoId: row.video.id, anchor: { id: orderId(row)!, where } }])
    setEditDraft(key)
    return true
  }
  function deleteLine(rec: LineRec) {
    void p.api.deleteRow?.(rec.id).then(r => ok(r, tct('rows.deleted')))
  }
  type Where = 'before' | 'after' | 'on'
  const rowDrag = p.api.moveRow ? {
    can: (row: VideoRow) => (row.kind === 'clip' && canEdit(row.task) && !row.task.dropped_at) || (row.kind === 'line' && canEditLine()),
    accepts: (from: VideoRow, to: VideoRow, where: Where) => {
      if (from.kind !== 'clip' && from.kind !== 'line') return false
      if (to.kind === 'video') return where === 'on'
      if (to.kind === 'add') return where === 'before'
      if (to.kind === 'clip' || to.kind === 'line') return orderId(to) !== orderId(from)
      return false
    },
    drop: (from: VideoRow, to: VideoRow, where: Where) => {
      const id = orderId(from)
      if (!id || !p.api.moveRow) return
      if (to.kind === 'video') { void p.api.moveRow(id, { videoId: to.task.id, anchor: null }).then(r => ok(r, tct('rows.moved', { to: to.task.name }))); return }
      if (to.kind === 'add') { void p.api.moveRow(id, { videoId: to.video.id, anchor: null }).then(r => ok(r)); return }
      if (to.kind !== 'clip' && to.kind !== 'line') return
      // QA 26 Nov 2026 (F18): dropped on a row → placed just below it, never under it.
      void p.api.moveRow(id, { videoId: to.video.id, anchor: { id: orderId(to)!, where: where === 'before' ? 'above' : 'below' } }).then(r => ok(r))
    },
  } : undefined
  /** Owner, 30 Nov 2026: the hover 🗑 — a plain row goes at once; a clip asks, then its task is deleted. */
  function rowDeletable(row: VideoRow): boolean {
    if (row.kind === 'line') return canEditLine() && !!p.api.deleteRow
    return row.kind === 'clip' && canEdit(row.task) && !!p.api.bulkDelete
  }
  function rowDelete(row: VideoRow, anchor: HTMLElement) {
    if (!rowDeletable(row)) return
    if (row.kind === 'line') { deleteLine(row.rec); return }
    if (row.kind === 'clip') setPopup({ kind: 'delTask', anchor, task: row.task })
  }
  /** Owner, 30 Nov 2026: right-click › Delete N rows — plain rows go; a clip goes with its task (asked first). */
  async function deleteRows(list: VideoRow[]) {
    setBulkBusy(true)
    let n = 0, refused = 0
    const clips: string[] = []
    for (const row of list) {
      if (row.kind === 'line') { const r = await p.api.deleteRow!(row.rec.id); if (r.success) n++; else refused++ }
      else if (row.kind === 'clip') clips.push(row.task.id)
    }
    if (clips.length && p.api.bulkDelete) { const r = await p.api.bulkDelete(clips); n += r.changed; refused += clips.length - r.changed }
    setBulkBusy(false)
    say(refused ? tct('rows.deletedSome', { n, m: refused }) : tct('rows.deletedN', { n }))
  }
  function rowItems(row: VideoRow, anchor: HTMLElement): MenuItem[] {
    const pick = (fn: () => void) => () => { closePopup(true); fn() }
    const items: MenuItem[] = []
    if ((row.kind === 'clip' || row.kind === 'line') && p.api.addRow) {
      items.push(
        { key: 'above', text: tct('rows.insertAbove'), label: tct('rows.insertAbove'), onSelect: pick(() => insertBeside(row, 'above')) },
        { key: 'below', text: tct('rows.insertBelow'), label: tct('rows.insertBelow'), onSelect: pick(() => insertBeside(row, 'below')) },
      )
    }
    if (row.kind === 'line') {
      const rec = row.rec
      if (p.api.makeTask) items.push({ key: 'task', text: tct('rows.makeTask'), label: tct('rows.makeTask'), onSelect: pick(() => void p.api.makeTask!(rec.id).then(r => ok(r, tct('rows.taskMade')))) })
      if (p.api.linkRowTask) items.push({ key: 'link', text: tct('rows.linkTask'), label: tct('rows.linkTask'), onSelect: () => setPopup({ kind: 'linkTask', anchor, rec }) })
    }
    // Owner, 30 Nov 2026: a task's row can be put in another Space, or taken off one, from its menu.
    if (row.kind === 'clip' && canEdit(row.task) && p.api.bulkSpace && liveSpaces.length) {
      const taskId = row.task.id
      items.push({ key: 'spaces', text: tct('rows.spaces'), label: <span data-row-spaces="">{tct('rows.spaces')}</span>, onSelect: () => setPopup({ kind: 'rowSpace', anchor, taskId }) })
    }
    return items
  }
  const liveSpaces = (p.spaces ?? []).filter(sp => !sp.archived_at)

  // ── opening a cell ──────────────────────────────────────────────────────
  function onOpen(row: VideoRow, col: GridCol, anchor: HTMLElement) {
    const menu = (label: string, items: MenuItem[]) => { if (items.length) setPopup({ kind: 'menu', label, anchor, items }) }
    const pick = (fn: () => void) => () => { closePopup(true); fn() }
    if (row.kind === 'line') {
      const rec = row.rec
      if (col === 'task') { if (p.api.makeTask) void p.api.makeTask(rec.id).then(r => ok(r, tct('rows.taskMade'))); return }
      if (col !== 'rowNo') return
      const items = rowItems(row, anchor)
      if (canEditLine() && p.api.deleteRow) items.push({ key: 'delete', text: tct('rows.delete'), label: tct('rows.delete'), tone: 'danger', onSelect: pick(() => deleteLine(rec)) })
      return menu(tct('rows.menu', { name: rec.title }), items)
    }
    if (row.kind !== 'clip' && row.kind !== 'video') return
    // Spec 022 (R19): a video's Link task cell opens the list.
    if (col === 'media') { if (row.kind === 'video') ml.open(row.task, anchor); return }
    const task = row.task
    const can = canEdit(task)
    const isClip = row.kind === 'clip'
    if (cl.custom.is(col)) { cl.custom.open(task, col, anchor, row.key); return }
    const saved = (r: Res) => { if (!r.success) say(t('notSaved', { reason: why(r.error) })) }

    switch (col) {
      case 'rowNo': {
        const items: MenuItem[] = []
        if (row.kind === 'video' && !p.videoId) {
          items.push({ key: 'own', text: t('openOnItsOwn', { name: task.name }), label: t('openOnItsOwn', { name: task.name }), onSelect: pick(() => p.onOpenVideo(task.id)) })
        }
        items.push(...rowItems(row, anchor))
        if (row.kind === 'clip' && can) {
          items.push(task.dropped_at
            ? { key: 'restore', text: t('drop.restoreClip'), label: t('drop.restoreClip'), onSelect: pick(() => void restore(task)) }
            : { key: 'drop', text: t('drop.dropClip'), label: t('drop.dropClip'), tone: 'danger', onSelect: () => setPopup({ kind: 'drop', anchor, task }) })
        }
        items.push({ key: 'task', text: t('files.openTask'), label: t('files.openTask'), onSelect: pick(() => p.onOpenTask(task.id)) })
        if (rowDeletable(row)) items.push({ key: 'delete', text: tct('rows.delete'), label: tct('rows.delete'), tone: 'danger', onSelect: () => rowDelete(row, anchor) })
        return menu(t('drop.rowMenu', { name: task.name }), items)
      }
      case 'status': {
        const items = statusMenuItems(task, me, t, names, to => { closePopup(true); void move(task, to, anchor) },
          p.stages ? { api: p.stages, stepLabel: tSp('stages.step'), pick: e => { closePopup(true); void p.stages!.sub(task, e) } } : null, linkedLimit(task))
        if (!items.length) { onNote(`${row.key}|status`, t('noMoves')); return }
        return menu(t('menu.statusFor', { name: task.name }), items)
      }
      case 'editor':
        if (!can) { onNote(`${row.key}|editor`, t('readOnly')); return }
        return menu(t('editorFor', { name: task.name }), editorMenuItems(p.members, task.assignee_id, t, id => {
          closePopup(true)
          void p.api.update(task.id, { assignee_id: id }).then(saved)
        }))
      // Owner, 26 Nov 2026 (as the Content sheet's Owner): the Reviewer is the task's owner, picked here.
      case 'reviewer':
        if (!can) { onNote(`${row.key}|reviewer`, t('readOnly')); return }
        return menu(tFieldsCol('owner'), editorMenuItems(p.members, task.task_owner_id, t, id => {
          closePopup(true)
          if (!id) return
          void p.api.update(task.id, { task_owner_id: id } as Parameters<SheetApi['update']>[1]).then(saved)
        }).filter(it => it.key !== ''))
      case 'priority': {
        if (!can) { onNote(`${row.key}|priority`, t('readOnly')); return }
        const choose = (pr: Priority) => () => { closePopup(true); void p.api.update(task.id, { priority: pr } as Parameters<SheetApi['update']>[1]).then(saved) }
        return menu(tFieldsCol('priority'), PRIORITIES.map(pr => ({ key: pr, text: tPriority(pr), label: <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><span aria-hidden="true" style={{ color: priorityColor(pr) }}>⚑</span>{tPriority(pr)}</span>, tone: pr === task.priority ? ('next' as const) : undefined, onSelect: choose(pr) })))
      }
      case 'tags': {
        if (!can || !p.api.setTags) { onNote(`${row.key}|tags`, t('readOnly')); return }
        const have = task.tag_ids ?? []
        const flip = (id: string) => () => {
          closePopup(true)
          const next = have.includes(id) ? have.filter(x => x !== id) : [...have, id]
          void p.api.setTags!(task.id, next).then(saved)
        }
        const all = sheetTags ?? []
        if (!all.length) { onNote(`${row.key}|tags`, tct('noTags')); return }
        return menu(tFieldsCol('tags'), all.map(tg => ({ key: tg.id, text: tg.name, label: <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><span aria-hidden="true">{have.includes(tg.id) ? '☑' : '☐'}</span><span className="fx-content-type is-soft" style={{ ['--type-c' as string]: tg.color ?? 'var(--sh-gray)' }}>{tg.name}</span></span>, onSelect: flip(tg.id) })))
      }
      case 'brand': {
        if (!p.brands?.length) return
        if (!can) { onNote(`${row.key}|brand`, t('readOnly')); return }
        const brands = p.brands
        const choose = (id: string) => () => {
          closePopup(true)
          const old = task.brand_id ?? ''
          void p.api.update(task.id, { brand_id: id } as Parameters<SheetApi['update']>[1]).then(r => {
            if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return }
            say(tct('brandSet', { name: brands.find(b => b.id === id)?.name ?? tct('noBrand') }), () => void p.api.update(task.id, { brand_id: old } as Parameters<SheetApi['update']>[1]))
          })
        }
        return menu(tFieldsCol('brand'), [
          ...brands.map(b => ({ key: b.id, text: b.name, label: b.name, tone: b.id === task.brand_id ? ('next' as const) : undefined, onSelect: choose(b.id) })),
          { key: '', text: tct('noBrand'), label: tct('noBrand'), tone: !task.brand_id ? ('next' as const) : undefined, onSelect: choose('') },
        ])
      }
      case 'type':
        if (!can) { onNote(`${row.key}|type`, t('readOnly')); return }
        return cl.typeCombo(task, anchor, p.contentTypes, label => setType(task, label))
      case 'files': {
        const { links, files } = splitFiles(task.attachments)
        const failed = filesState[task.id]
        const items: MenuItem[] = [
          // A failed upload is retried from here too: the cell's own Retry is for the mouse.
          ...(can && failed?.kind === 'failed' && failed.retryable ? [{ key: 'retry', text: t('files.retryUpload', { name: failed.name }), label: t('files.retryUpload', { name: failed.name }),
            onSelect: pick(() => { void upload(task.id, failed.file) }) }] : []),
          ...links.map(l => ({ key: `l${l.id}`, text: t('files.openLink', { host: hostOf(l.url) }), label: t('files.openLink', { host: hostOf(l.url) }),
            onSelect: pick(() => { window.open(l.url, '_blank', 'noopener,noreferrer') }) })),
          ...files.map(f => ({ key: `f${f.id}`, text: t('files.preview', { name: f.filename }), label: t('files.preview', { name: f.filename }),
            onSelect: pick(() => p.onOpenTask(task.id, { previewId: f.id })) })),
        ]
        if (can) {
          items.push(
            { key: 'upload', text: t('files.upload'), label: t('files.upload'), hint: t('files.uploadLimit', { limit: limitLabel }),
              onSelect: pick(() => { uploadFor.current = task.id; fileInput.current?.click() }) },
            { key: 'link', text: t('files.pasteLink'), label: t('files.pasteLink'),
              onSelect: () => setPopup({ kind: 'link', anchor, taskId: task.id, mode: 'files' }) },
          )
        }
        items.push({ key: 'task', text: t('files.openTask'), label: t('files.openTask'), onSelect: pick(() => p.onOpenTask(task.id)) })
        if (can && p.api.removeFile) {
          // Remove: gone at once, with Undo; the delete goes to the server when the message has gone.
          for (const a of [...files, ...links]) {
            const name = a.url && !files.includes(a) ? hostOf(a.url) || a.filename : a.filename
            items.push({ key: `rm${a.id}`, group: t('files.removeGroup'), tone: 'danger', text: t('files.remove', { name }), label: t('files.remove', { name }),
              onSelect: pick(() => removeFile(task, a.id, name)) })
          }
        }
        return menu(t('files.menuFor', { name: task.name }), items)
      }
      case 'doc': case 'design': case 'post': case 'published': {
        if (!isClip) return
        if (can && !task.dropped_at) return setPopup({ kind: 'link', anchor, taskId: task.id, mode: col })
        const url = clipLink(task, col)
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
        return
      }
      case 'task':
        // A clip's task can't be changed or unlinked here: the clip is its task.
        p.onOpenTask(task.id)
        return
      case 'drop':
        if (!can) return
        if (task.dropped_at) { void restore(task); return }
        return setPopup({ kind: 'drop', anchor, task })
    }
  }

  /** A link cell on a clip, through the Content sheet's actions (and its web-link check). Empty clears it. */
  async function saveClipLink(taskId: string, col: LinkCol, url: string): Promise<string | null> {
    if (url && !isWebLink(url)) return t('err.bad_link')
    const api = p.api
    const r = col === 'doc' || col === 'design'
      ? await api.setPieceLink?.(taskId, col === 'doc' ? 'working_doc' : 'design', url)
      : await api.updatePiece?.(taskId, col === 'post' ? { post_url: url || null } : { published_url: url || null })
    if (!r) return t('err.generic')
    if (!r.success) return why(r.error)
    say(url ? t('links.saved') : tct('links.removed'))
    return null
  }

  function removeFile(task: Task, attachmentId: string, name: string) {
    const r = p.api.removeFile?.(task.id, attachmentId)
    if (!r) return
    let undone = false
    say(t('files.removed', { name }), () => { undone = true; r.undo(); say(t('files.restored', { name })) })
    setTimeout(() => {
      if (undone) return
      void r.commit().then(res => { if (!res.success) say(t('files.removeFailed', { name, reason: why(res.error) })) })
    }, 10_000)
  }

  // ── bulk editing (design/video-sheet-bulk-bar.html) ─────────────────────
  const [bulkIds, setBulkIds] = useState<string[]>([])
  /** What the sheet calls each stage, from the grid (its own words or the video names), for the bar's Stage list. */
  const bulkWord = useRef<((id: StageId) => string) | null>(null)
  const [bulkHidden, setBulkHidden] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const bulkTasks = bulkIds.map(id => p.tasks.find(x => x.id === id)).filter((x): x is Task => !!x && !x.dropped_at)
  /** The board's bulk save, then one Undo that puts every changed clip back as it was. */
  async function bulkApply(patch: BulkPatch) {
    if (!p.api.bulkUpdate || !bulkTasks.length) return
    const key = Object.keys(patch)[0] as keyof BulkPatch
    const before = bulkTasks.map(x => ({ id: x.id, old: (x as unknown as Record<string, unknown>)[key] as string | null | undefined }))
    setBulkBusy(true)
    const res = await p.api.bulkUpdate(bulkTasks.map(x => x.id), patch)
    setBulkBusy(false)
    if (!res.success && !res.changed) { say(t('notSaved', { reason: why(res.error) })); return }
    const text = [res.refused ? t('bulk.doneSome', { n: res.changed, m: res.refused }) : t('bulk.done', { n: res.changed }),
      res.handoff ? tHandoff('refused', { n: res.handoff }) : ''].filter(Boolean).join(' · ')
    say(text, res.changed ? () => void bulkUndo(key, before) : undefined)
  }
  async function bulkUndo(key: keyof BulkPatch, before: { id: string; old: string | null | undefined }[]) {
    const api = p.api
    if (key === 'status') {
      for (const b of before) if (b.old) await api.move(b.id, b.old as StageId)
    } else {
      const groups = new Map<string, string[]>()
      for (const b of before) { const k = b.old ?? ''; groups.set(k, [...(groups.get(k) ?? []), b.id]) }
      for (const [old, ids] of groups) {
        const value = key === 'due_date' ? (old ? old.slice(0, 10) : '') : old
        await api.bulkUpdate?.(ids, { [key]: value } as BulkPatch)
      }
    }
    say(t('bulk.undone'))
  }
  /** The bar's Archive: the clips are dropped (the Video sheet's word), with one Undo. */
  async function bulkDrop() {
    const list = bulkTasks.filter(canEdit)
    let n = 0
    for (const x of list) { const r = await p.api.drop(x.id); if (r.success) n++ }
    say(t('bulk.dropped', { n }), n ? () => { void (async () => { for (const x of list) await p.api.restore(x.id); say(t('bulk.undone')) })() } : undefined)
    setBulkIds([])
  }
  /** Owner, 30 Nov 2026: the bar's Delete — the clips' tasks go for good (only those the member may delete). */
  async function bulkDelete() {
    if (!p.api.bulkDelete) return
    const ids = bulkTasks.map(x => x.id)
    setBulkBusy(true)
    const r = await p.api.bulkDelete(ids)
    setBulkBusy(false)
    const refused = r.refused + (r.success ? 0 : ids.length - r.changed - r.refused)
    say(refused ? tct('bulk.deletedSome', { n: r.changed, m: refused }) : tct('bulk.deleted', { n: r.changed }))
    setBulkIds([])
  }
  /** Owner, 30 Nov 2026: add the selected clips to a Space, or take them off it (never off their last Space); Undo does the opposite. */
  async function bulkSpace(spaceId: string, op: 'add' | 'remove') {
    if (!p.api.bulkSpace || !bulkTasks.length) return
    const ids = bulkTasks.map(x => x.id)
    setBulkBusy(true)
    const r = await p.api.bulkSpace(ids, spaceId, op)
    setBulkBusy(false)
    if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return }
    const text = [r.refused ? t('bulk.doneSome', { n: r.changed, m: r.refused }) : t('bulk.done', { n: r.changed }), r.kept ? tct('bulk.spaceKept', { n: r.kept }) : ''].filter(Boolean).join(' · ')
    say(text, r.changed && op === 'add' ? () => void p.api.bulkSpace!(ids, spaceId, 'remove').then(() => say(t('bulk.undone'))) : undefined)
  }

  async function drop(task: Task) {
    closePopup(true)
    const r = await p.api.drop(task.id)
    if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return }
    say(t('drop.dropped'), () => { void restore(task) })
  }
  async function restore(task: Task) {
    const r = await p.api.restore(task.id)
    if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return }
    say(t('drop.restored', { stage: names.video(task.status as StageId) }))
  }

  // ── typing into a cell ──────────────────────────────────────────────────
  async function onCommit(row: VideoRow, col: GridCol, value: string): Promise<string | null> {
    if (row.kind === 'draft') {
      const key = row.key.slice(2)
      const draft = drafts.find(x => x.key === key)
      const title = value.trim()
      setDrafts(d => d.filter(x => x.key !== key))
      if (!title) return null
      // Insert row above / below: a plain row in that place (Make task turns it into a clip).
      if (draft?.anchor && p.api.addRow) {
        const r = await p.api.addRow({ videoId: row.video.id, title, anchor: draft.anchor })
        if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return why(r.error) }
        // Enter adds the row and starts the next one, just below it.
        if (r.row) { const k = Math.random().toString(36).slice(2, 9); setDrafts(d => [...d, { key: k, videoId: row.video.id, anchor: { id: r.row!.id, where: 'below' } }]); setEditDraft(k) }
        return null
      }
      const r = await p.api.addClips(row.video.id, [{ title }])
      if (!r.success) { say(t('notSaved', { reason: why(r.error) })); return why(r.error) }
      say(t('newClip.added'))
      // Spec 027 FR-031 ("Enter adds the next row"), as the live sheet: the next clip's row opens below.
      addClip(row.video.id)
      return null
    }
    if (row.kind === 'line') {
      const rec = row.rec
      if (!p.api.updateRow) return null
      if (col === 'title') { if (!value.trim()) return t('err.generic'); const r = await p.api.updateRow(rec.id, { title: value.trim() }); return r.success ? null : why(r.error) }
      if (col === 'date') {
        const d = readDate(value)
        if (d === null) return tct('date.badDate')
        const r = await p.api.updateRow(rec.id, { date: d || null })
        return r.success ? null : why(r.error)
      }
      // A plain row holds its own value in a sheet column, and a stage as a label (spec 026 §3, §6).
      if (cl.custom.is(col) || col === 'status') { const r = await p.api.updateRow(rec.id, { values: { [String(col)]: value || null } }); return r.success ? null : why(r.error) }
      return null
    }
    if (row.kind !== 'clip' && row.kind !== 'video') return null
    const task = row.task
    if (cl.custom.is(col)) return cl.custom.commit(task, col, value)
    // QF-06 (as the Content sheet): a typed type (the grid has read it into a label; '' clears).
    if (col === 'type') { const r = await p.api.update(task.id, { content_type_label: value }); if (r.success) return null; say(t('notSaved', { reason: why(r.error) })); return why(r.error) }
    // Owner, 26 Nov 2026: Due, Start and Publishing dates are typed too.
    if (col === 'due' || col === 'start' || col === 'date') {
      const d = readDate(value)
      if (d === null) return tct('date.badDate')
      const r = col === 'date'
        ? await p.api.updatePiece?.(task.id, { publish_date: d || null }) ?? { success: false, error: 'generic' }
        : await p.api.update(task.id, (col === 'due' ? { due_date: d || null } : { start_date: d || null }) as Parameters<SheetApi['update']>[1])
      return r.success ? null : why(r.error)
    }
    const res = await (async () => {
      switch (col) {
        case 'title': {
          const name = value.trim()
          if (!name) return { success: false, error: 'empty' }
          return p.api.update(task.id, { name })
        }
        case 'clipNo': {
          const v = value.trim()
          if (v && !/^\d{1,4}$/.test(v)) return { success: false, error: 'badNumber' }
          return p.api.updateClip(task.id, { clip_no: v ? Number(v) : null })
        }
        // Spec 019 stage 3: a typed or pasted stage (SheetGrid has read the sheet's words into a stage id).
        case 'status':   return p.api.move(task.id, value as StageId)
        case 'source':   return p.api.updateClip(task.id, { source: value.trim() || null })
        case 'fileName': return p.api.updateClip(task.id, { file_name: value.trim() || null })
        case 'in': case 'out': {
          const ms = parseClipTime(value)
          if (ms === null) return { success: false, error: 'badTime' }
          const other = col === 'in' ? task.clip?.out_ms : task.clip?.in_ms
          const inMs = col === 'in' ? ms : other, outMs = col === 'out' ? ms : other
          // FR-038: an out time before the in time is refused here, and again on the server.
          if (inMs != null && outMs != null && !(outMs > inMs)) return { success: false, error: 'outBeforeIn' }
          return p.api.updateClip(task.id, col === 'in' ? { in_ms: ms ?? null } : { out_ms: ms ?? null })
        }
      }
      return { success: true }
    })()
    if (res.success) return null
    const local: Record<string, string> = { badNumber: t('badNumber'), badTime: t('badTime'), outBeforeIn: t('outBeforeIn'), empty: t('err.generic') }
    const reason = (res.error && local[res.error]) || why(res as MoveRefusal)
    say(t('notSaved', { reason }))
    return reason
  }

  function addClip(videoId: string) {
    const key = Math.random().toString(36).slice(2, 9)
    setDrafts(d => [...d, { key, videoId }])
    setEditDraft(key)
  }

  // ── pasting ─────────────────────────────────────────────────────────────
  const [paste, setPaste] = useState<{ videoId: string; cells: PastedCell[][] | null } | null>(null)
  function pasteTarget(row: VideoRow | null): string | null {
    if (row) return row.kind === 'group' ? null : row.kind === 'video' ? row.task.id : row.video.id
    return p.videoId ?? focusVideo?.id ?? null
  }
  function onPaste(e: React.ClipboardEvent, row: VideoRow | null, col: GridCol | null) {
    const html = e.clipboardData.getData('text/html')
    const plain = e.clipboardData.getData('text/plain')
    const cells = html && /<t[rd][\s>]/i.test(html) ? cellsFromHtml(html, new DOMParser()) : cellsFromText(plain)
    const single = plain.trim()
    // One value into a clip's link column: the link rules (saved, or "not a link").
    if (!looksLikeRows(cells) && row?.kind === 'clip' && col && isLinkCol(col)) {
      e.preventDefault()
      if (!canEdit(row.task)) { onNote(`${row.key}|${col}`, t('readOnly')); return }
      if (!isWebLink(single)) { onNote(`${row.key}|${col}`, tct('links.notALink')); return }
      void saveClipLink(row.task.id, col, single).then(err => { if (err) onNote(`${row.key}|${col}`, err) })
      return
    }
    // One link into a Files cell attaches it (FR-040).
    if (!looksLikeRows(cells) && /^https?:\/\/\S+$/i.test(single) && row && (row.kind === 'clip' || row.kind === 'video') && col === 'files') {
      if (!canEdit(row.task)) { onNote(`${row.key}|${col}`, t('readOnly')); return }
      e.preventDefault()
      void p.api.addLink(row.task.id, single).then(r => say(r.success ? t('files.attached') : t('notSaved', { reason: why(r.error) })))
      return
    }
    if (looksLikeRows(cells)) {
      const videoId = pasteTarget(row)
      if (!videoId) return
      e.preventDefault()
      setPaste({ videoId, cells })
    }
  }
  /**
   * Spec 013 FR-026: a clip list (it names clip files) or a paste onto a video's
   * "+ Clip" row opens Paste clips, and one link into Files or Published attaches
   * it; anything else fills the cells.
   */
  function pasteAsRows(grid: string[][], row: VideoRow | null, col: GridCol | null): boolean {
    if (row?.kind === 'line') return false
    if (!row || (row.kind !== 'clip' && row.kind !== 'video')) return true
    const flat = grid.flat().filter(Boolean)
    if (flat.length === 1 && (col === 'files' || col === 'published' || (col != null && isLinkCol(col)))) return true
    return flat.some(v => FILE_RE.test(v))
  }
  // The Data menu's commands for this sheet (as the Content sheet's; Paste plan is Paste clips here).
  const commands = useRef<(c: RowsCommand) => void>(() => {})
  commands.current = c => {
    if (c === 'pastePlan') { const v = pasteTarget(activeRow ?? null); if (v) setPaste({ videoId: v, cells: null }) }
    else if (c === 'mine') setMine(v => !v)
    else if (c === 'published') setShowPublished(!showPublished)
    else toggleDropped()
  }
  useEffect(() => {
    const on = (e: Event) => commands.current((e as CustomEvent<RowsCommand>).detail)
    document.addEventListener(ROWS_COMMAND, on)
    return () => document.removeEventListener(ROWS_COMMAND, on)
  }, [])
  const skipText = useSkipText()
  const onSkipped = (s: Partial<Record<string, number>>) => { const m = skipText(s); if (m) say(m) }
  const pasteVideo = paste ? p.tasks.find(x => x.id === paste.videoId) : undefined
  const existingNames = useMemo(
    () => (paste ? clipsOf(p.tasks, paste.videoId).map(c => c.clip?.file_name ?? '').filter(Boolean) : []),
    // Only the video's own file names matter; recomputed when the dialog opens or clips are added.
    [paste, p.tasks],
  )

  // ── render ──────────────────────────────────────────────────────────────
  const label = singleVideo ? t('gridLabel', { name: singleVideo.name }) : t('gridAllLabel')
  const noVideo = p.videoId && !singleVideo
  const empty = !rows.some(r => r.kind === 'video')
  const popupTask = popup && popup.kind === 'link' ? p.tasks.find(x => x.id === popup.taskId) : undefined

  return (
    <div className="fx-sheet" data-video-sheet="" data-mine={mine} data-dropped={showDropped} data-published={showPublished}>
      {/* The header's third row on Pipeline · Sheet (spec 011 R2): the sheet's
          own controls, with Board | Sheet at the end in place of the old
          three-way switch. Content is a page tab now. */}
      {/* The redesign's bar: back, then Board | Sheet, ⋯ and + New clip. The
          sheet's other controls sit in ⋯ so the grid leads. */}
      {/* Phones (design/sheets-ux.html): Cards or Grid, and in Cards the filter chips. */}
      {phone && (
        <div className="fx-sheet-bar fx-pc-bar" role="toolbar" aria-label={t('view.label')} data-phone-bar="">
          <ViewSwitch view={phoneView} onView={setPhoneView} />
          {cards && (
            <span className="fx-pc-chips" role="group" aria-label={tp('filters')}>
              <Chip on={mine} label={t('mine')} onClick={() => setMine(v => !v)} data="mine" />
              <Chip on={lateOnly} label={tp('late')} count={lateCount} tone="red" onClick={() => setLateOnly(v => !v)} data="late" />
              <Chip on={showPublished} label={tp('published')} count={publishedCount} onClick={() => setShowPublished(!showPublished)} data="published" />
              <Chip on={showDropped} label={tp('archived')} count={droppedCount} onClick={toggleDropped} data="archived" />
            </span>
          )}
        </div>
      )}
      {!cards && <div className="fx-sheet-bar fx-vs-bar" role="toolbar" aria-label={t('view.label')} data-toolbar="">
        {p.videoId && (
          <button type="button" className="fx-sheet-back" onClick={() => p.onOpenVideo(null)}>
            <span aria-hidden="true">‹ </span>{t('backToAll')}
          </button>
        )}
        <span className="fx-sheet-bar-gap" />
        <ViewPair view="sheet" onView={v => p.onView(v)} />
        {/* As the Content sheet: + Column on the bar (the field library's ＋ where the host gives one). */}
        <button type="button" className="fx-sheet-btn" data-add-column="" onClick={e => openAddColumn(e.currentTarget)}>{t('columns.add')}</button>
        {p.api.addVideo && me.access !== 'user' && (
          <button type="button" className="fx-sheet-btn fx-vs-addvideo" data-add-video="" onClick={e => setPopup({ kind: 'video', anchor: e.currentTarget })}>{t('addVideo')}</button>
        )}
        <div className="fx-vs-more" ref={moreRef}>
          <button ref={moreBtnRef} type="button" className="fx-vs-more-btn" data-sheet-more="" aria-haspopup="true" aria-expanded={more}
                  aria-label={t('more')} title={t('more')} onClick={() => setMore(v => !v)}>⋯</button>
          {more && (
            <div className="fx-vs-more-panel" role="group" aria-label={t('more')} data-more-panel="">
              {/* Spec 019 stage 3: Columns opens the Fields drawer (the same as ⚙ Fields). */}
              <button type="button" className="fx-sheet-btn" data-columns-button="" aria-haspopup="dialog" onClick={() => { setMore(false); openFields() }}>{t('columns.button')}</button>
              {/* Spec 026 (validation: "Paste plan…, Only my rows and Show archived are in the workbook's Data menu"),
                  as the live sheet: Mine, Show published and Show dropped are the Data menu's, not the bar's. */}
              <button
                type="button"
                className="fx-sheet-btn"
                data-paste-clips=""
                disabled={!pasteTarget(activeRow ?? null)}
                onClick={() => { const v = pasteTarget(activeRow ?? null); if (v) { setMore(false); setPaste({ videoId: v, cells: null }) } }}
              >
                {t('pasteClips')}
              </button>
            </div>
          )}
        </div>
        <button type="button" className="fx-vs-new" data-new-clip="" disabled={!pasteTarget(activeRow ?? null)}
                onClick={() => { const v = pasteTarget(activeRow ?? null); if (v) addClip(v) }}>
          {newClipText}
        </button>
      </div>}

      {(noVideo || empty) && (
        <div className="fx-sheet-empty"><p>{lead ? t('noVideosAdmin') : t('noVideos')}</p></div>
      )}

      {!empty && cards && (
        <div className="fx-sheet-scroll fx-pc-scroll">
          <VideoCards
            rows={rows}
            members={p.members}
            lateOnly={lateOnly}
            stageName={id => names.video(id)}
            canEdit={canEdit}
            onOpen={onOpen}
            onOpenTask={id => p.onOpenTask(id)}
            onToggle={id => setCollapsed(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })}
            onAddClip={addClip}
            onCommitDraft={(r, title) => { void onCommit(r, 'title' as GridCol, title) }}
            onCancelDraft={key => setDrafts(d => d.filter(x => x.key !== key))}
          />
        </div>
      )}

      {!empty && !cards && (
        <div className="fx-sheet-scroll">
          <SheetGrid
            media={ml}
            stages={p.stages}
            setName={t(`sets.${set}`)}
            slaConfig={p.slaConfig}
            boardField={boardField}
            themes={p.themes}
            menuRef={menuRef}
            onSelectClips={(ids, word) => { bulkWord.current = word; setBulkIds(ids); setBulkHidden(false) }}
            rows={rows}
            addColumn={addColumn}
            contentTypes={p.contentTypes}
            canEditLine={canEditLine}
            rowDrag={rowDrag}
            rowDeleteLabel={row => (rowDeletable(row) ? tct('rows.delete') : null)}
            onRowDelete={(row, anchor) => rowDelete(row, anchor)}
            onRowsDelete={(list, anchor) => { if (list.every(r => r.kind === 'line')) void deleteRows(list); else setPopup({ kind: 'delRows', anchor, rows: list }) }}
            columns={cl}
            me={me}
            members={p.members}
            label={label}
            allVideos={!p.videoId}
            active={active}
            setActive={setActive}
            canEdit={canEdit}
            filesState={filesState}
            highlightId={p.highlightId}
            editDraft={editDraft}
            notes={notes}
            onCommit={onCommit}
            onCancelDraft={key => setDrafts(d => d.filter(x => x.key !== key))}
            onOpen={onOpen}
            onToggle={id => setCollapsed(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })}
            onGroupMode={setGroupMode}
            onAddClip={addClip}
            onOpenVideo={id => p.onOpenVideo(id)}
            onDelete={(row, anchor) => {
              if (row.kind === 'line') { rowDelete(row, anchor); return }
              if (row.kind === 'clip' && canEdit(row.task)) { if (row.task.dropped_at) void restore(row.task); else setPopup({ kind: 'drop', anchor, task: row.task }) }
            }}
            onPaste={onPaste}
            pasteAsRows={pasteAsRows}
            onSkipped={onSkipped}
            linked={{
              drop: id => p.api.drop(id).then(r => { if (!r.success) say(t('notSaved', { reason: why(r.error) })); return r.success }),
              restore: id => p.api.restore(id).then(r => { if (!r.success) say(t('notSaved', { reason: why(r.error) })); return r.success }),
              openTask: (id, history) => {
                p.onOpenTask(id)
                // Spec 029: Show edit history opens the panel at its Activity half.
                if (history) {
                  let tries = 0
                  const go = () => {
                    const el = document.querySelector<HTMLElement>('.fx-task-activity')
                    if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return }
                    if (++tries < 40) setTimeout(go, 50)
                  }
                  setTimeout(go, 50)
                }
              },
              insertRow: (row, where = 'below') => {
                if (insertBeside(row, where)) return true
                if (row.kind === 'group' || row.kind === 'line') return false
                addClip(row.kind === 'video' ? row.task.id : row.video.id); return true
              },
              heights: p.rowHeights,
              saveHeights: p.api.setRowHeights ? e => p.api.setRowHeights!(sheetKey, e) : undefined,
              say: text => say(text),
            }}
            onRetry={id => { const s = filesState[id]; if (s?.kind === 'failed') void upload(id, s.file) }}
            onLinkInstead={(id, anchor) => setPopup({ kind: 'link', anchor, taskId: id, mode: 'files' })}
            onNote={onNote}
            onTypeAhead={(row, ch, anchor) => {
              if (row.kind !== 'clip' && row.kind !== 'video') return false
              if (!canEdit(row.task) || row.task.dropped_at) { onNote(`${row.key}|type`, t('readOnly')); return true }
              cl.typeCombo(row.task, anchor, p.contentTypes, label => setType(row.task, label), ch)
              return true
            }}
          />
        </div>
      )}
      {cl.layer}
      {ml.layer}

      {singleVideo && !empty && clipsOf(p.tasks, singleVideo.id).length === 0 && (
        <p className="fx-sheet-hint">{t('empty')}</p>
      )}

      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={e => {
          const f = e.target.files?.[0]
          const id = uploadFor.current
          e.target.value = ''
          if (f && id) void upload(id, f)
        }}
      />

      {popup?.kind === 'menu' && (
        <SheetMenu anchor={popup.anchor} label={popup.label} items={popup.items} onClose={closePopup} />
      )}
      {popup?.kind === 'link' && popupTask && (
        popup.mode !== 'files' ? (() => {
          const col = popup.mode
          const label = t('links.edit', { label: t(`links.${col}`), name: popupTask.name })
          // Owner, 6 Dec 2026 (as the Content sheet): after the published link, a Post is asked for its LinkedIn link too.
          const askPost = () => {
            if (!popup.prompt || col !== 'published' || popupTask.content_type_label !== 'Post' || clipLink(popupTask, 'post')) return false
            setPopup({ ...popup, mode: 'post' })
            return true
          }
          return (
            <SheetPopover anchor={popup.anchor} label={label} onClose={closePopup}>
              <LinkPrompt
                key={`${popup.taskId}-${col}-${popup.prompt ? 'p' : ''}`}
                title={popup.prompt ? tct(col === 'post' ? 'links.postPrompt' : 'links.publishPrompt') : label}
                initial={popup.prompt ? '' : clipLink(popupTask, col) ?? ''}
                saveLabel={t('links.save')}
                savingLabel={t('columns.saving')}
                skipLabel={popup.prompt ? t('published.skip') : t('links.cancel')}
                badLink={t('err.bad_link')}
                placeholder="https://…"
                onSkip={() => { if (!askPost()) closePopup(true) }}
                onSave={async url => {
                  const err = await saveClipLink(popupTask.id, col, url)
                  if (err) return err
                  if (!askPost()) closePopup(true)
                  return null
                }}
              />
            </SheetPopover>
          )
        })() :
        <SheetPopover anchor={popup.anchor} label={t('files.linkLabel')} onClose={closePopup}>
          <LinkPrompt
            title={t('files.linkLabel')}
            initial=""
            saveLabel={t('files.attach')}
            savingLabel={t('columns.saving')}
            skipLabel={t('files.cancel')}
            badLink={t('err.bad_link')}
            placeholder="https://drive.google.com/…"
            onSkip={() => closePopup(true)}
            onSave={async url => {
              if (!url) return t('err.bad_link')
              const r = await p.api.addLink(popupTask.id, url)
              if (!r.success) return why(r.error)
              setFilesState(s => ({ ...s, [popupTask.id]: undefined }))
              say(t('files.attached'))
              closePopup(true)
              return null
            }}
          />
        </SheetPopover>
      )}
      {popup?.kind === 'delRows' && (() => {
        const withTask = popup.rows.filter(r => r.kind === 'clip').length
        return (
          <ConfirmDialog attr="data-delete-rows" danger title={tct('rows.deleteRowsTitle', { n: popup.rows.length })}
            body={popup.rows.length === 1 && withTask === 1 ? tct('rows.deleteTaskOnly') : tct('rows.deleteRowsBody', { n: withTask })} ok={tct('rows.deleteRowsOk', { n: popup.rows.length })} cancel={tct('editor.cancel')}
            onCancel={() => closePopup(true)}
            onOk={() => { const list = popup.rows; closePopup(true); void deleteRows(list) }} />
        )
      })()}
      {popup?.kind === 'delTask' && p.api.bulkDelete && (
        <SheetPopover anchor={popup.anchor} label={tct('rows.delete')} onClose={closePopup}>
          <form className="fx-sheet-pop-form" data-delete-task-pop="" onSubmit={e => {
            e.preventDefault()
            const task = popup.task
            closePopup(true)
            void p.api.bulkDelete!([task.id]).then(r => say(r.success && r.changed ? tct('rows.deleted') : r.refused ? t('err.not_authorized') : t('notSaved', { reason: why(r.error) })))
          }}>
            <span className="fx-sheet-pop-title">{tct('rows.deleteTitle', { name: popup.task.name })}</span>
            <span className="fx-sheet-muted">{tct('rows.deleteTaskOnly')}</span>
            <span className="fx-sheet-pop-row">
              <button type="button" className="fx-sheet-btn" onClick={() => closePopup(true)}>{tct('editor.cancel')}</button>
              <button type="submit" className="fx-sheet-btn is-danger" data-delete-task-confirm="">{tct('rows.delete')}</button>
            </span>
          </form>
        </SheetPopover>
      )}
      {popup?.kind === 'linkTask' && (
        <SheetPopover anchor={popup.anchor} label={tct('rows.linkTask')} onClose={closePopup}>
          <LinkTaskPick tasks={p.tasks} taken={new Set(p.tasks.filter(x => x.content_type_label === 'Video' || p.tasks.some(y => y.parent_task_id === x.id)).map(x => x.id))} onCancel={() => closePopup(true)}
            onPick={async id => { const r = await p.api.linkRowTask!(popup.rec.id, id); if (!r.success) return why(r.error); closePopup(true); say(tct('rows.linked')); return null }} />
        </SheetPopover>
      )}
      {popup?.kind === 'rowSpace' && p.api.bulkSpace && (() => {
        const run = async (spaceId: string, op: 'add' | 'remove') => {
          const name = liveSpaces.find(sp => sp.id === spaceId)?.name ?? ''
          closePopup(true)
          const r = await p.api.bulkSpace!([popup.taskId], spaceId, op)
          if (!r.success) return void say(t('notSaved', { reason: why(r.error) }))
          say(r.refused ? t('err.not_authorized') : r.kept ? tct('bulk.spaceKept', { n: 1 }) : op === 'add' ? tct('rows.spaceAdded', { space: name }) : tct('rows.spaceRemoved', { space: name }))
        }
        const head: React.CSSProperties = { padding: '6px 10px 2px', fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--sh-gray)' }
        const btn: React.CSSProperties = { display: 'block', width: '100%', textAlign: 'start', padding: '7px 10px', border: 'none', background: 'transparent', borderRadius: 8, font: 'inherit', fontSize: 13, cursor: 'pointer' }
        return (
          <SheetPopover anchor={popup.anchor} label={tct('rows.spaces')} onClose={closePopup}>
            <div data-row-space-pop="" style={{ minWidth: 200, padding: 4 }}>
              <div style={head}>{tct('bulk.addTo')}</div>
              {liveSpaces.map(sp => <button key={`a${sp.id}`} type="button" className="fx-hov" style={btn} data-row-space-add={sp.id} onClick={() => void run(sp.id, 'add')}>{sp.name}</button>)}
              <div style={{ ...head, borderTop: '1px solid var(--sh-divider)', marginTop: 4, paddingTop: 8 }}>{tct('bulk.removeFrom')}</div>
              {liveSpaces.map(sp => <button key={`r${sp.id}`} type="button" className="fx-hov" style={btn} data-row-space-remove={sp.id} onClick={() => void run(sp.id, 'remove')}>{sp.name}</button>)}
            </div>
          </SheetPopover>
        )
      })()}
      {!bulkHidden && bulkTasks.length >= 2 && p.api.bulkUpdate && (
        <BulkBar
          count={bulkTasks.length}
          selectedBrands={bulkTasks.map(x => x.brand)}
          // As the Content sheet's bar: Stage, Space, Owner, Brand, Type and Due (the clips' due date), then Archive and Delete.
          fields={p.brands?.length ? ['stage', 'space', 'assignee', 'brand', 'type', 'due'] : ['stage', 'space', 'assignee', 'type', 'due']}
          spaces={p.api.bulkSpace ? liveSpaces.map(sp => ({ id: sp.id, name: sp.name })) : undefined}
          onSpace={(spaceId, op) => void bulkSpace(spaceId, op)}
          labels={{
            count: t('bulk.count', { n: bulkTasks.length }), stage: t('bulk.stage'), assignee: t('bulk.owner'), brand: tFieldsCol('brand'), noBrand: tct('noBrand'),
            type: t('bulk.type'), due: t('bulk.due'), space: tct('bulk.space'), addTo: tct('bulk.addTo'), removeFrom: tct('bulk.removeFrom'),
            archive: t('bulk.drop'), remove: tct('bulk.delete'), confirm: tct('bulk.deleteConfirm', { n: bulkTasks.length }),
            cancel: t('bulk.cancel'), clear: t('bulk.clear'), setDue: t('bulk.setDue'), saving: t('bulk.saving'),
          }}
          members={p.members}
          brands={(p.brands ?? []) as unknown as import('@/types/index').Brand[]}
          types={p.contentTypes.map(c => ({ ...c } as unknown as import('@/types/index').ContentType))}
          busy={bulkBusy}
          note=""
          onApply={patch => void bulkApply(patch)}
          onArchive={() => void bulkDrop()}
          onDelete={() => void bulkDelete()}
          onClear={() => setBulkHidden(true)}
          stageName={id => bulkWord.current?.(id) ?? names.video(id)}
        />
      )}
      {popup?.kind === 'video' && (
        <SheetPopover anchor={popup.anchor} label={t('newVideo.title')} onClose={closePopup}>
          <NamePrompt title={t('newVideo.title')} saveLabel={t('newVideo.add')} cancelLabel={t('newVideo.cancel')}
                      onCancel={() => closePopup(true)}
                      onSave={async name => {
                        const r = await p.api.addVideo!(name)
                        if (!r.success) return why(r.error)
                        closePopup(false)
                        say(t('newVideo.added', { name }))
                        if (r.id) { const id = r.id; requestAnimationFrame(() => document.querySelector(`[data-row="v:${id}"]`)?.scrollIntoView({ block: 'center' })) }
                        return null
                      }} />
        </SheetPopover>
      )}
      {popup?.kind === 'drop' && (
        <SheetPopover anchor={popup.anchor} label={t('drop.dropClip')} onClose={closePopup}>
          <div className="fx-sheet-pop-form" data-drop-confirm="">
            <span>{popup.task.clip?.clip_no != null
              ? t('drop.confirm', { n: String(popup.task.clip.clip_no).padStart(2, '0') })
              : t('drop.confirmPlain')}</span>
            <span className="fx-sheet-pop-row">
              <button type="button" className="fx-sheet-btn" onClick={() => closePopup(true)}>{t('drop.cancel')}</button>
              <button type="button" className="fx-sheet-btn is-danger" data-autofocus="" onClick={() => void drop(popup.task)}>{t('drop.drop')}</button>
            </span>
          </div>
        </SheetPopover>
      )}

      {paste && pasteVideo && (
        <PastePreview
          videoName={pasteVideo.name}
          existingFileNames={existingNames}
          initialCells={paste.cells}
          columns={{ targets: cl.pasteNames, values: cl.pasteColumns, addColumn: cl.addTextColumn }}
          onAdd={rowsIn => p.api.addClips(paste.videoId, rowsIn)}
          onClose={msg => {
            setPaste(null)
            if (msg) say(msg)
            requestAnimationFrame(() => (document.querySelector<HTMLElement>('[data-cell][tabindex="0"]') ?? document.querySelector<HTMLElement>('[data-paste-clips]'))?.focus())
          }}
        />
      )}

      <div className="fx-sheet-toast" role="status" aria-live="polite" data-sheet-toast="">
        {toast && (
          <span key={toast.n} className="fx-sheet-toast-in">
            {toast.text}
            {toast.undo && (
              <button type="button" onClick={() => { const u = toast.undo; setToast(null); u?.() }}>{ta('undo')}</button>
            )}
          </span>
        )}
      </div>
    </div>
  )
}
