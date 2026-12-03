'use server'

/**
 * Spec 034 (R5, T025): what the task panel loads when it opens. Board data carries a comment count instead
 * of the comments, and no description (src/lib/board-data.ts); this brings both for one task.
 * Every signed-in member received every task's comments and description before spec 034, so the same
 * check — signed in — is kept: nothing is shown to anyone who couldn't see it already.
 */
import { getSessionMember } from '@/lib/authz'
import { prisma } from '@/lib/prisma'
import { mapComment } from '@/lib/mappers'
import type { TaskDetail } from '@/types/index'

export async function loadTaskDetail(taskId: string): Promise<{ success: true; detail: TaskDetail } | { success: false; error: 'not_authenticated' | 'not_found' }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  if (typeof taskId !== 'string' || !/^[0-9a-f-]{36}$/i.test(taskId)) return { success: false, error: 'not_found' }
  const [task, comments] = await Promise.all([
    prisma.task.findUnique({ where: { id: taskId }, select: { id: true, description: true, description_mentions: true } }),
    prisma.taskComment.findMany({ where: { task_id: taskId }, include: { author: true }, orderBy: { created_at: 'asc' } }),
  ])
  if (!task) return { success: false, error: 'not_found' }
  return {
    success: true,
    detail: {
      id: task.id,
      description: task.description ?? null,
      description_mentions: (task.description_mentions ?? []) as string[],
      comments: comments.map(mapComment),
    },
  }
}
