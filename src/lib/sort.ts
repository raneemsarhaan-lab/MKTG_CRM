/**
 * Spec 037 (research R1–R2): one way to sort tasks, in every view.
 *
 * A view's sort is a list of rules (0–5), each a field and a direction, as in ClickUp.
 * Pure: no React, no Prisma, so the labs run it.
 *
 * Day one (SC-005): a rule list made from an old single sort key orders tasks exactly as that
 * key did before:
 * - due and publish keep their tie-breaks (publishing/due date, then created);
 * - priority falls back to due date;
 * - other ties keep the page's own order (the sort is stable).
 * Urgent tasks stay first in every sort (spec 023 D8).
 */

export type SortBy =
  | 'due' | 'publish' | 'start' | 'priority' | 'stage' | 'name' | 'brand' | 'assignee' | 'type' | 'theme' | 'created' | 'updated'
  | `f:${string}`
export type SortDir = 'asc' | 'desc'
export interface SortRule { by: SortBy; dir: SortDir }

/** The standard fields, in the order the Sort menu lists them. */
export const STANDARD_SORTS = ['due', 'publish', 'start', 'priority', 'stage', 'name', 'brand', 'assignee', 'type', 'theme', 'created', 'updated'] as const
export const MAX_SORT_RULES = 5
const FIELD = /^f:[0-9a-f-]{36}$/i
export const isSortBy = (x: unknown): x is SortBy => typeof x === 'string' && ((STANDARD_SORTS as readonly string[]).includes(x) || FIELD.test(x))

/** The direction a field starts with when it's picked: newest first for created and updated, else ascending. */
export const defaultDir = (by: SortBy): SortDir => (by === 'created' || by === 'updated' ? 'desc' : 'asc')

/** The old single keys (board sort, Space default, saved views) as rules, in the direction they sorted. */
export function fromLegacySort(x: unknown): SortRule[] | null {
  if (typeof x !== 'string' || !isSortBy(x)) return null
  return [{ by: x, dir: defaultDir(x) }]
}

/** A stored sort, cleaned: an old string becomes one rule; unknown fields and fields that aren't allowed drop out. */
export function cleanSortRules(raw: unknown, fieldOk?: (fieldId: string) => boolean): SortRule[] {
  const list = typeof raw === 'string' ? fromLegacySort(raw) ?? [] : Array.isArray(raw) ? raw : []
  const out: SortRule[] = []
  for (const r of list) {
    const o = r && typeof r === 'object' ? r as Record<string, unknown> : {}
    if (!isSortBy(o.by)) continue
    if (FIELD.test(o.by) && fieldOk && !fieldOk(o.by.slice(2))) continue
    if (out.some(x => x.by === o.by)) continue
    out.push({ by: o.by, dir: o.dir === 'desc' ? 'desc' : 'asc' })
    if (out.length === MAX_SORT_RULES) break
  }
  return out
}

export const sameRules = (a: SortRule[] | null | undefined, b: SortRule[] | null | undefined) =>
  (a ?? []).length === (b ?? []).length && (a ?? []).every((r, i) => r.by === b![i].by && r.dir === b![i].dir)

/** The task fields a sort reads. */
export interface SortableTask {
  id: string; name: string; status: string; priority?: string | null
  due_date?: string | null; publish_date?: string | null; start_date?: string | null
  created_at?: string | null; updated_at?: string | null
  brand_id?: string | null; assignee_id?: string | null; project_id?: string | null; content_type_label?: string | null
}

/** What a sort needs from the page. Missing pieces sort as empty. */
export interface SortCtx {
  /** A task's place in its Space's stages (the board's column order). */
  stageIndex?(t: SortableTask): number
  brandName?(id: string): string | undefined
  memberName?(id: string): string | undefined
  themeName?(id: string): string | undefined
  typeName?(label: string): string | undefined
  /** A custom field's value on a task, and how to read it. */
  fieldValue?(task: SortableTask, fieldId: string): unknown
  fieldKind?(fieldId: string): string | undefined
  /** A choice field's option order. */
  choiceIndex?(fieldId: string, optionId: string): number
}

const PRIORITY_RANK: Record<string, number> = { Urgent: 0, High: 1, Normal: 2, Medium: 2, Low: 3, None: 4 }
const rankOf = (p?: string | null) => (p && p in PRIORITY_RANK ? PRIORITY_RANK[p] : 4)
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v))

/** Present values in the rule's direction; empty values last either way. */
function cmpVal(x: unknown, y: unknown, dir: SortDir): number {
  const ex = empty(x), ey = empty(y)
  if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1
  const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
  return dir === 'desc' ? -d : d
}
const day = (s?: string | null) => (s ? s.slice(0, 10) : null)
/** An ISO date/time compares as text in time order; kept as text so the old string comparison is exact. */
function cmpStamp(x?: string | null, y?: string | null, dir: SortDir = 'asc'): number {
  if (!x || !y) return x === y || (!x && !y) ? 0 : !x ? 1 : -1
  const d = x < y ? -1 : x > y ? 1 : 0
  return dir === 'desc' ? -d : d
}

function fieldSortValue(t: SortableTask, fieldId: string, ctx: SortCtx): unknown {
  const v = ctx.fieldValue?.(t, fieldId)
  if (empty(v) || v === false) return null
  const kind = ctx.fieldKind?.(fieldId)
  if (kind === 'checkbox') return v === true ? 0 : null
  if (kind === 'choice') return typeof v === 'string' ? ctx.choiceIndex?.(fieldId, v) ?? v : null
  if (kind === 'multi' && Array.isArray(v)) return Math.min(...v.map(x => ctx.choiceIndex?.(fieldId, String(x)) ?? 999))
  if (typeof v === 'number') return v
  if (typeof v === 'object' && v && 'amount' in v) { const n = Number((v as { amount: unknown }).amount); return Number.isFinite(n) ? n : null }
  if (kind === 'number' || kind === 'money' || kind === 'rating') { const n = Number(v); return Number.isFinite(n) ? n : null }
  if (Array.isArray(v)) return v.map(String).join(', ').toLowerCase()
  return String(v).toLowerCase()
}

function byRule(a: SortableTask, b: SortableTask, r: SortRule, ctx: SortCtx): number {
  switch (r.by) {
    // Due / publishing date: undated last; then the other date; then created (as compareByDue / compareByPublish).
    case 'due': return cmpStamp(day(a.due_date), day(b.due_date), r.dir) || cmpStamp(day(a.publish_date), day(b.publish_date), r.dir) || cmpStamp(a.created_at, b.created_at)
    case 'publish': return cmpStamp(day(a.publish_date), day(b.publish_date), r.dir) || cmpStamp(day(a.due_date), day(b.due_date), r.dir) || cmpStamp(a.created_at, b.created_at)
    case 'start': return cmpStamp(day(a.start_date), day(b.start_date), r.dir)
    case 'priority': {
      const d = rankOf(a.priority) - rankOf(b.priority)
      return (r.dir === 'desc' ? -d : d) || byRule(a, b, { by: 'due', dir: 'asc' }, ctx)
    }
    case 'stage': return cmpVal(ctx.stageIndex?.(a) ?? null, ctx.stageIndex?.(b) ?? null, r.dir)
    case 'name': { const d = a.name.localeCompare(b.name); return r.dir === 'desc' ? -d : d }
    case 'brand': return cmpVal(a.brand_id ? ctx.brandName?.(a.brand_id) : null, b.brand_id ? ctx.brandName?.(b.brand_id) : null, r.dir)
    case 'assignee': return cmpVal(a.assignee_id ? ctx.memberName?.(a.assignee_id) : null, b.assignee_id ? ctx.memberName?.(b.assignee_id) : null, r.dir)
    case 'theme': return cmpVal(a.project_id ? ctx.themeName?.(a.project_id) : null, b.project_id ? ctx.themeName?.(b.project_id) : null, r.dir)
    case 'type': return cmpVal(a.content_type_label ? ctx.typeName?.(a.content_type_label) ?? a.content_type_label : null, b.content_type_label ? ctx.typeName?.(b.content_type_label) ?? b.content_type_label : null, r.dir)
    case 'created': return cmpStamp(a.created_at, b.created_at, r.dir)
    case 'updated': return cmpStamp(a.updated_at, b.updated_at, r.dir)
    default: return cmpVal(fieldSortValue(a, r.by.slice(2), ctx), fieldSortValue(b, r.by.slice(2), ctx), r.dir)
  }
}

/** The comparer for a view's rules: Urgent first, then each rule in turn; full ties keep the page's order. */
export function compareTasks(rules: readonly SortRule[], ctx: SortCtx = {}) {
  return (a: SortableTask, b: SortableTask): number => {
    const ua = a.priority === 'Urgent' ? 0 : 1, ub = b.priority === 'Urgent' ? 0 : 1
    if (ua !== ub) return ua - ub
    for (const r of rules) { const d = byRule(a, b, r, ctx); if (d) return d }
    return 0
  }
}

/** Sorts a copy. With no rules (Clear) the page's own order is kept, as a view with no sort did before. */
export function sortByRules<T extends SortableTask>(tasks: readonly T[], rules: readonly SortRule[], ctx: SortCtx = {}): T[] {
  if (!rules.length) return [...tasks]
  return [...tasks].sort(compareTasks(rules, ctx) as (a: T, b: T) => number)
}
