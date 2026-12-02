'use server'

/**
 * Shows in (spec 021 US1/US6, contracts/server-actions.md): adding a task to a
 * team Space by hand, removing it, and the hand-off. A Space only lists a
 * task; removing it changes nothing else (FR-032).
 */
import { syncStageOwners } from '@/lib/stage-owner-server'
import { MEDIA_BOARDS, spaceForBoard } from '@/lib/media'
import { dropStaleSubStages, requiredGate, requiredRefusal } from '@/lib/media-server'
import { addAssignee } from '@/lib/needs-linked-task'
import { defaultAssigneeFor, type SpaceLike } from '@/lib/spaces'
import type { MediaBoard } from '@/types/index'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import { canActOn } from '@/lib/task-access'
import { allowedStages, holdsStage } from '@/lib/stage-moves'
import { NINE_STAGE, EIGHT_STAGE } from '@/lib/stage-meta'
import { isProduction } from '@/lib/spaces'
import { addAssigneeSpaces, addSpaces, loadSpaceContext } from '@/lib/spaces-server'
import { notify, follow, notifyAfter } from '@/lib/notify/notify'
import type { MoveTaskResult, StageId } from '@/types/index'
import { withAssignees } from '@/lib/assignees-server'
import { assigneeIds } from '@/lib/mappers'

type Result = { success: true } | { success: false; error: string }

function revalidateTaskViews() {
  revalidatePath('/', 'layout')
}

export async function addTaskSpace(taskId: string, spaceId: string): Promise<Result> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { task_owner_id: true, assignee_id: true } })
  if (!task) return { success: false, error: 'not_found' }
  if (!canActOn(task, member)) return { success: false, error: 'not_authorized' }
  const space = await prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { archived_at: true } })
  if (!space || space.archived_at) return { success: false, error: 'not_found' }
  await prisma.taskSpace.upsert({
    where: { task_id_space_id: { task_id: taskId, space_id: spaceId } },
    update: {},
    create: { task_id: taskId, space_id: spaceId, added_via: 'manual', added_by: member.id },
  })
  revalidateTaskViews()
  return { success: true }
}

/**
 * Owner, 30 Nov 2026: the bulk bar's Space choice. Adds the selected tasks to a Space, or takes them off it.
 * Each task is checked as an edit is (owner, any assignee, admins, superusers); the rest are counted as
 * refused. A task is never taken off its last Space (it would show on no board): those are counted as kept.
 */
export async function bulkSetTaskSpace(
  taskIds: string[], spaceId: string, op: 'add' | 'remove',
): Promise<{ success: boolean; changed: number; refused: number; kept: number; error?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, changed: 0, refused: 0, kept: 0, error: 'not_authenticated' }
  const space = await prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { archived_at: true } })
  if (!space || space.archived_at) return { success: false, changed: 0, refused: 0, kept: 0, error: 'not_found' }
  const tasks = await prisma.task.findMany({
    where: { id: { in: taskIds.slice(0, 1000) } },
    select: { id: true, task_owner_id: true, assignee_id: true, assignees: { select: { member_id: true, position: true } }, spaces: { select: { space_id: true } } },
  })
  let changed = 0, refused = 0, kept = 0
  for (const t of tasks) {
    if (!canActOn({ ...t, assignee_ids: assigneeIds(t.assignee_id, t.assignees) }, member)) { refused++; continue }
    const has = t.spaces.some(s => s.space_id === spaceId)
    if (op === 'add') {
      if (has) continue
      await prisma.taskSpace.create({ data: { task_id: t.id, space_id: spaceId, added_via: 'manual', added_by: member.id } })
      changed++
    } else {
      if (!has) continue
      if (t.spaces.length <= 1) { kept++; continue }
      await prisma.taskSpace.deleteMany({ where: { task_id: t.id, space_id: spaceId } })
      changed++
    }
  }
  revalidateTaskViews()
  return { success: true, changed, refused, kept }
}

export async function removeTaskSpace(taskId: string, spaceId: string): Promise<Result> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { task_owner_id: true, assignee_id: true } })
  if (!task) return { success: false, error: 'not_found' }
  if (!canActOn(task, member)) return { success: false, error: 'not_authorized' }
  await prisma.taskSpace.deleteMany({ where: { task_id: taskId, space_id: spaceId } })
  revalidateTaskViews()
  return { success: true }
}

/**
 * The hand-off (spec 022 R5; owner's decision of 25 Nov 2026): a content task's first move into
 * Ready For Design puts the task itself on the chosen boards (Design, Video) — nothing is copied. It
 * stays in Content with all its history. Each board's person (skipped → that board Space's default
 * assignee) is added to the task's assignees; the lead doesn't change.
 */
export async function handOff(
  taskId: string,
  input: { target: StageId; links: { spaceId: string; assigneeId: string | null }[] },
): Promise<MoveTaskResult> {
  const member = await getSessionMember()
  if (!member) return { success: false, shouldCelebrate: false, error: 'not_authenticated' }
  const found = await prisma.task.findUnique({ where: { id: taskId } })
  const task = found ? await withAssignees(found) : null
  if (!task) return { success: false, shouldCelebrate: false, error: 'not_found' }
  if (task.dropped_at || task.media_board) return { success: false, shouldCelebrate: false, error: 'invalid' }

  const path = task.nine_stage ? NINE_STAGE : EIGHT_STAGE
  const fromIdx = path.indexOf(task.status as StageId)
  const toIdx = path.indexOf(input.target)
  if (toIdx === -1) return { success: false, shouldCelebrate: false, error: 'stage_not_in_pipeline' }
  if (!allowedStages(task, member).includes(input.target)) return { success: false, shouldCelebrate: false, error: 'not_authorized' }
  // Spec 023/024: the hand-off is a move like any other — fields required by then must be filled.
  const need = await requiredGate(task, 'r-design')
  if (need) return { success: false, shouldCelebrate: false, ...requiredRefusal(need) }

  const ctx = await loadSpaceContext()
  const links = (input.links ?? []).filter((l, i, all) => all.findIndex(x => x.spaceId === l.spaceId) === i)
  const boardOf = (spaceId: string) => MEDIA_BOARDS.find(b => spaceForBoard(b, ctx.spaces as (SpaceLike & { key: string; media_board?: string | null })[])?.id === spaceId)
  if (!links.length || links.some(l => !boardOf(l.spaceId))) return { success: false, shouldCelebrate: false, error: 'invalid' }
  // A person, when given, must be in that board's Space; none → its default assignee.
  const holders = await prisma.member.findMany({ select: { id: true, name: true, role: true } })
  const resolved: { board: MediaBoard; spaceId: string; assigneeId: string | null }[] = []
  for (const l of links) {
    if (l.assigneeId && !(ctx.members[l.spaceId] ?? []).includes(l.assigneeId)) return { success: false, shouldCelebrate: false, error: 'invalid' }
    const space = ctx.spaces.find(s => s.id === l.spaceId) as (SpaceLike & { default_assignee_role?: string | null }) | undefined
    resolved.push({ board: boardOf(l.spaceId)!, spaceId: l.spaceId, assigneeId: l.assigneeId ?? defaultAssigneeFor(space, holders, ctx.members[l.spaceId] ?? []) })
  }

  // Celebrate as setTaskStage would: progress, by whoever held the stage being left.
  const shouldCelebrate = holdsStage(task, member) && toIdx > fromIdx
  const added = await prisma.$transaction(async tx => {
    await tx.task.update({
      where: { id: taskId },
      data: { status: 'r-design', stage_date: new Date(), updated_at: new Date(), auto_linked_at: new Date() },
    })
    await addSpaces(tx, taskId, resolved.map(r => r.spaceId), 'handoff', member.id)
    const people: string[] = []
    for (const r of resolved) if (r.assigneeId && await addAssignee(tx, taskId, r.assigneeId)) people.push(r.assigneeId)
    return [...new Set(people)]
  })
  await dropStaleSubStages([taskId])
  // Spec 033 (US2): leaving a review stage for Ready For Design drops its auto-added owner.
  await syncStageOwners([taskId], member.id)
  await notifyAfter(async tx => {
    const out: string[] = []
    for (const who of added) {
      await follow(tx, taskId, who, { clearMute: true })
      out.push(...await notify(tx, { kind: 'assigned', actorId: member.id, taskId, assigneeId: who }))
    }
    out.push(...await notify(tx, { kind: 'task_moved_to_stage', actorId: member.id, taskId }))
    return out
  })

  revalidatePath('/board')
  revalidatePath('/overview')
  revalidateTaskViews()
  return { success: true, shouldCelebrate }
}
