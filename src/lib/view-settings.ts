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
  /** The board's own quick filters, as their address form (?q=…&brand=…), and Mine / Everyone and group by
   *  brand (they were kept on one device). */
  boardFilters?: string
  scope?: 'mine' | 'everyone'
  byBrand?: boolean
  /** Spec 039: the Space Board's first column is split into one column per brand. */
  splitBrands?: boolean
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
  if (typeof o.boardFilters === 'string' && o.boardFilters.length <= 2000) out.boardFilters = o.boardFilters
  if (o.scope === 'mine' || o.scope === 'everyone') out.scope = o.scope
  if (typeof o.byBrand === 'boolean') out.byBrand = o.byBrand
  if (typeof o.splitBrands === 'boolean') out.splitBrands = o.splitBrands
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

/** A saved view's config (SavedView.config) as view settings: its sort rules (or its old single key as one rule). */
export function configToSettings(config: unknown): ViewSettingsJson {
  const c = cleanConfig(config)
  // No sort saved on the view = the page's default (a board: due date), as before spec 037.
  const sort = c.rules ?? (c.sort ? cleanSortRules(c.sort) : undefined)
  return { filters: c.filters, ...(c.fieldFilters ? { fieldFilters: c.fieldFilters } : {}), group: c.group, fields: c.fields, ...(sort ? { sort } : {}) }
}

/** Everything a page needs to run one view (useViewState), for a built-in tab or a saved view. */
export interface ViewInfo extends ViewRights { node: string; key: string; saved?: ViewSettingsJson; name?: string }

/** A page's own tab (board, list, calendar, sheet): protected unless an admin switched it off; My tasks is personal. */
export function builtinInfo(node: string, key: string, rows: ViewRows | undefined): ViewInfo {
  if (node === 'me') return { node, key, kind: 'me', protected: false }
  return { node, key, kind: 'builtin', protected: isProtected('builtin', rows?.saved[rowKey(node, key)]?.protected) }
}

/** A saved view (+ View). `mine` = this person created it. */
export function savedViewInfo(v: { id: string; node: string; name: string; config: unknown; owner_id: string | null; mine?: boolean }, me: { id: string }): ViewInfo {
  const prot = !!(v.config && typeof v.config === 'object' && (v.config as Record<string, unknown>).protected === true)
  return { node: v.node, key: `v:${v.id}`, kind: 'saved', ownerId: v.owner_id, createdBy: v.mine ? me.id : null, protected: prot, saved: configToSettings(v.config), name: v.name }
}

/** What shows (view settings) as a saved view's config, on top of its stored config. */
export function settingsToConfig(s: ViewSettingsJson, base: ViewConfig): ViewConfig {
  return {
    ...base,
    filters: s.filters ?? base.filters,
    ...(s.fieldFilters ?? base.fieldFilters ? { fieldFilters: s.fieldFilters ?? base.fieldFilters } : {}),
    group: 'group' in s ? s.group ?? null : base.group,
    fields: 'fields' in s ? s.fields ?? null : base.fields,
    // A sort set on the view (even none) replaces an older view's single sort key.
    ...(s.sort ? { rules: s.sort, sort: null } : base.rules ? { rules: base.rules } : {}),
  }
}
/** A config bar change as a view settings change (sort has its own control). */
export const configToPatch = (c: ViewConfig): ViewSettingsJson => ({ filters: c.filters, fieldFilters: c.fieldFilters ?? {}, group: c.group, fields: c.fields })
