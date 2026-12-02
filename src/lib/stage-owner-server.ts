/**
 * Spec 033 (US2): the stage owner joins a task while it's in their stage.
 *
 * Server-only helper (not a client-callable action): after any move, `syncStageOwners`
 * looks at each task's current stage and applies the pure `syncPlan`
 * (src/lib/stage-owner.ts) — the stage's owner is added (and told), and whoever another
 * stage's rule added is removed. Stateless and idempotent, so every move path can call
 * it. It never blocks a move: errors are logged.
 */
import { prisma } from '@/lib/prisma'
import { homeSpaceOf } from '@/lib/space-settings-server'
import { assigneeIds } from '@/lib/mappers'
import { holderOf, ownerRoleFor, syncPlan } from '@/lib/stage-owner'
import { notify, notifyAfter } from '@/lib/notify/notify'

export async function syncStageOwners(taskIds: (string | null | undefined)[], actorId: string): Promise<void> {
  const ids = [...new Set(taskIds.filter((x): x is string => !!x))]
  if (!ids.length) return
  try {
    const members = await prisma.member.findMany({ select: { id: true, name: true, role: true } })
    for (const id of ids) {
      const task = await prisma.task.findUnique({ where: { id }, select: { id: true, status: true, assignee_id: true, kind: true, dropped_at: true } })
      if (!task || task.kind === 'simple' || task.dropped_at) continue
      const home = await homeSpaceOf(id)
      const role = ownerRoleFor(task.status, home?.settings)
      const spaceMemberIds = home ? (await prisma.teamSpaceMember.findMany({ where: { space_id: home.id }, select: { member_id: true } })).map(r => r.member_id) : []
      const ownerId = holderOf(role, members, spaceMemberIds)
      const rows = await prisma.taskAssignee.findMany({ where: { task_id: id }, select: { member_id: true, position: true, via_stage: true } })
      const via = new Map(rows.map(r => [r.member_id, r.via_stage]))
      const assignees = assigneeIds(task.assignee_id, rows).map(m => ({ id: m, via_stage: via.get(m) ?? null }))
      const plan = syncPlan({ assignees, to: task.status, ownerId })
      if (!plan.add && !plan.remove.length && !plan.retag) continue
      await prisma.$transaction(async tx => {
        if (plan.remove.length) await tx.taskAssignee.deleteMany({ where: { task_id: id, member_id: { in: plan.remove } } })
        if (plan.retag) await tx.taskAssignee.updateMany({ where: { task_id: id, member_id: plan.retag }, data: { via_stage: task.status } })
        if (plan.add) {
          // A task whose lead has no row of its own gets one first, so the lead stays first.
          if (task.assignee_id && !rows.some(r => r.member_id === task.assignee_id)) {
            await tx.taskAssignee.create({ data: { task_id: id, member_id: task.assignee_id, position: 0 } })
          }
          const last = rows.reduce((n, r) => Math.max(n, r.position), 0)
          await tx.taskAssignee.create({ data: { task_id: id, member_id: plan.add.id, position: last + 1, via_stage: plan.add.via_stage } })
        }
      })
      if (plan.add && plan.add.id !== actorId) {
        const added = plan.add.id
        await notifyAfter(tx => notify(tx, { kind: 'assigned', actorId, taskId: id, assigneeId: added }))
      }
    }
  } catch (e) {
    console.error('[stage-owner] sync failed', e)
  }
}
