'use client'

/**
 * The Content sheet's grid (spec 009): the content model over the shared
 * GridCore. Theme and pillar rows span the columns and read simply, "Strategy
 * · 5". Pieces carry title, a coloured type, status in content words,
 * assignee, the team sheet's link columns (Working Doc, Design Link, Task
 * Link, LinkedIn Link, Published Link), pillar, date and archive; an expanded
 * video piece shows its clips. There is no Owner column: a theme's owner
 * (Samaa for the content plan) owns its pieces, and the sheet works by
 * assignee.
 */
import { useCardFields } from '@/components/fields/CardFields'
import { TypePill, useTypeLook } from '@/components/types/TypePill'
import { useAddLabel } from '@/components/spaces/addLabel'
import { withCommentPaste, withNumberFormats } from '@/components/sheet/linkedNumbers'
import { pasteComments as pasteCommentsTo } from '@/components/sheets/format/bus'
import { useLocale, useTranslations } from 'next-intl'
import type { SpaceStagesApi } from '@/components/spaces/useSpaceStages'
import type { ContentTheme, Member, Task, TaskAttachment, TaskField, WordField } from '@/types/index'
import { GridCore, G_ROW_H, type ActiveCell, type GridCol, type GridModel } from '@/components/sheet/GridCore'
import { StatusContent, useStageNames } from '@/components/sheet/StatusCell'
import type { StageId } from '@/types/index'
import { EditorContent } from '@/components/sheet/EditorCell'
import { siteName } from '@/lib/content-plan'
import { isPseudoTheme, projectOfReadOnly, regroupContent, renumberContent, type ContentRow } from './rows'
import { useThemeEdit } from './ThemeEditProvider'
import { STAGE_META } from '@/lib/stage-meta'
import { matchStage, normTitle, shownWord, wordValue } from '@/lib/sheet-links'
import { FieldIcon } from '@/components/sheets/links/FieldCells'
import { ADD_COLUMN_OPEN, FIELDS_OPEN, PresetFieldsDrawer, ValuesDialog, type PresetRow } from '@/components/sheets/links/FieldsPanel'
import { SheetMenu, type MenuItem } from '@/components/sheet/SheetMenu'
import { cadence } from './summary'
import { contentTypeColor } from '@/lib/tokens'
import { intlLocale } from '@/lib/sheet-format'
import type { SheetColumnsHook } from '@/components/sheet/useSheetColumns'
import { useLinkedEditing } from '@/components/sheet/useLinkedEditing'
import { nodeText, useLinkedView, type LinkedView } from '@/components/sheet/useLinkedView'
import { SheetSaveBar } from '@/components/views/SaveViewButton'
import { SheetSortButton } from '@/components/sheet/SheetSortButton'
import { useSheetBar } from '@/components/views/view-chrome'
import { createPortal } from 'react-dom'
import { useGridTips } from '@/components/sheet/useGridTips'
import { formatDay, sheetDate } from '@/lib/due-dates'
import { asPriority, priorityColor } from '@/lib/priorities'
import { FieldGlyph } from '@/components/sheet/AddColumnPanel'
import { gateFeatureCells, gateFeatureStyle, type OffNote } from '@/components/sheet/featureCells'
import { offFeatureFor } from '@/lib/brand-features'
import { useLinkedFormats } from '@/components/sheet/useLinkedFormats'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { LinkedFormatsContext } from '@/components/sheets/format/context'
import { useLinkedMenu } from '@/components/sheet/useLinkedMenu'
import { dtf } from '@/lib/intl-cache'

export const CONTENT_COLS = ['title', 'type', 'status', 'media', 'assignee', 'doc', 'design', 'task', 'post', 'published', 'pillar', 'date', 'archive'] as const
export type ContentCol = typeof CONTENT_COLS[number]
const WIDTHS: Record<string, number> = {
  title: 300, type: 130, status: 156, assignee: 130,
  doc: 124, design: 116, task: 104, post: 120, published: 128, pillar: 120, date: 104, archive: 80,
}
export const LINK_COLS = ['doc', 'design', 'post', 'published'] as const
/** Spec 019 stage 2: each built-in column as a task field (its icon and, for Stage and Type, its words). */
const FIELD_OF: Record<string, TaskField> = {
  type: 'type', status: 'stage', assignee: 'assignee', doc: 'link:doc', design: 'link:design', task: 'task',
  post: 'link:post', published: 'link:published', pillar: 'pillar', date: 'due',
}
const STAGE_ORDER = Object.keys(STAGE_META)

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

/** A piece's link for a column, from its attachments (working doc, design) or its own fields. */
export function pieceLink(task: Task, col: typeof LINK_COLS[number]): string | null {
  if (col === 'post') return task.post_url ?? null
  if (col === 'published') return task.published_url ?? null
  const role = col === 'doc' ? 'working_doc' : 'design'
  const a = (task.attachments ?? []).filter((x: TaskAttachment) => x.link_role === role)
  return a.length ? a[a.length - 1].url ?? null : null
}

/**
 * "3 Nov", "3 نوفمبر": the month in the reader's language, the day in Western
 * digits in every language (spec 009: counts and dates stay in Western digits).
 */
export function shortDate(ymd: string | null | undefined, lang = 'en'): string {
  if (!ymd) return ''
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? '' : dtf(intlLocale(lang), { day: 'numeric', month: 'short' }).format(d)
}

export interface ContentGridProps {
  /** The Sort button's place when the sheet has no workbook toolbar (ContentSheet's own bar). */
  sortSlot?: HTMLElement | null
  /** Fields (25 Nov 2026): the ＋ panel, and columns the Space has turned off (not on this sheet). */
  addColumn?: {
    open(anchor: HTMLElement): void; node: React.ReactNode; offHere(key: string): boolean
    kindOf(key: string): import('@/lib/field-catalog').CatalogKind | null; classFor(key: string): 'standard' | 'custom' | 'regular'
    view?: { mode: 'me' | 'default'; canDefault: boolean; hasOwn: boolean; onMode(mode: 'me' | 'default'): void; onReset(): void }
  }
  /** Spec 022 (R19): the Link task cell (chips, the list, Undo), from the sheet. */
  media?: { render(task: Task): React.ReactNode; open(task: Task, anchor: HTMLElement, typed?: string): void; text(task: Task): string }
  /** Spec 022 (US4): the linked Space's stages — names shown and typed here. */
  stages?: SpaceStagesApi | null
  rows: ContentRow[]
  me: Member
  members: Member[]
  now: Date
  active: ActiveCell | null
  setActive(a: ActiveCell): void
  canEdit(task: Task): boolean
  editDraft: string | null
  notes: Record<string, string | undefined>
  onNote(cellKey: string, note: string | null): void
  onCommit(row: ContentRow, col: GridCol, value: string): Promise<string | null>
  onCancelDraft(key: string): void
  onOpen(row: ContentRow, col: GridCol, anchor: HTMLElement): void
  onToggleTheme(themeId: string): void
  onToggleVideo(taskId: string): void
  onAddPiece(theme: ContentTheme, pillarId: string | null): void
  /** Sheet 2b: "+ Row" or "+ Child row" was clicked. */
  onAddRow?(row: Extract<ContentRow, { kind: 'add' }>): void
  /** Spec 026: every row of the sheet (a child row's Task cell reads its parent), and a task's Space name. */
  rowRecs?: import('@/lib/content-rows').ContentRowRec[]
  /**
   * Owner, 30 Nov 2026: a linked row's Task cell offers ⇄ (link it to another task) and × (unlink: the row
   * keeps its last values). Given only where the row menu offers Unlink; null for a row that can't.
   */
  taskLinkActions?(row: ContentRow): { change(anchor: HTMLElement): void; unlink(): void } | null
  /** Sheet 2b: whether the member may edit a plain row (its title, date and values). */
  canEditLine?(rec: import('@/lib/content-rows').ContentRowRec): boolean
  /** Sheet 2b: Tab / Shift+Tab and other row keys. */
  onRowKey?(row: ContentRow, col: GridCol, e: React.KeyboardEvent): boolean
  /** Sheet 2b: drag rows, themes and pillars by their number. */
  rowDrag?: GridModel<ContentRow>['rowDrag']
  onDelete(row: ContentRow, anchor: HTMLElement): void
  /** Owner, 30 Nov 2026: the hover 🗑 beside a row's number; null where the row can't be deleted. */
  rowDeleteLabel?(row: ContentRow): string | null
  onRowDelete?(row: ContentRow, anchor: HTMLElement): void
  /** Owner, 30 Nov 2026: right-click › Delete N rows. */
  onRowsDelete?(rows: ContentRow[], anchor: HTMLElement): void
  onPaste(e: React.ClipboardEvent, row: ContentRow | null, col: GridCol | null): void
  /** The shaped layout (spec 010). */
  columns: SheetColumnsHook
  /** A letter typed on the Type cell: its type-ahead (spec 010). */
  onTypeAhead(row: ContentRow, ch: string, anchor: HTMLElement): boolean
  /** Spec 019 stage 2: the workspace's content types (the Values table for Type). */
  contentTypes?: { label: string }[]
  /** Spec 019 stage 2: how rows are grouped now ('theme' is the sheet's own order). */
  onGroupMode?(by: string): void
  /** Spec 013: whether a paste is a content plan (Paste plan) rather than cells to fill. */
  pasteAsRows?(grid: string[][], row: ContentRow | null, col: GridCol | null): boolean
  /** Spec 013: what a paste, clear or undo didn't change, by reason. */
  onSkipped?(skipped: Partial<Record<string, number>>): void
  /** The bulk bar (design/content-sheet-bulk-bar.html): the piece rows in the selection, and what this sheet calls each stage. */
  onSelectPieces?(taskIds: string[], stageWord: (id: StageId) => string): void
  /** Spec 013 (T042): the row menu's Insert and Delete, row heights, and messages. */
  linked?: {
    drop(taskId: string): Promise<boolean>
    restore(taskId: string): Promise<boolean>
    insertRow(row: ContentRow, where?: 'above' | 'below'): boolean
    /** Spec 029: Open task and Show edit history in the right-click menu. */
    openTask?(taskId: string, history?: boolean): void
    heights?: Record<string, number>
    saveHeights?(entries: { taskId: string; height: number | null }[]): Promise<{ success: boolean }>
    say(text: string): void
  }
}

export function ContentGrid(p: ContentGridProps) {
  const t = useTranslations('content')
  const sheetBar = useSheetBar()
  // Spec 035: the campaign colour of a theme shown read only here (placed on another Space's sheet).
  const themeEdit = useThemeEdit()
  const campOf = (id: string) => { const th = themeEdit?.theme(projectOfReadOnly(id)); return th?.campaign ? th.campaign_color ?? 'campaign-1' : null }
  const tPri = (k: string) => tPriority(k as 'Normal')
  const tPriority = useTranslations('priority')
  const addRowText = useAddLabel(t('rows.add'))
  const ts = useTranslations('sheet')
  const stageNames = useStageNames('content')
  const tf = useTranslations('sheets.fields')
  const locale = useLocale()
  /** Spec 019 stage 2: the sheet's view (group by, words); read through a ref, since the view loads after the model is built. */
  const viewRef = useRef<LinkedView>({})
  const boardName = (id: string) => { const m = STAGE_META[id as StageId]; return m ? (locale.startsWith('ar') ? m.label_ar : m.label_en) : id }
  /** A piece's stage as this sheet calls it: its own word, the Content sheet's word, or the board's name. */
  const stageWord = (id: string) => {
    if (p.stages) return p.stages.stageName(id)
    const v = viewRef.current
    if (v.show === 'board') return boardName(id)
    return v.words?.stage?.[id]?.[0] ?? stageNames.video(id as StageId)
  }
  /** Spec 021 ("a word that matches nothing is refused with a message listing the valid words"); owner, 6 Dec 2026; design/stage-note-list.html. */
  const notAStage = (text: string) => {
    const words = p.stages?.entries.length ? p.stages.entries.map(e => e.name) : STAGE_ORDER.map(id => stageWord(id))
    const list = new Intl.ListFormat(intlLocale(locale), { type: 'disjunction' }).format([...new Set(words)])
    return tf('notAStageList', { text: text.trim(), list })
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
  const typeLook = useTypeLook()
  const cardTypes = useCardFields()?.types
  const cardTags = useCardFields()?.tags
  const typeWord = (label: string) => shownWord(label, viewRef.current.words?.type, viewRef.current.show, label)
  /** Typed or pasted text in Status or Type, as the value it stands for (null: not one). */
  function readWord(col: 'status' | 'type', text: string): string | null {
    const v = viewRef.current
    if (!text.trim()) return col === 'type' ? '' : null
    if (col === 'status') {
      const own = wordValue(text, v.words?.stage)
      if (own) return own
      const k = normTitle(text)
      const content = STAGE_ORDER.find(id => normTitle(stageNames.video(id as StageId)) === k)
      return content ?? matchStage(text, STAGE_ORDER.map(id => ({ id, names: [STAGE_META[id as StageId].label_en, STAGE_META[id as StageId].label_ar] })))
    }
    const own = wordValue(text, v.words?.type)
    if (own) return own
    // QA 26 Nov 2026 (QF-06): a type's Arabic name reads as the type too.
    const byAr = (cardTypes ?? []).find(x => !!x.name_ar && normTitle(x.name_ar) === normTitle(text))?.label
    return (p.contentTypes ?? []).find(x => normTitle(x.label) === normTitle(text))?.label ?? byAr ?? null
  }
  const byId = new Map(p.members.map(m => [m.id, m]))
  const taskOf = (row: ContentRow): Task | null => (row.kind === 'piece' || row.kind === 'clip' ? row.task : null)

  const cl = p.columns
  /** How many indents a row's Title has (a line, a piece or a clip under its theme and pillar). */
  const titleDepth = (row: ContentRow): number => {
    if (row.kind === 'line') return (row.rec.pillar_id ? 2 : 1) + row.depth
    if (row.kind === 'clip') return 3
    if (row.kind === 'piece') return (row.task.pillar_id ? 2 : 1) + row.depth
    return 0
  }
  const isCustom = (col: GridCol) => cl.custom.is(col)
  /** Owner, 30 Nov 2026: 🗑 at the end of the row's Title, shown when the row is hovered (not by the number, whose click opens the row's menu). */
  const rowDel = (row: ContentRow) => {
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
  const lineEdit = (row: ContentRow) => row.kind === 'line' && (p.canEditLine?.(row.rec) ?? true)
  const isText = (row: ContentRow, col: GridCol) => {
    if (row.kind === 'draft') return col === 'title'
    // Sheet 2b: a plain row's title, date and custom columns are typed.
    if (row.kind === 'line') return lineEdit(row) && (col === 'title' || col === 'date' || col === 'status' || isCustom(col))
    if (isCustom(col)) return (row.kind === 'piece' || row.kind === 'clip') && cl.custom.isText(row.task, col)
    // Spec 019 stage 2: Status and Type take typed and pasted words too (the menus stay on click and Enter).
    if (col === 'status' && (row.kind === 'piece' || row.kind === 'clip')) return !row.task.dropped_at
    if (row.kind !== 'piece' || row.task.dropped_at || !p.canEdit(row.task)) return false
    // Owner, 26 Nov 2026: every field is editable here — dates are typed.
    return col === 'title' || col === 'date' || col === 'type' || col === 'due' || col === 'start'
  }
  const isMenu = (row: ContentRow, col: GridCol) => {
    if (row.kind === 'add' || row.kind === 'draft' || row.kind === 'group') return false
    if (row.kind === 'theme' || row.kind === 'pillar') return col === 'title' || col === 'rowNo'
    if (row.kind === 'line') return col === 'rowNo' || col === 'pillar' || col === 'task'
    if (isCustom(col)) return cl.custom.isMenu(col)
    if (row.kind === 'clip') return ['rowNo', 'status', 'assignee'].includes(col)
    return ['rowNo', 'type', 'status', 'media', 'assignee', 'brand', 'owner', 'priority', 'tags', 'pillar', 'doc', 'design', 'task', 'post', 'published', 'archive'].includes(col)
  }

  /**
   * A theme reads like a pillar, "Strategy · 5": its name and its live pieces.
   * Owner, frequency, cadence and audience stay in the theme editor and in the
   * name's tooltip.
   */
  function themeLine(row: Extract<ContentRow, { kind: 'theme' }>) {
    const th = row.theme
    // Spec 035: a borrowed theme (from another Space's sheet) shows its details too; its cadence counts the
    // theme's work on the sheet that holds it, not this Space's share, so it isn't shown here.
    const borrowed = isPseudoTheme(th.id) && !!themeEdit?.has(projectOfReadOnly(th.id))
    const c = isPseudoTheme(th.id) ? null : cadence(th, row.pieces, p.now)
    const owner = th.owner_id ? byId.get(th.owner_id)?.name : null
    const tip = [
      owner ?? t('theme.noOwner'),
      th.frequency_count ? t(th.frequency_period === 'month' ? 'theme.perMonth' : 'theme.perWeek', { n: th.frequency_count }) : null,
      c ? t(c.period === 'month' ? 'theme.cadenceMonth' : 'theme.cadenceWeek', { done: c.done, target: c.target }) : null,
      th.audience.length ? th.audience.map(a => t(`audience.${a}`)).join(', ') : null,
    ].filter(Boolean).join(' · ')
    return (
      <span className="fx-content-theme" title={isPseudoTheme(th.id) && !borrowed ? undefined : tip} data-cadence={c ? `${c.done}/${c.target}` : undefined}>
        <span className="fx-content-theme-name">{th.name}</span>
        <span className="fx-sheet-muted"> · {row.pieces.filter(x => !x.dropped_at).length + row.lines}</span>
      </span>
    )
  }

  /** The type as a filled pill, one colour per content type. */
  function typePill(label: string | null | undefined) {
    if (!label) return null
    // Sheet look (25 Nov 2026): a soft pill like Status — the type's colour as a tint, a dot and darker text.
    // QA 26 Nov 2026 (QF-05, QF-06): the type's own colour, icon and (in Arabic) name from Settings.
    return <TypePill label={label} word={typeWord(label)} look={typeLook} />
  }

  function linkCell(task: Task, col: typeof LINK_COLS[number], can: boolean) {
    const url = pieceLink(task, col)
    if (url) {
      // Google look: a link chip — the site's mark and name.
      const site = siteName(url) || url
      return <a className="fx-gs-chip fx-gs-link" href={url} target="_blank" rel="noopener noreferrer" tabIndex={-1} title={url}
                onClick={e => e.stopPropagation()}><i className="fx-gs-site" data-site={siteKey(url)} aria-hidden="true" /><span className="fx-sheet-ellipsis">{site}</span></a>
    }
    if (col === 'published' && task.status === 'publish') return <span className="fx-sheet-missing">{t('links.missing')}</span>
    // Google look: an empty link cell is empty; "+ link" shows on the selected cell only.
    return can && !task.dropped_at ? <span className="fx-sheet-muted fx-gs-hint">{t('links.add')}</span> : null
  }

  /** Status and Type read typed and pasted words as the value they stand for; the rest goes to the sheet as before. */
  function commitWord(row: ContentRow, col: GridCol, value: string): Promise<string | null> {
    if (col === 'status' && row.kind === 'piece') { const done = commitSpaceStage(row, col, value); if (done) return done }
    if ((col === 'status' || col === 'type') && (row.kind === 'piece' || row.kind === 'clip')) {
      const v = readWord(col, value)
      if (v === null) return Promise.resolve(col === 'status' ? notAStage(value) : tf('notAType', { text: value.trim() }))
      if (col === 'status' && v === row.task.status) return Promise.resolve(null)
      if (col === 'type' && v === (row.task.content_type_label ?? '')) return Promise.resolve(null)
      return p.onCommit(row, col, v)
    }
    // Spec 026 (§3): a plain row's stage is a label — one of the Space's stage names, with no stage rules.
    if (col === 'status' && row.kind === 'line') {
      if (!value.trim()) return p.onCommit(row, col, '')
      const v = p.stages?.match(value)?.stage_id ?? readWord('status', value)
      if (v === null) return Promise.resolve(notAStage(value))
      return p.onCommit(row, col, v)
    }
    return p.onCommit(row, col, value)
  }

  // ── spec 019 stage 2: ⚙ Fields, ＋ and Values ──
  const tc = useTranslations('sheet.columns')
  const [drawer, setDrawer] = useState(false)
  const [valuesFor, setValuesFor] = useState<WordField | null>(null)
  const [addAt, setAddAt] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const on = () => setDrawer(true)
    // The toolbar's "+ Column" opens the same menu as the ＋ after the last heading.
    const add = (e: Event) => { const a = (e as CustomEvent<HTMLElement | null>).detail; if (a) { if (p.addColumn) p.addColumn.open(a); else setAddAt(a) } }
    document.addEventListener(FIELDS_OPEN, on)
    document.addEventListener(ADD_COLUMN_OPEN, add)
    return () => { document.removeEventListener(FIELDS_OPEN, on); document.removeEventListener(ADD_COLUMN_OPEN, add) }
  }, [])
  const colLabel = (key: string) => cl.nameOf(key) || (isCustom(key) || key.startsWith('c:') || key.startsWith('f:') ? '' : t(`col.${key as ContentCol}`))

  const model: GridModel<ContentRow> = {
    rows: p.rows,
    cols: p.addColumn ? cl.cols.filter(k => !p.addColumn!.offHere(String(k))) : cl.cols,
    widths: { ...WIDTHS, ...cl.widths },
    // The Google Sheets look (design/linked-sheet-google.html): column letters, 25 px rows, and a
    // thin gutter for the theme groups' − / + before the row numbers.
    rowNoWidth: 62,
    letters: true,
    look: 'google',
    label: t('gridLabel'),
    header: col => {
      const named = cl.laid.find(c => c.key === col)?.name
      // Spec 023: a task field column (f:<id>) is named by the field.
      const text = col === 'archive' && !named ? '' : (named ?? (isCustom(col) || String(col).startsWith('c:') || String(col).startsWith('f:') ? (String(col).startsWith('c:') ? '' : cl.nameOf(col)) : t(`col.${col as ContentCol}`)))
      // Fields (25 Nov 2026): a field's heading has its kind's icon before the name, the same everywhere.
      const kind = p.addColumn?.kindOf(String(col)) ?? null
      const f = FIELD_OF[col]
      // Google look: the heading is the column's name only, as in Google Sheets (the kind icons stay in
      // the Fields drawer and the + Column menu).
      return {
        text,
        label: col === 'archive' && !named ? t('col.archive') : (kind || f) && text ? text : undefined,
      }
    },
    ...cl.grid,
    tailHeader: <button type="button" className="fx-fd-plus" data-add-field="" aria-haspopup="menu" aria-label={tf('addTitle')} title={tf('addTitle')}
                        onPointerDown={e => e.stopPropagation()} onClick={e => (p.addColumn ? p.addColumn.open(e.currentTarget) : setAddAt(e.currentTarget))}>＋</button>,
    onTypeAhead: (row, col, ch, anchor) => {
      if (row.kind !== 'piece' && row.kind !== 'clip') return false
      if (col === 'type') return p.onTypeAhead(row, ch, anchor)
      // Spec 022: typing in a piece's Link task cell opens the list, already searching.
      if (col === 'media') { if (row.kind === 'piece') p.media?.open(row.task, anchor, ch); return true }
      return isCustom(col) ? cl.custom.typeAhead(row.task, col, ch, anchor, row.key) : false
    },
    colsOf: row => (row.kind === 'theme' || row.kind === 'pillar' || row.kind === 'group' ? ['rowNo', 'title'] : null),
    rowProps: row => ({
      className: [
        row.kind === 'theme' ? 'is-video fx-content-theme-row' : '',
        // Spec 033: a special campaign's band takes its colour.
        row.kind === 'theme' && row.theme.campaign ? `fx-campaign-cell fx-camp-${row.theme.campaign_color ?? 'campaign-1'}` : '',
        // Spec 035: a theme of another Space's sheet takes its campaign colour here too.
        row.kind === 'theme' && !row.theme.campaign && campOf(row.theme.id) ? `fx-campaign-cell fx-camp-${campOf(row.theme.id)}` : '',
        row.kind === 'pillar' || row.kind === 'group' ? 'fx-content-pillar-row' : '',
        row.kind === 'add' ? 'is-add' : '',
        row.kind === 'line' ? 'fx-content-plain' : '',
        row.kind === 'draft' ? 'is-draft' : '',
        (row.kind === 'piece' || row.kind === 'clip') && row.task.dropped_at ? 'is-dropped' : '',
        row.kind === 'clip' ? 'fx-content-clip-row' : '',
      ].filter(Boolean).join(' '),
      level: row.kind === 'theme' ? 1 : row.kind === 'pillar' ? 2 : row.kind === 'clip' ? 4
        : row.kind === 'piece' ? (row.task.pillar_id ? 3 : 2) + row.depth
        : row.kind === 'line' ? (row.rec.pillar_id ? 3 : 2) + row.depth
        : row.kind === 'draft' ? (row.pillarId ? 3 : 2) + (row.parentId ? 1 : 0) : 2,
      expanded: row.kind === 'theme' ? !row.collapsed : row.kind === 'piece' && row.clips.length ? row.expanded : undefined,
      taskId: taskOf(row)?.id,
    }),
    cellRole: (row, col) => (col === 'title' && row.kind !== 'add' ? 'rowheader' : 'gridcell'),
    cellClass: (row, col) => {
      const c = ['fx-sheet-td', `is-${col}`]
      if (col === 'rowNo') c.push('is-frozen-no')
      if (col === 'title') c.push('is-frozen-title')
      if (isMenu(row, col) || row.kind === 'add') c.push('is-action')
      if (isCustom(col)) c.push('is-custom', cl.custom.cellClass(col))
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
      const task = taskOf(row)
      if (!task) return ''
      if (isCustom(col)) return cl.custom.textValue(task, col)
      if (col === 'title') return task.name
      if (col === 'date') return task.publish_date ?? ''
      if (col === 'task') return `${typeof window !== 'undefined' ? window.location.origin : ''}/board?task=${task.id}`
      if (col === 'status') return row.kind === 'clip' ? stageNames.video(task.status as StageId) : stageWord(task.status)
      if (col === 'type') return task.content_type_label ? typeWord(task.content_type_label) : ''
      return ''
    },
    describedBy: (row, col) => (col === 'status' && (row.kind === 'piece' || row.kind === 'clip') ? `fx-tip-${row.key}` : undefined),
    isDraft: row => row.kind === 'draft',
    inputLabel: (row, col) => (row.kind === 'draft' ? t('rows.newLabel') : isCustom(col) || String(col).startsWith('c:') || String(col).startsWith('f:') ? cl.nameOf(col) : t(`col.${col as 'title'}`)),
    inputPlaceholder: (row, col) => (row.kind === 'draft' ? t('rows.placeholder') : col === 'date' ? '2026-11-20…' : undefined),
    inputDir: col => (col === 'date' ? 'ltr' : undefined),
    readOnlyNote: (row, col) => {
      const task = taskOf(row)
      if (task && isCustom(col)) return cl.custom.readOnlyNote(task, col)
      // Sheet 2b: a plain row has no task yet: its task's cells wait for one.
      if (row.kind === 'line') return col === 'title' || col === 'date' || col === 'status' || isCustom(col) ? (lineEdit(row) ? null : t('readOnly')) : col === 'task' ? null : t('rows.needsTask')
      return row.kind === 'piece' && task && !task.dropped_at && (col === 'title' || col === 'date') && !p.canEdit(task) ? t('readOnly') : null
    },
    onCommit: (row, col, v) => commitWord(row, col, v),
    onCancelDraft: row => p.onCancelDraft(row.key.slice(2)),
    onOpen: p.onOpen,
    onActivate: (row, col) => {
      if ((row.kind === 'piece' || row.kind === 'clip') && isCustom(col)) return cl.custom.activate(row.task, col, row.key)
      if (row.kind === 'add') { if (col === 'title') { if (p.onAddRow) p.onAddRow(row); else p.onAddPiece(row.theme, row.pillarId) } return true }
      return false
    },
    onToggle: row => {
      if (row.kind === 'theme') { p.onToggleTheme(row.theme.id); return true }
      if (row.kind === 'piece' && row.clips.length) { p.onToggleVideo(row.task.id); return true }
      return false
    },
    onDelete: (row, col, anchor) => {
      if ((row.kind === 'piece' || row.kind === 'clip') && isCustom(col)) { cl.custom.clear(row.task, col, row.key); return true }
      if (row.kind === 'line') {
        if ((isCustom(col) || col === 'date') && lineEdit(row)) { void p.onCommit(row, col, ''); return true }
        if (col === 'rowNo') { p.onDelete(row, anchor); return true }
        return false
      }
      if (row.kind !== 'piece') return false
      p.onDelete(row, anchor); return true
    },
    onPaste: p.onPaste,
    render: (row, col) => {
      if (row.kind === 'add') {
        if (col !== 'title') return null
        return (
          <span className="fx-sheet-plus" data-add-row={row.parentId ? `child:${row.parentId}` : row.pillarId ?? 'theme'}>
            {row.parentId && <span className="fx-content-child-indent" aria-hidden="true" />}
            {row.parentId ? t('rows.addChild') : addRowText}
          </span>
        )
      }
      if (row.kind === 'draft') {
        return col === 'rowNo' ? row.n : col === 'title' ? <span className="fx-sheet-muted">{t('rows.placeholder')}</span> : null
      }
      if (row.kind === 'line') {
        const r = row.rec
        if (isCustom(col)) return r.values[String(col)] ? <span className="fx-sheet-ellipsis">{r.values[String(col)]}</span> : null
        switch (col) {
          case 'rowNo': return row.n
          case 'title': {
            const deep = titleDepth(row)
            return (
              <span className="fx-sheet-title" data-line={r.id}>
                {Array.from({ length: deep }, (_, i) => <span key={i} className="fx-sheet-indent" aria-hidden="true" />)}
                <span className="fx-sheet-ellipsis" title={r.title}>{r.title}</span>
                {rowDel(row)}
              </span>
            )
          }
          case 'date': return r.date ? <span className="fx-sheet-ellipsis">{formatDay(r.date, locale)}</span> : null
          case 'pillar': {
            const pl = row.theme.pillars.find(x => x.id === r.pillar_id)
            return pl ? <span className="fx-sheet-ellipsis">{pl.name}</span> : <span className="fx-sheet-muted">{t('pillar.none')}</span>
          }
          // Spec 026 (§3): a plain row's stage is a label only — it triggers no stage rules.
          case 'status': return r.values.status && STAGE_META[r.values.status as StageId]
            ? <span className="fx-sheet-ellipsis" data-line-status={r.values.status}>{stageWord(r.values.status as StageId)}</span>
            : <span className="fx-sheet-muted" data-line-status="">{t('rows.noTask')}</span>
          case 'type': return r.values.type ? <span className="fx-sheet-ellipsis">{r.values.type}</span> : null
          // Spec 026 (§4): the Task cell of a plain row makes it a task.
          // Owner, 25 Nov 2026: no subtasks, so a child row makes a task whether or not its parent has one.
          case 'task':
            return <span className="fx-sheet-link" data-make-task={r.id}>{t('rows.makeTask')}</span>
        }
        return null
      }
      if (row.kind === 'theme') return col === 'rowNo' ? row.n : themeLine(row)
      if (row.kind === 'group') {
        return col === 'rowNo' ? row.n : (
          <span className="fx-content-pillar" data-group-row={row.label}>{row.label}<span className="fx-sheet-muted"> · {row.count}</span></span>
        )
      }
      if (row.kind === 'pillar') {
        return col === 'rowNo' ? row.n : (
          <span className="fx-content-pillar"><span className="fx-sheet-indent" aria-hidden="true" />{row.pillar.name}
            <span className="fx-sheet-muted"> · {row.count}</span></span>
        )
      }
      const task = row.task
      const can = p.canEdit(task)
      const isClip = row.kind === 'clip'
      if (isCustom(col)) return cl.custom.render(task, col)
      switch (col) {
        case 'rowNo': return row.n
        case 'media': return isClip ? null : p.media?.render(task) ?? null
        case 'title': {
          const deep = titleDepth(row)
          return (
            <span className="fx-sheet-title">
              {Array.from({ length: deep - (row.kind === 'piece' && row.clips.length ? 1 : 0) }, (_, i) => <span key={i} className="fx-sheet-indent" aria-hidden="true" />)}
              {row.kind === 'piece' && row.clips.length > 0 && (
                <span className="fx-sheet-caret" aria-hidden="true"
                      onClick={e => { e.stopPropagation(); p.onToggleVideo(task.id) }}>{row.expanded ? '▾' : '▸'}</span>
              )}
              <span className="fx-sheet-ellipsis" title={task.name}>{task.name}</span>
              {task.dropped_at && <span className="fx-sheet-sr">, {t('archive.archivedSr')}</span>}
              {!isClip && rowDel(row)}
            </span>
          )
        }
        case 'type':     return typePill(task.content_type_label)
        case 'status':   return <StatusContent task={task} me={p.me} tipId={`fx-tip-${row.key}`} ns={isClip ? 'sheet' : 'content'} name={isClip ? undefined : stageOf(task)} />
        case 'assignee': return <EditorContent member={task.assignee_id ? byId.get(task.assignee_id) : undefined} t={ts} />
        case 'pillar': {
          if (isClip) return null
          const pl = row.theme.pillars.find((x: ContentTheme['pillars'][number]) => x.id === task.pillar_id)
          return pl ? <span className="fx-sheet-ellipsis">{pl.name}</span> : <span className="fx-sheet-muted">{t('pillar.none')}</span>
        }
        case 'doc': case 'design': case 'post': case 'published':
          return isClip ? null : linkCell(task, col, can)
        case 'task':
          // Spec 026 (§4): a linked row's Task cell — the task's name as a link. Owner, 30 Nov 2026: no Space or
          // stage after it (Status shows the stage), and ⇄ Change / × Unlink where the row may be unlinked.
          if (isClip) return null
          {
            const acts = p.taskLinkActions?.(row) ?? null
            return (
              <span className="fx-tasklink fx-sheet-ellipsis" data-task-cell={task.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
                <a className="fx-sheet-link fx-sheet-ellipsis" href={`/board?task=${task.id}`} tabIndex={-1} title={task.name}
                   // Cmd/Ctrl-click (and the middle button) open the task the browser's way, in a new tab; a plain click opens it here, through the cell.
                   onPointerDown={e => { if (e.metaKey || e.ctrlKey) e.stopPropagation() }}
                   onClick={e => { if (e.metaKey || e.ctrlKey) e.stopPropagation(); else e.preventDefault() }}>↗ {task.name}</a>
                {acts && <>
                  <button type="button" tabIndex={-1} className="fx-tasklink-ib" data-row-task-change="" aria-label={t('rows.changeTask')} title={t('rows.changeTask')}
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); acts.change((e.currentTarget.closest('[data-cell]') as HTMLElement | null) ?? e.currentTarget) }}>⇄</button>
                  <button type="button" tabIndex={-1} className="fx-tasklink-ib" data-row-task-unlink="" aria-label={t('rows.unlink')} title={t('rows.unlink')}
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); acts.unlink() }}>×</button>
                </>}
              </span>
            )
          }
        case 'date':
          if (isClip) return null
          // The Date column is the publishing date; a published piece says so.
          if (task.status === 'publish') return <span className="fx-sheet-ellipsis fx-cs-tnum" data-publish-cell={task.publish_date ?? task.stage_date}>{t('date.published', { date: sheetDate(task.publish_date ?? task.stage_date, locale) })}</span>
          return task.publish_date ? <span className="fx-sheet-ellipsis fx-cs-tnum" data-publish-cell={task.publish_date}>{sheetDate(task.publish_date, locale)}</span> : null
        case 'archive':
          return isClip || !can ? null : <span className="fx-sheet-dropb">{task.dropped_at ? t('archive.restore') : t('archive.archive')}</span>
        // Fields (25 Nov 2026): Brand, Owner and Due date (standard); Priority and Start date (custom).
        case 'brand': return task.brand ? <span className="fx-sheet-ellipsis" data-brand-cell={task.brand_id ?? ''}>{task.brand.name}</span> : null
        case 'owner': return <EditorContent member={task.task_owner_id ? byId.get(task.task_owner_id) : undefined} t={ts} />
        case 'due': return task.due_date ? <span className="fx-sheet-ellipsis fx-cs-tnum">{sheetDate(task.due_date, locale)}</span> : null
        case 'start': return task.start_date ? <span className="fx-sheet-ellipsis fx-cs-tnum">{sheetDate(task.start_date, locale)}</span> : null
        case 'priority': {
          const pr = asPriority(task.priority)
          return pr && pr !== 'None' ? <span className="fx-sheet-ellipsis" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ color: priorityColor(pr) }}>⚑</span>{tPri(pr)}</span> : null
        }
        // Owner, 26 Nov 2026: Tags show (and are set) in the sheet too.
        case 'tags': {
          const tags = (task.tag_ids ?? []).map(id => cardTags?.find(x => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x)
          return tags.length ? <span className="fx-sheet-ellipsis" style={{ display: 'inline-flex', gap: 4 }}>{tags.map(tg => <span key={tg.id} className="fx-content-type is-soft" style={{ ['--type-c' as string]: tg.color ?? 'var(--sh-gray)' }}>{tg.name}</span>)}</span> : null
        }
      }
      return null
    },
  }

  // Google look: the row-number cell carries a thin gutter: a theme's − / + box, and a line along the
  // rows the theme holds (like Google's row groups). The number itself is unchanged.
  const inTheme = new Set<string>()
  { let open = false; for (const r of p.rows) { if (r.kind === 'theme') { open = true; continue } if (r.kind === 'group') open = false; if (open) inTheme.add(r.key) } }
  const cellRender = model.render
  model.render = (row, col, ...more) => {
    const out = cellRender(row, col, ...more)
    if (col !== 'rowNo') return out
    const gut = row.kind === 'theme'
      ? <button type="button" tabIndex={-1} className="fx-gs-fold" data-theme-fold={row.theme.id} aria-label={row.collapsed ? t('theme.expand', { name: row.theme.name }) : t('theme.collapse', { name: row.theme.name })}
                onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); p.onToggleTheme(row.theme.id) }}>{row.collapsed ? '+' : '−'}</button>
      : inTheme.has(row.key) ? <i className="fx-gs-line" aria-hidden="true" /> : null
    return <><span className="fx-gs-gut">{gut}</span><span className="fx-gs-no">{out}</span></>
  }

  // Spec 021 (US4): a field the task's brand has switched off is a hatched, empty cell.
  const tFeat = useTranslations('spaces.features')
  const featureOff: OffNote<ContentRow> = (row, col) => {
    const task = taskOf(row)
    if (!task || !offFeatureFor(task.brand, isCustom(col) ? '' : col)) return null
    return tFeat('hidden', { brand: task.brand?.name ?? '' })
  }
  gateFeatureCells(model, featureOff)

  // Spec 013: ranges, paste into cells, clear and undo, each cell through its own save.
  // Spec 015: formatting by task and column; undo through the sheet's own stack.
  const leRef = useRef<{ recordFormats(label: string, items: import('@/lib/sheet-format').FormatItem[]): void; record(label: string, changes: import('@/lib/sheet-undo').LinkedChange[]): void; writeCells(w: import('@/components/sheet/GridCore').CellWrite[], why: import('@/components/sheet/GridCore').WriteWhy): Promise<import('@/components/sheet/GridCore').WriteResult> } | null>(null)
  // Stage 3: the sheet's sort and filter (inside each group) and its rules; the grid shows the arranged rows.
  // They read what a cell shows: its text, or a pill's label.
  const shownText = (row: ContentRow, col: GridCol) => {
    if (featureOff(row, col)) return ''
    const task = taskOf(row)
    if (task && !isCustom(col)) {
      switch (col) {
        case 'status': return row.kind === 'clip' ? stageNames.video(task.status as StageId) : stageOf(task)
        case 'media': return row.kind === 'piece' ? p.media?.text(task) ?? '' : ''
        case 'assignee': return task.assignee_id ? byId.get(task.assignee_id)?.name ?? '' : ''
        case 'type': return task.content_type_label ? typeWord(task.content_type_label) : ''
        case 'pillar': return row.kind === 'piece' ? row.theme.pillars.find((x: ContentTheme['pillars'][number]) => x.id === task.pillar_id)?.name ?? '' : ''
        case 'doc': case 'design': case 'post': case 'published': return pieceLink(task, col) ?? ''
        case 'date': return task.publish_date ?? (task.status === 'publish' ? task.stage_date ?? '' : '')
        case 'brand': return task.brand?.name ?? ''
        case 'owner': return task.task_owner_id ? byId.get(task.task_owner_id)?.name ?? '' : ''
        case 'due': return task.due_date ?? ''
        case 'start': return task.start_date ?? ''
        case 'priority': { const pr = asPriority(task.priority); return pr && pr !== 'None' ? tPri(pr) : '' }
        case 'tags': return (task.tag_ids ?? []).map(id => cardTags?.find(x => x.id === id)?.name).filter(Boolean).join(', ')
      }
    }
    return model.textValue(row, col) || (col === 'rowNo' ? '' : nodeText(model.render(row, col, () => undefined)).trim())
  }
  // Spec 032 (B2): this board sheet's own key from the workbook (Design, Planning, a brand board, Video…); the Content sheet's outside one.
  const sheetKey = useContext(LinkedFormatsContext)?.sheetKey ?? 'linked_content'
  const lv = useLinkedView<ContentRow>({
    enabled: !!p.linked, sheetKey, rows: p.rows,
    // Sheet 2b: a child row stays under its parent when sorting and filtering, as a clip does.
    kind: row => (row.kind === 'piece' || row.kind === 'line' ? (row.depth ? 'child' : 'item') : row.kind === 'clip' ? 'child' : 'fixed'),
    taskOf: row => taskOf(row)?.id ?? null, textValue: shownText, say: text => p.linked?.say(text),
  })
  viewRef.current = lv.store.view
  const by = lv.store.view.groupBy?.by ?? 'theme'
  useEffect(() => { p.onGroupMode?.(by) }, [by]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Spec 019 stage 2: Group by Stage, Assignee or Type, or None, instead of Theme › Pillar. */
  const rows = useMemo(() => {
    if (by === 'theme' || by === 'col') return lv.rows
    // The sort runs again across the new groups (Owner, 13 Dec 2026), then the rows are numbered in their new order.
    if (by === 'none') return renumberContent(lv.resort(regroupContent(lv.rows, null)))
    return renumberContent(lv.resort(regroupContent(lv.rows, task => {
      if (!task) return { key: 'notask', label: t('rows.noTask'), order: '2' }
      if (by === 'stage') return { key: task.status, label: stageWord(task.status), order: String(STAGE_ORDER.indexOf(task.status)).padStart(3, '0') }
      if (by === 'assignee') { const n = task.assignee_id ? byId.get(task.assignee_id)?.name ?? '' : ''; return n ? { key: `a${task.assignee_id}`, label: n, order: `0${n.toLowerCase()}` } : { key: 'none', label: tf('bandUnassigned'), order: '1' } }
      const ty = task.content_type_label ?? ''
      return ty ? { key: `t${ty}`, label: typeWord(ty), order: `0${ty.toLowerCase()}` } : { key: 'none', label: tf('bandNoType'), order: '1' }
    })))
  }, [lv.rows, lv.resort, by, lv.store.view.words, lv.store.view.show]) // eslint-disable-line react-hooks/exhaustive-deps
  model.rows = rows
  const colName = (col: GridCol) => { const h = model.header(col); return h.label ?? (typeof h.text === 'string' ? h.text : col) }
  const cellName = (row: ContentRow, col: GridCol) => {
    if (col === 'rowNo') return ''
    const h = model.header(col)
    const colName = h.label ?? (typeof h.text === 'string' ? h.text : col)
    const task = taskOf(row)
    return task ? `${task.name} · ${colName}` : row.kind === 'line' ? `${row.rec.title} · ${colName}` : colName
  }
  const lf = useLinkedFormats<ContentRow>({
    enabled: !!p.linked, sheetKey, rows, cols: model.cols, active: p.active,
    store: lv.store, ruleLooks: lv.ruleLooks, colName, shownText, rawRows: p.rows, isItem: row => row.kind === 'piece',
    record: (label, changes) => leRef.current?.record(label, changes),
    taskOf: row => taskOf(row)?.id ?? null, cellName, textValue: model.textValue,
    recordFormats: (label, items) => leRef.current?.recordFormats(label, items),
    writeCells: (w, why) => leRef.current?.writeCells(w, why) ?? Promise.resolve(null),
    say: text => p.linked?.say(text),
    select: (taskId, col) => {
      const row = rows.find(r => taskOf(r)?.id === taskId)
      if (row) { p.setActive({ key: row.key, col }); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cell="${row.key}|${col}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })) }
    },
  })
  const le = useLinkedEditing<ContentRow>({
    sheetKey, applyFormats: lf.applyFormats, styleOf: lf.styleOf, taskOf: row => taskOf(row)?.id ?? null,
    applyExtra: ch => (ch.kind === 'rules' ? lv.store.saveRules(ch.after) : lv.store.saveView(ch.after as LinkedView)),
    // Spec 032 (B5): undo and redo of a column move go through the same layout as the move.
    moveCol: (key, before) => cl.move(key, before, { record: false }),
    rows, cols: model.cols, isText: model.isText, textValue: model.textValue, commit: (row, col, v) => commitWord(row, col, v),
    readOnlyNote: (row, col) => model.readOnlyNote?.(row, col) ?? null,
    isCellRow: row => row.kind === 'piece' || row.kind === 'clip' || row.kind === 'line',
    onSkipped: p.onSkipped,
    drop: p.linked?.drop, restore: p.linked?.restore,
  })
  // Spec 032 (B5): a column move is a step of this sheet's undo.
  const recordStep = le.record
  useEffect(() => {
    cl.onMovedTo((key, was, now) => recordStep('moveCol', [{ kind: 'colMove', key, before: was, after: now }]))
    return () => cl.onMovedTo(null)
  })
  const lm = useLinkedMenu<ContentRow>({
    areas: lf.areasNow,
    rows, cols: model.cols, widths: model.widths, columns: cl, removal: 'archive',
    taskOf,
    canRemove: row => row.kind === 'piece' && !row.task.dropped_at && p.canEdit(row.task),
    insertRow: (row, where) => p.linked?.insertRow(row, where) ?? false,
    // Spec 029: the right-click menu's task, filter and link lines.
    ...(p.linked?.openTask ? { openTask: (id: string, history?: boolean) => p.linked!.openTask!(id, history) } : {}),
    shownText: (row, col) => shownText(row, col),
    filtered: !!lv.store.view.filterArea,
    // Spec 032 (B1, B4): wrapped and turned cells grow their row (25 px rows in the Google look).
    // A Title's text sits after its indents (14 px + 3 px gap each) and before the row's 🗑 (24 px).
    autoHeight: row => lf.autoHeight(row, c => model.widths[c] ?? 120, G_ROW_H, c => (c === 'title' ? titleDepth(row) * 17 + 24 : 0)),
    renameCol: (col, anchor) => cl.openRename(String(col), anchor),
    editField: () => setDrawer(true),
    hideCol: col => { if (col !== 'title') void cl.setShown(String(col), false) },
    isLinkCol: col => (LINK_COLS as readonly string[]).includes(String(col)),
    openCell: (row, col, anchor) => p.onOpen(row, col, anchor),
    writeCells: le.writeCells, dropRows: le.dropRows, onSkipped: p.onSkipped,
    say: text => p.linked?.say(text),
    heights: p.linked?.heights, saveHeights: p.linked?.saveHeights,
    ...(p.onRowsDelete ? { canDelete: (row: ContentRow) => !!p.rowDeleteLabel?.(row), deleteRows: (rows: ContentRow[], anchor: HTMLElement) => p.onRowsDelete!(rows, anchor) } : {}),
  })
  leRef.current = le
  // Spec 015 FR-070: number formats show here too, and a copy carries them.
  withNumberFormats(model, lf.styleOf, locale, !!p.linked)
  withCommentPaste(model, { enabled: !!p.linked, sheet: sheetKey, keyOf: (row, col) => { const id = taskOf(row)?.id; return id ? { rowKey: id, colKey: String(col) } : null }, paste: pairs => pasteCommentsTo('linked', pairs) })
  if (p.onRowKey) model.onRowKey = p.onRowKey
  if (p.rowDrag) model.rowDrag = p.rowDrag
  Object.assign(model, {
    cellStyle: lf.cellStyle, cellIcon: lf.cellIcon, onSelect: lf.onSelect, onAreasNotice: lf.onAreasNotice, marked: lf.marked, headerExtra: lf.headerExtra,
    selection: true, onCommit: le.onCommit, writeCells: le.writeCells, onUndo: le.onUndo, onRedo: le.onRedo,
    pasteAsRows: p.pasteAsRows, onSkipped: p.onSkipped,
    ...(p.linked ? { contextMenu: lm.contextMenu, rowHeight: lm.rowHeight, onRowResize: lm.onRowResize } : {}),
  } satisfies Partial<GridModel<ContentRow>>)
  // Spec 020: zoom, the fill handle, Alt+↓ pick list and Ctrl+; on the board's sheets in the workbook.
  const tips = useGridTips(model, { enabled: !!p.linked, writeCells: le.writeCells, onUndo: le.onUndo, onSkipped: p.onSkipped, say: text => p.linked?.say(text) })
  Object.assign(model, tips.model)
  gateFeatureStyle(model, featureOff)
  // The bulk bar (design/content-sheet-bulk-bar.html): which pieces the selection covers.
  const selectFmt = model.onSelect
  const lastPieces = useRef('')
  model.onSelect = (q, list) => {
    selectFmt?.(q, list)
    if (!p.onSelectPieces) return
    const ids: string[] = []
    for (const a of list?.length ? list : [q]) {
      for (let r = Math.max(0, a.r0); r <= a.r1 && r < model.rows.length; r++) {
        const row = model.rows[r]
        if (row.kind === 'piece' && !ids.includes(row.task.id)) ids.push(row.task.id)
      }
    }
    const sig = ids.join(',')
    if (sig !== lastPieces.current) { lastPieces.current = sig; p.onSelectPieces(ids, id => stageWord(id)) }
  }

  const view = lv.store.view
  const saveView = (patch: Partial<LinkedView>) => void lv.store.saveView({ ...view, ...patch })
  const laid = cl.laid
  const asRow = (c: (typeof laid)[number]): PresetRow => {
    const i = laid.indexOf(c), name = colLabel(c.key) || t('col.archive')
    return {
      key: c.key, name, icon: c.kind ? 'regular' : c.field ? 'taskcol' : FIELD_OF[c.key] ?? null, glyph: p.addColumn?.kindOf(c.key) ?? null, shown: c.shown, who: cl.changedBy(c), locked: c.key === 'title',
      // Spec 022 (US4): stage names come from the Space's Stages; the sheet keeps its Type words.
      values: c.key === 'status' && !p.stages ? 'stage' : c.key === 'type' ? 'type' : undefined,
      up: i > 1 && c.key !== 'title', down: c.key !== 'title' && i < laid.length - 1,
      upLabel: tc('moveUp', { name }), downLabel: tc('moveDown', { name }),
    }
  }
  const closeBack = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-content-sheet] .fx-sheet-td.is-active, [data-content-sheet] [data-cell][tabindex="0"]')?.focus())
  // Spec 026 (§6): a column is a Task field (the sheet's own, or one from the field library: linked rows
  // show and save the task's value) or Sheet only (stays on the row, never touches the task).
  const addItems: MenuItem[] = addAt ? [
    ...laid.filter(c => c.builtIn && !c.shown).map(c => ({
      key: c.key, text: colLabel(c.key) || t('col.archive'), group: tf('taskFieldGroup'),
      // A field shows its kind's symbol (Caption, Channels, TOV included), never the Task column's ✓.
      label: <span className="fx-fd-mi" data-add-task-field={c.key}>{(() => { const k = p.addColumn?.kindOf(c.key); return k ? <FieldGlyph kind={k} tone={p.addColumn?.classFor(c.key) ?? 'custom'} /> : <FieldIcon field={FIELD_OF[c.key] ?? 'regular'} /> })()}{colLabel(c.key) || t('col.archive')}</span>,
      onSelect: () => { setAddAt(null); void cl.setShown(c.key, true) },
    })),
    { key: 'regular', text: tf('sheetOnlyCol'), group: tf('sheetOnlyGroup'), label: <span className="fx-fd-mi" data-add-sheet-only="" title={tf('sheetOnlyHint')}><FieldIcon field="regular" />{tf('sheetOnlyCol')}</span>,
      onSelect: () => { const a = addAt; setAddAt(null); cl.openAdd(a) } },
  ] : []

  // Owner, 13 Dec 2026 (design/sheet-sort-button.html): the Board's Sort button, in the sheet's toolbar.
  const sortAt = sheetBar?.tools ?? p.sortSlot ?? null
  const sortButton = sortAt && createPortal(
    <span className="fx-sheetbar-sort" data-sheet-sort-wrap="">
      <SheetSortButton cols={model.cols.filter(c => c !== 'rowNo').map(c => ({ key: c, name: colName(c) }))} keys={lf.sortKeys} onChange={lf.setSort} />
    </span>, sortAt)

  return (
    <>
    {sortButton}
    <SheetSaveBar state={lv.store.sortState} />
    <GridCore model={model} active={p.active} setActive={p.setActive}
              editDraft={p.editDraft ? `d:${p.editDraft}` : null} notes={p.notes} onNote={p.onNote}
              selectAreas={tips.grid.selectAreas} optionsAt={tips.grid.optionsAt} />
    {lm.node}
    {lf.node}
    {tips.node}
    {addAt && <SheetMenu anchor={addAt} label={tf('addTitle')} items={addItems} onClose={() => setAddAt(null)} />}
    {p.addColumn?.node}
    {drawer && (
      <PresetFieldsDrawer
        rowsName={tf('rowsContent')} rowsHelp={tf('rowsContentHelp')}
        groups={[
          { value: 'theme', label: tf('groupTheme') }, { value: 'stage', label: tf('names.stage') },
          { value: 'assignee', label: tf('names.assignee') }, { value: 'type', label: tf('names.type') }, { value: 'none', label: tf('groupNone') },
        ]}
        group={by}
        onGroup={v => saveView({ groupBy: v === 'theme' ? null : { by: v as 'stage' | 'assignee' | 'type' | 'none' } })}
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
