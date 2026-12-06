'use server'

/**
 * Spec 037 (contracts/server-actions.md): views the ClickUp way.
 * - A change to a view is the person's unsaved change (saveUnsaved), kept until Save view or Revert.
 * - Save view (saveViewSettings) changes the view for everyone who uses it. A protected view can be
 *   saved only by admins, superusers and its creator; a page's own tabs start protected.
 * - Protect view (setViewProtected).
 * The rules are src/lib/view-settings.ts; this file only looks things up and writes.
 */
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import { mayUseNode, type Who } from '@/lib/view-access'
import { mayUseSheet } from '@/lib/sheet-access'
import { cleanConfig } from '@/lib/view-config'
import { cleanViewSettings, isProtected, isViewKey, mayProtect, maySaveView, type ViewRights, type ViewSettingsJson } from '@/lib/view-settings'
import { upsertViewRow as upsert } from '@/lib/view-settings-server'
import { isLead } from '@/lib/theme-rights'

type Fail = { success: false; error: 'not_authenticated' | 'bad_view' | 'not_found' | 'view_protected' | 'may_not_protect' }
type Ok = { success: true }

const SPACE_BOARD = /^space:([0-9a-f-]{36})$/i
const OLD_SORTS = ['due', 'publish', 'priority', 'name', 'created', 'updated']

/** The view a key names on a node, with what the rights need; null when it isn't there or isn't for this person. */
async function viewOf(node: string, viewKey: string, m: Who): Promise<(ViewRights & { savedId?: string; sheetId?: string }) | null> {
  if (!isViewKey(viewKey) || !(await mayUseNode(node, m))) return null
  if (viewKey.startsWith('v:')) {
    const v = await prisma.savedView.findUnique({ where: { id: viewKey.slice(2) }, select: { id: true, node: true, owner_id: true, created_by: true, config: true } })
    if (!v || v.node !== node || (v.owner_id && v.owner_id !== m.id)) return null
    const prot = (v.config as Record<string, unknown> | null)?.protected === true
    return { kind: 'saved', ownerId: v.owner_id, createdBy: v.created_by, protected: prot, savedId: v.id }
  }
  if (viewKey.startsWith('sheet:')) {
    const sheetId = viewKey.slice(6)
    if (!(await mayUseSheet(sheetId, m))) return null
    const row = await prisma.viewSettings.findUnique({ where: { node_view_key_who: { node, view_key: viewKey, who: 'all' } }, select: { settings: true } })
    return { kind: 'sheet', protected: isProtected('sheet', cleanViewSettings(row?.settings).protected), sheetId }
  }
  if (node === 'me') return { kind: 'me', protected: false }
  const row = await prisma.viewSettings.findUnique({ where: { node_view_key_who: { node, view_key: viewKey, who: 'all' } }, select: { settings: true } })
  return { kind: 'builtin', protected: isProtected('builtin', cleanViewSettings(row?.settings).protected) }
}

const dropUnsaved = (node: string, viewKey: string, who: string) =>
  prisma.viewSettings.deleteMany({ where: { node, view_key: viewKey, who } })

/** A change to a view: this person's unsaved change (on My tasks, simply their settings). Changes no one else's view. */
export async function saveUnsaved(node: string, viewKey: string, settings: ViewSettingsJson): Promise<Ok | Fail> {
  const m = await getSessionMember()
  if (!m) return { success: false, error: 'not_authenticated' }
  const v = await viewOf(node, viewKey, m)
  if (!v) return { success: false, error: 'bad_view' }
  const patch = cleanViewSettings(settings)
  delete patch.protected
  await upsert(node, viewKey, m.id, patch, m.id)
  return { success: true }
}

/** Revert changes: back to the saved view. */
export async function revertView(node: string, viewKey: string): Promise<Ok | Fail> {
  const m = await getSessionMember()
  if (!m) return { success: false, error: 'not_authenticated' }
  await dropUnsaved(node, viewKey, m.id)
  return { success: true }
}

/** Save view: the view's settings for everyone who uses it (a private view: its owner). */
export async function saveViewSettings(node: string, viewKey: string, settings: ViewSettingsJson): Promise<Ok | Fail> {
  const m = await getSessionMember()
  if (!m) return { success: false, error: 'not_authenticated' }
  const v = await viewOf(node, viewKey, m)
  if (!v) return { success: false, error: 'bad_view' }
  if (!maySaveView(v, m)) return { success: false, error: 'view_protected' }
  const patch = cleanViewSettings(settings)
  delete patch.protected
  if (v.kind === 'saved' && v.savedId) {
    const row = await prisma.savedView.findUnique({ where: { id: v.savedId }, select: { config: true } })
    const old = (row?.config ?? {}) as Record<string, unknown>
    const next: Record<string, unknown> = { ...old }
    if (patch.filters) next.filters = patch.filters
    if (patch.fieldFilters) next.fieldFilters = patch.fieldFilters
    if ('group' in patch) next.group = patch.group
    if ('fields' in patch) next.fields = patch.fields
    if (patch.sort) next.sort = patch.sort
    const { rules, ...checked } = cleanConfig(next)
    await prisma.savedView.update({ where: { id: v.savedId }, data: { config: { ...next, ...checked, sort: rules ?? checked.sort } as object, updated_at: new Date() } })
  } else if (v.kind === 'me') {
    await upsert(node, viewKey, m.id, patch, m.id)
    return { success: true }
  } else {
    await upsert(node, viewKey, 'all', patch, m.id)
    if (v.kind === 'sheet' && v.sheetId && patch.sheetSort) {
      const sheet = await prisma.sheet.findUnique({ where: { id: v.sheetId }, select: { view: true } })
      await prisma.sheet.update({ where: { id: v.sheetId }, data: { view: { ...((sheet?.view ?? {}) as object), sort: patch.sheetSort } as unknown as object } })
    }
    const sp = viewKey === 'board' ? SPACE_BOARD.exec(node) : null
    if (sp && patch.sort) await keepSpaceDefault(sp[1], patch.sort)
  }
  await dropUnsaved(node, viewKey, m.id)
  return { success: true }
}

/** FR-009: a Space's default sort and its Board's saved sort are one setting (the old key keeps the first rule). */
async function keepSpaceDefault(spaceId: string, sort: NonNullable<ViewSettingsJson['sort']>) {
  const first = sort[0]
  if (!first || !OLD_SORTS.includes(first.by)) return
  const space = await prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { settings: true } })
  const s = (space?.settings && typeof space.settings === 'object' ? space.settings : {}) as Record<string, unknown>
  const views = (s.views && typeof s.views === 'object' ? s.views : {}) as Record<string, unknown>
  if (views.sort === first.by) return
  await prisma.teamSpace.update({ where: { id: spaceId }, data: { settings: { ...s, views: { ...views, sort: first.by } } as object } })
}

/**
 * Space settings › Views › Default sort (T024): the Board's saved sort, set from the Space's settings
 * (admins and superusers, as every Space setting). It leaves the person's own unsaved Board change alone.
 */
export async function saveSpaceDefaultSort(spaceId: string, sort: unknown): Promise<Ok | Fail> {
  const m = await getSessionMember()
  if (!m) return { success: false, error: 'not_authenticated' }
  if (!isLead(m.access)) return { success: false, error: 'view_protected' }
  const node = `space:${spaceId}`
  if (!SPACE_BOARD.test(node) || !(await prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { id: true } }))) return { success: false, error: 'not_found' }
  const patch = cleanViewSettings({ sort })
  if (!patch.sort) return { success: false, error: 'bad_view' }
  await upsert(node, 'board', 'all', { sort: patch.sort }, m.id)
  await keepSpaceDefault(spaceId, patch.sort)
  return { success: true }
}

/** Protect view: only admins, superusers and its creator can save it then. */
export async function setViewProtected(node: string, viewKey: string, on: boolean): Promise<Ok | Fail> {
  const m = await getSessionMember()
  if (!m) return { success: false, error: 'not_authenticated' }
  const v = await viewOf(node, viewKey, m)
  if (!v) return { success: false, error: 'bad_view' }
  if (!mayProtect(v, m)) return { success: false, error: 'may_not_protect' }
  if (v.kind === 'saved' && v.savedId) {
    const row = await prisma.savedView.findUnique({ where: { id: v.savedId }, select: { config: true } })
    await prisma.savedView.update({ where: { id: v.savedId }, data: { config: { ...((row?.config ?? {}) as object), protected: !!on } as object, updated_at: new Date() } })
  } else {
    await upsert(node, viewKey, 'all', { protected: !!on }, m.id)
  }
  return { success: true }
}

