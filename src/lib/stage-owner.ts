/**
 * Spec 033: the stage owner joins a task while it's in their stage, and special campaigns.
 *
 * Pure — no Prisma, no React. The server helper (src/actions/stage-owner.ts) applies
 * `syncPlan` inside each move's transaction; scripts/sheet-lab/pure.mjs checks the rules.
 */
import { STAGE_META } from '@/lib/stage-meta'
import { stageRoles, type SpaceSettings } from '@/lib/space-settings'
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

export interface AssigneeRow { id: string; via_stage: string | null }

/**
 * What the task's stage `to` means for its assignees. Stateless, so it is safe to run after any move,
 * from any path, any number of times:
 * - an assignee another stage's owner rule added (via_stage set, not `to`) is removed;
 * - `to`'s owner is added (via_stage = to) unless already assigned; if a stage added them, re-marked for `to`.
 * People added by hand (via_stage null) and the lead (first) are never removed.
 */
export function syncPlan(p: { assignees: AssigneeRow[]; to: string; ownerId: string | null }): { add: AssigneeRow | null; remove: string[]; retag: string | null } {
  const remove = p.assignees.filter((a, i) => i > 0 && !!a.via_stage && a.via_stage !== p.to && a.id !== p.ownerId).map(a => a.id)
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
