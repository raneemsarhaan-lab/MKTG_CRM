/**
 * Spec 031: where each task property shows in the task panel, and when.
 *
 * Pure: no React, no translations. The panel renders from what this decides, and
 * `scripts/sheet-lab/pure.mjs` checks the rules (`task-props`).
 *
 *   title   the brand icon before the title and the priority flag after it
 *   quiet   the line under the title: the due date, then the stage
 *   list    People first, then only the filled properties
 *   subtle  "Also in …" (the other Spaces)
 *   fact    the grey line of read-only facts
 *   hidden  not in the panel (Time estimate stays on the sheets; Platform, QF-07)
 */

import { EIGHT_STAGE, NINE_STAGE, nextStageId } from '@/lib/stage-meta'
import type { StageId } from '@/types/index'

export type TaskPlace = 'title' | 'quiet' | 'list' | 'subtle' | 'fact' | 'hidden'

/** What the rules read from a task. Every field is optional so fixtures stay small. */
export interface PropTask {
  brand_id?: string | null
  brand?: { name?: string | null } | null
  priority?: string | null
  due_date?: string | null
  content_type_label?: string | null
  project_id?: string | null
  project?: { name?: string | null } | null
  pillar_id?: string | null
  plan_step?: { name?: string | null } | null
  cover_image_url?: string | null
  publish_date?: string | null
  start_date?: string | null
  repeat_rule_id?: string | null
  tag_ids?: string[] | null
  parent_task_id?: string | null
  hours_estimate?: number | null
  platform?: string | null
}

/** What the rules read from the panel: who is looking and what the brand and Space switch off. */
export interface PropCtx {
  canEdit: boolean
  /** Brand and Space switches (spec 021 / Fields 25 Nov 2026). A missing key means on. */
  on?: Partial<Record<'priorities' | 'tags' | 'start' | 'type' | 'covers' | 'hours', boolean>>
  /** The theme (project) has pillars to pick from. */
  hasPillars?: boolean
}

export interface TaskProp {
  key: string
  place: TaskPlace
  /** Order within its place; list rows sort by it. */
  order: number
  filled: (t: PropTask, c: PropCtx) => boolean
  enabled: (t: PropTask, c: PropCtx) => boolean
  editable: (t: PropTask, c: PropCtx) => boolean
}

const has = (v: unknown) => Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined
const on = (c: PropCtx, k: keyof NonNullable<PropCtx['on']>) => c.on?.[k] !== false
const always = () => true
const edit = (_t: PropTask, c: PropCtx) => c.canEdit

/** The built-in properties. Space fields join through `spaceFieldProps`. */
export const TASK_PROPS: readonly TaskProp[] = [
  { key: 'brand',    place: 'title',  order: 0,  filled: t => has(t.brand_id) || has(t.brand?.name), enabled: always, editable: edit },
  { key: 'priority', place: 'title',  order: 1,  filled: t => has(t.priority), enabled: (_t, c) => on(c, 'priorities'), editable: edit },
  { key: 'due',      place: 'quiet',  order: 0,  filled: t => has(t.due_date), enabled: always, editable: edit },
  { key: 'stage',    place: 'quiet',  order: 1,  filled: always, enabled: always, editable: edit },
  // Owner and assignees, one group; always shown, first in the list.
  { key: 'people',   place: 'list',   order: 0,  filled: always, enabled: always, editable: edit },
  // Where it belongs (10s)…
  { key: 'type',     place: 'list',   order: 10, filled: t => has(t.content_type_label), enabled: (_t, c) => on(c, 'type'), editable: edit },
  { key: 'project',  place: 'list',   order: 11, filled: t => has(t.project_id) || has(t.project?.name), enabled: always, editable: edit },
  { key: 'pillar',   place: 'list',   order: 12, filled: t => has(t.pillar_id), enabled: t => has(t.project_id), editable: (_t, c) => c.canEdit && !!c.hasPillars },
  // A plan step is set from the plan, never from here: it shows when there is one.
  { key: 'planstep', place: 'list',   order: 13, filled: t => has(t.plan_step?.name), enabled: always, editable: () => false },
  { key: 'cover',    place: 'list',   order: 14, filled: t => has(t.cover_image_url), enabled: (_t, c) => on(c, 'covers'), editable: edit },
  // …then dates and the rest (20s).
  { key: 'publish',  place: 'list',   order: 20, filled: t => has(t.publish_date), enabled: always, editable: edit },
  { key: 'start',    place: 'list',   order: 21, filled: t => has(t.start_date), enabled: (_t, c) => on(c, 'start'), editable: edit },
  { key: 'repeat',   place: 'list',   order: 22, filled: t => has(t.repeat_rule_id), enabled: t => !t.parent_task_id, editable: edit },
  { key: 'tags',     place: 'list',   order: 23, filled: t => has(t.tag_ids), enabled: (_t, c) => on(c, 'tags'), editable: edit },
  { key: 'spaces',   place: 'subtle', order: 0,  filled: always, enabled: always, editable: edit },
  { key: 'stageSince', place: 'fact', order: 0,  filled: always, enabled: always, editable: () => false },
  { key: 'pipeline', place: 'fact',   order: 1,  filled: always, enabled: always, editable: () => false },
  { key: 'created',  place: 'fact',   order: 2,  filled: always, enabled: always, editable: () => false },
  { key: 'hours',    place: 'hidden', order: 0,  filled: t => (t.hours_estimate ?? 0) > 0, enabled: always, editable: () => false },
  { key: 'platform', place: 'hidden', order: 0,  filled: t => has(t.platform), enabled: () => false, editable: () => false },
]

/** A Space field placed in the panel's top rows (e.g. Channels), as a list row after the built-ins. */
export interface SpaceFieldEntry { id: string; filled: boolean }

export function spaceFieldProps(entries: readonly SpaceFieldEntry[]): TaskProp[] {
  return entries.map((e, i) => ({
    key: `cf:${e.id}`, place: 'list' as const, order: 100 + i,
    filled: () => e.filled, enabled: always, editable: edit,
  }))
}

export function placeOf(key: string, props: readonly TaskProp[] = TASK_PROPS): TaskPlace | null {
  if (key.startsWith('cf:')) return 'list'
  return props.find(p => p.key === key)?.place ?? null
}

const byOrder = (a: TaskProp, b: TaskProp) => a.order - b.order

/** The list rows to draw: People, then every enabled property that is filled or was just added. */
export function listRows(props: readonly TaskProp[], task: PropTask, ctx: PropCtx, justAdded: ReadonlySet<string> = new Set()): string[] {
  return props.filter(p => p.place === 'list' && p.enabled(task, ctx) && (p.filled(task, ctx) || justAdded.has(p.key)))
    .sort(byOrder).map(p => p.key)
}

/** What "＋ Add a field" offers: enabled, editable, empty and not already added. Needed ones first. */
export function addable(props: readonly TaskProp[], task: PropTask, ctx: PropCtx, justAdded: ReadonlySet<string> = new Set(), needed: ReadonlySet<string> = new Set()): string[] {
  if (!ctx.canEdit) return []
  const keys = props.filter(p => p.place === 'list' && p.enabled(task, ctx) && p.editable(task, ctx) && !p.filled(task, ctx) && !justAdded.has(p.key))
    .sort(byOrder).map(p => p.key)
  return [...keys.filter(k => needed.has(k)), ...keys.filter(k => !needed.has(k))]
}

/** Whether a title or quiet-line control shows at all (e.g. the flag when priorities are off). */
export function shows(key: string, task: PropTask, ctx: PropCtx, props: readonly TaskProp[] = TASK_PROPS): boolean {
  const p = props.find(x => x.key === key)
  return !!p && p.place !== 'hidden' && p.enabled(task, ctx)
}

// ─── Needed next (spec 023 "required from", research R4) ────────────────────


/** A Space or type field as the needed-next rule sees it. Built-ins never carry `requiredFrom`. */
export interface NeedEntry { id: string; name: string; requiredFrom: string | null; empty: boolean }

/**
 * The required fields still empty before the task's next stage: those whose
 * `requiredFrom` is the next stage or any stage before it in the task's pipeline.
 * Optional fields (no `requiredFrom`, e.g. Cover image) are never needed.
 */
export function neededFor<E extends NeedEntry>(entries: readonly E[], status: string, nineStage: boolean): { next: StageId | null; fields: E[] } {
  const next = nextStageId(status as StageId, nineStage)
  if (!next) return { next: null, fields: [] }
  const path: readonly string[] = nineStage ? NINE_STAGE : EIGHT_STAGE
  const upTo = path.indexOf(next)
  return {
    next,
    fields: entries.filter(e => e.empty && !!e.requiredFrom && path.indexOf(e.requiredFrom) !== -1 && path.indexOf(e.requiredFrom) <= upTo),
  }
}
