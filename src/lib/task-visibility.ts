/**
 * QA 28 Nov 2026 (UT-09, owner): who may see a task — the same rule as a Brand page (F16).
 * Admins see every task. Anyone else sees tasks in a Space they can open (they are a member,
 * or the Space is open to everyone), plus their own tasks (owner or assignee) wherever they are.
 * Pure: the server turns `openSpaceIds` into its query (src/actions/search.ts).
 */
type Who = { id: string; access: string }
type SpaceLike = { id: string; settings?: unknown; archived_at?: Date | string | null }
type Membership = { space_id: string; member_id: string }

export const seesEverything = (m: Who) => m.access === 'admin'

/** The Spaces `m` can open. Admins: every Space. */
export function openSpaceIds(m: Who, spaces: SpaceLike[], memberships: Membership[]): string[] {
  return spaces.filter(sp => seesEverything(m)
    || (sp.settings as { visibility?: string } | null)?.visibility === 'everyone'
    || memberships.some(r => r.space_id === sp.id && r.member_id === m.id)).map(sp => sp.id)
}

/** Whether `m` may see a task that sits in `spaceIds`, owned by `ownerId`, assigned to `assigneeIds`. */
export function mayViewTask(m: Who, task: { spaceIds: string[]; ownerId?: string | null; assigneeIds?: (string | null | undefined)[] }, open: ReadonlySet<string>): boolean {
  if (seesEverything(m)) return true
  if (task.ownerId === m.id || (task.assigneeIds ?? []).includes(m.id)) return true
  return task.spaceIds.some(id => open.has(id))
}
