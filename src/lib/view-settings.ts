/**
 * Spec 037 (research R3–R5): a view's saved settings and each person's unsaved change, the ClickUp way.
 *
 * Pure, so the labs run it. What a person sees is their unsaved change where they have one,
 * otherwise the view's saved settings, key by key.
 */
import { cleanConfig, type ViewConfig, type ViewGroup } from '@/lib/view-config'
import { cleanSortRules, sameRules, type SortRule } from '@/lib/sort'
import { isLead } from '@/lib/theme-rights'
import type { SortKey } from '@/types/index'

export interface ViewSettingsJson {
  sort?: SortRule[]
  /** Sheets: a sort on sheet-only columns or by colour (types/index.ts SortKey). */
  sheetSort?: SortKey[]
  filters?: ViewConfig['filters']
  fieldFilters?: Record<string, string[]>
  group?: ViewGroup | null
  fields?: string[] | null
  /** The board's Mine / Everyone and group by brand (they were kept on one device). */
  scope?: 'mine' | 'everyone'
  byBrand?: boolean
  /** A built-in tab's saved row only: protected (default true). */
  protected?: boolean
}

/** A page's views: their saved settings and this person's unsaved changes, by view key. */
export interface ViewSettingsData {
  node: string
  saved: Record<string, ViewSettingsJson>
  unsaved: Record<string, ViewSettingsJson>
}
export const EMPTY_VIEW_SETTINGS = (node: string): ViewSettingsData => ({ node, saved: {}, unsaved: {} })

const VIEW_KEY = /^(board|list|calendar|sheet|v:[0-9a-f-]{36}|sheet:[0-9a-f-]{36})$/i
export const isViewKey = (k: unknown): k is string => typeof k === 'string' && VIEW_KEY.test(k)

/** A stored or sent value, cleaned. Only the keys present are kept: a missing key means "not changed". */
export function cleanViewSettings(raw: unknown, fieldOk?: (fieldId: string) => boolean): ViewSettingsJson {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const out: ViewSettingsJson = {}
  if ('sort' in o) out.sort = cleanSortRules(o.sort, fieldOk)
  if (Array.isArray(o.sheetSort)) {
    out.sheetSort = o.sheetSort.filter((k): k is SortKey => !!k && typeof k === 'object' && typeof (k as SortKey).col === 'string' && ((k as SortKey).dir === 'asc' || (k as SortKey).dir === 'desc')).slice(0, 5)
      .map(k => ({ col: k.col.slice(0, 80), dir: k.dir, ...(k.on ? { on: k.on } : {}), ...(k.color ? { color: String(k.color).slice(0, 20) } : {}) }))
  }
  if ('filters' in o || 'fieldFilters' in o || 'group' in o || 'fields' in o) {
    const c = cleanConfig({ filters: o.filters, fieldFilters: o.fieldFilters, group: o.group, fields: o.fields })
    if ('filters' in o) out.filters = c.filters
    if ('fieldFilters' in o) out.fieldFilters = c.fieldFilters ?? {}
    if ('group' in o) out.group = c.group
    if ('fields' in o) out.fields = c.fields
  }
  if (o.scope === 'mine' || o.scope === 'everyone') out.scope = o.scope
  if (typeof o.byBrand === 'boolean') out.byBrand = o.byBrand
  if (typeof o.protected === 'boolean') out.protected = o.protected
  return out
}

/** What a person sees: their unsaved change where set, the saved settings otherwise. */
export function shown(saved: ViewSettingsJson | undefined, unsaved: ViewSettingsJson | undefined): ViewSettingsJson {
  const out: ViewSettingsJson = { ...(saved ?? {}) }
  for (const [k, v] of Object.entries(unsaved ?? {})) if (k !== 'protected' && v !== undefined) (out as Record<string, unknown>)[k] = v
  return out
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** Whether an unsaved change differs from the saved settings (Save view shows only then). */
export function isDirty(saved: ViewSettingsJson | undefined, unsaved: ViewSettingsJson | undefined): boolean {
  if (!unsaved) return false
  const s = saved ?? {}
  return Object.entries(unsaved).some(([k, v]) => {
    if (k === 'protected' || v === undefined) return false
    if (k === 'sort') return !sameRules(v as SortRule[], s.sort ?? [])
    return !same(v, (s as Record<string, unknown>)[k])
  })
}

/** What a view is, for the rights below. */
export interface ViewRights {
  kind: 'builtin' | 'saved' | 'sheet' | 'me'
  /** A saved view's owner: set = private to them. */
  ownerId?: string | null
  createdBy?: string | null
  protected: boolean
}
type Me = { id: string; access?: string | null }

/** Save view (research R4): your own private view; any unprotected shared view; a protected one for admins, superusers and its creator. */
export function maySaveView(v: ViewRights, me: Me): boolean {
  if (v.kind === 'me') return true
  if (v.ownerId) return v.ownerId === me.id
  if (!v.protected) return true
  return isLead(me.access) || (!!v.createdBy && v.createdBy === me.id)
}
/** Protect view: its creator, admins and superusers; a page's own tabs and sheets: admins and superusers. */
export function mayProtect(v: ViewRights, me: Me): boolean {
  if (v.kind === 'me') return false
  if (v.kind !== 'saved') return isLead(me.access)
  if (v.ownerId) return v.ownerId === me.id
  return isLead(me.access) || (!!v.createdBy && v.createdBy === me.id)
}
/** Private view: on (take a shared view private) for its creator, admins, superusers; off (share it) for its owner. */
export function maySetPrivate(v: ViewRights, me: Me, on: boolean): boolean {
  if (v.kind !== 'saved') return false
  return on ? !v.ownerId && (isLead(me.access) || (!!v.createdBy && v.createdBy === me.id)) : v.ownerId === me.id
}

/** A built-in tab (and a sheet) starts protected; a saved view starts unprotected. */
export const isProtected = (kind: ViewRights['kind'], flag: boolean | undefined) => (kind === 'builtin' || kind === 'sheet' ? flag !== false : flag === true)

/** All view rows a person needs, keyed `${node}|${viewKey}` (loaded once with the page data). */
export interface ViewRows { saved: Record<string, ViewSettingsJson>; unsaved: Record<string, ViewSettingsJson> }
export const EMPTY_VIEW_ROWS: ViewRows = { saved: {}, unsaved: {} }
export const rowKey = (node: string, viewKey: string) => `${node}|${viewKey}`

/** One view, resolved (data-model.md "What a person sees"): stored rows first, then the old stores as fallbacks. */
export function resolveView(rows: ViewRows | undefined, node: string, viewKey: string, fallback: {
  /** The saved settings kept elsewhere: a saved view's config, a sheet's shared sort, a Space's default sort. */
  saved?: ViewSettingsJson
  /** The person's old board sort (Member.board_sorts), read only. */
  unsavedSort?: SortRule[] | null
} = {}): { saved: ViewSettingsJson; unsaved: ViewSettingsJson | undefined; shown: ViewSettingsJson; dirty: boolean } {
  const k = rowKey(node, viewKey)
  const saved: ViewSettingsJson = { ...(fallback.saved ?? {}), ...(rows?.saved[k] ?? {}) }
  let unsaved = rows?.unsaved[k]
  if (!unsaved && fallback.unsavedSort?.length && !sameRules(fallback.unsavedSort, saved.sort ?? [])) unsaved = { sort: fallback.unsavedSort }
  return { saved, unsaved, shown: shown(saved, unsaved), dirty: isDirty(saved, unsaved) }
}
