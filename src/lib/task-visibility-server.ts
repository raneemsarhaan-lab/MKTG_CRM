/**
 * UT-09 (28 Nov 2026): the task rule of src/lib/task-visibility.ts as a Prisma filter, for every server
 * search that lists tasks (workspace search, Choose a task / Add tasks… in sheets). Admins: no filter.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { openSpaceIds, seesEverything } from '@/lib/task-visibility'

export async function visibleTaskWhere(m: { id: string; access: string }): Promise<Prisma.TaskWhereInput> {
  if (seesEverything(m)) return {}
  const [spaces, mine] = await Promise.all([
    prisma.teamSpace.findMany({ select: { id: true, settings: true } }),
    prisma.teamSpaceMember.findMany({ where: { member_id: m.id }, select: { space_id: true, member_id: true } }),
  ])
  const open = openSpaceIds(m, spaces, mine)
  return { OR: [
    { spaces: { some: { space_id: { in: open } } } },
    { task_owner_id: m.id }, { assignee_id: m.id }, { assignees: { some: { member_id: m.id } } },
  ] }
}
