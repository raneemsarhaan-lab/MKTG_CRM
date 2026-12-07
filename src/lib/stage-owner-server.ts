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
import { homeSpaceOf, loadSpacesWithSettings } from '@/lib/space-settings-server'
import { assigneeIds } from '@/lib/mappers'
import { ownerFor, ownerSpaceFor, syncPlan } from '@/lib/stage-owner'
import { notify, notifyAfter } from '@/lib/notify/notify'

/**
 * Spec 038: `addOnly` (the release step for existing tasks) never removes anyone; `quiet` sends no per-task
 * "assigned" notification, so a caller applying an owner to many tasks can send one summary instead.
 */
export interface SyncOpts { addOnly?: boolean; quiet?: boolean; dryRun?: boolean }
export interface SyncResult { added: { memberId: string; taskId: string; stage: string; spaceId: string | null }[]; removed: number }

export async function syncStageOwners(taskIds: (string | null | undefined)[], actorId: string, opts: SyncOpts = {}): Promise<SyncResult> {
  const out: SyncResult = { added: [], removed: 0 }
  const ids = [...new Set(taskIds.filter((x): x is string => !!x))]
  if (!ids.length) return out
  try {
    const [members, spaces] = await Promise.all([
      prisma.member.findMany({ select: { id: true, name: true, role: true, access: true } }),
      loadSpacesWithSettings(),
    ])
    const spaceMembers = new Map<string, string[]>()
    for (const id of ids) {
      const task = await prisma.task.findUnique({ where: { id }, select: { id: true, status: true, assignee_id: true, kind: true, dropped_at: true } })
      if (!task || task.kind === 'simple' || task.dropped_at) continue
      // Spec 038: the Space that owns the task's current stage (its home, or another of its Spaces that does).
      const linked = (await prisma.taskSpace.findMany({ where: { task_id: id }, select: { space_id: true } })).map(r => spaces.find(s => s.id === r.space_id)).filter((s): s is (typeof spaces)[number] => !!s)
      const home = ownerSpaceFor(await homeSpaceOf(id, prisma, spaces), linked, task.status)
      if (home && !spaceMembers.has(home.id)) spaceMembers.set(home.id, (await prisma.teamSpaceMember.findMany({ where: { space_id: home.id }, select: { member_id: true } })).map(r => r.member_id))
      const spaceMemberIds = home ? spaceMembers.get(home.id)! : []
      // Spec 038: the Space's person for this stage, else the role rule (spec 033), else nobody.
      const ownerId = ownerFor(task.status, home?.settings, members, { spaceMemberIds, everyone: home?.settings.visibility === 'everyone' })
      const rows = await prisma.taskAssignee.findMany({ where: { task_id: id }, select: { member_id: true, position: true, via_stage: true } })
      const via = new Map(rows.map(r => [r.member_id, r.via_stage]))
      const assignees = assigneeIds(task.assignee_id, rows).map(m => ({ id: m, via_stage: via.get(m) ?? null }))
      const plan = syncPlan({ assignees, to: task.status, ownerId, addOnly: opts.addOnly })
      if (!plan.add && !plan.remove.length && !plan.retag) continue
      if (plan.add) out.added.push({ memberId: plan.add.id, taskId: id, stage: task.status, spaceId: home?.id ?? null })
      out.removed += plan.remove.length
      if (opts.dryRun) continue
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
      if (plan.add && plan.add.id !== actorId && !opts.quiet) {
        const added = plan.add.id
        await notifyAfter(tx => notify(tx, { kind: 'assigned', actorId, taskId: id, assigneeId: added }))
      }
    }
  } catch (e) {
    console.error('[stage-owner] sync failed', e)
  }
  return out
}
