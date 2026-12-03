/**
 * Spec 034 (T008, R3): board data sends each task's brand and people by id only; the brand and member
 * records travel once, in `brands` and `members`. This puts the objects back on each task in the browser,
 * by reference, so every reader of `task.brand`, `task.task_owner` and `task.assignee` keeps working.
 *
 * Pure and client-safe. A field a task already carries is left alone. The result is memoised per data
 * object, so calling it on every render costs nothing.
 */
type Ref = { id: string }
type HydratableTask = {
  brand_id?: string | null; task_owner_id?: string | null; assignee_id?: string | null
  brand?: unknown; task_owner?: unknown; assignee?: unknown
}
type HydratableBoard = { initialTasks: HydratableTask[]; brands: Ref[]; members: Ref[]; taskSpaces?: unknown }

const done = new WeakMap<object, object>()

/**
 * Spec 034 follow-up: what each task field holds when it is empty. Board data leaves a field out when it
 * holds exactly this (about 40% of a Space's page data was empty values), and `hydrateTask` puts it back,
 * so every reader sees the same task as before. 'array' and 'object' mean an empty [] or {}; each task gets
 * its own copy back.
 */
export const TASK_BLANKS: Readonly<Record<string, null | '' | false | 'array' | 'object'>> = {
  brand_id: '', content_type_label: '', project_id: null, project: null, assignee_id: null, assignee_ids: 'array',
  tag_ids: 'array', assignee_hours: 'object', assignee_via: 'object', nine_stage: false, due_date: null,
  start_date: null, repeat_rule_id: null, publish_date: null, due_manual: false, media_board: null,
  content_task_id: null, auto_linked_at: null, migrated_simple: false, plan_step: null, parent_task_id: null,
  parent: null, subtasks: 'array', published_url: null, from_sheet: null, post_url: null, pillar_id: null,
  simple_status: null, dropped_at: null, clip: null, comments: 'array', attachments: 'array', stage_roles: null,
  space_sla_days: null,
}
const BLANK_KEYS = Object.keys(TASK_BLANKS)

function isBlank(v: unknown, b: (typeof TASK_BLANKS)[string]): boolean {
  if (b === 'array') return Array.isArray(v) && v.length === 0
  if (b === 'object') return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0
  return v === b
}

/**
 * Each attachment's fields that are empty when they hold null. An attachment also leaves out its `task_id`
 * (always its task's own id); `hydrateTask` puts all of these back. Imported files often carry neither a
 * size, a type nor a link role, and attachments were most of a Space page's task data.
 */
export const ATTACHMENT_BLANKS: Readonly<Record<string, null>> = { size_bytes: null, content_type: null, link_role: null }

function stripAttachment(a: Record<string, unknown>, taskId: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(a)) {
    if (v === undefined || (k === 'task_id' && v === taskId) || (k in ATTACHMENT_BLANKS && v === null)) continue
    out[k] = v
  }
  return out
}

/** The task without its empty fields (see `TASK_BLANKS`) and without fields set to undefined. Server side. */
export function stripBlanks<T extends object>(t: T): T {
  const out: Record<string, unknown> = {}
  const id = (t as { id?: unknown }).id
  for (const [k, v] of Object.entries(t)) {
    if (v === undefined) continue
    if (k in TASK_BLANKS && isBlank(v, TASK_BLANKS[k])) continue
    out[k] = k === 'attachments' && Array.isArray(v) ? v.map(a => (a && typeof a === 'object' ? stripAttachment(a, id) : a)) : v
  }
  return out as T
}

type Att = Record<string, unknown>
/** The task's attachments with their task id and empty fields back, or null when none was slimmed. */
function fullAttachments(t: { id?: unknown; attachments?: unknown }): Att[] | null {
  const list = t.attachments
  if (!Array.isArray(list) || !list.some(a => a && typeof a === 'object' && !('task_id' in a))) return null
  return list.map((a: Att) => (a && typeof a === 'object' && !('task_id' in a) ? { ...ATTACHMENT_BLANKS, task_id: t.id, ...a } : a))
}

/** One task with its empty fields restored and its brand and people objects taken from the lists by id. */
export function hydrateTask<T extends HydratableTask>(t: T, brands: Map<string, Ref>, members: Map<string, Ref>): T {
  let blanks: Record<string, unknown> | null = null
  for (const k of BLANK_KEYS) {
    if (k in t) continue
    const b = TASK_BLANKS[k]
    ;(blanks ??= {})[k] = b === 'array' ? [] : b === 'object' ? {} : b
  }
  const atts = fullAttachments(t as { id?: unknown; attachments?: unknown })
  const brandId = blanks && 'brand_id' in blanks ? '' : t.brand_id
  const brand = t.brand === undefined && brandId ? brands.get(brandId) : undefined
  const owner = t.task_owner === undefined && t.task_owner_id ? members.get(t.task_owner_id) : undefined
  const lead = t.assignee === undefined && t.assignee_id ? members.get(t.assignee_id) : undefined
  if (!blanks && !atts && !brand && !owner && !lead) return t
  return { ...blanks, ...t, ...(atts ? { attachments: atts } : {}), ...(brand ? { brand } : {}), ...(owner ? { task_owner: owner } : {}), ...(lead ? { assignee: lead } : {}) }
}

type SpaceRow = { task_id: string; space_id: string; added_via: string }
/**
 * Spec 034 follow-up: which Spaces each task shows in, packed for the page — the task ids in order, and for
 * each one the index of its Space and of how it was added in two short lists — instead of about 125 bytes of
 * keys and ids per row. `unpackTaskSpaces` gives back the same rows in the same order.
 */
export type PackedTaskSpaces = { packed: 1; spaces: string[]; vias: string[]; t: string[]; s: number[]; v: number[] }

export function packTaskSpaces(rows: SpaceRow[]): PackedTaskSpaces {
  const spaces: string[] = [], vias: string[] = []
  const si = new Map<string, number>(), vi = new Map<string, number>()
  const at = (list: string[], index: Map<string, number>, x: string) => index.get(x) ?? (index.set(x, list.length), list.push(x) - 1)
  return { packed: 1, spaces, vias, t: rows.map(r => r.task_id), s: rows.map(r => at(spaces, si, r.space_id)), v: rows.map(r => at(vias, vi, r.added_via)) }
}

const unpacked = new WeakMap<object, SpaceRow[]>()
/** The rows of a packed `taskSpaces` (rows already unpacked come back as they are). */
export function unpackTaskSpaces<R = SpaceRow>(x: unknown): R[] {
  if (!x || typeof x !== 'object' || Array.isArray(x) || (x as PackedTaskSpaces).packed !== 1) return (x ?? []) as R[]
  const hit = unpacked.get(x)
  if (hit) return hit as R[]
  const p = x as PackedTaskSpaces
  const rows = p.t.map((task_id, i) => ({ task_id, space_id: p.spaces[p.s[i]], added_via: p.vias[p.v[i]] }))
  unpacked.set(x, rows)
  return rows as R[]
}

/** The board data with every task's brand and people objects in place, and its Space rows unpacked. */
export function hydrateBoard<D extends HydratableBoard>(data: D): D {
  const hit = done.get(data) as D | undefined
  if (hit) return hit
  const brands = new Map(data.brands.map(b => [b.id, b]))
  const members = new Map(data.members.map(m => [m.id, m]))
  let changed = false
  const tasks = data.initialTasks.map(t => { const h = hydrateTask(t, brands, members); if (h !== t) changed = true; return h })
  const rows = data.taskSpaces === undefined ? undefined : unpackTaskSpaces(data.taskSpaces)
  const spacesChanged = rows !== undefined && (rows as unknown) !== data.taskSpaces
  const out = changed || spacesChanged ? { ...data, ...(changed ? { initialTasks: tasks } : {}), ...(spacesChanged ? { taskSpaces: rows } : {}) } : data
  done.set(data, out)
  return out
}

type IndexRow = { id: string; brand_id?: string | null }
const picks = new WeakMap<object, unknown[]>()

/**
 * Spec 034 (T011): every task a picker or a name lookup may need — the page's own tasks, then the
 * workspace's short index rows for the rest (`taskIndex`, sent only by scoped pages). On a page that
 * loaded every task this is just its tasks.
 */
export function pickableTasks<T extends { id: string }>(data: { initialTasks: T[]; taskIndex?: IndexRow[] | null; brands: Ref[] }): T[] {
  if (!data.taskIndex) return data.initialTasks
  const hit = picks.get(data) as T[] | undefined
  if (hit) return hit
  const have = new Set(data.initialTasks.map(t => t.id))
  const brands = new Map(data.brands.map(b => [b.id, b]))
  const rest = data.taskIndex.filter(r => !have.has(r.id)).map(r => (r.brand_id && brands.has(r.brand_id) ? { ...r, brand: brands.get(r.brand_id) } : r))
  const out = [...data.initialTasks, ...(rest as unknown as T[])]
  picks.set(data, out)
  return out
}
