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

/** One task with its brand and people objects, taken from the lists by id. */
export function hydrateTask<T extends HydratableTask>(t: T, brands: Map<string, Ref>, members: Map<string, Ref>): T {
  const brand = t.brand === undefined && t.brand_id ? brands.get(t.brand_id) : undefined
  const owner = t.task_owner === undefined && t.task_owner_id ? members.get(t.task_owner_id) : undefined
  const lead = t.assignee === undefined && t.assignee_id ? members.get(t.assignee_id) : undefined
  if (!brand && !owner && !lead) return t
  return { ...t, ...(brand ? { brand } : {}), ...(owner ? { task_owner: owner } : {}), ...(lead ? { assignee: lead } : {}) }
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
