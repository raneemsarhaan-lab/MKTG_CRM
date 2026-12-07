'use server'

/**
 * Team Spaces (spec 021, contracts/server-actions.md). Admin-only, each
 * action checking for itself (HANDOVER ground rule 9). Tasks never live in a
 * Space, so nothing here touches a task: deleting a Space removes only its
 * Shows in rows.
 */
import { syncSpaceBoardSort } from '@/lib/view-settings-server'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireAdmin, requireLead } from '@/lib/authz'
import { ALL_STAGES } from '@/lib/stage-meta'
import { resolveSettings, validateFlow, type FlowProblem, type SpaceSettings } from '@/lib/space-settings'
import { ownerSpaceFor, personOwnerOk } from '@/lib/stage-owner'
import { syncStageOwners } from '@/lib/stage-owner-server'
import { homeSpaceOf, loadSpacesWithSettings } from '@/lib/space-settings-server'
import { notify, notifyAfter } from '@/lib/notify/notify'
import type { TaskKind } from '@/types/index'

type Result<T = object> = ({ success: true } & T) | { success: false; error: string }

function revalidateSpaces(key?: string) {
  revalidatePath('/settings')
  revalidatePath('/', 'layout')
  if (key) revalidatePath(`/spaces/${key}`)
}

const COLOR = /^#[0-9a-f]{6}$/i
const keyFrom = (name: string) =>
  name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'space'

export interface SpaceInput {
  name: string
  color: string
  is_production: boolean
  /** Spec 022: unused (every task is a pipeline task); kept so older callers compile. */
  default_kind?: TaskKind
  /** Spec 022 (R9): the role new tasks made in this Space go to; null for none. */
  default_assignee_role?: string | null
}

const cleanRole = (r: string | null | undefined) => (typeof r === 'string' && r.trim() ? r.trim().slice(0, 60) : null)

export async function createSpace(input: SpaceInput): Promise<Result<{ id: string; key: string }>> {
  const auth = await requireAdmin()
  if (auth.error) return { success: false, error: auth.error }
  const name = input.name.trim()
  if (!name || name.length > 60 || !COLOR.test(input.color)) return { success: false, error: 'invalid' }
  let key = keyFrom(name)
  for (let n = 2; await prisma.teamSpace.findUnique({ where: { key } }); n++) key = `${keyFrom(name)}-${n}`
  const last = await prisma.teamSpace.aggregate({ _max: { sort_order: true } })
  const row = await prisma.teamSpace.create({
    data: {
      key, name, color: input.color, is_production: !!input.is_production,
      default_assignee_role: cleanRole(input.default_assignee_role),
      sort_order: (last._max.sort_order ?? -1) + 1,
    },
  })
  revalidateSpaces(row.key)
  return { success: true, id: row.id, key: row.key }
}

export async function updateSpace(id: string, patch: Partial<SpaceInput & { sort_order: number }>): Promise<Result> {
  const auth = await requireLead()
  if (auth.error) return { success: false, error: auth.error }
  const data: Record<string, unknown> = { updated_at: new Date() }
  if (patch.name !== undefined) {
    const name = patch.name.trim()
    if (!name || name.length > 60) return { success: false, error: 'invalid' }
    data.name = name
  }
  if (patch.color !== undefined) {
    if (!COLOR.test(patch.color)) return { success: false, error: 'invalid' }
    data.color = patch.color
  }
  if (patch.is_production !== undefined) data.is_production = !!patch.is_production
  // Spec 022: applies to tasks created from now on.
  if (patch.default_assignee_role !== undefined) data.default_assignee_role = cleanRole(patch.default_assignee_role)
  if (patch.sort_order !== undefined) data.sort_order = Math.trunc(patch.sort_order)
  const row = await prisma.teamSpace.update({ where: { id }, data }).catch(() => null)
  if (!row) return { success: false, error: 'not_found' }
  revalidateSpaces(row.key)
  return { success: true }
}

/** Replace a Space's members. */
export async function setSpaceMembers(id: string, memberIds: string[]): Promise<Result> {
  const auth = await requireLead()
  if (auth.error) return { success: false, error: auth.error }
  const space = await prisma.teamSpace.findUnique({ where: { id } })
  if (!space) return { success: false, error: 'not_found' }
  const ids = [...new Set(memberIds)]
  const known = await prisma.member.count({ where: { id: { in: ids } } })
  if (known !== ids.length) return { success: false, error: 'invalid' }
  await prisma.$transaction([
    prisma.teamSpaceMember.deleteMany({ where: { space_id: id, member_id: { notIn: ids } } }),
    prisma.teamSpaceMember.createMany({ data: ids.map(member_id => ({ space_id: id, member_id })), skipDuplicates: true }),
  ])
  revalidateSpaces(space.key)
  return { success: true }
}

/**
 * Owner, 30 Nov 2026: a member's Spaces, set from Settings › Team (their title ticks its Spaces there).
 * Only live Spaces are touched; an archived Space keeps its members.
 */
export async function setMemberSpaces(memberId: string, spaceIds: string[]): Promise<Result> {
  const auth = await requireAdmin()
  if (auth.error) return { success: false, error: auth.error }
  const member = await prisma.member.findUnique({ where: { id: memberId }, select: { id: true } })
  if (!member) return { success: false, error: 'not_found' }
  const live = (await prisma.teamSpace.findMany({ where: { archived_at: null }, select: { id: true, key: true } }))
  const liveIds = new Set(live.map(sp => sp.id))
  const ids = [...new Set(spaceIds)].filter(id => liveIds.has(id))
  await prisma.$transaction([
    prisma.teamSpaceMember.deleteMany({ where: { member_id: memberId, space_id: { in: [...liveIds].filter(id => !ids.includes(id)) } } }),
    prisma.teamSpaceMember.createMany({ data: ids.map(space_id => ({ space_id, member_id: memberId })), skipDuplicates: true }),
  ])
  for (const sp of live) revalidateSpaces(sp.key)
  return { success: true }
}

export async function archiveSpace(id: string): Promise<Result> {
  const auth = await requireAdmin()
  if (auth.error) return { success: false, error: auth.error }
  const row = await prisma.teamSpace.update({ where: { id }, data: { archived_at: new Date() } }).catch(() => null)
  if (!row) return { success: false, error: 'not_found' }
  revalidateSpaces(row.key)
  return { success: true }
}

export async function restoreSpace(id: string): Promise<Result> {
  const auth = await requireAdmin()
  if (auth.error) return { success: false, error: auth.error }
  const row = await prisma.teamSpace.update({ where: { id }, data: { archived_at: null } }).catch(() => null)
  if (!row) return { success: false, error: 'not_found' }
  revalidateSpaces(row.key)
  return { success: true }
}

/** Only an archived Space, and only with its name typed back (FR-004). Tasks stay in their brands. */
export async function deleteSpace(id: string, confirmName: string): Promise<Result> {
  const auth = await requireAdmin()
  if (auth.error) return { success: false, error: auth.error }
  const space = await prisma.teamSpace.findUnique({ where: { id } })
  if (!space) return { success: false, error: 'not_found' }
  if (!space.archived_at) return { success: false, error: 'not_archived' }
  if (confirmName.trim() !== space.name) return { success: false, error: 'confirm' }
  await prisma.teamSpace.delete({ where: { id } })
  revalidateSpaces()
  return { success: true }
}

/** Every Space, archived included, with members — for Settings. */
export async function listSpacesForSettings(): Promise<Result<{
  spaces: { id: string; key: string; name: string; color: string; is_production: boolean; default_assignee_role: string | null; archived: boolean; memberIds: string[]; media_board: string | null; settings: SpaceSettings }[]
}>> {
  const auth = await requireLead()
  if (auth.error) return { success: false, error: auth.error }
  const rows = await prisma.teamSpace.findMany({ orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }], include: { members: { select: { member_id: true } } } })
  return {
    success: true,
    spaces: rows.map(r => ({
      id: r.id, key: r.key, name: r.name, color: r.color, is_production: r.is_production,
      default_assignee_role: r.default_assignee_role ?? null, archived: !!r.archived_at, memberIds: r.members.map(m => m.member_id),
      media_board: r.media_board ?? null, settings: resolveSettings(r.key, r.settings),
    })),
  }
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object | null ? DeepPartial<NonNullable<T[K]>> | null : T[K] }
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** Merge a patch into stored settings: objects merge key by key (a null or array replaces). `fields` rules replace per field. */
function merge(base: Record<string, unknown>, patch: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const out = { ...base }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue
    out[k] = isObj(v) && isObj(base[k]) && depth < 2 && k !== 'new_label' ? merge(base[k] as Record<string, unknown>, v, depth + 1) : v
  }
  return out
}

/**
 * Spec 024: save part of a Space's settings (admins and superusers). The patch
 * is merged into what is stored, checked, and stored whole. A flow that doesn't
 * hold together is refused with what is wrong.
 */
export async function updateSpaceSettings(id: string, patch: DeepPartial<SpaceSettings>): Promise<Result | { success: false; error: 'invalid_flow'; problems: FlowProblem[] }> {
  const auth = await requireLead()
  if (auth.error) return { success: false, error: auth.error }
  const space = await prisma.teamSpace.findUnique({ where: { id } })
  if (!space) return { success: false, error: 'not_found' }
  if (!isObj(patch)) return { success: false, error: 'invalid' }
  const stored = isObj(space.settings) ? space.settings as Record<string, unknown> : {}
  // Start from the full current settings so a partial patch never drops a default.
  const current = resolveSettings(space.key, stored) as unknown as Record<string, unknown>
  const next = resolveSettings(space.key, merge(current, patch as Record<string, unknown>))
  const problems = validateFlow(next.flow)
  if (problems.length) return { success: false, error: 'invalid_flow', problems }
  // Hand-off targets must be live Spaces; a media board never starts before Ready For Design.
  const keys = new Set((await prisma.teamSpace.findMany({ where: { archived_at: null }, select: { key: true } })).map(s => s.key))
  next.flow.handoff_to = next.flow.handoff_to.filter(k => keys.has(k) && k !== space.key)
  if (next.flow.handoff && !next.flow.handoff_to.length) return { success: false, error: 'invalid_flow', problems: ['handoff_no_target'] }
  if (space.media_board && ALL_STAGES.indexOf(next.flow.start) < ALL_STAGES.indexOf('r-design')) return { success: false, error: 'invalid_flow', problems: ['handoff_outside'] }
  if (next.allowed_types.length && next.default_type && !next.allowed_types.includes(next.default_type)) next.default_type = next.allowed_types[0]
  // Spec 038: a stage's owner must still be on the team, see the Space, and (review stages) be allowed to approve it.
  const pickedPeople = Object.entries(((patch as { rules?: { people?: Record<string, unknown> } }).rules?.people) ?? {}).filter(([, v]) => typeof v === 'string')
  if (pickedPeople.length) {
    const [members, spaceMemberIds] = await Promise.all([
      prisma.member.findMany({ select: { id: true, name: true, role: true, access: true } }),
      prisma.teamSpaceMember.findMany({ where: { space_id: id }, select: { member_id: true } }).then(r => r.map(x => x.member_id)),
    ])
    const access = { spaceMemberIds, everyone: next.visibility === 'everyone' }
    for (const [stage, who] of pickedPeople) {
      if (next.rules.people[stage as keyof typeof next.rules.people] !== who || !personOwnerOk(who as string, stage, next, members, access)) return { success: false, error: 'invalid_owner' }
    }
  }
  // The owner is a real member of the workspace, and of the Space (so its page and sheet open for them).
  if (next.owner_id && !(await prisma.member.findUnique({ where: { id: next.owner_id }, select: { id: true } }))) next.owner_id = null
  await prisma.teamSpace.update({ where: { id }, data: { settings: next as unknown as object, updated_at: new Date() } })
  // Spec 037 (FR-009): the Space default sort is also the Board's saved sort.
  const sortPatch = (patch as { views?: { sort?: unknown } }).views?.sort
  if (typeof sortPatch === 'string' && auth.member) await syncSpaceBoardSort(id, next.views.sort, auth.member.id)
  if (next.owner_id) await prisma.teamSpaceMember.createMany({ data: [{ space_id: id, member_id: next.owner_id }], skipDuplicates: true })
  revalidateSpaces(space.key)
  return { success: true }
}

// ─── Spec 038: apply a stage's owner to the tasks already in that stage ─────────

/** The open tasks sitting in `stage` whose stage owner comes from this Space (ownerSpaceFor). */
async function tasksInStage(spaceId: string, stage: string): Promise<string[]> {
  const rows = await prisma.task.findMany({
    // Every open task in the stage; only those whose home Space is this one (a media task: its board's Space) count.
    where: { status: stage, dropped_at: null, NOT: { kind: 'simple' } },
    select: { id: true },
  })
  const spaces = await loadSpacesWithSettings()
  const links = await prisma.taskSpace.findMany({ where: { task_id: { in: rows.map(r => r.id) } }, select: { task_id: true, space_id: true } })
  const out: string[] = []
  for (const r of rows) {
    const linked = links.filter(l => l.task_id === r.id).map(l => spaces.find(s => s.id === l.space_id)).filter((s): s is (typeof spaces)[number] => !!s)
    if (ownerSpaceFor(await homeSpaceOf(r.id, prisma, spaces), linked, stage)?.id === spaceId) out.push(r.id)
  }
  return out
}

/** How many tasks are in the stage now, and what applying its owner would change (nothing is written). */
export async function previewStageOwner(spaceId: string, stage: string): Promise<Result<{ tasks: number; adds: number; removes: number }>> {
  const auth = await requireLead()
  if (auth.error || !auth.member) return { success: false, error: auth.error ?? 'not_authorized' }
  if (!ALL_STAGES.includes(stage as never)) return { success: false, error: 'invalid' }
  const ids = await tasksInStage(spaceId, stage)
  const r = await syncStageOwners(ids, auth.member.id, { dryRun: true })
  return { success: true, tasks: ids.length, adds: r.added.length, removes: r.removed }
}

/** Apply the stage's owner to its tasks now: quiet per task, one summary notification per person added. */
export async function applyStageOwner(spaceId: string, stage: string): Promise<Result<{ added: number; removed: number }>> {
  const auth = await requireLead()
  if (auth.error || !auth.member) return { success: false, error: auth.error ?? 'not_authorized' }
  if (!ALL_STAGES.includes(stage as never)) return { success: false, error: 'invalid' }
  const ids = await tasksInStage(spaceId, stage)
  const r = await syncStageOwners(ids, auth.member.id, { quiet: true })
  const byPerson = new Map<string, string[]>()
  for (const a of r.added) byPerson.set(a.memberId, [...(byPerson.get(a.memberId) ?? []), a.taskId])
  for (const [memberId, taskIds] of byPerson) {
    if (memberId === auth.member.id) continue
    const actorId = auth.member.id
    await notifyAfter(tx => notify(tx, { kind: 'assigned', actorId, taskId: taskIds[0], assigneeId: memberId, bulkCount: taskIds.length }))
  }
  revalidatePath('/', 'layout')
  return { success: true, added: r.added.length, removed: r.removed }
}
