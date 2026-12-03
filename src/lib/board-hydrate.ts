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
type HydratableBoard = { initialTasks: HydratableTask[]; brands: Ref[]; members: Ref[] }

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

/** The task without its empty fields (see `TASK_BLANKS`) and without fields set to undefined. Server side. */
export function stripBlanks<T extends object>(t: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(t)) {
    if (v === undefined) continue
    if (k in TASK_BLANKS && isBlank(v, TASK_BLANKS[k])) continue
    out[k] = v
  }
  return out as T
}

/** One task with its empty fields restored and its brand and people objects taken from the lists by id. */
export function hydrateTask<T extends HydratableTask>(t: T, brands: Map<string, Ref>, members: Map<string, Ref>): T {
  let blanks: Record<string, unknown> | null = null
  for (const k of BLANK_KEYS) {
    if (k in t) continue
    const b = TASK_BLANKS[k]
    ;(blanks ??= {})[k] = b === 'array' ? [] : b === 'object' ? {} : b
  }
  const brandId = blanks && 'brand_id' in blanks ? '' : t.brand_id
  const brand = t.brand === undefined && brandId ? brands.get(brandId) : undefined
  const owner = t.task_owner === undefined && t.task_owner_id ? members.get(t.task_owner_id) : undefined
  const lead = t.assignee === undefined && t.assignee_id ? members.get(t.assignee_id) : undefined
  if (!blanks && !brand && !owner && !lead) return t
  return { ...blanks, ...t, ...(brand ? { brand } : {}), ...(owner ? { task_owner: owner } : {}), ...(lead ? { assignee: lead } : {}) }
}

/** The board data with every task's brand and people objects in place. */
export function hydrateBoard<D extends HydratableBoard>(data: D): D {
  const hit = done.get(data) as D | undefined
  if (hit) return hit
  const brands = new Map(data.brands.map(b => [b.id, b]))
  const members = new Map(data.members.map(m => [m.id, m]))
  let changed = false
  const tasks = data.initialTasks.map(t => { const h = hydrateTask(t, brands, members); if (h !== t) changed = true; return h })
  const out = changed ? { ...data, initialTasks: tasks } : data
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
