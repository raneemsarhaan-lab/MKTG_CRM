/**
 * Spec 037 (T008): the view rows a person needs, loaded with the page data. Each page resolves its own
 * views from them (src/lib/view-settings.ts `resolveView`), with the old stores as fallbacks, so nothing
 * had to be copied on day one.
 */
import { prisma } from '@/lib/prisma'
import { cleanViewSettings, rowKey, type ViewRows, type ViewSettingsJson } from '@/lib/view-settings'
import { fromLegacySort } from '@/lib/sort'

/** Every built-in tab's saved settings ('all') and this member's own rows, across the workspace (a small table). */
export async function loadViewRows(memberId: string): Promise<ViewRows> {
  const rows = await prisma.viewSettings.findMany({ where: { who: { in: ['all', memberId] } }, select: { node: true, view_key: true, who: true, settings: true } })
  const out: ViewRows = { saved: {}, unsaved: {} }
  for (const r of rows) (r.who === 'all' ? out.saved : out.unsaved)[rowKey(r.node, r.view_key)] = cleanViewSettings(r.settings)
  return out
}

/** Writes (merging) one view row: a built-in tab's saved settings ('all') or a person's row. Server code only. */
export async function upsertViewRow(node: string, viewKey: string, who: string, patch: ViewSettingsJson, by: string) {
  const row = await prisma.viewSettings.findUnique({ where: { node_view_key_who: { node, view_key: viewKey, who } }, select: { settings: true } })
  const settings = { ...cleanViewSettings(row?.settings), ...patch } as object
  await prisma.viewSettings.upsert({
    where: { node_view_key_who: { node, view_key: viewKey, who } },
    create: { node, view_key: viewKey, who, member_id: who === 'all' ? null : who, settings, updated_by: by },
    update: { settings, updated_by: by, updated_at: new Date() },
  })
}

/** FR-009: the Space default sort (Space settings › Views) is also the Board's saved sort. */
export async function syncSpaceBoardSort(spaceId: string, sort: string, by: string): Promise<void> {
  const rules = fromLegacySort(sort)
  if (rules) await upsertViewRow(`space:${spaceId}`, 'board', 'all', { sort: rules }, by)
}
