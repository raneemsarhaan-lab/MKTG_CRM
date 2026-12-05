/**
 * Spec 036 (T004, research R4): a page's board data built from the workspace copy, exactly as
 * `loadBoardData(member, { scope })` builds it on the server: the same keys, the same tasks in the same
 * order, the per-task lists narrowed to them, the Space rows packed, and the index of every other task.
 * scripts/spaces-lab/copy-equal.ts checks it against the server for every page.
 */
import type { BoardScope } from '@/lib/board-data'
import { packTaskSpaces } from '@/lib/board-hydrate'
import { scopeTaskIds, type ScopeRow, type ScopeTask } from '@/lib/workspace/scope'
import type { Copy, TaskPiece } from '@/lib/workspace/pieces'

type Row = Record<string, unknown>

/** Due date first (undated last), then newest first: the server's order (`loadBoardData`). */
function byDue(a: TaskPiece, b: TaskPiece): number {
  const da = (a.t.due_date as string | undefined) ?? null, db = (b.t.due_date as string | undefined) ?? null
  if (da !== db) return da == null ? 1 : db == null ? -1 : da < db ? -1 : 1
  const ca = (a.t.created_at as string | undefined) ?? '', cb = (b.t.created_at as string | undefined) ?? ''
  return ca === cb ? 0 : ca > cb ? -1 : 1
}

/** What the scope rule reads from a task's piece. */
function scopeTask(id: string, p: TaskPiece): ScopeTask {
  const t = p.t
  return {
    id,
    brand_id: t.brand_id as string | undefined,
    content_task_id: t.content_task_id as string | undefined,
    parent_task_id: t.parent_task_id as string | undefined,
    task_owner_id: t.task_owner_id as string | undefined,
    assignee_id: t.assignee_id as string | undefined,
    assignee_ids: t.assignee_ids as string[] | undefined,
    follows: p.fo === 1,
    spaces: p.ts?.map(r => r[0]),
  }
}

const scopeRows = new WeakMap<Copy, ScopeTask[]>()

export function assembleBoard(copy: Copy, scope: BoardScope, memberId: string, at: { today: unknown; changeVersion: string | null }): Row {
  let rows = scopeRows.get(copy)
  if (!rows) { rows = [...copy.tasks].map(([id, p]) => scopeTask(id, p)); scopeRows.set(copy, rows) }
  const ids = scopeTaskIds(scope, memberId, rows, (copy.lists.contentRows ?? []) as ScopeRow[])
  const have = ids === null ? null : new Set(ids)
  const chosen: [string, TaskPiece][] = []
  for (const entry of copy.tasks) if (!have || have.has(entry[0])) chosen.push(entry)
  chosen.sort((a, b) => byDue(a[1], b[1]))

  const spaceRows: { task_id: string; space_id: string; added_via: string }[] = []
  const subStages: Row[] = [], fieldValues: Row[] = []
  const sheetValues: Record<string, Record<string, string>> = {}
  const linkedRowHeights: { content: Record<string, number>; video: Record<string, number>; byKey: Record<string, Record<string, number>> } = { content: {}, video: {}, byKey: {} }
  const snoozes: Record<string, string> = {}
  for (const [id, p] of chosen) {
    for (const [space_id, added_via] of p.ts ?? []) spaceRows.push({ task_id: id, space_id, added_via })
    for (const r of p.ss ?? []) subStages.push({ task_id: id, ...r })
    for (const r of p.fv ?? []) fieldValues.push({ task_id: id, ...r })
    for (const [col, v] of Object.entries(p.sv ?? {})) (sheetValues[col] ??= {})[id] = v
    for (const [kind, h] of Object.entries(p.rh ?? {})) {
      (linkedRowHeights.byKey[kind] ??= {})[id] = h
      if (kind === 'linked_content' || kind === 'linked_video') linkedRowHeights[kind === 'linked_video' ? 'video' : 'content'][id] = h
    }
    if (p.sz) snoozes[id] = p.sz
  }

  // Spec 034 (T011): a scoped page still reaches every other task's short row, newest first.
  let taskIndex: Row[] | null = null
  if (have) {
    const others: TaskPiece[] = []
    for (const [id, p] of copy.tasks) if (!have.has(id) && p.ix) others.push(p)
    others.sort((a, b) => { const ca = (a.t.created_at as string) ?? '', cb = (b.t.created_at as string) ?? ''; return ca === cb ? 0 : ca > cb ? -1 : 1 })
    taskIndex = others.map(p => p.ix as Row)
  }

  const inbox = copy.lists.inbox as Row
  return {
    ...copy.lists,
    initialTasks: chosen.map(([, p]) => p.t),
    fieldValues,
    taskSpaceStages: subStages,
    sheetValues,
    linkedRowHeights,
    taskSpaces: packTaskSpaces(spaceRows),
    inbox: { ...inbox, snoozes },
    today: at.today,
    scope,
    taskIndex,
    changeVersion: at.changeVersion,
  }
}
