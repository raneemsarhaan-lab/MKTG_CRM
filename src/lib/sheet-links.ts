/**
 * A blank sheet's columns linked to board tasks (spec 016), the parts that
 * don't need a server or a screen. Pure.
 *
 * - Reading a Task cell: a board link, a full URL with a task id, a bare id,
 *   or a title (R3).
 * - Matching a column of Task cells to tasks, with ambiguity.
 * - Cleaning a column mapping (R2) and which fields a task has (R4).
 * - Reading typed values for fields: a member by name, a stage by name, a
 *   priority, a date.
 */
import { latinDigits } from '@/lib/task-fields'
import type { SheetTaskMap, TaskField } from '@/types/index'
import { TASK_FIELDS, WORD_FIELDS } from '@/types/index'
import { parseDate } from '@/lib/sheet-format'
import { asPriority, readPriority } from '@/lib/priorities'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/** The task id a Task cell names: `/board?task=<id>`, any URL with `task=<id>`, or a bare id. Null for a title. */
export function taskIdFrom(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const q = /[?&]task=([0-9a-f-]{36})/i.exec(t)
  if (q && UUID.test(q[1])) return q[1].toLowerCase()
  const bare = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.exec(t)
  return bare ? t.toLowerCase() : null
}
/** A title as matched: trimmed, inner spaces collapsed, ignoring case. */
export const normTitle = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
/** The link a Task cell gets once its row is linked. */
export const taskLink = (id: string, origin = '') => `${origin}/board?task=${id}`

export interface MatchResult {
  linked: { rowId: string; taskId: string }[]
  ambiguous: { rowId: string; text: string; choices: string[] }[]
  unmatched: { rowId: string; text: string }[]
  /** Rows whose Task cell is empty: not linked, and not reported. */
  empty: string[]
}
/** Match Task cells to tasks (R3): by id first, then by a title only one task has. */
export function matchCells(cells: { rowId: string; text: string }[], ids: Set<string>, byTitle: Map<string, string[]>): MatchResult {
  const out: MatchResult = { linked: [], ambiguous: [], unmatched: [], empty: [] }
  for (const c of cells) {
    const text = c.text.trim()
    if (!text) { out.empty.push(c.rowId); continue }
    const id = taskIdFrom(text)
    if (id) { if (ids.has(id)) out.linked.push({ rowId: c.rowId, taskId: id }); else out.unmatched.push({ rowId: c.rowId, text }); continue }
    const hits = byTitle.get(normTitle(text)) ?? []
    if (hits.length === 1) out.linked.push({ rowId: c.rowId, taskId: hits[0] })
    else if (hits.length > 1) out.ambiguous.push({ rowId: c.rowId, text, choices: hits })
    else out.unmatched.push({ rowId: c.rowId, text })
  }
  return out
}

export const MAX_MAPPED = 20
/** Spec 028: a field of the field library, `f:<id>`. */
export const libFieldId = (f: string): string | null => (f.startsWith('f:') && UUID.test(f.slice(2)) && f.length === 38 ? f.slice(2).toLowerCase() : null)
/** A field a column may stand for: one of TASK_FIELDS, a team column that exists, or (spec 028) a library field. */
export function isTaskField(f: unknown, teamCols: Set<string>, libFields?: Set<string>): f is TaskField {
  if (typeof f !== 'string') return false
  if ((TASK_FIELDS as readonly string[]).includes(f)) return true
  const lib = libFieldId(f)
  if (lib) return !libFields || libFields.has(lib)
  return f.startsWith('col:') && teamCols.has(f.slice(4))
}
/**
 * A mapping as sent, checked (R2): real columns, the Task column not also a field, each field once. Null when unusable.
 * Spec 028: the Task column is optional (null: field columns only; rows link one by one).
 */
export function cleanMap(map: unknown, colIds: Set<string>, teamCols: Set<string>, libFields?: Set<string>): SheetTaskMap | null {
  const m = map as Partial<SheetTaskMap> | null
  if (!m || typeof m !== 'object') return null
  const taskCol = typeof m.taskCol === 'string' && colIds.has(m.taskCol) ? m.taskCol : null
  if (m.taskCol != null && !taskCol) return null
  const fields: Record<string, TaskField> = {}
  const used = new Set<string>()
  for (const [col, f] of Object.entries(m.fields ?? {})) {
    if (Object.keys(fields).length >= MAX_MAPPED) break
    if (col === taskCol || !colIds.has(col) || !isTaskField(f, teamCols, libFields) || used.has(f)) continue
    used.add(f)
    fields[col] = f
  }
  return { taskCol, fields, ...cleanWords(m) }
}

// ─── spec 028: library field values in sheet cells ───────────────────────────

/** Several choices in one cell: their option ids, joined by this separator. */
export const MULTI_SEP = '\u001f'
/** A library field's stored value (task_field_values) as the text a sheet cell keeps. */
export function libCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string').join(MULTI_SEP)
  if (typeof v === 'boolean') return v ? '1' : ''
  if (typeof v === 'object') { const k = (v as { kept?: unknown }).kept; return typeof k === 'string' ? k : '' }
  return String(v)
}
/** A sheet cell's text as the input the field's parse reads (multi as a list, checkbox as true/false). */
export function libInput(kind: string, cell: string): unknown {
  const t = cell.trim()
  if (!t) return null
  if (kind === 'multi') return t.includes(MULTI_SEP) ? t.split(MULTI_SEP) : t.split(',').map(x => x.trim())
  if (kind === 'checkbox') return ['1', 'true', 'yes', '✓', 'x', 'نعم'].includes(t.toLowerCase())
  return t
}

/** Spec 019: a sheet's own words, checked: known fields, short strings, each word once per field. */
export function cleanWords(m: Partial<SheetTaskMap>): Pick<SheetTaskMap, 'words' | 'show'> {
  const out: Pick<SheetTaskMap, 'words' | 'show'> = {}
  if (m.show === 'board' || m.show === 'sheet') out.show = m.show
  const words: NonNullable<SheetTaskMap['words']> = {}
  for (const f of WORD_FIELDS) {
    const src = m.words?.[f]
    if (!src || typeof src !== 'object') continue
    const per: Record<string, string[]> = {}, seen = new Set<string>()
    for (const [value, list] of Object.entries(src).slice(0, 60)) {
      if (typeof value !== 'string' || !value || value.length > 80 || !Array.isArray(list)) continue
      const keep = list.filter((w): w is string => typeof w === 'string').map(w => w.trim().slice(0, 60)).filter(w => w && !seen.has(normTitle(w))).slice(0, 12)
      keep.forEach(w => seen.add(normTitle(w)))
      if (keep.length) per[value] = keep
    }
    if (Object.keys(per).length) words[f] = per
  }
  if (Object.keys(words).length) out.words = words
  return out
}
/** Spec 019: the value a sheet word stands for (case and spacing ignored), or null. */
export function wordValue(text: string, words: Record<string, string[]> | undefined): string | null {
  const t = normTitle(text)
  if (!t || !words) return null
  for (const [value, list] of Object.entries(words)) if (list.some(w => normTitle(w) === t)) return value
  return null
}
/** Spec 019: how a cell shows a value: this sheet's first word for it when the sheet shows its words, else the board's name. */
export function shownWord(value: string, words: Record<string, string[]> | undefined, show: SheetTaskMap['show'], board: string): string {
  return show !== 'board' && words?.[value]?.[0] ? words[value][0] : board
}

/** What kind of task a row is, for which fields it has (R4). */
export interface TaskKind { piece: boolean; video: boolean; clip: boolean }
export function fieldApplies(k: TaskKind, field: TaskField): boolean {
  if (field === 'theme' || field === 'pillar') return k.piece
  // Any board task can carry its links (the board's own link fields); a clip's live on its video.
  if (field.startsWith('link:')) return !k.clip
  if (field.startsWith('col:')) return k.piece || k.clip
  return true
}

// ─── reading typed values ────────────────────────────────────────────────────

/** A member by what was typed: their full name, or a first name only one member has (ignoring case). */
export function matchMember(text: string, members: { id: string; name: string }[]): { id: string } | 'none' | 'ambiguous' {
  const t = normTitle(text)
  if (!t) return 'none'
  const full = members.filter(m => normTitle(m.name) === t)
  if (full.length === 1) return { id: full[0].id }
  if (full.length > 1) return 'ambiguous'
  const first = members.filter(m => normTitle(m.name).split(' ')[0] === t)
  if (first.length === 1) return { id: first[0].id }
  return first.length > 1 ? 'ambiguous' : 'none'
}
/** A stage by its id or its English or Arabic name. */
export function matchStage(text: string, stages: { id: string; names: string[] }[], words?: Record<string, string[]>): string | null {
  const t = normTitle(text)
  if (!t) return null
  return stages.find(s => s.id.toLowerCase() === t || s.names.some(n => normTitle(n) === t))?.id ?? wordValue(text, words)
}
/** Spec 023: Urgent, High, Normal (or Medium), Low, No priority — English or Arabic. */
export const matchPriority = (text: string, words?: Record<string, string[]>) => readPriority(text) ?? asPriority(wordValue(text, words))
/** A typed date as yyyy-mm-dd, or null. */
export function readDay(text: string): string | null {
  // QA 26 Nov 2026 (QF-10): Arabic digits read.
  const d = parseDate(latinDigits(text))
  return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null
}
