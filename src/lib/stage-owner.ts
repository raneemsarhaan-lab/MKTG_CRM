/**
 * Spec 033: the stage owner joins a task while it's in their stage, and special campaigns.
 *
 * Pure — no Prisma, no React. The server helper (src/actions/stage-owner.ts) applies
 * `syncPlan` inside each move's transaction; scripts/sheet-lab/pure.mjs checks the rules.
 */
import { STAGE_META } from '@/lib/stage-meta'
import { ownsStage, stageRoles, type SpaceSettings } from '@/lib/space-settings'
import type { StageId } from '@/types/index'

/** The role that owns a stage: the Space's rule (approver, else owner), else the pipeline's default. */
export function ownerRoleFor(stage: string, settings: SpaceSettings | null | undefined): string | null {
  return stageRoles(settings)?.[stage] ?? STAGE_META[stage as StageId]?.owner_role ?? null
}

/** One member who holds a role: a member of the task's Space first, then by name (as new tasks pick). */
export function holderOf(role: string | null, members: { id: string; name: string; role: string | null }[], spaceMemberIds: string[] = []): string | null {
  if (!role) return null
  const holders = members.filter(m => m.role === role).sort((a, b) => a.name.localeCompare(b.name))
  return (holders.find(m => spaceMemberIds.includes(m.id)) ?? holders[0])?.id ?? null
}

/** Who may see a task's Space (as route-access requireSpace): its members, admins, or everyone when it's open. */
export interface SpaceAccess { spaceMemberIds: string[]; everyone: boolean }
type OwnerMember = { id: string; name: string; role: string | null; access?: string | null }

/**
 * Spec 038: may this member be a stage's owner in this Space? They must still exist and see the Space, and for a
 * review stage they must be allowed to approve it (its role, or an admin or superuser).
 */
export function personOwnerOk(memberId: string, stage: string, settings: SpaceSettings | null | undefined, members: OwnerMember[], access: SpaceAccess): boolean {
  const m = members.find(x => x.id === memberId)
  if (!m) return false
  const lead = m.access === 'admin' || m.access === 'superuser'
  if (!(access.everyone || m.access === 'admin' || access.spaceMemberIds.includes(m.id))) return false
  if (isReviewStage(stage, settings)) return lead || m.role === ownerRoleFor(stage, settings)
  return true
}

/** A stage someone must approve: the pipeline's review stages, or a Space's approver rule. */
export function isReviewStage(stage: string, settings: SpaceSettings | null | undefined): boolean {
  return !!STAGE_META[stage as StageId]?.owner_role || !!settings?.rules.approvers[stage as StageId]
}

/**
 * Spec 038: the owner of a task's stage — the Space's person when they still qualify, else the role rule
 * (spec 033), else nobody.
 */
export function ownerFor(stage: string, settings: SpaceSettings | null | undefined, members: OwnerMember[], access: SpaceAccess): string | null {
  const person = settings?.rules.people?.[stage as StageId]
  if (person && personOwnerOk(person, stage, settings, members, access)) return person
  return holderOf(ownerRoleFor(stage, settings), members, access.spaceMemberIds)
}

/**
 * Spec 038: the Space whose stage owners apply to a task in `stage` — its home Space when that Space covers the
 * stage, else one of the task's other Spaces that does (a content task in D-In Progress: Design, after the hand-off),
 * else the home Space.
 */
export function ownerSpaceFor<S extends { id: string; settings: SpaceSettings; archived_at?: unknown }>(home: S | undefined, taskSpaces: S[], stage: string): S | undefined {
  if (home && ownsStage(home.settings.flow, stage)) return home
  return taskSpaces.find(s => !s.archived_at && s.id !== home?.id && ownsStage(s.settings.flow, stage)) ?? home
}

export interface AssigneeRow { id: string; via_stage: string | null }

/**
 * What the task's stage `to` means for its assignees. Stateless, so it is safe to run after any move,
 * from any path, any number of times:
 * - an assignee an owner rule added who doesn't own `to` is removed (another stage's, or `to`'s old owner: spec 038);
 * - `to`'s owner is added (via_stage = to) unless already assigned; if a stage added them, re-marked for `to`.
 * People added by hand (via_stage null) and the lead (first) are never removed.
 */
export function syncPlan(p: { assignees: AssigneeRow[]; to: string; ownerId: string | null; addOnly?: boolean }): { add: AssigneeRow | null; remove: string[]; retag: string | null } {
  // Spec 038 (R5): also whoever `to` added before but no longer owns it (the owner changed). `addOnly` (the
  // release step for existing tasks) never removes anyone.
  const remove = p.addOnly ? [] : p.assignees.filter((a, i) => i > 0 && !!a.via_stage && a.id !== p.ownerId).map(a => a.id)
  const mine = p.ownerId ? p.assignees.find(a => a.id === p.ownerId) : undefined
  const retag = mine && mine.via_stage && mine.via_stage !== p.to ? mine.id : null
  const add = p.ownerId && !mine ? { id: p.ownerId, via_stage: p.to } : null
  return { add, remove, retag }
}

/** The campaign palette (tokens --campaign-1 … --campaign-6 in globals.css). */
export const CAMPAIGN_COLORS = ['campaign-1', 'campaign-2', 'campaign-3', 'campaign-4', 'campaign-5', 'campaign-6'] as const
export type CampaignColor = typeof CAMPAIGN_COLORS[number]
export const isCampaignColor = (v: unknown): v is CampaignColor => typeof v === 'string' && (CAMPAIGN_COLORS as readonly string[]).includes(v)
/** CSS variables for a campaign's colour and tint. */
export const campaignVars = (c: string | null | undefined): Record<string, string> => {
  const k = isCampaignColor(c) ? c : 'campaign-1'
  return { ['--campaign' as string]: `var(--${k})`, ['--campaign-tint' as string]: `var(--${k}-tint)` }
}
