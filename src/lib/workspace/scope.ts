/**
 * Spec 036 (T002): which tasks a page shows, worked out from the workspace copy in the browser.
 * The same rule as `scopedTaskIds` in src/lib/board-data.ts, which works it out with queries on the server;
 * scripts/spaces-lab/copy-equal.ts checks that both give the same tasks for every page.
 */
import type { BoardScope } from '@/lib/board-data'

/** What the rule reads from each task. Missing fields are empty (slim tasks leave empty fields out). */
export interface ScopeTask {
  id: string
  brand_id?: string | null
  content_task_id?: string | null
  parent_task_id?: string | null
  task_owner_id?: string | null
  assignee_id?: string | null
  assignee_ids?: string[]
  /** Does the member this copy is for follow the task? */
  follows?: boolean
  /** The Spaces the task shows in. */
  spaces?: string[]
}
export interface ScopeRow { task_id?: string | null; space_id?: string | null; sheet_id?: string | null }

/** The ids a scope shows, or null for every task. */
export function scopeTaskIds(scope: BoardScope, memberId: string, tasks: ScopeTask[], contentRows: ScopeRow[]): string[] | null {
  if (scope === 'all') return null
  const pick: (t: ScopeTask) => boolean =
    'space' in scope ? t => !!t.spaces?.includes(scope.space) && (!scope.brand || (t.brand_id || null) === scope.brand)
    : 'brand' in scope ? t => (t.brand_id || null) === scope.brand
    : t => t.task_owner_id === memberId || t.assignee_id === memberId || !!t.assignee_ids?.includes(memberId) || !!t.follows
  const ids = new Set<string>()
  for (const t of tasks) {
    if (!pick(t)) continue
    ids.add(t.id)
    if (t.content_task_id) ids.add(t.content_task_id)
    if (t.parent_task_id) ids.add(t.parent_task_id)
  }
  // A Space's sheet can hold rows for tasks in no Space (spec 026) and added tabs' rows; their tasks come too.
  if ('space' in scope) {
    for (const r of contentRows) if (r.task_id && (r.space_id === scope.space || !r.space_id || r.sheet_id)) ids.add(r.task_id)
  }
  // Linked tasks one step out, as on the server. A row can name a task that no longer exists; the server's
  // `where id in` drops it, and so does this.
  const known = new Set(tasks.map(t => t.id))
  if (ids.size) {
    for (const t of tasks) if ((t.content_task_id && ids.has(t.content_task_id)) || (t.parent_task_id && ids.has(t.parent_task_id))) ids.add(t.id)
  }
  return [...ids].filter(id => known.has(id))
}
