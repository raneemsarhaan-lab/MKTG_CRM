'use client'

/**
 * The video sheet's grid (spec 008): the clip model over the shared GridCore.
 * Video rows group their clips; "+ Clip" rows add one; drafts are clips not
 * saved yet. Keyboard, focus, editing and ARIA live in GridCore.
 *
 * The lab's copy, 6 Dec 2026: brought up to the live Content sheet (ContentGrid) wherever a clip has the
 * same thing — type pills typed or picked, Owner / Priority / Tags / Brand menus, typed dates, link chips
 * with Missing, the ↗ task cell, plain rows, row drag, the hover 🗑, the full right-click menu, column-move
 * undo, the field system's ＋ panel and each sheet's own saved settings. The Video sheet's own parts (bands,
 * clip fields, Files, In stage, board-field columns) stay as they were.
 */
import { useAddLabel } from '@/components/spaces/addLabel'
import { withCommentPaste, withNumberFormats } from '@/components/sheet/linkedNumbers'
import { pasteComments as pasteCommentsTo } from '@/components/sheets/format/bus'
import { useLocale, useTranslations } from 'next-intl'
import type { SpaceStagesApi } from '@/components/spaces/useSpaceStages'
import type { ContentTheme, Member, SheetColumn, SLAConfig, Task, TaskField, WordField } from '@/types/index'
import type { MutableRefObject } from 'react'
import { businessDaysBetween } from '@/lib/utils'
import { COLUMN_WIDTHS, ROW_NO_WIDTH } from '@/components/sheet/columns'
import type { SheetRow } from '@/components/sheet/rows'
import { regroupClips, type LineRec, type VideoRow } from './lines'
import { useCardFields } from '@/components/fields/CardFields'
import { TypePill, useTypeLook } from '@/components/types/TypePill'
import { siteName } from '@/lib/content-plan'
import { shownWord } from '@/lib/sheet-links'
import { formatDay, sheetDate } from '@/lib/due-dates'
import { asPriority, priorityColor } from '@/lib/priorities'
import { useContext } from 'react'
import { LinkedFormatsContext } from '@/components/sheets/format/context'
import { ADD_COLUMN_OPEN } from '@/components/sheets/links/FieldsPanel'
import { STAGE_META } from '@/lib/stage-meta'
import { matchStage, normTitle, wordValue } from '@/lib/sheet-links'
import { FieldIcon } from '@/components/sheets/links/FieldCells'
import { FIELDS_OPEN, PresetFieldsDrawer, ValuesDialog, type PresetRow } from '@/components/sheets/links/FieldsPanel'
import { SheetMenu, type MenuItem } from '@/components/sheet/SheetMenu'
import { clipLength, formatClipTime } from '@/components/sheet/time'
import { StatusContent, useStageNames } from '@/components/sheet/StatusCell'
import type { StageId } from '@/types/index'
import { EditorContent } from '@/components/sheet/EditorCell'
import { FilesContent, type FilesCellState } from '@/components/sheet/FilesCell'
import { GridCore, G_ROW_H, type GridModel, type GridCol, type ActiveCell } from '@/components/sheet/GridCore'
import type { SheetColumnsHook } from '@/components/sheet/useSheetColumns'
import { useLinkedEditing } from '@/components/sheet/useLinkedEditing'
import { nodeText, useLinkedView, type LinkedView } from '@/components/sheet/useLinkedView'
import { useGridTips } from '@/components/sheet/useGridTips'
import { gateFeatureCells, gateFeatureStyle, type OffNote } from '@/components/sheet/featureCells'
import { offFeatureFor } from '@/lib/brand-features'
import { useLinkedFormats } from '@/components/sheet/useLinkedFormats'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLinkedMenu } from '@/components/sheet/useLinkedMenu'
import { sheetLocale } from '@/lib/sheet-columns'

export type { GridCol, ActiveCell }

/** Spec 019 stage 3: the built-in columns that are task fields (their icon in the heading). */
const FIELD_OF: Record<string, TaskField> = {
  type: 'type', status: 'stage', editor: 'assignee', files: 'link:doc', published: 'link:published',
  doc: 'link:doc', design: 'link:design', task: 'task', post: 'link:post', due: 'due',
}
const STAGE_ORDER = Object.keys(STAGE_META)

/** The redesign's stage groups, for a video's band (design/video-sheet-v2.html). */
const BUCKETS = [
  { key: 'todo', stages: ['todo', 'c-prog', 'c-final', 'c-check', 'r-design'], color: 'var(--vs-todo)' },
  { key: 'editing', stages: ['d-prog'], color: 'var(--vs-editing)' },
  { key: 'review', stages: ['d-check', 'final-check'], color: 'var(--vs-review)' },
  { key: 'ready', stages: ['ready-publish', 'scheduled'], color: 'var(--vs-ready)' },
  { key: 'published', stages: ['publish'], color: 'var(--vs-published)' },
] as const
/** The Content sheet's link columns, on a clip: Working Doc and Design are link attachments, LinkedIn its post link, Published its published link. */
export const CLIP_LINK_COLS = ['doc', 'design', 'post', 'published'] as const
export function clipLink(task: Task, col: typeof CLIP_LINK_COLS[number]): string | null {
  if (col === 'post') return task.post_url ?? null
  if (col === 'published') return task.published_url ?? null
  const role = col === 'doc' ? 'working_doc' : 'design'
  const a = (task.attachments ?? []).filter(x => x.link_role === role)
  return a.length ? a[a.length - 1].url ?? null : null
}
/** The board fields a Video sheet column can follow (design/video-sheet-v5.html). */
export const CLIP_FIELDS = ['priority', 'platform', 'theme', 'pillar', 'owner', 'due'] as const
export type ClipField = typeof CLIP_FIELDS[number]
const LINK_ICON = <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-.9.9M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.9-.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
/** From Edit Review on, a clip shows who signs it off. */
const REVIEW_FROM = STAGE_ORDER.indexOf('d-check')

/** Columns typed into (the live sheet: the type and every date are typed too). */
const TEXT_COLS: GridCol[] = ['title', 'clipNo', 'source', 'fileName', 'in', 'out', 'type', 'due', 'start', 'date']

/** Google look: which mark a link chip shows. */
function siteKey(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '')
    if (h === 'docs.google.com' || h === 'drive.google.com') return 'google'
    if (h.endsWith('canva.com')) return 'canva'
    if (h.endsWith('figma.com')) return 'figma'
    if (h.endsWith('linkedin.com')) return 'linkedin'
    return 'web'
  } catch { return 'web' }
}

export interface SheetGridProps {
  /** Fields (25 Nov 2026), as the Content sheet: the ＋ panel, and columns the Space has turned off. */
  addColumn?: {
    open(anchor: HTMLElement): void; node: React.ReactNode; offHere(key: string): boolean
    kindOf(key: string): import('@/lib/field-catalog').CatalogKind | null; classFor(key: string): 'standard' | 'custom' | 'regular'
    view?: { mode: 'me' | 'default'; canDefault: boolean; hasOwn: boolean; onMode(mode: 'me' | 'default'): void; onReset(): void }
  }
  /** The workspace's content types (typed types, and the Values table for Type). */
  contentTypes?: { label: string }[]
  /** Whether the member may edit a plain row (spec 026). */
  canEditLine?(rec: LineRec): boolean
  /** Drag clips and plain rows by their number (Content sheet, QA 26 Nov F18). */
  rowDrag?: GridModel<VideoRow>['rowDrag']
  /** Owner, 30 Nov 2026: the hover 🗑 at the end of the Title; null where the row can't be deleted. */
  rowDeleteLabel?(row: VideoRow): string | null
  onRowDelete?(row: VideoRow, anchor: HTMLElement): void
  /** Owner, 30 Nov 2026: right-click › Delete N rows. */
  onRowsDelete?(rows: VideoRow[], anchor: HTMLElement): void
  /** Spec 022 (R19): the Link task cell on a video's row, from the sheet. */
  media?: { render(task: Task): React.ReactNode; open(task: Task, anchor: HTMLElement, typed?: string): void; text(task: Task): string }
  /** Spec 022 (US4): the linked Space's stages — names shown and typed here. */
  stages?: SpaceStagesApi | null
  rows: VideoRow[]
  /** The shaped layout (spec 010): columns, widths, names, custom cells. */
  columns: SheetColumnsHook
  me: Member
  members: Member[]
  label: string
  /** Showing every video: each video row offers "open on its own". */
  allVideos: boolean
  active: ActiveCell | null
  setActive(a: ActiveCell): void
  /** Whether the member may edit this task (owner, assignee, admin, superuser). */
  canEdit(task: Task): boolean
  filesState: Record<string, FilesCellState | undefined>
  highlightId: string | null
  /** A draft row to start typing in. */
  editDraft: string | null
  notes: Record<string, string | undefined>
  onCommit(row: VideoRow, col: GridCol, value: string): Promise<string | null>
  onCancelDraft(key: string): void
  onOpen(row: VideoRow, col: GridCol, anchor: HTMLElement): void
  onToggle(videoId: string): void
  /** The sheet's Group by: 'video' (the theme here), or 'stage', 'assignee', 'type' or 'none'. */
  onGroupMode?(by: string): void
  onAddClip(videoId: string): void
  onOpenVideo(videoId: string): void
  onDelete(row: VideoRow, anchor: HTMLElement): void
  onPaste(e: React.ClipboardEvent, row: VideoRow | null, col: GridCol | null): void
  onRetry(taskId: string): void
  onLinkInstead(taskId: string, anchor: HTMLElement): void
  onNote(cellKey: string, note: string | null): void
  /** A letter typed on the Type cell: its type-ahead (spec 010). */
  onTypeAhead(row: VideoRow, ch: string, anchor: HTMLElement): boolean
  /** Spec 013: whether a paste is new clips (Paste clips) rather than cells to fill. */
  pasteAsRows?(grid: string[][], row: VideoRow | null, col: GridCol | null): boolean
  /** Spec 013: what a paste, clear or undo didn't change, by reason. */
  onSkipped?(skipped: Partial<Record<string, number>>): void
  /** Spec 019 stage 3: the column set on show (the drawer's switches act on it). */
  setName?: string
  /** Each stage's time limit (business days) by content type: In stage turns red past it. */
  slaConfig?: SLAConfig
  /** A column linked to a board field saves through this (design/video-sheet-v5.html): null, or why not. */
  boardField?(task: Task, field: string, value: string): Promise<string | null>
  /** Themes, for the names in a column linked to Theme or Pillar. */
  themes?: ContentTheme[]
  /** The clips inside the selection (whole rows or cells across rows), for the bulk bar. */
  /** The clip rows in the selection, and what this sheet calls each stage (for the bulk bar's Stage list). */
  onSelectClips?(taskIds: string[], stageWord: (id: StageId) => string): void
  /** The column menu's extra items, filled in here (the column hook lives in VideoSheet). */
  menuRef?: MutableRefObject<((key: string, anchor: HTMLElement) => MenuItem[]) | null>
  /** Spec 013 (T042): the row menu's Insert and Delete, row heights, and messages. */
  linked?: {
    drop(taskId: string): Promise<boolean>
    restore(taskId: string): Promise<boolean>
    insertRow(row: VideoRow, where?: 'above' | 'below'): boolean
    /** Spec 029: Open task and Show edit history in the right-click menu. */
    openTask?(taskId: string, history?: boolean): void
    heights?: Record<string, number>
    saveHeights?(entries: { taskId: string; height: number | null }[]): Promise<{ success: boolean }>
    say(text: string): void
  }
}

export function SheetGrid(p: SheetGridProps) {
  const t = useTranslations('sheet')
  const addClipText = useAddLabel(t('addClip'))
  const stageNames = useStageNames('sheet')
  const tf = useTranslations('sheets.fields')
  const tc = useTranslations('sheet.columns')
  const tct = useTranslations('content')
  const tPriority = useTranslations('priority')
  const tpc = useTranslations('phoneCards')
  const tPri = (k: string) => tPriority(k as 'Normal')
  const typeLook = useTypeLook()
  const cardTypes = useCardFields()?.types
  const cardTags = useCardFields()?.tags
  const locale = useLocale()
  /** Spec 019 stage 3: the sheet's view (group by, words), read through a ref since it loads after the model. */
  const viewRef = useRef<LinkedView>({})
  const boardName = (id: string) => { const m = STAGE_META[id as StageId]; return m ? (locale.startsWith('ar') ? m.label_ar : m.label_en) : id }
  /** A stage as this sheet calls it: its own word, the Video sheet's word, or the board's name. */
  const stageWord = (id: string) => {
    if (p.stages) return p.stages.stageName(id)
    const v = viewRef.current
    if (v.show === 'board') return boardName(id)
    return v.words?.stage?.[id]?.[0] ?? stageNames.video(id as StageId)
  }
  /** A task's stage here: its Space stage (a sub-stage when split), else the stage's word. */
  const stageOf = (task: Task) => (p.stages ? p.stages.name(task) : stageWord(task.status))
  /** Spec 022 (US4): a typed Space stage — a sub-stage move within the stage, else a real move then its sub-stage. */
  function commitSpaceStage(row: { task: Task }, col: GridCol, value: string): Promise<string | null> | null {
    const st = p.stages
    const entry = st?.match(value)
    if (!st || !entry) return null
    const task = row.task
    if (entry.stage_id === task.status) return st.sub(task, entry).then(err => (err ? tf('notAStage', { text: value.trim() }) : null))
    return p.onCommit(row as never, col, entry.stage_id).then(err => {
      if (!err && entry.position > 0) void st.sub({ ...task, status: entry.stage_id }, entry)
      return err
    })
  }
  /** Typed or pasted text in Status, as the stage it stands for (null: not one). */
  /** The live sheet (QA 26 Nov QF-06): typed or pasted text in Type, as the type it stands for ('' clears; null: not one). */
  function readType(text: string): string | null {
    if (!text.trim()) return ''
    const own = wordValue(text, viewRef.current.words?.type)
    if (own) return own
    const byAr = (cardTypes ?? []).find(x => !!x.name_ar && normTitle(x.name_ar) === normTitle(text))?.label
    return (p.contentTypes ?? []).find(x => normTitle(x.label) === normTitle(text))?.label ?? byAr ?? null
  }
  const typeWord = (label: string) => shownWord(label, viewRef.current.words?.type, viewRef.current.show, label)
  function readStage(text: string): string | null {
    const own = wordValue(text, viewRef.current.words?.stage)
    if (own) return own
    const k = normTitle(text)
    return STAGE_ORDER.find(id => normTitle(stageNames.video(id as StageId)) === k)
      ?? matchStage(text, STAGE_ORDER.map(id => ({ id, names: [STAGE_META[id as StageId].label_en, STAGE_META[id as StageId].label_ar] })))
  }
  /** Owner, 6 Dec 2026 (spec 021: "a word that matches nothing is refused with a message listing the valid words"). */
  const notAStage = (text: string) => {
    const words = p.stages?.entries.length ? p.stages.entries.map(e => e.name) : STAGE_ORDER.map(id => stageWord(id))
    const list = new Intl.ListFormat(sheetLocale(locale), { type: 'disjunction' }).format([...new Set(words)])
    return tf('notAStageList', { text: text.trim(), list })
  }
  function commitWord(row: VideoRow, col: GridCol, value: string): Promise<string | null> {
    const lfc = linkedOf(col)
    if (lfc) return row.kind === 'clip' && p.boardField ? p.boardField(row.task, lfc, value) : Promise.resolve(null)
    if (col === 'type' && row.kind === 'clip') {
      const v = readType(value)
      if (v === null) return Promise.resolve(tf('notAType', { text: value.trim() }))
      if (v === (row.task.content_type_label ?? '')) return Promise.resolve(null)
      return p.onCommit(row, col, v)
    }
    // Spec 026 (§3): a plain row's stage is a label — one of the stage names, with no stage rules.
    if (col === 'status' && row.kind === 'line') {
      if (!value.trim()) return p.onCommit(row, col, '')
      const v = p.stages?.match(value)?.stage_id ?? readStage(value)
      if (v === null) return Promise.resolve(notAStage(value))
      return p.onCommit(row, col, v)
    }
    if (col === 'status' && (row.kind === 'clip' || row.kind === 'video')) {
      const done = commitSpaceStage(row, col, value)
      if (done) return done
      const v = readStage(value)
      if (!v) return Promise.resolve(notAStage(value))
      if (v === row.task.status) return Promise.resolve(null)
      return p.onCommit(row, col, v)
    }
    return p.onCommit(row, col, value)
  }
  const membersById = new Map(p.members.map(m => [m.id, m]))
  const dayFmt = new Intl.DateTimeFormat(sheetLocale(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' })
  /** "5h", "3d" in the reader's language ("5 س", "3 ي"), Western digits as the rest of the sheet. */
  const hoursFmt = new Intl.NumberFormat(sheetLocale(locale), { style: 'unit', unit: 'hour', unitDisplay: 'narrow' })
  const daysFmt = new Intl.NumberFormat(sheetLocale(locale), { style: 'unit', unit: 'day', unitDisplay: 'narrow' })
  const dueText = (d: string | null | undefined) => (d ? dayFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : '')
  /** Who signs the clip off: its task owner, once it reaches review. */
  const reviewerOf = (task: Task) => (STAGE_ORDER.indexOf(task.status) >= REVIEW_FROM ? membersById.get(task.task_owner_id) : undefined)
  /** How long the clip has been in its stage: hours under a day, else working days; late past the stage's limit. */
  function inStage(task: Task): { text: string; late: boolean } | null {
    if (task.status === 'todo' || task.status === 'publish' || !task.stage_date) return null
    const from = new Date(task.stage_date), now = new Date()
    const hours = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 3_600_000))
    const days = businessDaysBetween(from, now)
    const limit = p.slaConfig?.[task.status]?.[task.content_type_label ?? '']
    return { text: hours < 24 ? hoursFmt.format(Math.max(1, hours)) : daysFmt.format(days), late: limit != null && days > limit }
  }
  const rowTask = (row: VideoRow): Task | null => (row.kind === 'clip' || row.kind === 'video' ? row.task : null)
  const lineEdit = (row: VideoRow) => row.kind === 'line' && (p.canEditLine?.(row.rec) ?? true)
  /** Owner, 30 Nov 2026: 🗑 at the end of the row's Title, shown when the row is hovered. */
  const rowDel = (row: VideoRow) => {
    const label = p.onRowDelete ? p.rowDeleteLabel?.(row) ?? null : null
    if (!label) return null
    return (
      <button type="button" tabIndex={-1} className="fx-row-del" data-row-delete={row.key} aria-label={label} title={label}
              onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); e.preventDefault(); p.onRowDelete!(row, (e.currentTarget.closest('[data-cell]') as HTMLElement | null) ?? e.currentTarget) }}>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></svg>
      </button>
    )
  }
  /** Google look: a link chip — the site's mark and name; "Missing" on a published clip with no published link; "+ link" on the selected cell only. */
  function linkCell(task: Task, col: typeof CLIP_LINK_COLS[number], can: boolean) {
    const url = clipLink(task, col)
    if (url) {
      return <a className="fx-gs-chip fx-gs-link" href={url} target="_blank" rel="noopener noreferrer" tabIndex={-1} title={url}
                onClick={e => e.stopPropagation()}><i className="fx-gs-site" data-site={siteKey(url)} aria-hidden="true" /><span className="fx-sheet-ellipsis">{siteName(url) || url}</span></a>
    }
    if (col === 'published' && task.status === 'publish') return <span className="fx-sheet-missing">{tct('links.missing')}</span>
    return can && !task.dropped_at ? <span className="fx-sheet-muted fx-gs-hint">{t('links.add')}</span> : null
  }
  const [drawer, setDrawer] = useState(false)
  const [valuesFor, setValuesFor] = useState<WordField | null>(null)
  const [addAt, setAddAt] = useState<HTMLElement | null>(null)
  /** "Link to a board field…": which column (null: a new one from ＋) and where the field list opens. */
  const [fieldMenu, setFieldMenu] = useState<{ anchor: HTMLElement; key: string | null } | null>(null)
  useEffect(() => {
    const on = () => setDrawer(true)
    // The toolbar's "+ Column" opens the field system's ＋ panel, as on the Content sheet.
    const add = (e: Event) => { const a = (e as CustomEvent<HTMLElement | null>).detail; if (a) { if (addRef.current) addRef.current.open(a); else colsRef.current.openAdd(a) } }
    document.addEventListener(FIELDS_OPEN, on)
    document.addEventListener(ADD_COLUMN_OPEN, add)
    return () => { document.removeEventListener(FIELDS_OPEN, on); document.removeEventListener(ADD_COLUMN_OPEN, add) }
  }, [])
  const addRef = useRef(p.addColumn)
  addRef.current = p.addColumn
  const colsRef = useRef(p.columns)
  colsRef.current = p.columns

  const cl = p.columns
  const isCustom = (col: GridCol) => cl.custom.is(col)
  /** The board field a custom column follows, if any. */
  const linkedOf = (col: GridCol): ClipField | undefined => {
    const f = isCustom(col) ? viewRef.current.colFields?.[col] : undefined
    return f && (CLIP_FIELDS as readonly string[]).includes(f) ? f as ClipField : undefined
  }
  const themeOf = (task: Task) => p.themes?.find(x => x.id === task.project_id)
  /** A clip's value for a board field, as text (`edit`: as typed back, dates as YYYY-MM-DD). */
  function fieldText(task: Task, f: ClipField, edit = false): string {
    switch (f) {
      case 'priority': return task.priority ?? ''
      case 'platform': return task.platform ?? ''
      case 'theme': return themeOf(task)?.name ?? ''
      case 'pillar': return themeOf(task)?.pillars.find(x => x.id === task.pillar_id)?.name ?? ''
      case 'owner': return membersById.get(task.task_owner_id)?.name ?? ''
      case 'due': return task.due_date ? (edit ? task.due_date.slice(0, 10) : dueText(task.due_date)) : ''
    }
  }
  const isText = (row: VideoRow, col: GridCol) => {
    if (row.kind === 'draft') return col === 'title'
    // Spec 026: a plain row's title, date, stage label and own values are typed.
    if (row.kind === 'line') return lineEdit(row) && (col === 'title' || col === 'date' || col === 'status' || isCustom(col))
    if (linkedOf(col)) return row.kind === 'clip' && !row.task.dropped_at && p.canEdit(row.task)
    // Spec 019 stage 3: Status takes typed and pasted words too (the menu stays on click and Enter).
    if (col === 'status' && (row.kind === 'clip' || row.kind === 'video')) return !row.task.dropped_at
    if (isCustom(col)) return (row.kind === 'clip' || row.kind === 'video') && cl.custom.isText(row.task, col)
    if (row.kind === 'video') return col === 'title' && p.canEdit(row.task)
    if (row.kind !== 'clip' || row.task.dropped_at) return false
    return TEXT_COLS.includes(col) && p.canEdit(row.task)
  }
  const isMenu = (row: VideoRow, col: GridCol) => {
    if (row.kind === 'add' || row.kind === 'draft' || row.kind === 'group') return false
    if (col === 'rowNo') return true
    if (row.kind === 'line') return col === 'task'
    if (linkedOf(col)) return false
    if (isCustom(col)) return cl.custom.isMenu(col)
    if (col === 'media') return row.kind === 'video'
    if (row.kind === 'video') return false
    // Owner, 26 Nov 2026 (as the Content sheet): Owner (the Reviewer here), Priority, Tags and Brand are set from the sheet.
    return ['status', 'editor', 'reviewer', 'type', 'files', 'published', 'drop', 'doc', 'design', 'post', 'task', 'brand', 'priority', 'tags'].includes(col)
  }

  /** A video's band: name, clip count, a bar and words for its clips' stages, and its due date. */
  function band(row: Extract<SheetRow, { kind: 'video' }>) {
    const task = row.task
    const live = row.clips.filter(c => !c.dropped_at)
    const counts = BUCKETS.map(b => ({ ...b, n: live.filter(c => (b.stages as readonly string[]).includes(c.status)).length }))
    const mix = counts.filter(b => b.n > 0 || b.key === 'todo' || b.key === 'published').map(b => t(`band.${b.key}`, { n: b.n })).join(' · ')
    const due = task.due_date ?? live.map(c => c.due_date).filter(Boolean).sort().pop() ?? null
    const done = counts.find(b => b.key === 'published')!.n
    return (
      <span className="fx-sheet-title fx-vs-band" data-video-band={task.id}>
        <b className="fx-sheet-ellipsis fx-vs-band-name" title={task.name}>{task.name}</b>
        <span className="fx-vs-band-n">{t('band.clips', { n: live.length })}</span>
        {live.length > 0 && (
          <span className="fx-vs-prog" role="img" aria-label={t('band.progress', { done, all: live.length })}>
            {counts.filter(b => b.n).map(b => <span key={b.key} style={{ width: `${(b.n / live.length) * 100}%`, background: b.color }} />)}
          </span>
        )}
        <span className="fx-vs-band-mix">{mix}</span>
        {/* A real link, so Cmd/Ctrl+click and a middle click open the video's sheet in a new tab.
            Out of the tab order and hidden from screen readers: the row number's menu has "Open on its own". */}
        {p.allVideos && <a className="fx-sheet-open" href={`?view=sheet&video=${encodeURIComponent(task.id)}`} tabIndex={-1} aria-hidden="true"
                           title={t('openOnItsOwn', { name: task.name })}
                           onClick={e => {
                             e.stopPropagation()
                             if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                             e.preventDefault(); p.onOpenVideo(task.id)
                           }}>↗</a>}
        {due && <span className="fx-vs-band-due">{t.rich('band.due', { date: dueText(due), b: c => <b>{c}</b> })}</span>}
      </span>
    )
  }

  const model: GridModel<VideoRow> = {
    rows: p.rows,
    // Fields (25 Nov 2026): a column the Space has turned off is not on this sheet.
    cols: p.addColumn ? cl.cols.filter(k => !p.addColumn!.offHere(String(k))) : cl.cols,
    widths: { ...COLUMN_WIDTHS, ...cl.widths },
    rowNoWidth: ROW_NO_WIDTH,
    label: p.label,
    header: col => {
      const named = cl.laid.find(c => c.key === col)?.name
      const text = col === 'drop' && !named ? '' : (named ?? (isCustom(col) ? (String(col).startsWith('f:') ? cl.nameOf(col) : '') : t(`col.${col as SheetColumn}`)))
      // The redesign: plain names under the column letters, as in a spreadsheet.
      // A column that follows a board field carries a link badge.
      const lk = linkedOf(col)
      const badge = lk ? tf('linkedBadge', { field: tf(`names.${lk}`) }) : ''
      return {
        text: lk ? <><span className="fx-vs-lk" role="img" aria-label={badge} title={badge} data-linked-field={lk}>{LINK_ICON}</span>{text}</> : text,
        label: col === 'drop' && !named ? t('col.drop') : lk && typeof text === 'string' ? text : undefined,
        sort: col === 'clipNo' ? 'ascending' : undefined,
        className: ['due', 'start', 'date', 'inStage', 'clipNo', 'in', 'out', 'length'].includes(col) ? 'is-num' : undefined,
      }
    },
    letters: true,
    // Today's sheet look (spec 029/030, design/linked-sheet-google.html), as on the app's Space sheets:
    // 25 px rows and headings, a letters row, thin lines and small chips.
    look: 'google',
    ...cl.grid,
    tailHeader: <button type="button" className="fx-fd-plus" data-add-field="" aria-haspopup="menu" aria-label={tf('addTitle')} title={tf('addTitle')}
                        onPointerDown={e => e.stopPropagation()} onClick={e => setAddAt(e.currentTarget)}>＋</button>,
    // A video is a band across the sheet, like a group heading.
    colsOf: row => (row.kind === 'group' || row.kind === 'video' ? ['rowNo', 'title'] : null),
    onTypeAhead: (row, col, ch, anchor) => {
      if (row.kind !== 'clip' && row.kind !== 'video') return false
      if (col === 'type') return p.onTypeAhead(row, ch, anchor)
      // Spec 022: typing in a video's Link task cell opens the list.
      if (col === 'media') { if (row.kind === 'video') p.media?.open(row.task, anchor, ch); return true }
      return isCustom(col) && !linkedOf(col) ? cl.custom.typeAhead(row.task, col, ch, anchor, row.key) : false
    },
    rowProps: row => {
      const task = rowTask(row)
      return {
        className: [
          row.kind === 'video' ? 'is-video' : '',
          row.kind === 'group' ? 'fx-content-pillar-row' : '',
          row.kind === 'add' ? 'is-add' : '',
          row.kind === 'draft' ? 'is-draft' : '',
          row.kind === 'line' ? 'fx-content-plain' : '',
          row.kind === 'clip' && row.task.dropped_at ? 'is-dropped' : '',
          task && task.id === p.highlightId ? 'is-hl' : '',
        ].filter(Boolean).join(' '),
        // Grouped by stage or editor, the group rows lead: group 1, video 2, clip 3.
        level: row.kind === 'group' ? 1 : (row.kind === 'video' ? 1 : 2) + (by === 'stage' || by === 'assignee' ? 1 : 0),
        expanded: row.kind === 'video' ? !row.collapsed : undefined,
        taskId: task?.id,
      }
    },
    cellRole: (row, col) => (col === 'title' && row.kind !== 'add' ? 'rowheader' : 'gridcell'),
    cellClass: (row, col) => {
      const c = ['fx-sheet-td', `is-${col}`]
      if (col === 'rowNo') c.push('is-frozen-no')
      if (col === 'title') c.push('is-frozen-title')
      if (['clipNo', 'in', 'out', 'length', 'due', 'start', 'date', 'inStage'].includes(col)) c.push('fx-sheet-num')
      if (col === 'inStage' && row.kind === 'clip' && inStage(row.task)?.late) c.push('is-late')
      if (['source', 'fileName'].includes(col)) c.push('fx-sheet-mono')
      if (isMenu(row, col) || row.kind === 'add') c.push('is-action')
      if (isCustom(col)) c.push('is-custom', linkedOf(col) ? 'is-linked' : cl.custom.cellClass(col))
      if (linkedOf(col) === 'due') c.push('fx-sheet-num')
      return c.join(' ')
    },
    isText,
    isMenu,
    textValue: (row, col) => {
      if (row.kind === 'line') {
        if (col === 'title') return row.rec.title
        if (col === 'date') return row.rec.date ?? ''
        if (col === 'status') return row.rec.values.status && STAGE_META[row.rec.values.status as StageId] ? stageWord(row.rec.values.status) : ''
        if (isCustom(col)) return row.rec.values[String(col)] ?? ''
        return ''
      }
      const task = rowTask(row)
      if (!task) return ''
      const lft = linkedOf(col)
      if (lft) return row.kind === 'clip' ? fieldText(task, lft, true) : ''
      if (isCustom(col)) return cl.custom.textValue(task, col)
      switch (col) {
        case 'title':    return task.name
        case 'clipNo':   return task.clip?.clip_no == null ? '' : String(task.clip.clip_no)
        case 'source':   return task.clip?.source ?? ''
        case 'fileName': return task.clip?.file_name ?? ''
        case 'status':   return row.kind === 'video' || row.kind === 'clip' ? stageOf(task) : ''
        case 'in':       return formatClipTime(task.clip?.in_ms)
        case 'out':      return formatClipTime(task.clip?.out_ms)
        // Owner, 26 Nov 2026: dates are typed, as YYYY-MM-DD.
        case 'due':      return row.kind === 'clip' ? task.due_date?.slice(0, 10) ?? '' : ''
        case 'start':    return row.kind === 'clip' ? task.start_date?.slice(0, 10) ?? '' : ''
        case 'date':     return row.kind === 'clip' ? task.publish_date ?? '' : ''
        case 'type':     return row.kind === 'clip' && task.content_type_label ? typeWord(task.content_type_label) : ''
        case 'task':     return row.kind === 'clip' ? `${typeof window !== 'undefined' ? window.location.origin : ''}/board?task=${task.id}` : ''
        case 'doc': case 'design': case 'post': case 'published': return row.kind === 'clip' ? clipLink(task, col) ?? '' : ''
        default:         return ''
      }
    },
    describedBy: (row, col) => (col === 'status' && row.kind !== 'add' && row.kind !== 'draft' ? `fx-tip-${row.key}` : undefined),
    isDraft: row => row.kind === 'draft',
    inputLabel: (row, col) => (row.kind === 'draft' ? t('newClip.label') : isCustom(col) ? cl.nameOf(col) : t(`col.${col as SheetColumn}`)),
    inputPlaceholder: (row, col) => (row.kind === 'draft' ? t('newClip.placeholder') : ['due', 'start', 'date'].includes(col) ? '2026-11-20…' : undefined),
    inputDir: col => (['in', 'out', 'clipNo', 'fileName', 'due', 'start', 'date'].includes(col) ? 'ltr' : undefined),
    inputCode: col => ['in', 'out', 'clipNo', 'fileName', 'source'].includes(col),
    readOnlyNote: (row, col) => {
      // Spec 026: a plain row has no task yet: its task's cells wait for one.
      if (row.kind === 'line') return col === 'title' || col === 'date' || col === 'status' || isCustom(col) ? (lineEdit(row) ? null : t('readOnly')) : col === 'task' || col === 'rowNo' ? null : tct('rows.needsTask')
      const task = rowTask(row)
      if (task && linkedOf(col)) return task.dropped_at ? t('drop.droppedSr') : !p.canEdit(task) ? t('readOnly') : null
      if (task && isCustom(col)) return cl.custom.readOnlyNote(task, col)
      return task && TEXT_COLS.includes(col) && !(row.kind === 'clip' && task.dropped_at) && !p.canEdit(task) ? t('readOnly') : null
    },
    onCommit: (row, col, v) => commitWord(row, col, v),
    onCancelDraft: row => p.onCancelDraft(row.key.slice(2)),
    onOpen: p.onOpen,
    onActivate: (row, col) => {
      if ((row.kind === 'clip' || row.kind === 'video') && isCustom(col) && !linkedOf(col)) return cl.custom.activate(row.task, col, row.key)
      if (row.kind === 'add' && col === 'title') { p.onAddClip(row.video.id); return true }
      return row.kind === 'add'
    },
    onToggle: row => { if (row.kind !== 'video') return false; p.onToggle(row.task.id); return true },
    onDelete: (row, col, anchor) => {
      if (row.kind === 'line') {
        if ((isCustom(col) || col === 'date') && lineEdit(row)) { void p.onCommit(row, col, ''); return true }
        if (col === 'rowNo') { p.onDelete(row, anchor); return true }
        return false
      }
      // Delete on a Choice, Person or Link cell, or a column that follows a board field,
      // clears it as one step on the sheet's undo stack, so Ctrl+Z puts it back.
      const cleared = (before: string) => leRef.current?.record('clear', [{ kind: 'taskCells', cells: [{ taskId: row.key, field: col, before, after: '' }] }])
      const lfd = linkedOf(col)
      if (lfd) {
        if (row.kind === 'clip' && p.boardField) {
          const before = fieldText(row.task, lfd, true)
          if (before) void p.boardField(row.task, lfd, '').then(err => { if (err) p.onNote(`${row.key}|${col}`, err); else cleared(before) })
        }
        return true
      }
      if ((row.kind === 'clip' || row.kind === 'video') && isCustom(col)) { void cl.custom.clear(row.task, col, row.key, cleared); return true }
      if (row.kind !== 'clip') return false
      p.onDelete(row, anchor); return true
    },
    onPaste: p.onPaste,
    render: (row, col, cellEl) => {
      if (row.kind === 'add') return col === 'title' ? <span className="fx-sheet-plus" data-add-clip-row="">{addClipText}</span> : null
      if (row.kind === 'draft') {
        return col === 'rowNo' ? row.n : col === 'title' ? <span className="fx-sheet-muted">{t('newClip.placeholder')}</span> : null
      }
      if (row.kind === 'group') {
        return col === 'rowNo' ? row.n : <span className="fx-content-pillar" data-group-row={row.label}>{row.label}<span className="fx-sheet-muted"> · {row.count}</span></span>
      }
      // Spec 026: a plain row — its title, date, stage label and own values; Make task in its Task cell.
      if (row.kind === 'line') {
        const r = row.rec
        if (isCustom(col)) return r.values[String(col)] ? <span className="fx-sheet-ellipsis">{r.values[String(col)]}</span> : null
        switch (col) {
          case 'rowNo': return row.n
          case 'title':
            return (
              <span className="fx-sheet-title" data-line={r.id}>
                <span className="fx-sheet-indent" aria-hidden="true" />
                <span className="fx-sheet-ellipsis" title={r.title}>{r.title}</span>
                {rowDel(row)}
              </span>
            )
          case 'date': return r.date ? <span className="fx-sheet-ellipsis">{formatDay(r.date, locale)}</span> : null
          case 'status': return r.values.status && STAGE_META[r.values.status as StageId]
            ? <span className="fx-sheet-ellipsis" data-line-status={r.values.status}>{stageWord(r.values.status as StageId)}</span>
            : <span className="fx-sheet-muted" data-line-status="">{tct('rows.noTask')}</span>
          case 'task': return <span className="fx-sheet-link" data-make-task={r.id}>{tct('rows.makeTask')}</span>
        }
        return null
      }
      const task = row.task
      const isVideo = row.kind === 'video'
      const can = p.canEdit(task)
      const lfr = linkedOf(col)
      if (lfr) {
        if (isVideo) return null
        if (lfr === 'owner') { const m = membersById.get(task.task_owner_id); return m ? <EditorContent member={m} t={t} /> : null }
        const v = fieldText(task, lfr)
        if (!v) return null
        if (lfr === 'priority') return <span className={`fx-vs-prio is-${v.toLowerCase()}`}>{v}</span>
        return <span className="fx-sheet-ellipsis" title={v}>{v}</span>
      }
      if (isCustom(col)) return cl.custom.render(task, col)
      switch (col) {
        case 'rowNo': return row.n
        case 'media': return isVideo ? p.media?.render(task) ?? null : null
        case 'title':
          if (isVideo && row.kind === 'video') return band(row)
          return (
            <span className="fx-sheet-title">
              <span className="fx-sheet-indent" aria-hidden="true" />
              <span className="fx-sheet-ellipsis" title={task.name}>{task.name}</span>
              {row.kind === 'clip' && task.dropped_at && <span className="fx-sheet-sr">, {t('drop.droppedSr')}</span>}
              {row.kind === 'clip' && rowDel(row)}
            </span>
          )
        case 'clipNo': return isVideo || task.clip?.clip_no == null ? '' : String(task.clip.clip_no).padStart(2, '0')
        // QA 26 Nov 2026 (QF-05, QF-06): the type's own colour, icon and (in Arabic) name, as a soft pill.
        case 'type':   return task.content_type_label ? <TypePill label={task.content_type_label} word={typeWord(task.content_type_label)} look={typeLook} /> : null
        case 'reviewer': { const r = isVideo ? undefined : reviewerOf(task); return r ? <EditorContent member={r} t={t} /> : null }
        case 'due':    return isVideo || !task.due_date ? '' : <span className="fx-sheet-ellipsis fx-cs-tnum">{sheetDate(task.due_date, locale)}</span>
        case 'start':  return isVideo || !task.start_date ? '' : <span className="fx-sheet-ellipsis fx-cs-tnum">{sheetDate(task.start_date, locale)}</span>
        // The Content sheet's Date: the publishing date; a published clip says so.
        case 'date':
          if (isVideo) return ''
          if (task.status === 'publish') return <span className="fx-sheet-ellipsis fx-cs-tnum" data-publish-cell={task.publish_date ?? task.stage_date}>{tct('date.published', { date: sheetDate(task.publish_date ?? task.stage_date, locale) })}</span>
          return task.publish_date ? <span className="fx-sheet-ellipsis fx-cs-tnum" data-publish-cell={task.publish_date}>{sheetDate(task.publish_date, locale)}</span> : null
        case 'brand': return isVideo || !task.brand ? null : <span className="fx-sheet-ellipsis" data-brand-cell={task.brand_id ?? ''}>{task.brand.name}</span>
        case 'priority': {
          const pr = isVideo ? null : asPriority(task.priority)
          return pr && pr !== 'None' ? <span className="fx-sheet-ellipsis" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ color: priorityColor(pr) }}>⚑</span>{tPri(pr)}</span> : null
        }
        case 'tags': {
          const tags = isVideo ? [] : (task.tag_ids ?? []).map(id => cardTags?.find(x => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x)
          return tags.length ? <span className="fx-sheet-ellipsis" style={{ display: 'inline-flex', gap: 4 }}>{tags.map(tg => <span key={tg.id} className="fx-content-type is-soft" style={{ ['--type-c' as string]: tg.color ?? 'var(--sh-gray)' }}>{tg.name}</span>)}</span> : null
        }
        case 'inStage': { const s = isVideo ? null : inStage(task); return s ? s.text : <span className="fx-sheet-muted" aria-hidden="true">–</span> }
        case 'status': return <StatusContent task={task} me={p.me} tipId={`fx-tip-${row.key}`} name={stageOf(task)} />
        case 'editor': return <EditorContent member={task.assignee_id ? membersById.get(task.assignee_id) : undefined} t={t} />
        case 'source': return isVideo ? '' : <span className="fx-sheet-ellipsis" translate="no">{task.clip?.source ?? ''}</span>
        case 'fileName': return isVideo ? '' : <span className="fx-sheet-ellipsis" translate="no" title={task.clip?.file_name ?? undefined}>{task.clip?.file_name ?? ''}</span>
        case 'in':     return isVideo ? '' : formatClipTime(task.clip?.in_ms)
        case 'out':    return isVideo ? '' : formatClipTime(task.clip?.out_ms)
        case 'length': return isVideo ? '' : formatClipTime(clipLength(task.clip?.in_ms, task.clip?.out_ms))
        case 'files':
          return <FilesContent attachments={task.attachments} state={p.filesState[task.id]} canEdit={can} t={t}
                               onRetry={() => p.onRetry(task.id)}
                               onLinkInstead={() => { const el = cellEl(); if (el) p.onLinkInstead(task.id, el) }} />
        case 'doc': case 'design': case 'post': case 'published':
          return isVideo ? null : linkCell(task, col, can)
        // Spec 026 (§4), owner 30 Nov 2026: the task's name as a link (Cmd/Ctrl-click opens a new tab; a plain click opens it here).
        case 'task':
          if (isVideo) return null
          return (
            <span className="fx-tasklink fx-sheet-ellipsis" data-task-cell={task.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
              <a className="fx-sheet-link fx-sheet-ellipsis" href={`/board?task=${task.id}`} tabIndex={-1} title={task.name}
                 onPointerDown={e => { if (e.metaKey || e.ctrlKey) e.stopPropagation() }}
                 onClick={e => { if (e.metaKey || e.ctrlKey) e.stopPropagation(); else e.preventDefault() }}>↗ {task.name}</a>
            </span>
          )
        case 'drop':
          return isVideo || !can ? null : <span className="fx-sheet-dropb">{task.dropped_at ? t('drop.restore') : t('drop.drop')}</span>
      }
      return null
    },
  }

  // Today's sheet look (design/linked-sheet-google.html: "Themes and pillars fold with a − / + box in a thin
  // gutter left of the row numbers"; Video gets the same): a video folds from a − / + box beside its row
  // number, with a line along the rows it holds. The number itself is unchanged.
  const inVideo = new Set<string>()
  { let open = false; for (const r of p.rows) { if (r.kind === 'video') { open = !r.collapsed; continue } if (r.kind === 'group') open = false; if (open) inVideo.add(r.key) } }
  const cellRender = model.render
  model.render = (row, col, ...more) => {
    const out = cellRender(row, col, ...more)
    if (col !== 'rowNo') return out
    const gut = row.kind === 'video'
      ? <button type="button" tabIndex={-1} className="fx-gs-fold" data-video-fold={row.task.id}
                aria-label={row.collapsed ? tpc('expand', { name: row.task.name }) : tpc('collapse', { name: row.task.name })}
                onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); p.onToggle(row.task.id) }}>{row.collapsed ? '+' : '−'}</button>
      : inVideo.has(row.key) ? <i className="fx-gs-line" aria-hidden="true" /> : null
    return <><span className="fx-gs-gut">{gut}</span><span className="fx-gs-no">{out}</span></>
  }

  // Spec 021 (US4): a field the task's brand has switched off is a hatched, empty cell.
  const tFeat = useTranslations('spaces.features')
  const featureOff: OffNote<VideoRow> = (row, col) => {
    const task = rowTask(row)
    if (!task || !offFeatureFor(task.brand, linkedOf(col) ?? (isCustom(col) ? '' : col))) return null
    return tFeat('hidden', { brand: task.brand?.name ?? '' })
  }
  gateFeatureCells(model, featureOff)

  // Spec 013: ranges, paste into cells, clear and undo, each cell through its own save.
  // Spec 015: formatting by task and column; undo through the sheet's own stack.
  const leRef = useRef<{ recordFormats(label: string, items: import('@/lib/sheet-format').FormatItem[]): void; record(label: string, changes: import('@/lib/sheet-undo').LinkedChange[]): void; writeCells(w: import('@/components/sheet/GridCore').CellWrite[], why: import('@/components/sheet/GridCore').WriteWhy): Promise<import('@/components/sheet/GridCore').WriteResult> } | null>(null)
  // Stage 3: the sheet's sort and filter (inside each group) and its rules; the grid shows the arranged rows.
  // They read what a cell shows: its text, or a pill's label.
  const shownText = (row: VideoRow, col: GridCol) => {
    if (featureOff(row, col)) return ''
    const task = rowTask(row)
    if (task && !cl.custom.is(col)) {
      switch (col) {
        case 'status': return stageOf(task)
        case 'editor': return task.assignee_id ? membersById.get(task.assignee_id)?.name ?? '' : ''
        case 'media': return row.kind === 'video' ? p.media?.text(task) ?? '' : ''
        case 'type': return task.content_type_label ? typeWord(task.content_type_label) : ''
        case 'doc': case 'design': case 'post': case 'published': return row.kind === 'clip' ? clipLink(task, col) ?? '' : ''
        case 'date': return row.kind === 'clip' ? task.publish_date ?? (task.status === 'publish' ? task.stage_date ?? '' : '') : ''
        case 'due': return row.kind === 'clip' ? task.due_date?.slice(0, 10) ?? '' : ''
        case 'start': return row.kind === 'clip' ? task.start_date ?? '' : ''
        case 'brand': return row.kind === 'clip' ? task.brand?.name ?? '' : ''
        case 'priority': { const pr = row.kind === 'clip' ? asPriority(task.priority) : null; return pr && pr !== 'None' ? tPri(pr) : '' }
        case 'tags': return row.kind === 'clip' ? (task.tag_ids ?? []).map(id => cardTags?.find(x => x.id === id)?.name).filter(Boolean).join(', ') : ''
        case 'length': return formatClipTime(clipLength(task.clip?.in_ms, task.clip?.out_ms))
        case 'reviewer': return row.kind === 'clip' ? reviewerOf(task)?.name ?? '' : ''
        case 'inStage': return row.kind === 'clip' ? inStage(task)?.text ?? '' : ''
      }
    }
    return model.textValue(row, col) || (col === 'rowNo' ? '' : nodeText(model.render(row, col, () => undefined)).trim())
  }
  // Spec 032 (B2): the sheet's own key from the workbook; the Video sheet's outside one.
  const sheetKey = useContext(LinkedFormatsContext)?.sheetKey ?? 'linked_video'
  const lv = useLinkedView<VideoRow>({
    enabled: !!p.linked, sheetKey, rows: p.rows,
    kind: row => (row.kind === 'video' ? 'item' : 'child'),
    taskOf: row => rowTask(row)?.id ?? null, textValue: shownText, say: text => p.linked?.say(text),
  })
  viewRef.current = lv.store.view
  const by = lv.store.view.groupBy?.by ?? 'video'
  useEffect(() => { p.onGroupMode?.(by) }, [by]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Owner, 6 Dec 2026 ("the theme = video"): as the Content sheet, Group by Stage, Assignee or Type, or None,
   *  groups the clips themselves; Video keeps each video's band. */
  const rows = useMemo(() => {
    if (by !== 'stage' && by !== 'assignee' && by !== 'type' && by !== 'none') return lv.rows
    if (by === 'none') return regroupClips(lv.rows, null)
    return regroupClips(lv.rows, task => {
      if (!task) return { key: 'notask', label: tct('rows.noTask'), order: '2' }
      if (by === 'stage') return { key: task.status, label: stageWord(task.status), order: String(STAGE_ORDER.indexOf(task.status)).padStart(3, '0') }
      if (by === 'assignee') { const n = task.assignee_id ? membersById.get(task.assignee_id)?.name ?? '' : ''; return n ? { key: `a${task.assignee_id}`, label: n, order: `0${n.toLowerCase()}` } : { key: 'none', label: tf('bandUnassigned'), order: '1' } }
      const ty = task.content_type_label ?? ''
      return ty ? { key: `t${ty}`, label: typeWord(ty), order: `0${ty.toLowerCase()}` } : { key: 'none', label: tf('bandNoType'), order: '1' }
    })
  }, [lv.rows, by, lv.store.view.words, lv.store.view.show]) // eslint-disable-line react-hooks/exhaustive-deps
  model.rows = rows
  const colName = (col: GridCol) => { const h = model.header(col); return h.label ?? (typeof h.text === 'string' ? h.text : col) }
  const cellName = (row: VideoRow, col: GridCol) => {
    if (col === 'rowNo') return ''
    const h = model.header(col)
    const colName = h.label ?? (typeof h.text === 'string' ? h.text : col)
    const task = rowTask(row)
    return task ? `${task.name} · ${colName}` : row.kind === 'line' ? `${row.rec.title} · ${colName}` : colName
  }
  const lf = useLinkedFormats<VideoRow>({
    enabled: !!p.linked, sheetKey, rows, cols: model.cols, active: p.active,
    store: lv.store, ruleLooks: lv.ruleLooks, colName, shownText, rawRows: p.rows, isItem: row => row.kind === 'video',
    record: (label, changes) => leRef.current?.record(label, changes),
    taskOf: row => rowTask(row)?.id ?? null, cellName, textValue: model.textValue,
    recordFormats: (label, items) => leRef.current?.recordFormats(label, items),
    writeCells: (w, why) => leRef.current?.writeCells(w, why) ?? Promise.resolve(null),
    say: text => p.linked?.say(text),
    select: (taskId, col) => {
      const row = rows.find(r => rowTask(r)?.id === taskId)
      if (row) { p.setActive({ key: row.key, col }); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cell="${row.key}|${col}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })) }
    },
  })
  const le = useLinkedEditing<VideoRow>({
    sheetKey, applyFormats: lf.applyFormats, styleOf: lf.styleOf, taskOf: row => rowTask(row)?.id ?? null,
    applyExtra: ch => (ch.kind === 'rules' ? lv.store.saveRules(ch.after) : lv.store.saveView(ch.after as LinkedView)),
    // Spec 032 (B5): undo and redo of a column move go through the same layout as the move.
    moveCol: (key, before) => cl.move(key, before, { record: false }),
    rows, cols: model.cols, isText, textValue: model.textValue, commit: (row, col, v) => commitWord(row, col, v),
    readOnlyNote: (row, col) => model.readOnlyNote?.(row, col) ?? null,
    isCellRow: row => row.kind === 'clip' || row.kind === 'video' || row.kind === 'line',
    onSkipped: p.onSkipped,
    drop: p.linked?.drop, restore: p.linked?.restore,
  })
  // Spec 032 (B5): a column move is a step of this sheet's undo.
  const recordStep = le.record
  useEffect(() => {
    cl.onMovedTo((key, was, now) => recordStep('moveCol', [{ kind: 'colMove', key, before: was, after: now }]))
    return () => cl.onMovedTo(null)
  })
  const lm = useLinkedMenu<VideoRow>({
    areas: lf.areasNow,
    rows, cols: model.cols, widths: model.widths, columns: cl, removal: 'drop',
    taskOf: rowTask,
    canRemove: row => row.kind === 'clip' && !row.task.dropped_at && p.canEdit(row.task),
    insertRow: (row, where) => p.linked?.insertRow(row, where) ?? false,
    // Spec 029: the right-click menu's task, filter and link lines.
    ...(p.linked?.openTask ? { openTask: (id: string, history?: boolean) => p.linked!.openTask!(id, history) } : {}),
    shownText: (row, col) => shownText(row, col),
    filtered: !!lv.store.view.filterArea,
    // Spec 032 (B1, B4): wrapped and turned cells grow their row (25 px rows in the Google look).
    // A Title's text sits after its indent (14 px + 3 px gap) and before the row's 🗑 (24 px).
    autoHeight: row => lf.autoHeight(row, c => model.widths[c] ?? 120, G_ROW_H, c => (c === 'title' ? 17 + 24 : 0)),
    renameCol: (col, anchor) => cl.openRename(String(col), anchor),
    editField: () => setDrawer(true),
    hideCol: col => { if (col !== 'title') void cl.setShown(String(col), false) },
    isLinkCol: col => (CLIP_LINK_COLS as readonly string[]).includes(String(col)),
    openCell: (row, col, anchor) => p.onOpen(row, col, anchor),
    writeCells: le.writeCells, dropRows: le.dropRows, onSkipped: p.onSkipped,
    say: text => p.linked?.say(text),
    heights: p.linked?.heights, saveHeights: p.linked?.saveHeights,
    ...(p.onRowsDelete ? { canDelete: (row: VideoRow) => !!p.rowDeleteLabel?.(row), deleteRows: (rows: VideoRow[], anchor: HTMLElement) => p.onRowsDelete!(rows, anchor) } : {}),
  })
  leRef.current = le
  // Spec 015 FR-070: number formats show here too, and a copy carries them.
  withNumberFormats(model, lf.styleOf, locale, !!p.linked)
  withCommentPaste(model, { enabled: !!p.linked, sheet: sheetKey, keyOf: (row, col) => { const id = rowTask(row)?.id; return id ? { rowKey: id, colKey: String(col) } : null }, paste: pairs => pasteCommentsTo('linked', pairs) })
  if (p.rowDrag) model.rowDrag = p.rowDrag
  Object.assign(model, {
    cellStyle: lf.cellStyle, cellIcon: lf.cellIcon, onSelect: lf.onSelect, onAreasNotice: lf.onAreasNotice, marked: lf.marked, headerExtra: lf.headerExtra,
    selection: true, onCommit: le.onCommit, writeCells: le.writeCells, onUndo: le.onUndo, onRedo: le.onRedo,
    pasteAsRows: p.pasteAsRows, onSkipped: p.onSkipped,
    ...(p.linked ? { contextMenu: lm.contextMenu, rowHeight: lm.rowHeight, onRowResize: lm.onRowResize } : {}),
  } satisfies Partial<GridModel<VideoRow>>)
  // Spec 020: zoom, the fill handle, Alt+↓ pick list and Ctrl+; on the board's sheets in the workbook.
  const tips = useGridTips(model, { enabled: !!p.linked, writeCells: le.writeCells, onUndo: le.onUndo, onSkipped: p.onSkipped, say: text => p.linked?.say(text) })
  Object.assign(model, tips.model)
  gateFeatureStyle(model, featureOff)
  // The bulk bar (design/video-sheet-bulk-bar.html): which clips the selection covers.
  const selectFmt = model.onSelect
  const lastClips = useRef('')
  model.onSelect = (q, list) => {
    selectFmt?.(q, list)
    if (!p.onSelectClips) return
    const ids: string[] = []
    for (const a of list?.length ? list : [q]) {
      for (let r = Math.max(0, a.r0); r <= a.r1 && r < model.rows.length; r++) {
        const row = model.rows[r]
        if (row.kind === 'clip' && !ids.includes(row.task.id)) ids.push(row.task.id)
      }
    }
    const sig = ids.join(',')
    if (sig !== lastClips.current) { lastClips.current = sig; p.onSelectClips(ids, id => stageWord(id)) }
  }

  // ── spec 019 stage 3: ⚙ Fields, ＋ and Values ──
  const view = lv.store.view
  const saveView = (patch: Partial<LinkedView>) => void lv.store.saveView({ ...view, ...patch })
  const laid = cl.laid
  const colLabel = (key: string) => cl.nameOf(key) || (isCustom(key) ? '' : t(`col.${key as SheetColumn}`))
  const asRow = (c: (typeof laid)[number]): PresetRow => {
    const i = laid.indexOf(c), name = colLabel(c.key) || t('col.drop')
    return {
      key: c.key, name, icon: c.kind ? 'regular' : FIELD_OF[c.key] ?? null, glyph: p.addColumn?.kindOf(c.key) ?? null, shown: c.shown, who: cl.changedBy(c), locked: c.key === 'title',
      // Spec 022 (US4): stage names come from the Space's Stages; the sheet keeps its Type words.
      values: c.key === 'status' && !p.stages ? 'stage' : c.key === 'type' ? 'type' : undefined,
      up: i > 1 && c.key !== 'title', down: c.key !== 'title' && i < laid.length - 1,
      upLabel: tc('moveUp', { name }), downLabel: tc('moveDown', { name }),
    }
  }
  const closeBack = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-video-sheet] .fx-sheet-td.is-active, [data-video-sheet] [data-cell][tabindex="0"]')?.focus())
  // ── design/video-sheet-v5.html: columns that follow a board field ──
  const linkColumn = (key: string, f: ClipField) => {
    void lv.store.saveView({ ...view, colFields: { ...(view.colFields ?? {}), [key]: f } })
      .then(ok => { if (ok) p.linked?.say(tf('linkedTo', { name: cl.nameOf(key) || tf(`names.${f}`), field: tf(`names.${f}`) })) })
  }
  /** Unlink: the column keeps the values it shows, as its own. */
  async function unlinkColumn(key: string) {
    const f = linkedOf(key)
    if (!f) return
    for (const r of p.rows) {
      if (r.kind !== 'clip') continue
      const v = fieldText(r.task, f, true)
      if (v) await cl.custom.set(r.task, key, v, r.key)
    }
    const rest = { ...(view.colFields ?? {}) }
    delete rest[key]
    if (await lv.store.saveView({ ...view, colFields: rest })) p.linked?.say(tf('unlinked', { name: cl.nameOf(key) || '' }))
  }
  async function addLinked(f: ClipField) {
    const r = await cl.addTextColumnKey(tf(`names.${f}`))
    if (r.error || !r.key) { p.linked?.say(r.error ?? tf('notSaved')); return }
    linkColumn(r.key, f)
  }
  if (p.menuRef) {
    p.menuRef.current = (key, anchor) => {
      // Saved in the sheet's view, which the Sheets page provides.
      if (!isCustom(key) || !lv.store.enabled) return []
      return linkedOf(key)
        ? [{ key: 'unlinkField', group: '    ', text: tf('unlinkField'), label: tf('unlinkField'), onSelect: () => void unlinkColumn(key) }]
        : [{ key: 'linkField', group: '    ', text: tf('linkField'), label: <span className="fx-fd-mi"><span className="fx-vs-lk" aria-hidden="true">{LINK_ICON}</span>{tf('linkField')}</span>, onSelect: () => setFieldMenu({ anchor, key }) }]
    }
  }
  const linkedNow = new Set(Object.values(view.colFields ?? {}))
  const fieldItems: MenuItem[] = fieldMenu ? CLIP_FIELDS.map(f => ({
    key: `field-${f}`, text: tf(`names.${f}`), label: tf(`names.${f}`), hint: linkedNow.has(f) ? tf('alreadyLinked') : undefined,
    onSelect: () => { const at = fieldMenu; setFieldMenu(null); if (at.key) linkColumn(at.key, f); else void addLinked(f) },
  })) : []
  const addItems: MenuItem[] = addAt ? [
    ...laid.filter(c => c.builtIn && !c.shown).map(c => ({
      key: c.key, text: colLabel(c.key) || t('col.drop'), group: tf('fieldsTitle'),
      label: <span className="fx-fd-mi">{FIELD_OF[c.key] && <FieldIcon field={FIELD_OF[c.key]} />}{colLabel(c.key) || t('col.drop')}</span>,
      onSelect: () => { setAddAt(null); void cl.setShown(c.key, true) },
    })),
    ...CLIP_FIELDS.filter(f => lv.store.enabled && f !== 'due' && !linkedNow.has(f)).map(f => ({
      key: `board-${f}`, text: tf(`names.${f}`), group: tf('boardFieldsTitle'),
      label: <span className="fx-fd-mi"><span className="fx-vs-lk" aria-hidden="true">{LINK_ICON}</span>{tf(`names.${f}`)}</span>,
      onSelect: () => { setAddAt(null); void addLinked(f) },
    })),
    { key: 'regular', text: tf('spreadsheetCol'), group: tf('regularTitle'), label: <span className="fx-fd-mi"><FieldIcon field="regular" />{tf('spreadsheetCol')}</span>,
      onSelect: () => { const a = addAt; setAddAt(null); cl.openAdd(a) } },
  ] : []

  return (
    <>
    <GridCore
      model={model}
      active={p.active}
      setActive={p.setActive}
      editDraft={p.editDraft ? `d:${p.editDraft}` : null}
      notes={p.notes}
      onNote={p.onNote}
      selectAreas={tips.grid.selectAreas}
      optionsAt={tips.grid.optionsAt}
    />
    {lm.node}
    {lf.node}
    {tips.node}
    {p.addColumn?.node}
    {addAt && <SheetMenu anchor={addAt} label={tf('addTitle')} items={addItems} onClose={() => setAddAt(null)} />}
    {fieldMenu && <SheetMenu anchor={fieldMenu.anchor} label={tf('linkField')} items={fieldItems} onClose={() => setFieldMenu(null)} />}
    {drawer && (
      <PresetFieldsDrawer
        rowsName={tf('rowsVideo')} rowsHelp={tf('rowsVideoHelp', { set: p.setName ?? '' })}
        groups={[
          { value: 'video', label: tf('groupVideo') }, { value: 'stage', label: tf('names.stage') },
          { value: 'assignee', label: tf('names.assignee') }, { value: 'type', label: tf('names.type') }, { value: 'none', label: tf('groupNone') },
        ]}
        group={by === 'stage' || by === 'assignee' || by === 'type' || by === 'none' ? by : 'video'}
        onGroup={v => saveView({ groupBy: v === 'video' ? null : { by: v as 'stage' | 'assignee' | 'type' | 'none' } })}
        fields={laid.filter(c => !c.kind && (!p.addColumn || (!p.addColumn.offHere(c.key) && p.addColumn.classFor(c.key) === 'standard'))).map(asRow)}
        custom={p.addColumn ? laid.filter(c => !c.kind && !p.addColumn!.offHere(c.key) && p.addColumn!.classFor(c.key) === 'custom').map(asRow) : undefined}
        view={p.addColumn?.view}
        regular={laid.filter(c => c.kind).map(asRow)}
        onToggle={(key, on) => void cl.setShown(key, on)}
        onMove={(key, dir) => { const i = laid.findIndex(c => c.key === key); void cl.move(key, dir < 0 ? laid[i - 1]?.key ?? null : laid[i + 2]?.key ?? null) }}
        onValues={f => setValuesFor(f)}
        onAddRegular={a => (p.addColumn ? p.addColumn.open(a) : cl.openAdd(a))}
        onRename={(key, a) => cl.openRename(key, a)} renameLabel={name => tc('renameNamed', { name })}
        onClose={() => { setDrawer(false); closeBack() }} />
    )}
    {valuesFor && (
      <ValuesDialog field={valuesFor} map={{ words: view.words, show: view.show }} types={(p.contentTypes ?? []).map(x => x.label)}
                    defaults={valuesFor === 'stage' ? Object.fromEntries(STAGE_ORDER.map(id => [id, stageNames.video(id as StageId)])) : undefined}
                    onSave={(words, show) => {
                      const all = { ...(view.words ?? {}), [valuesFor]: words }
                      if (!Object.keys(words).length) delete all[valuesFor]
                      saveView({ words: all, show })
                      setValuesFor(null); closeBack()
                    }}
                    onClose={() => { setValuesFor(null); closeBack() }} />
    )}
    </>
  )
}
