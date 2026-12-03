'use server'

/**
 * Spec 034 (T011): a task a scoped page didn't load (opened from a notification, a link chip or a
 * ?task= address in another Space), with what its panel reads. See `loadTasksByIds` in board-data.
 */
import { getSessionMember } from '@/lib/authz'
import { loadTasksByIds } from '@/lib/board-data'

export type BoardTasksExtra = Awaited<ReturnType<typeof loadTasksByIds>>

export async function loadBoardTasks(ids: string[]): Promise<{ success: true; extra: BoardTasksExtra } | { success: false; error: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const clean = (Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id))
  if (!clean.length) return { success: true, extra: { tasks: [], taskSpaces: [], taskSpaceStages: [], fieldValues: [], sheetValues: [] } }
  return { success: true, extra: await loadTasksByIds(member, clean) }
}
