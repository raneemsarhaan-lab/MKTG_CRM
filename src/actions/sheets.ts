'use server'

/**
 * Sheets (spec 013, contracts/server.md): folders, pins, tabs and blank-sheet
 * content. Every action acts for the signed-in member; the rules in
 * data-model.md §3 are enforced here, whatever the screen allows.
 *
 * Blank sheets keep stable row and column ids with sortable positions (R3):
 * cells are addressed by (row id, column id), so an insert never moves
 * someone else's edit, and only filled cells are stored.
 */
import { mayUseFolder, mayUseSheet, mayUseSheets } from '@/lib/sheet-access'
import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import { cleanViewSettings, isProtected, maySaveView } from '@/lib/view-settings'
import { initial, needsRenumber } from '@/lib/sheet-positions'
import { nextSheetName, validateFolderName } from '@/lib/sheet-names'
import { indexFormats, mergeStyle, resolveStyle, validateStyle } from '@/lib/sheet-format'
import type { CellStyle, ColFilter, ConditionalRule, FilterArea, FolderSummary, GroupBy, FormatWrite, SheetChanges, SheetDoc, SheetExtras, SheetKind, SheetMergeRecord, SheetSummary, SheetTableRecord, SheetThreadSummary, SheetView, SlicerRecord, AdvancedFilter, TotalFn, SortKey, TabColor, ValidationRecord, ViewWrite } from '@/types/index'
import { MAX_VALIDATIONS, cleanRecord as cleanValidation } from '@/lib/sheet-validate'
import { ICON_SETS, RULE_KINDS, TAB_COLORS, TOTAL_FNS } from '@/types/index'
import { cleanOutline } from '@/lib/sheet-outline'
import { FILTER_OPS, TABLE_STYLES } from '@/lib/sheet-rules'
import { cleanMap, cleanWords } from '@/lib/sheet-links'
import { linkedTasks, teamColumns } from '@/lib/sheet-links-server'
import type { SheetTaskMap } from '@/types/index'

type Fail = { success: false; error: string }
type Tx = Prisma.TransactionClient

const DEFAULT_ROWS = 100
const DEFAULT_COLS = 26
const MAX_ROWS = 5000
const MAX_COLS = 200
const MAX_CELL = 50_000
const MAX_CELLS_PER_CALL = 2000
const MAX_FORMATS_PER_CALL = 20_000
const ROW_H = { min: 21, max: 400 }
const COL_W = { min: 40, max: 600 }

const fail = (error: string): Fail => ({ success: false, error })
const touched = () => { revalidatePath('/sheets') }

async function me() {
  return getSessionMember()
}
const isAdmin = (m: { access: string }) => m.access === 'admin'

/** A name pattern from the client's language ("Sheet {n}", "ورقة {n}"); anything odd falls back to English. */
function pattern(p?: string | null): string {
  return p && p.includes('{n}') && p.length <= 40 ? p : 'Sheet {n}'
}

function summary(s: {
  id: string; folder_id: string; kind: string; name: string | null; position: number; tab_color: string | null
  hidden: boolean; protected_by: string | null; row_count: number; col_count: number; linked_key?: string | null; brand_id?: string | null
  linked?: boolean; space_id?: string | null; created_by?: string | null
}): SheetSummary {
  return {
    ...(s.kind === 'linked_tasks' ? { linkedKey: s.linked_key ?? null } : {}),
    ...(s.kind === 'rows' ? { linked: !!s.linked, spaceId: s.space_id ?? null, createdBy: s.created_by ?? null } : {}),
    ...(s.brand_id ? { brandId: s.brand_id } : {}),
    id: s.id, folderId: s.folder_id, kind: s.kind as SheetKind, name: s.name, position: s.position,
    color: (TAB_COLORS as readonly string[]).includes(s.tab_color ?? '') ? (s.tab_color as TabColor) : null,
    hidden: s.hidden, protectedBy: s.protected_by, rowCount: s.row_count, colCount: s.col_count,
  }
}

/** A fresh blank sheet's rows and columns (FR-052): 100 × 26 by default. */
async function seedGrid(tx: Tx, sheetId: string, rows = DEFAULT_ROWS, cols = DEFAULT_COLS) {
  await tx.sheetRow.createMany({ data: initial(rows).map(position => ({ id: randomUUID(), sheet_id: sheetId, position })) })
  await tx.sheetCol.createMany({ data: initial(cols).map(position => ({ id: randomUUID(), sheet_id: sheetId, position })) })
  await tx.sheet.update({ where: { id: sheetId }, data: { row_count: rows, col_count: cols } })
}

/** Record who changed a folder and when: the home page's "Edited … by …". */
async function bumpFolder(tx: Tx, folderId: string, memberId: string) {
  await tx.sheetFolder.update({ where: { id: folderId }, data: { updated_at: new Date(), updated_by: memberId } })
}

// ─── folders ────────────────────────────────────────────────────────────────

/** The Content and Video folders with their linked sheets (R11). Idempotent; the backfill does the same. */
async function ensureLinked() {
  for (const [folderKey, sheetKey] of [['content', 'linked_content'], ['video', 'linked_video']] as const) {
    const folder = await prisma.sheetFolder.upsert({ where: { linked_key: folderKey }, create: { kind: folderKey, linked_key: folderKey }, update: {} })
    await prisma.sheet.upsert({
      where: { linked_key: sheetKey },
      create: { folder_id: folder.id, kind: sheetKey, linked_key: sheetKey, position: 0 },
      update: {},
    })
  }
}

/** The home page and the sidebar: folders with counts, and the member's pins (FR-071, FR-072). */
export async function listFolders(): Promise<{ success: true; folders: FolderSummary[]; pins: string[] } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  await ensureLinked()
  const [rows, member] = await Promise.all([
    prisma.sheetFolder.findMany({
      // Spec 021: a brand's own folder lives under its brand, not on the Sheets home.
      where: { kind: { notIn: ['brand', 'node'] } },
      include: { updater: { select: { name: true } }, _count: { select: { sheets: { where: { hidden: false } } } } },
    }),
    prisma.member.findUnique({ where: { id: m.id }, select: { sheet_pins: true, sheet_pins_set: true } }),
  ])
  const order = (k: string) => (k === 'content' ? 0 : k === 'video' ? 1 : 2)
  rows.sort((a, b) => order(a.kind) - order(b.kind) || (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }))
  const folders: FolderSummary[] = rows.map(f => ({
    id: f.id, kind: f.kind as FolderSummary['kind'], name: f.name, sheetCount: f._count.sheets,
    updatedAt: f.updated_at.toISOString(), updatedBy: f.updater?.name ?? null,
  }))
  const ids = new Set(folders.map(f => f.id))
  const pins = member?.sheet_pins_set
    ? member.sheet_pins.filter(id => ids.has(id))
    : folders.filter(f => f.kind === 'content' || f.kind === 'video').map(f => f.id)
  return { success: true, folders, pins }
}

/** New folder (FR-073): a team folder with one blank sheet, "Sheet 1". */
export async function createFolder(name: string, opts: { sheetPattern?: string } = {}): Promise<{ success: true; folderId: string; sheetId: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const others = await prisma.sheetFolder.findMany({ where: { kind: 'team' }, select: { name: true } })
  const v = validateFolderName(name, others.map(o => o.name ?? ''))
  if (!v.ok) return fail(v.error)
  const out = await prisma.$transaction(async tx => {
    const folder = await tx.sheetFolder.create({ data: { kind: 'team', name: v.name, created_by: m.id, updated_by: m.id } })
    const sheet = await tx.sheet.create({
      data: { folder_id: folder.id, kind: 'blank', name: nextSheetName([], pattern(opts.sheetPattern)), position: 0, created_by: m.id, updated_by: m.id },
    })
    await seedGrid(tx, sheet.id)
    return { folderId: folder.id, sheetId: sheet.id }
  })
  touched()
  return { success: true, ...out }
}

/**
 * Spec 021 (research R6): a brand's own blank tabs, in one folder per brand,
 * made on first open with a blank "Sheet 1". Idempotent. Any member may open
 * it, as with every folder today.
 */
export async function ensureBrandSheetFolder(brandId: string): Promise<{ success: true; folderId: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { id: true, name: true } })
  if (!brand) return fail('gone')
  const existing = await prisma.sheetFolder.findUnique({ where: { brand_id: brandId }, select: { id: true } })
  if (existing) return { success: true, folderId: existing.id }
  try {
    const out = await prisma.$transaction(async tx => {
      const folder = await tx.sheetFolder.create({ data: { kind: 'brand', brand_id: brandId, name: brand.name, created_by: m.id, updated_by: m.id } })
      const sheet = await tx.sheet.create({
        data: { folder_id: folder.id, kind: 'blank', name: nextSheetName([], pattern(undefined)), position: 0, created_by: m.id, updated_by: m.id },
      })
      await seedGrid(tx, sheet.id)
      return folder.id
    })
    touched()
    return { success: true, folderId: out }
  } catch {
    // Two first opens at once: the unique brand_id lets one win.
    const again = await prisma.sheetFolder.findUnique({ where: { brand_id: brandId }, select: { id: true } })
    return again ? { success: true, folderId: again.id } : fail('generic')
  }
}

/**
 * Speed audit SPD-07 (1 Dec 2026): a Space, folder or brand Sheet opened with two
 * server calls in a row (the folder list, then its workbook); server calls from
 * one page wait for each other. One call now answers both.
 */
export async function openNodeWorkbook(nodeIn: string): Promise<{ success: true; folder: FolderSummary; folders: FolderSummary[]; sheets: SheetSummary[]; linkedKey: string } | Fail> {
  const all = await listFolders()
  const r = await ensureNodeWorkbook(nodeIn)
  if (!r.success) return r
  return { ...r, folders: all.success ? all.folders : [] }
}

/** Speed audit SPD-07: a shared folder's Sheet (Content, Video) in one call: the folder list and its tabs. */
export async function openFolderWorkbook(kind: string): Promise<{ success: true; folder: FolderSummary; folders: FolderSummary[]; sheets: SheetSummary[] } | Fail> {
  const all = await listFolders()
  if (!all.success) return all
  const f = all.folders.find(x => x.kind === kind)
  if (!f) return fail('not_found')
  const s = await listSheets(f.id)
  if (!s.success) return s
  return { success: true, folder: f, folders: all.folders, sheets: s.sheets }
}

/**
 * Spec 021 (T081): the workbook behind a Space's, brand's or My tasks' Sheet tab —
 * the same tabs, toolbar and formatting as /sheets. Its first tab is the live
 * Tasks sheet (kind 'linked_tasks', linked_key 'tasks:<node>'); the team can add
 * blank tabs beside it. 'me' means the caller's own (me:<memberId>).
 */
export async function ensureNodeWorkbook(nodeIn: string): Promise<{ success: true; folder: FolderSummary; sheets: SheetSummary[]; linkedKey: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const node = nodeIn === 'me' ? `me:${m.id}` : nodeIn
  const ID = '[0-9a-f-]{36}'
  if (!new RegExp(`^(space|brand|me):${ID}$`).test(node)) return fail('invalid')
  const [kind, id] = node.split(':') as ['space' | 'brand' | 'me', string]
  if (kind === 'me' && id !== m.id) return fail('not_authorized')
  let name: string | null = null
  if (kind === 'space') {
    const space = await prisma.teamSpace.findUnique({ where: { id }, select: { name: true, settings: true } })
    if (!space) return fail('gone')
    const lead = m.access === 'admin' || m.access === 'superuser'
    const open = (space.settings as { visibility?: string } | null)?.visibility === 'everyone'
    if (!lead && !open && !(await prisma.teamSpaceMember.findFirst({ where: { space_id: id, member_id: m.id } }))) return fail('not_authorized')
    name = space.name
  }
  // The folder: a brand's own (it may already hold blank tabs), or the node's.
  let folderId: string
  if (kind === 'brand') {
    const f = await ensureBrandSheetFolder(id)
    if (!f.success) return f
    folderId = f.folderId
  } else {
    const key = `node:${node}`
    const found = await prisma.sheetFolder.findUnique({ where: { linked_key: key }, select: { id: true } })
    folderId = found?.id ?? (await prisma.sheetFolder.create({ data: { kind: 'node', linked_key: key, name: kind === 'me' ? m.name : name, created_by: m.id, updated_by: m.id } })
      .catch(async () => prisma.sheetFolder.findUniqueOrThrow({ where: { linked_key: key } }))).id
  }
  const linkedKey = `tasks:${node}`
  if (!(await prisma.sheet.findUnique({ where: { linked_key: linkedKey }, select: { id: true } }))) {
    await prisma.$transaction(async tx => {
      await tx.sheet.updateMany({ where: { folder_id: folderId }, data: { position: { increment: 1 } } })
      await tx.sheet.create({ data: { folder_id: folderId, kind: 'linked_tasks', linked_key: linkedKey, position: 0, created_by: m.id, updated_by: m.id } })
    }).catch(() => null)
  }
  const [f, rows] = await Promise.all([
    prisma.sheetFolder.findUniqueOrThrow({ where: { id: folderId }, include: { updater: { select: { name: true } }, _count: { select: { sheets: { where: { hidden: false } } } } } }),
    prisma.sheet.findMany({ where: { folder_id: folderId }, orderBy: { position: 'asc' } }),
  ])
  const folder: FolderSummary = { id: f.id, kind: f.kind as FolderSummary['kind'], name: f.name, sheetCount: f._count.sheets, updatedAt: f.updated_at.toISOString(), updatedBy: f.updater?.name ?? null }
  return { success: true, folder, sheets: rows.map(summary), linkedKey }
}

export async function renameFolder(id: string, name: string): Promise<{ success: true; name: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const f = await prisma.sheetFolder.findUnique({ where: { id } })
  if (!f) return fail('gone')
  if (f.kind !== 'team') return fail('linked')
  const others = await prisma.sheetFolder.findMany({ where: { kind: 'team', NOT: { id } }, select: { name: true } })
  const v = validateFolderName(name, others.map(o => o.name ?? ''))
  if (!v.ok) return fail(v.error)
  await prisma.sheetFolder.update({ where: { id }, data: { name: v.name, updated_by: m.id, updated_at: new Date() } })
  touched()
  return { success: true, name: v.name }
}

/** Called by the client once its 10-second Undo has passed (R12). Team folders only. */
export async function deleteFolder(id: string): Promise<{ success: true } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const f = await prisma.sheetFolder.findUnique({ where: { id } })
  if (!f) return { success: true }
  if (f.kind !== 'team') return fail('linked')
  await prisma.sheetFolder.delete({ where: { id } })
  touched()
  return { success: true }
}

/** The member's pinned folders, in order (FR-072). Unknown ids are dropped. */
export async function setPins(folderIds: string[]): Promise<{ success: true; pins: string[] } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  const wanted = [...new Set(folderIds)].slice(0, 50)
  const found = await prisma.sheetFolder.findMany({ where: { id: { in: wanted } }, select: { id: true } })
  const ok = new Set(found.map(f => f.id))
  const pins = wanted.filter(id => ok.has(id))
  await prisma.member.update({ where: { id: m.id }, data: { sheet_pins: pins, sheet_pins_set: true } })
  return { success: true, pins }
}

// ─── sheets (tabs) ──────────────────────────────────────────────────────────

/** A folder's tabs, hidden ones included (for Unhide). */
export async function listSheets(folderId: string): Promise<{ success: true; sheets: SheetSummary[] } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseFolder(folderId, m))) return fail('not_authorized')
  const rows = await prisma.sheet.findMany({ where: { folder_id: folderId }, orderBy: { position: 'asc' } })
  return { success: true, sheets: rows.map(summary) }
}

/**
 * A new blank sheet (FR-051, FR-055): "+" and Shift+F11 place it after the
 * open sheet, Insert places it before a tab. Named "Sheet N", the lowest N free
 * in the folder.
 */
export async function createSheet(folderId: string, opts: { before?: string | null; after?: string | null; pattern?: string; spaceId?: string | null; brandId?: string | null } = {}): Promise<{ success: true; sheet: SheetSummary } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseFolder(folderId, m))) return fail('not_authorized')
  const folder = await prisma.sheetFolder.findUnique({ where: { id: folderId }, select: { id: true } })
  if (!folder) return fail('gone')
  // Owner, 30 Nov 2026: "+" on a Space, Space › Brand folder or Brand page makes a real spreadsheet tab, tagged
  // with that Space and brand: a brand folder's tab shows only there, and its rows' tasks land on that board.
  const UUID = /^[0-9a-f-]{36}$/i
  const spaceId = opts.spaceId && UUID.test(opts.spaceId) && (await prisma.teamSpace.findUnique({ where: { id: opts.spaceId }, select: { id: true } })) ? opts.spaceId : null
  const brandId = opts.brandId && UUID.test(opts.brandId) && (await prisma.brand.findUnique({ where: { id: opts.brandId }, select: { id: true } })) ? opts.brandId : null
  const sheet = await prisma.$transaction(async tx => {
    const tabs = await tx.sheet.findMany({ where: { folder_id: folderId }, orderBy: { position: 'asc' }, select: { id: true, name: true } })
    let at = tabs.length
    if (opts.before) { const i = tabs.findIndex(t => t.id === opts.before); if (i >= 0) at = i }
    else if (opts.after) { const i = tabs.findIndex(t => t.id === opts.after); if (i >= 0) at = i + 1 }
    const name = nextSheetName(tabs.map(t => t.name ?? ''), pattern(opts.pattern))
    const created = await tx.sheet.create({
      data: { folder_id: folderId, kind: 'blank', name, position: at, created_by: m.id, updated_by: m.id, space_id: spaceId, brand_id: brandId },
    })
    // Renumber the folder's tabs 0…n in their new order.
    const order = [...tabs.slice(0, at).map(t => t.id), created.id, ...tabs.slice(at).map(t => t.id)]
    for (let i = 0; i < order.length; i++) await tx.sheet.update({ where: { id: order[i] }, data: { position: i } })
    await seedGrid(tx, created.id)
    await bumpFolder(tx, folderId, m.id)
    return tx.sheet.findUniqueOrThrow({ where: { id: created.id } })
  })
  touched()
  return { success: true, sheet: summary(sheet) }
}

/** A blank sheet's rows, columns and filled cells (data-model §4). */
export async function loadSheet(id: string): Promise<{ success: true; doc: SheetDoc; sheet: SheetSummary } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(id, m))) return fail('not_authorized')
  const sheet = await prisma.sheet.findUnique({ where: { id } })
  if (!sheet) return fail('gone')
  if (sheet.kind !== 'blank') return fail('linked')
  const [rows, cols, cells] = await Promise.all([
    prisma.sheetRow.findMany({ where: { sheet_id: id }, orderBy: { position: 'asc' }, select: { id: true, position: true, height: true } }),
    prisma.sheetCol.findMany({ where: { sheet_id: id }, orderBy: { position: 'asc' }, select: { id: true, position: true, width: true } }),
    prisma.sheetCell.findMany({ where: { sheet_id: id }, select: { row_id: true, col_id: true, value: true } }),
  ])
  const map: SheetDoc['cells'] = {}
  for (const c of cells) (map[c.row_id] ??= {})[c.col_id] = c.value
  const extras = await loadExtras(id)
  // Spec 016: the column mapping, linked rows and their tasks' values.
  const taskMap = (sheet.task_map ?? null) as SheetTaskMap | null
  const linkedRows = await prisma.sheetRow.findMany({ where: { sheet_id: id, task_id: { not: null } }, select: { id: true, task_id: true } })
  extras.taskMap = taskMap
  extras.rowTasks = Object.fromEntries(linkedRows.map(r => [r.id, r.task_id!]))
  // Spec 028: a row is linked by its own task_id, with or without the sheet's field map.
  extras.tasks = linkedRows.length ? await linkedTasks(linkedRows.map(r => r.task_id!), taskMap, m) : {}
  return { success: true, sheet: summary(sheet), doc: { id, updatedAt: sheet.updated_at.toISOString(), rows, cols, cells: map, extras } }
}

// ─── spec 015: formatting, merges and comment markers ───────────────────────

/** A sheet's formatting, merges and thread summaries (contracts/server.md "Loading"). */
async function loadExtras(sheetId: string): Promise<SheetExtras> {
  const [formats, merges, threads, sheet, hiddenRows, hiddenCols, rules, tables, validations] = await Promise.all([
    prisma.sheetFormat.findMany({ where: { sheet_id: sheetId }, select: { row_key: true, col_key: true, style: true } }),
    prisma.sheetMerge.findMany({ where: { sheet_id: sheetId } }),
    threadSummaries(sheetId),
    prisma.sheet.findUnique({ where: { id: sheetId }, select: { frozen_rows: true, frozen_cols: true, view: true } }),
    prisma.sheetRow.findMany({ where: { sheet_id: sheetId, hidden: true }, select: { id: true } }),
    prisma.sheetCol.findMany({ where: { sheet_id: sheetId, hidden: true }, select: { id: true } }),
    prisma.sheetRule.findMany({ where: { sheet_id: sheetId }, orderBy: { priority: 'asc' } }),
    prisma.sheetTable.findMany({ where: { sheet_id: sheetId } }),
    prisma.sheetValidation.findMany({ where: { sheet_id: sheetId } }),
  ])
  const stored = (sheet?.view ?? {}) as { filterArea?: FilterArea | null; filter?: Record<string, ColFilter>; sort?: SortKey[]; groupBy?: GroupBy; words?: SheetView['words']; show?: SheetView['show']; look?: SheetView['look']; slicers?: SlicerRecord[]; advanced?: AdvancedFilter; outline?: SheetView['outline'] }
  return {
    formats: formats.map(f => ({ rowKey: f.row_key, colKey: f.col_key, style: (f.style ?? {}) as CellStyle })),
    merges: merges.map(x => ({ id: x.id, top: x.top_row, left: x.left_col, bottom: x.bottom_row, right: x.right_col })),
    view: {
      frozenRows: sheet?.frozen_rows ?? 0, frozenCols: sheet?.frozen_cols ?? 0,
      hiddenRows: hiddenRows.map(r => r.id), hiddenCols: hiddenCols.map(c => c.id),
      ...(stored.filterArea ? { filterArea: stored.filterArea } : {}),
      ...(stored.filter ? { filter: stored.filter } : {}),
      ...(stored.sort ? { sort: stored.sort } : {}),
      ...(stored.groupBy ? { groupBy: stored.groupBy } : {}),
      ...(stored.words ? { words: stored.words } : {}),
      ...(stored.show ? { show: stored.show } : {}),
      ...(stored.look ? { look: stored.look } : {}),
      ...(stored.slicers?.length ? { slicers: stored.slicers } : {}),
      ...(stored.advanced ? { advanced: stored.advanced } : {}),
      ...(stored.outline?.length ? { outline: stored.outline } : {}),
    },
    threads,
    rules: rules.map(r => ({ id: r.id, range: r.range as ConditionalRule['range'], kind: r.kind as ConditionalRule['kind'], args: (r.args ?? {}) as ConditionalRule['args'], style: (r.style ?? null) as CellStyle | null, priority: r.priority })),
    tables: tables.map(x => ({ id: x.id, top: x.top_row, left: x.left_col, bottom: x.bottom_row, right: x.right_col, style: x.style, header: x.header, banded: x.banded, totals: (x.totals ?? null) as SheetTableRecord['totals'] })),
    // Spec 020: data validation, re-cleaned on the way out so an old record can't break the sheet.
    validations: validations.map(x => cleanValidation({ ...(x.rule as object), id: x.id, top: x.top_row, left: x.left_col, bottom: x.bottom_row, right: x.right_col })).filter((x): x is ValidationRecord => !!x),
  }
}

// ─── stage 3: rules, tables, the filter and sort (research R8) ──────────────

const MAX_RULES = 100
const MAX_TABLES = 50
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX = /^#[0-9A-F]{6}$/i
const str = (x: unknown, max = 200) => (typeof x === 'string' ? x.slice(0, max) : undefined)
const keys = (x: unknown, max: number) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string' && k.length <= 80).slice(0, max) : [])

/** A rule as sent, checked field by field; null when it can't be kept. */
function cleanRule(x: unknown): ConditionalRule | null {
  const r = x as Partial<ConditionalRule> | null
  if (!r || typeof r.id !== 'string' || !UUID.test(r.id) || !RULE_KINDS.includes(r.kind as never)) return null
  const rows = r.range?.rows === 'all' ? 'all' as const : keys(r.range?.rows, 5000)
  const cols = keys(r.range?.cols, 200)
  if (!cols.length || (rows !== 'all' && !rows.length)) return null
  const a = (r.args ?? {}) as ConditionalRule['args']
  const args: ConditionalRule['args'] = {}
  if (str(a.a) !== undefined) args.a = str(a.a)
  if (str(a.b) !== undefined) args.b = str(a.b)
  if (['past', 'today', 'future', 'yesterday', 'tomorrow', 'last7', 'next7'].includes(a.when as string)) args.when = a.when
  if (typeof a.n === 'number' && Number.isFinite(a.n)) args.n = Math.max(1, Math.min(1000, Math.round(a.n)))
  if (a.percent) args.percent = true
  if (Array.isArray(a.colors)) args.colors = a.colors.slice(0, 3).map(c => (typeof c === 'string' && (c === '' || HEX.test(c)) ? c.toUpperCase() : ''))
  // Spec 020: a whole-row rule's tested column; icon sets.
  if (a.row === true && typeof a.col === 'string' && a.col.length <= 80 && cols.includes(a.col)) { args.row = true; args.col = a.col }
  if (ICON_SETS.includes(a.set as never)) args.set = a.set
  if (Array.isArray(a.cuts) && a.cuts.length === 2 && a.cuts.every(n => typeof n === 'number' && Number.isFinite(n))) args.cuts = [a.cuts[0], a.cuts[1]]
  if (a.by === 'number' || a.by === 'percent') args.by = a.by
  if (a.reverse === true) args.reverse = true
  if (a.iconOnly === true) args.iconOnly = true
  const style = r.kind === 'bar' || r.kind === 'scale' || r.kind === 'icons' ? null : validateStyle(r.style)
  return { id: r.id, range: { rows, cols }, kind: r.kind as ConditionalRule['kind'], args, style, priority: typeof r.priority === 'number' ? Math.max(0, Math.min(10_000, Math.round(r.priority))) : 0 }
}
function cleanTable(x: unknown): SheetTableRecord | null {
  const t = x as Partial<SheetTableRecord> | null
  if (!t || ![t.id, t.top, t.left, t.bottom, t.right].every(v => typeof v === 'string' && UUID.test(v))) return null
  let totals: Record<string, TotalFn> | null = null
  if (t.totals && typeof t.totals === 'object') {
    totals = {}
    for (const [col, fn] of Object.entries(t.totals).slice(0, 200)) if (UUID.test(col) && TOTAL_FNS.includes(fn as TotalFn)) totals[col] = fn as TotalFn
  }
  return { id: t.id!, top: t.top!, left: t.left!, bottom: t.bottom!, right: t.right!, style: TABLE_STYLES.some(s => s.key === t.style) ? t.style! : 'medium-0', header: t.header !== false, banded: t.banded !== false, totals }
}
function cleanFilter(x: unknown): Record<string, ColFilter> {
  const out: Record<string, ColFilter> = {}
  if (!x || typeof x !== 'object') return out
  for (const [col, f] of Object.entries(x as Record<string, ColFilter>).slice(0, 200)) {
    if (col.length > 80 || !f || typeof f !== 'object') continue
    const c: ColFilter = {}
    if (Array.isArray(f.values)) c.values = f.values.filter(v => typeof v === 'string').slice(0, 2000).map(v => v.slice(0, 500))
    if (typeof f.color === 'string' && (f.color === '' || HEX.test(f.color))) { c.color = f.color.toUpperCase(); c.on = f.on === 'color' ? 'color' : 'fill' }
    if (f.cond && FILTER_OPS.includes(f.cond.op)) c.cond = { op: f.cond.op, a: str(f.cond.a), b: str(f.cond.b) }
    if (Object.keys(c).length) out[col] = c
  }
  return out
}
function cleanSort(x: unknown): SortKey[] {
  if (!Array.isArray(x)) return []
  return x.slice(0, 10).filter(k => k && typeof k.col === 'string' && k.col.length <= 80).map(k => ({
    col: k.col, dir: k.dir === 'desc' ? 'desc' as const : 'asc' as const,
    ...(k.on === 'fill' || k.on === 'color' ? { on: k.on, color: typeof k.color === 'string' && HEX.test(k.color) ? k.color.toUpperCase() : '' } : {}),
  }))
}
/** The filter area, filter and sort kept in `sheets.view` (null clears one). */
async function writeViewJson(tx: Tx, sheetId: string, v: ViewWrite) {
  if (!('filterArea' in v) && !('filter' in v) && !('sort' in v) && !('groupBy' in v) && !('words' in v) && !('show' in v) && !('look' in v) && !('slicers' in v) && !('advanced' in v) && !('outline' in v) && !('colFields' in v)) return
  const cur = await tx.sheet.findUnique({ where: { id: sheetId }, select: { view: true } })
  const next = { ...((cur?.view ?? {}) as Record<string, unknown>) }
  if ('filterArea' in v) {
    const a = v.filterArea
    if (a && typeof a === 'object') next.filterArea = { header: typeof a.header === 'string' ? a.header : null, cols: keys(a.cols, 200), last: typeof a.last === 'string' ? a.last : null }
    else delete next.filterArea
  }
  if ('filter' in v) { const f = cleanFilter(v.filter); if (Object.keys(f).length) next.filter = f; else delete next.filter }
  if ('sort' in v) { const k = cleanSort(v.sort); if (k.length) next.sort = k; else delete next.sort }
  // Spec 019: rows grouped by a task's theme, stage, assignee or type, or by a column.
  if ('groupBy' in v) {
    const g = v.groupBy as { by?: unknown; col?: unknown } | null | undefined
    if (g && (g.by === 'theme' || g.by === 'stage' || g.by === 'assignee' || g.by === 'type' || g.by === 'brand' || g.by === 'none')) next.groupBy = { by: g.by }
    else if (g && g.by === 'col' && typeof g.col === 'string' && /^[0-9a-f-]{36}$/i.test(g.col)) next.groupBy = { by: 'col', col: g.col }
    else delete next.groupBy
  }
  if ('look' in v) { if (v.look === 'content' || v.look === 'grid') next.look = v.look; else delete next.look }
  // Spec 019 stage 2: a linked sheet's own words (the same limits as a team sheet's).
  if ('words' in v || 'show' in v) {
    const w = cleanWords({ words: 'words' in v ? v.words ?? undefined : next.words as SheetView['words'], show: 'show' in v ? v.show ?? undefined : next.show as SheetView['show'] })
    if (w.words) next.words = w.words; else delete next.words
    if (w.show) next.show = w.show; else delete next.show
  }
  // The Video sheet's board-linked columns: a custom column's key → one of the fields a clip column can follow.
  if ('colFields' in v) {
    const out: Record<string, string> = {}
    const src = v.colFields && typeof v.colFields === 'object' ? v.colFields : {}
    for (const [k, f] of Object.entries(src).slice(0, 30)) {
      if (/^c:[0-9a-f-]{36}$/i.test(k) && typeof f === 'string' && ['priority', 'platform', 'theme', 'pillar', 'owner', 'due'].includes(f)) out[k] = f
    }
    if (Object.keys(out).length) next.colFields = out; else delete next.colFields
  }
  // Spec 020: slicers, the advanced filter in place, outline groups (blank sheets).
  if ('slicers' in v) { const x = cleanSlicers(v.slicers); if (x.length) next.slicers = x; else delete next.slicers }
  if ('advanced' in v) { const x = cleanAdvanced(v.advanced); if (x) next.advanced = x; else delete next.advanced }
  if ('outline' in v) { const x = cleanOutline(v.outline) ?? []; if (x.length) next.outline = x; else delete next.outline }
  await tx.sheet.update({ where: { id: sheetId }, data: { view: next as Prisma.InputJsonValue } })
}
function cleanSlicers(x: unknown): SlicerRecord[] {
  if (!Array.isArray(x)) return []
  return x.slice(0, 20).filter(s => s && typeof s.id === 'string' && UUID.test(s.id) && typeof s.tableId === 'string' && UUID.test(s.tableId) && typeof s.col === 'string' && UUID.test(s.col))
    .map(s => ({ id: s.id, tableId: s.tableId, col: s.col }))
}
const CRIT_OPS = ['eq', 'ne', 'gt', 'lt', 'ge', 'le', 'begins'] as const
function cleanAdvanced(x: unknown): AdvancedFilter | null {
  const a = x as Partial<AdvancedFilter> | null
  if (!a || ![a.top, a.left, a.bottom, a.right].every(v => typeof v === 'string' && UUID.test(v)) || !Array.isArray(a.groups)) return null
  const groups = a.groups.slice(0, 50).map(g => (Array.isArray(g) ? g.slice(0, 50) : [])
    .filter(c => c && typeof c.col === 'string' && UUID.test(c.col) && CRIT_OPS.includes(c.op) && typeof c.value === 'string')
    .map(c => ({ col: c.col, op: c.op, value: c.value.slice(0, 200) }))).filter(g => g.length)
  return { top: a.top!, left: a.left!, bottom: a.bottom!, right: a.right!, groups, ...(a.unique ? { unique: true } : {}) }
}
async function writeRules(tx: Tx, sheetId: string, w: NonNullable<SheetChanges['rules']>) {
  if (w.remove?.length) await tx.sheetRule.deleteMany({ where: { sheet_id: sheetId, id: { in: keys(w.remove, MAX_RULES * 2) } } })
  if ((w.put?.length ?? 0) > MAX_RULES) throw new Refuse('too_many_rules')
  const put = (w.put ?? []).map(cleanRule).filter((r): r is ConditionalRule => !!r)
  for (const r of put) {
    const data = { range: r.range as unknown as Prisma.InputJsonValue, kind: r.kind, args: r.args as Prisma.InputJsonValue, style: (r.style ?? Prisma.DbNull) as Prisma.InputJsonValue, priority: r.priority }
    const own = await tx.sheetRule.findUnique({ where: { id: r.id }, select: { sheet_id: true } })
    if (own && own.sheet_id !== sheetId) continue
    await tx.sheetRule.upsert({ where: { id: r.id }, create: { id: r.id, sheet_id: sheetId, ...data }, update: data })
  }
  if (await tx.sheetRule.count({ where: { sheet_id: sheetId } }) > MAX_RULES) throw new Refuse('too_many_rules')
}
async function writeTables(tx: Tx, sheetId: string, w: NonNullable<SheetChanges['tables']>) {
  if (w.remove?.length) await tx.sheetTable.deleteMany({ where: { sheet_id: sheetId, id: { in: keys(w.remove, MAX_TABLES * 2) } } })
  if ((w.put?.length ?? 0) > MAX_TABLES) throw new Refuse('too_many_tables')
  for (const t of (w.put ?? []).map(cleanTable)) {
    if (!t) continue
    const data = { top_row: t.top, left_col: t.left, bottom_row: t.bottom, right_col: t.right, style: t.style, header: t.header, banded: t.banded, totals: (t.totals ?? Prisma.DbNull) as Prisma.InputJsonValue }
    const own = await tx.sheetTable.findUnique({ where: { id: t.id }, select: { sheet_id: true } })
    if (own && own.sheet_id !== sheetId) continue
    await tx.sheetTable.upsert({ where: { id: t.id }, create: { id: t.id, sheet_id: sheetId, ...data }, update: data })
  }
  if (await tx.sheetTable.count({ where: { sheet_id: sheetId } }) > MAX_TABLES) throw new Refuse('too_many_tables')
}

/** Spec 020: data validation rules put (whole records) or removed; at most 200 on a sheet. */
async function writeValidations(tx: Tx, sheetId: string, w: NonNullable<SheetChanges['validations']>) {
  if (w.remove?.length) await tx.sheetValidation.deleteMany({ where: { sheet_id: sheetId, id: { in: keys(w.remove, MAX_VALIDATIONS * 2) } } })
  if ((w.put?.length ?? 0) > MAX_VALIDATIONS) throw new Refuse('too_many_validations')
  for (const v of (w.put ?? []).map(cleanValidation)) {
    if (!v) continue
    const { id, top, left, bottom, right, ...rule } = v
    const data = { top_row: top, left_col: left, bottom_row: bottom, right_col: right, rule: rule as unknown as Prisma.InputJsonValue }
    const own = await tx.sheetValidation.findUnique({ where: { id }, select: { sheet_id: true } })
    if (own && own.sheet_id !== sheetId) continue
    await tx.sheetValidation.upsert({ where: { id }, create: { id, sheet_id: sheetId, ...data }, update: data })
  }
  if (await tx.sheetValidation.count({ where: { sheet_id: sheetId } }) > MAX_VALIDATIONS) throw new Refuse('too_many_validations')
}

/** Threads with at least one comment left, for the corner markers and the panel's counts. */
async function threadSummaries(sheetId: string): Promise<SheetThreadSummary[]> {
  const rows = await prisma.$queryRaw<{ id: string; row_key: string; col_key: string; resolved: boolean; n: bigint }[]>`
    SELECT r.id, r.row_key, r.col_key, r.resolved_at IS NOT NULL AS resolved,
           (CASE WHEN r.deleted_at IS NULL THEN 1 ELSE 0 END) + count(c.id) AS n
    FROM sheet_comments r LEFT JOIN sheet_comments c ON c.root_id = r.id AND c.deleted_at IS NULL
    WHERE r.sheet_id = ${sheetId}::uuid AND r.root_id IS NULL
    GROUP BY r.id`
  return rows.filter(r => Number(r.n) > 0).map(r => ({ id: r.id, rowKey: r.row_key, colKey: r.col_key, count: Number(r.n), resolved: r.resolved }))
}

/**
 * Save format records (research R1, R6). `set` replaces a record's style;
 * `merge` lays the fields over what is stored. Every style is validated and
 * an empty one deletes the record. One statement each for the deletes and
 * the upserts, so a whole column or Ctrl+A is quick.
 */
async function writeFormats(tx: Tx, sheetId: string, memberId: string, writes: FormatWrite[]) {
  const key = (r: string, c: string) => `${r}\u0001${c}`
  const last = new Map<string, FormatWrite>()
  for (const w of writes) {
    if (typeof w.rowKey !== 'string' || typeof w.colKey !== 'string' || w.rowKey.length > 80 || w.colKey.length > 80) continue
    last.delete(key(w.rowKey, w.colKey)); last.set(key(w.rowKey, w.colKey), w)
  }
  const list = [...last.values()]
  const merging = list.filter(w => w.mode === 'merge' && w.style)
  const stored = new Map<string, CellStyle>()
  if (merging.length) {
    const have = await tx.$queryRaw<{ row_key: string; col_key: string; style: CellStyle }[]>`
      SELECT row_key, col_key, style FROM sheet_formats WHERE sheet_id = ${sheetId}::uuid AND (row_key, col_key) IN (
        SELECT * FROM unnest(${merging.map(w => w.rowKey)}::text[], ${merging.map(w => w.colKey)}::text[]))`
    for (const h of have) stored.set(key(h.row_key, h.col_key), h.style)
  }
  const put: { r: string; c: string; s: CellStyle }[] = [], del: { r: string; c: string }[] = []
  for (const w of list) {
    const next = w.mode === 'merge' ? mergeStyle(stored.get(key(w.rowKey, w.colKey)), w.style as Record<string, unknown> | null) : w.style
    const clean = validateStyle(next)
    if (clean) put.push({ r: w.rowKey, c: w.colKey, s: clean }); else del.push({ r: w.rowKey, c: w.colKey })
  }
  if (del.length) {
    await tx.$executeRaw`DELETE FROM sheet_formats WHERE sheet_id = ${sheetId}::uuid AND (row_key, col_key) IN (
      SELECT * FROM unnest(${del.map(d => d.r)}::text[], ${del.map(d => d.c)}::text[]))`
  }
  if (put.length) {
    await tx.$executeRaw`INSERT INTO sheet_formats (sheet_id, row_key, col_key, style, updated_by, updated_at)
      SELECT ${sheetId}::uuid, r, c, s::jsonb, ${memberId}::uuid, now()
      FROM unnest(${put.map(p => p.r)}::text[], ${put.map(p => p.c)}::text[], ${put.map(p => JSON.stringify(p.s))}::text[]) AS t(r, c, s)
      ON CONFLICT (sheet_id, row_key, col_key) DO UPDATE SET style = EXCLUDED.style, updated_by = EXCLUDED.updated_by, updated_at = now()`
  }
}

/**
 * Merges on a blank sheet (research R4): removes first, then adds. A merge
 * whose edges no longer exist is skipped; one that would overlap another is
 * refused (`merge_overlap`), and the whole call with it.
 */
async function writeMerges(tx: Tx, sheetId: string, merges: NonNullable<SheetChanges['merges']>) {
  if (merges.remove?.length) await tx.sheetMerge.deleteMany({ where: { sheet_id: sheetId, id: { in: merges.remove } } })
  const add = (merges.add ?? []).slice(0, 1000)
  if (!add.length) return
  const [rows, cols, existing] = await Promise.all([
    tx.sheetRow.findMany({ where: { sheet_id: sheetId }, select: { id: true, position: true } }),
    tx.sheetCol.findMany({ where: { sheet_id: sheetId }, select: { id: true, position: true } }),
    tx.sheetMerge.findMany({ where: { sheet_id: sheetId } }),
  ])
  const rp = new Map(rows.map(r => [r.id, r.position])), cp = new Map(cols.map(c => [c.id, c.position]))
  type Box = { id: string; r0: number; r1: number; c0: number; c1: number }
  const box = (m: SheetMergeRecord): Box | null => {
    const t = rp.get(m.top), b = rp.get(m.bottom), l = cp.get(m.left), r = cp.get(m.right)
    if (t === undefined || b === undefined || l === undefined || r === undefined) return null
    return { id: m.id, r0: Math.min(t, b), r1: Math.max(t, b), c0: Math.min(l, r), c1: Math.max(l, r) }
  }
  const boxes: Box[] = existing.map(x => box({ id: x.id, top: x.top_row, bottom: x.bottom_row, left: x.left_col, right: x.right_col })).filter((x): x is Box => !!x)
  const fresh: SheetMergeRecord[] = []
  for (const m of add) {
    const b = box(m)
    if (!b || (b.r0 === b.r1 && b.c0 === b.c1)) continue
    if (boxes.some(o => o.id !== b.id && o.r0 <= b.r1 && b.r0 <= o.r1 && o.c0 <= b.c1 && b.c0 <= o.c1)) throw new Refuse('merge_overlap')
    boxes.push(b); fresh.push(m)
  }
  if (fresh.length) await tx.sheetMerge.createMany({ data: fresh.map(m => ({ id: m.id, sheet_id: sheetId, top_row: m.top, bottom_row: m.bottom, left_col: m.left, right_col: m.right })), skipDuplicates: true })
}

// ─── blank-sheet content ────────────────────────────────────────────────────

/** Whether this member may change this sheet's content (FR-059b). */
function mayEdit(sheet: { protected_by: string | null }, m: { id: string; access: string }) {
  return !sheet.protected_by || sheet.protected_by === m.id || isAdmin(m)
}

const clampOrNull = (v: number | null | undefined, b: { min: number; max: number }) =>
  v === null || v === undefined ? null : Math.max(b.min, Math.min(b.max, Math.round(v)))

/**
 * One saved batch of a blank sheet's changes (R6, contracts/server.md), in
 * one transaction. Limits, protection and the size caps refuse the whole call;
 * a row or column that no longer exists is skipped as `gone`. When positions
 * run out of room, the sheet's rows or columns are renumbered and the new
 * positions come back so the client can adopt them.
 */
export async function applySheetChanges(sheetId: string, changes: SheetChanges): Promise<
  | { success: true; updatedAt: string; skipped: { rowId?: string; colId?: string; reason: 'gone' }[]; positions?: { rows?: { id: string; position: number }[]; cols?: { id: string; position: number }[] }
      /** UT-05: cells someone else had changed since this person saw them — their value, now replaced. */
      replaced?: { rowId: string; colId: string; theirs: string; by: string | null }[] }
  | Fail
> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(sheetId, m))) return fail('not_authorized')
  const cells = changes.cells ?? []
  if (cells.length > MAX_CELLS_PER_CALL) return fail('too_many_cells')
  if (cells.some(c => c.value.length > MAX_CELL)) return fail('too_long')
  if ((changes.formats?.length ?? 0) > MAX_FORMATS_PER_CALL) return fail('too_many_formats')

  try {
    return await prisma.$transaction(async tx => {
      const sheet = await tx.sheet.findUnique({ where: { id: sheetId } })
      if (!sheet) throw new Refuse('gone')
      if (sheet.kind !== 'blank') throw new Refuse('linked')
      if (!mayEdit(sheet, m)) {
        // Spec 020 tip 95: while protected, others may change values in unlocked cells only, and nothing else.
        const other = Object.entries(changes).some(([k, v]) => k !== 'cells' && v !== undefined && v !== null && !(Array.isArray(v) && !v.length))
        if (other || !cells.length) throw new Refuse('protected')
        const rowIds = [...new Set(cells.map(c => c.rowId))], colIds = [...new Set(cells.map(c => c.colId))]
        const recs = await tx.sheetFormat.findMany({ where: { sheet_id: sheetId, row_key: { in: [...rowIds, ''] }, col_key: { in: [...colIds, ''] } } })
        const idx = indexFormats(recs.map(r => ({ rowKey: r.row_key, colKey: r.col_key, style: (r.style ?? {}) as CellStyle })))
        if (cells.some(c => !resolveStyle(idx, c.rowId, c.colId)?.unlocked)) throw new Refuse('protected')
      }

      // Structure first: deletes, then inserts, then sizes.
      if (changes.deleteRows?.length) await tx.sheetRow.deleteMany({ where: { sheet_id: sheetId, id: { in: changes.deleteRows } } })
      if (changes.deleteCols?.length) await tx.sheetCol.deleteMany({ where: { sheet_id: sheetId, id: { in: changes.deleteCols } } })
      if (changes.insertRows?.length) {
        await tx.sheetRow.createMany({
          data: changes.insertRows.map(r => ({ id: r.id, sheet_id: sheetId, position: r.position, height: clampOrNull(r.height, ROW_H) })),
          skipDuplicates: true,
        })
      }
      if (changes.insertCols?.length) {
        await tx.sheetCol.createMany({
          data: changes.insertCols.map(c => ({ id: c.id, sheet_id: sheetId, position: c.position, width: clampOrNull(c.width, COL_W) })),
          skipDuplicates: true,
        })
      }
      const [rowCount, colCount] = await Promise.all([
        tx.sheetRow.count({ where: { sheet_id: sheetId } }),
        tx.sheetCol.count({ where: { sheet_id: sheetId } }),
      ])
      if (rowCount > MAX_ROWS) throw new Refuse('too_many_rows')
      if (colCount > MAX_COLS) throw new Refuse('too_many_cols')
      for (const r of changes.rowHeights ?? []) await tx.sheetRow.updateMany({ where: { id: r.id, sheet_id: sheetId }, data: { height: clampOrNull(r.height, ROW_H) } })
      for (const c of changes.colWidths ?? []) await tx.sheetCol.updateMany({ where: { id: c.id, sheet_id: sheetId }, data: { width: clampOrNull(c.width, COL_W) } })

      // Cells: only where the row and column still exist.
      const skipped: { rowId?: string; colId?: string; reason: 'gone' }[] = []
      const replaced: { rowId: string; colId: string; theirs: string; by: string | null }[] = []
      if (cells.length) {
        const rowIds = [...new Set(cells.map(c => c.rowId))], colIds = [...new Set(cells.map(c => c.colId))]
        const [liveRows, liveCols] = await Promise.all([
          tx.sheetRow.findMany({ where: { sheet_id: sheetId, id: { in: rowIds } }, select: { id: true } }),
          tx.sheetCol.findMany({ where: { sheet_id: sheetId, id: { in: colIds } }, select: { id: true } }),
        ])
        const rOk = new Set(liveRows.map(r => r.id)), cOk = new Set(liveCols.map(c => c.id))
        // The last write in this batch wins for a cell.
        const byCell = new Map<string, { rowId: string; colId: string; value: string }>()
        for (const c of cells) {
          if (!rOk.has(c.rowId) || !cOk.has(c.colId)) { skipped.push({ rowId: c.rowId, colId: c.colId, reason: 'gone' }); continue }
          byCell.set(`${c.rowId}|${c.colId}`, c)
        }
        // UT-05 (30 Nov 2026): a cell someone else changed after this person saw it is still saved (the latest
        // edit wins, as before), but the value it replaces is reported back, so nobody's edit is lost unseen.
        const seen = new Map<string, string>()
        for (const c of cells) { const k = `${c.rowId}|${c.colId}`; if (typeof c.before === 'string' && !seen.has(k)) seen.set(k, c.before) }
        if (seen.size) {
          const keys = [...seen.keys()].filter(k => byCell.has(k)).map(k => k.split('|'))
          const now = keys.length ? await tx.sheetCell.findMany({
            where: { sheet_id: sheetId, OR: keys.map(([row_id, col_id]) => ({ row_id, col_id })) },
            select: { row_id: true, col_id: true, value: true, updated_by: true },
          }) : []
          const cur = new Map(now.map(x => [`${x.row_id}|${x.col_id}`, x]))
          const names = new Map((await tx.member.findMany({ where: { id: { in: [...new Set(now.map(x => x.updated_by).filter((x): x is string => !!x && x !== m.id))] } }, select: { id: true, name: true } })).map(x => [x.id, x.name]))
          for (const [k, before] of seen) {
            const c = byCell.get(k); if (!c) continue
            const x = cur.get(k), theirs = x?.value ?? ''
            if (theirs === before || theirs === c.value || (x && x.updated_by === m.id)) continue
            replaced.push({ rowId: c.rowId, colId: c.colId, theirs, by: x?.updated_by ? names.get(x.updated_by) ?? null : null })
          }
        }
        const put = [...byCell.values()].filter(c => c.value !== '')
        const clear = [...byCell.values()].filter(c => c.value === '')
        if (clear.length) {
          await tx.$executeRaw`DELETE FROM sheet_cells WHERE sheet_id = ${sheetId}::uuid AND (row_id, col_id) IN (
            SELECT * FROM unnest(${clear.map(c => c.rowId)}::uuid[], ${clear.map(c => c.colId)}::uuid[]))`
        }
        if (put.length) {
          await tx.$executeRaw`INSERT INTO sheet_cells (sheet_id, row_id, col_id, value, updated_by, updated_at)
            SELECT ${sheetId}::uuid, r, c, v, ${m.id}::uuid, now()
            FROM unnest(${put.map(c => c.rowId)}::uuid[], ${put.map(c => c.colId)}::uuid[], ${put.map(c => c.value)}::text[]) AS t(r, c, v)
            ON CONFLICT (row_id, col_id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`
        }
      }

      // Spec 015: formatting and merges, after the structure they refer to.
      if (changes.formats?.length) await writeFormats(tx, sheetId, m.id, changes.formats)
      if (changes.merges) await writeMerges(tx, sheetId, changes.merges)
      // Stage 2: frozen panes and hidden rows and columns.
      const v = changes.view
      if (v) {
        const ids = (x?: string[]) => (Array.isArray(x) ? x.filter(id => typeof id === 'string').slice(0, MAX_ROWS) : [])
        if (ids(v.hideRows).length) await tx.sheetRow.updateMany({ where: { sheet_id: sheetId, id: { in: ids(v.hideRows) } }, data: { hidden: true } })
        if (ids(v.showRows).length) await tx.sheetRow.updateMany({ where: { sheet_id: sheetId, id: { in: ids(v.showRows) } }, data: { hidden: false } })
        if (ids(v.hideCols).length) await tx.sheetCol.updateMany({ where: { sheet_id: sheetId, id: { in: ids(v.hideCols) } }, data: { hidden: true } })
        if (ids(v.showCols).length) await tx.sheetCol.updateMany({ where: { sheet_id: sheetId, id: { in: ids(v.showCols) } }, data: { hidden: false } })
        const frozen: { frozen_rows?: number; frozen_cols?: number } = {}
        if (typeof v.frozenRows === 'number') frozen.frozen_rows = Math.max(0, Math.min(rowCount, 100, Math.round(v.frozenRows)))
        if (typeof v.frozenCols === 'number') frozen.frozen_cols = Math.max(0, Math.min(colCount, 26, Math.round(v.frozenCols)))
        if (Object.keys(frozen).length) await tx.sheet.update({ where: { id: sheetId }, data: frozen })
        await writeViewJson(tx, sheetId, v)
      }
      // Stage 3: Sort's new row positions, rules and tables.
      const moved = (changes.rowPositions ?? []).filter(r => typeof r.id === 'string' && Number.isFinite(r.position)).slice(0, MAX_ROWS)
      if (moved.length) {
        await tx.$executeRaw`UPDATE sheet_rows s SET position = t.p FROM unnest(${moved.map(r => r.id)}::uuid[], ${moved.map(r => r.position)}::float8[]) AS t(id, p)
          WHERE s.id = t.id AND s.sheet_id = ${sheetId}::uuid`
      }
      // Spec 019: a dragged column's new position.
      const movedCols = (changes.colPositions ?? []).filter(c => typeof c.id === 'string' && /^[0-9a-f-]{36}$/i.test(c.id) && Number.isFinite(c.position)).slice(0, MAX_COLS)
      if (movedCols.length) {
        await tx.$executeRaw`UPDATE sheet_cols s SET position = t.p FROM unnest(${movedCols.map(c => c.id)}::uuid[], ${movedCols.map(c => c.position)}::float8[]) AS t(id, p)
          WHERE s.id = t.id AND s.sheet_id = ${sheetId}::uuid`
      }
      if (changes.rules) await writeRules(tx, sheetId, changes.rules)
      if (changes.tables) await writeTables(tx, sheetId, changes.tables)
      if (changes.validations) await writeValidations(tx, sheetId, changes.validations)
      // Spec 020: comments move with their cells (a border drag), in order.
      // All at once (through a parking key), since a cell can move to where another moved away from.
      for (const group of (Array.isArray(changes.commentMoves) ? changes.commentMoves : []).slice(0, 200)) {
        const moves = (Array.isArray(group) ? group : []).slice(0, 5000).filter(mv => Array.isArray(mv?.from) && Array.isArray(mv?.to) && [...mv.from, ...mv.to].every(k => typeof k === 'string' && k.length <= 80))
        for (let i = 0; i < moves.length; i++) await tx.sheetComment.updateMany({ where: { sheet_id: sheetId, row_key: moves[i].from[0], col_key: moves[i].from[1] }, data: { row_key: `~move~${i}` } })
        for (let i = 0; i < moves.length; i++) await tx.sheetComment.updateMany({ where: { sheet_id: sheetId, row_key: `~move~${i}` }, data: { row_key: moves[i].to[0], col_key: moves[i].to[1] } })
      }
      // Spec 016: the column mapping and rows' tasks (cleaned; unknown rows and tasks are skipped).
      if ('taskMap' in changes) {
        let map: SheetTaskMap | null = null
        if (changes.taskMap) {
          const [colRows, team] = await Promise.all([tx.sheetCol.findMany({ where: { sheet_id: sheetId }, select: { id: true } }), teamColumns()])
          map = cleanMap(changes.taskMap, new Set(colRows.map(c => c.id)), new Set(team.map(c => c.id)))
        }
        await tx.sheet.update({ where: { id: sheetId }, data: { task_map: map ? (map as unknown as Prisma.InputJsonValue) : Prisma.DbNull } })
      }
      const rt = (changes.rowTasks ?? []).filter(x => typeof x.rowId === 'string' && UUID.test(x.rowId) && (x.taskId === null || (typeof x.taskId === 'string' && UUID.test(x.taskId)))).slice(0, MAX_ROWS)
      if (rt.length) {
        const real = new Set((await tx.task.findMany({ where: { id: { in: rt.map(x => x.taskId).filter((x): x is string => !!x) } }, select: { id: true } })).map(t => t.id))
        const ok = rt.filter(x => x.taskId === null || real.has(x.taskId))
        for (const x of rt) if (x.taskId && !real.has(x.taskId)) skipped.push({ rowId: x.rowId, reason: 'gone' })
        if (ok.length) {
          await tx.$executeRaw`UPDATE sheet_rows s SET task_id = t.tid FROM unnest(${ok.map(x => x.rowId)}::uuid[], ${ok.map(x => x.taskId)}::text[]::uuid[]) AS t(rid, tid)
            WHERE s.id = t.rid AND s.sheet_id = ${sheetId}::uuid`
        }
      }

      // Room for the next insert: renumber when two neighbours got too close.
      const positions: { rows?: { id: string; position: number }[]; cols?: { id: string; position: number }[] } = {}
      if (changes.insertRows?.length) {
        const all = await tx.sheetRow.findMany({ where: { sheet_id: sheetId }, orderBy: { position: 'asc' }, select: { id: true, position: true } })
        if (needsRenumber(all.map(r => r.position))) {
          await tx.$executeRaw`UPDATE sheet_rows s SET position = n.rn FROM (
            SELECT id, row_number() OVER (ORDER BY position, id) AS rn FROM sheet_rows WHERE sheet_id = ${sheetId}::uuid) n WHERE s.id = n.id`
          positions.rows = all.map((r, i) => ({ id: r.id, position: i + 1 }))
        }
      }
      if (changes.insertCols?.length) {
        const all = await tx.sheetCol.findMany({ where: { sheet_id: sheetId }, orderBy: { position: 'asc' }, select: { id: true, position: true } })
        if (needsRenumber(all.map(c => c.position))) {
          await tx.$executeRaw`UPDATE sheet_cols s SET position = n.rn FROM (
            SELECT id, row_number() OVER (ORDER BY position, id) AS rn FROM sheet_cols WHERE sheet_id = ${sheetId}::uuid) n WHERE s.id = n.id`
          positions.cols = all.map((c, i) => ({ id: c.id, position: i + 1 }))
        }
      }

      const now = new Date()
      await tx.sheet.update({ where: { id: sheetId }, data: { row_count: rowCount, col_count: colCount, updated_at: now, updated_by: m.id } })
      await bumpFolder(tx, sheet.folder_id, m.id)
      return { success: true as const, updatedAt: now.toISOString(), skipped, ...(positions.rows || positions.cols ? { positions } : {}), ...(replaced.length ? { replaced } : {}) }
    }, { timeout: 30_000 })
  } catch (e) {
    if (e instanceof Refuse) return fail(e.code)
    throw e
  }
}

/** A refusal raised inside a transaction, so nothing in it is kept. */
class Refuse extends Error {
  constructor(public code: string) { super(code) }
}

// ─── tab actions: Excel's sheet-tab menu (R9, FR-054–FR-059d) ───────────────

/** The Board tab (and the old linked sheets): not renamed, deleted, hidden or moved. Added `rows` tabs are. */
const isLinkedKind = (k: string) => k !== 'blank' && k !== 'rows'
/** Spec 027 (R7): an added tab is renamed and deleted by its creator, admins and superusers. */
const mayManageTab = (s: { kind: string; created_by: string | null }, m: { id: string; access: string }) =>
  s.kind !== 'rows' || s.created_by === m.id || m.access === 'admin' || m.access === 'superuser'

/** Rename (FR-056): blank sheets only; Excel's rules; unique in the folder. */
export async function renameSheet(id: string, name: string): Promise<{ success: true; name: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(id, m))) return fail('not_authorized')
  const sheet = await prisma.sheet.findUnique({ where: { id } })
  if (!sheet) return fail('gone')
  if (isLinkedKind(sheet.kind)) return fail('linked')
  if (!mayManageTab(sheet, m)) return fail('not_authorized')
  const others = await prisma.sheet.findMany({ where: { folder_id: sheet.folder_id, NOT: { id } }, select: { name: true } })
  const { validateSheetName } = await import('@/lib/sheet-names')
  const v = validateSheetName(name, others.map(o => o.name ?? ''))
  if (!v.ok) return fail(v.error)
  await prisma.$transaction(async tx => {
    await tx.sheet.update({ where: { id }, data: { name: v.name, updated_by: m.id, updated_at: new Date() } })
    await bumpFolder(tx, sheet.folder_id, m.id)
    // Spec 028: tasks made from this sheet's rows say "From sheet · <name>" with its current name.
    await tx.task.updateMany({ where: { from_sheet_id: id }, data: { from_sheet_name: v.name } })
  })
  touched()
  return { success: true, name: v.name }
}

/** The folder's sheets in order, renumbered 0…n after a change. */
async function renumberFolder(tx: Tx, folderId: string, order?: string[]) {
  const ids = order ?? (await tx.sheet.findMany({ where: { folder_id: folderId }, orderBy: { position: 'asc' }, select: { id: true } })).map(s => s.id)
  for (let i = 0; i < ids.length; i++) await tx.sheet.update({ where: { id: ids[i] }, data: { position: i } })
}

/** Delete (FR-057): never a linked sheet; never the folder's last visible sheet. */
export async function deleteSheets(ids: string[]): Promise<{ success: true; deleted: string[] } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheets(ids, m))) return fail('not_authorized')
  const list = await prisma.sheet.findMany({ where: { id: { in: ids } } })
  if (!list.length) return { success: true, deleted: [] }
  if (list.some(s => isLinkedKind(s.kind))) return fail('linked')
  if (list.some(s => !mayManageTab(s, m))) return fail('not_authorized')
  if (list.some(s => s.protected_by && s.protected_by !== m.id && !isAdmin(m))) return fail('protected')
  const folderId = list[0].folder_id
  if (list.some(s => s.folder_id !== folderId)) return fail('generic')
  try {
    await prisma.$transaction(async tx => {
      // An added tab's rows and theme places go with it; their tasks stay (spec 027).
      const rowsTabs = list.filter(s => s.kind === 'rows').map(s => s.id)
      if (rowsTabs.length) {
        await tx.contentRow.updateMany({ where: { sheet_id: { in: rowsTabs } }, data: { parent_id: null } })
        await tx.contentRow.deleteMany({ where: { sheet_id: { in: rowsTabs } } })
        await tx.contentSheetTheme.deleteMany({ where: { sheet_id: { in: rowsTabs } } })
      }
      await tx.sheet.deleteMany({ where: { id: { in: list.map(s => s.id) } } })
      const visible = await tx.sheet.count({ where: { folder_id: folderId, hidden: false } })
      if (!visible) throw new Refuse('last_visible')
      await renumberFolder(tx, folderId)
      await bumpFolder(tx, folderId, m.id)
    })
  } catch (e) {
    if (e instanceof Refuse) return fail(e.code)
    throw e
  }
  touched()
  return { success: true, deleted: list.map(s => s.id) }
}

/**
 * Move or Copy (FR-058, FR-059): to a folder (this one or another), before a
 * sheet or at the end, as a copy or not. A copy duplicates rows, columns and
 * cells with new ids. A linked sheet can only be copied: the copy is a new
 * blank sheet, and the client pastes the linked sheet's visible text into it.
 */
export async function moveSheets(ids: string[], folderId: string, beforeId: string | null, copy: boolean, opts: { pattern?: string } = {}): Promise<{ success: true; sheets: SheetSummary[] } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!((await mayUseSheets(ids, m)) && await mayUseFolder(folderId, m))) return fail('not_authorized')
  const [list, dest] = await Promise.all([
    prisma.sheet.findMany({ where: { id: { in: ids } }, orderBy: { position: 'asc' } }),
    prisma.sheetFolder.findUnique({ where: { id: folderId }, select: { id: true } }),
  ])
  if (!list.length || !dest) return fail('gone')
  if (!copy && list.some(s => isLinkedKind(s.kind) && s.folder_id !== folderId)) return fail('linked')
  if (list.some(s => s.kind === 'rows') && (copy || list.some(s => s.folder_id !== folderId))) return fail('linked')
  const { uniqueName } = await import('@/lib/sheet-names')
  try {
    const made = await prisma.$transaction(async tx => {
      const out: string[] = []
      const destTabs = await tx.sheet.findMany({ where: { folder_id: folderId }, orderBy: { position: 'asc' }, select: { id: true, name: true } })
      const names = destTabs.map(t => t.name ?? '')
      for (const s of list) {
        if (copy) {
          const base = s.name ?? (s.kind === 'linked_content' ? 'Content library' : s.kind === 'linked_video' ? 'Clips' : 'Sheet')
          const name = uniqueName(base, names)
          names.push(name)
          const c = await tx.sheet.create({
            data: { folder_id: folderId, kind: 'blank', name, position: 9999, tab_color: s.tab_color, row_count: s.row_count, col_count: s.col_count, created_by: m.id, updated_by: m.id },
          })
          if (s.kind === 'blank') {
            // Rows and columns with new ids, then the cells mapped onto them, all in SQL.
            await tx.$executeRaw`CREATE TEMP TABLE IF NOT EXISTS _map (old uuid PRIMARY KEY, new uuid) ON COMMIT DROP`
            await tx.$executeRaw`DELETE FROM _map`
            await tx.$executeRaw`INSERT INTO _map SELECT id, gen_random_uuid() FROM sheet_rows WHERE sheet_id = ${s.id}::uuid`
            await tx.$executeRaw`INSERT INTO _map SELECT id, gen_random_uuid() FROM sheet_cols WHERE sheet_id = ${s.id}::uuid`
            await tx.$executeRaw`INSERT INTO sheet_rows (id, sheet_id, position, height) SELECT m.new, ${c.id}::uuid, r.position, r.height FROM sheet_rows r JOIN _map m ON m.old = r.id WHERE r.sheet_id = ${s.id}::uuid`
            await tx.$executeRaw`INSERT INTO sheet_cols (id, sheet_id, position, width) SELECT m.new, ${c.id}::uuid, k.position, k.width FROM sheet_cols k JOIN _map m ON m.old = k.id WHERE k.sheet_id = ${s.id}::uuid`
            await tx.$executeRaw`INSERT INTO sheet_cells (sheet_id, row_id, col_id, value, updated_by, updated_at)
              SELECT ${c.id}::uuid, mr.new, mc.new, x.value, ${m.id}::uuid, now() FROM sheet_cells x
              JOIN _map mr ON mr.old = x.row_id JOIN _map mc ON mc.old = x.col_id WHERE x.sheet_id = ${s.id}::uuid`
          } else {
            await seedGrid(tx, c.id)
          }
          out.push(c.id)
        } else {
          if (s.folder_id !== folderId) {
            const name = uniqueName(s.name ?? 'Sheet', names)
            names.push(name)
            await tx.sheet.update({ where: { id: s.id }, data: { folder_id: folderId, name, updated_by: m.id, updated_at: new Date() } })
          }
          out.push(s.id)
        }
      }
      // Place the moved or new sheets before `beforeId` (or at the end), in their order.
      const rest = destTabs.map(t => t.id).filter(id => !out.includes(id))
      const at = beforeId ? Math.max(0, rest.indexOf(beforeId)) : rest.length
      const order = beforeId && rest.includes(beforeId) ? [...rest.slice(0, at), ...out, ...rest.slice(at)] : [...rest, ...out]
      await renumberFolder(tx, folderId, order)
      // The folders the sheets left keep a visible sheet, and their order closes up.
      for (const from of new Set(list.map(s => s.folder_id))) {
        if (from === folderId || copy) continue
        if (!(await tx.sheet.count({ where: { folder_id: from, hidden: false } }))) throw new Refuse('last_visible')
        await renumberFolder(tx, from)
        await bumpFolder(tx, from, m.id)
      }
      await bumpFolder(tx, folderId, m.id)
      return tx.sheet.findMany({ where: { id: { in: out } }, orderBy: { position: 'asc' } })
    }, { timeout: 60_000 })
    touched()
    return { success: true, sheets: made.map(summary) }
  } catch (e) {
    if (e instanceof Refuse) return fail(e.code)
    throw e
  }
}

/** Tab Color (FR-059a): a palette key, or null for No Color. */
export async function colorSheets(ids: string[], color: TabColor | null): Promise<{ success: true } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheets(ids, m))) return fail('not_authorized')
  if (color !== null && !(TAB_COLORS as readonly string[]).includes(color)) return fail('generic')
  await prisma.sheet.updateMany({ where: { id: { in: ids } }, data: { tab_color: color, updated_by: m.id } })
  touched()
  return { success: true }
}

/** Protect / Unprotect (FR-059b): blank sheets; unprotect by the protector or an admin. */
export async function protectSheet(id: string, on: boolean): Promise<{ success: true; protectedBy: string | null } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(id, m))) return fail('not_authorized')
  const s = await prisma.sheet.findUnique({ where: { id } })
  if (!s) return fail('gone')
  if (isLinkedKind(s.kind)) return fail('linked')
  if (!on && s.protected_by && s.protected_by !== m.id && !isAdmin(m)) return fail('protected')
  if (on && s.protected_by && s.protected_by !== m.id && !isAdmin(m)) return fail('protected')
  const protectedBy = on ? (s.protected_by ?? m.id) : null
  await prisma.sheet.update({ where: { id }, data: { protected_by: protectedBy, updated_by: m.id } })
  touched()
  return { success: true, protectedBy }
}

/** Hide / Unhide (FR-059c): never linked; never every visible sheet of a folder. */
export async function hideSheets(ids: string[], hidden: boolean): Promise<{ success: true } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheets(ids, m))) return fail('not_authorized')
  const list = await prisma.sheet.findMany({ where: { id: { in: ids } } })
  if (!list.length) return fail('gone')
  if (hidden && list.some(s => isLinkedKind(s.kind))) return fail('linked')
  try {
    await prisma.$transaction(async tx => {
      await tx.sheet.updateMany({ where: { id: { in: list.map(s => s.id) } }, data: { hidden, updated_by: m.id } })
      for (const f of new Set(list.map(s => s.folder_id))) {
        if (hidden && !(await tx.sheet.count({ where: { folder_id: f, hidden: false } }))) throw new Refuse('last_visible')
        await bumpFolder(tx, f, m.id)
      }
    })
  } catch (e) {
    if (e instanceof Refuse) return fail(e.code)
    throw e
  }
  touched()
  return { success: true }
}

/** Reorder by drag (FR-059): the folder's sheets in their new order. */
export async function reorderSheets(folderId: string, ids: string[]): Promise<{ success: true } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseFolder(folderId, m))) return fail('not_authorized')
  const tabs = await prisma.sheet.findMany({ where: { folder_id: folderId }, select: { id: true } })
  const have = new Set(tabs.map(t => t.id))
  const order = [...ids.filter(id => have.has(id)), ...tabs.map(t => t.id).filter(id => !ids.includes(id))]
  await prisma.$transaction(async tx => { await renumberFolder(tx, folderId, order); await bumpFolder(tx, folderId, m.id) })
  touched()
  return { success: true }
}

// ─── linked sheets ──────────────────────────────────────────────────────────

/**
 * Row heights on the board sheets (FR-044, FR-045): shared by the team, one per
 * task and sheet. Null puts a row back to the default. Any member, like the
 * column widths of spec 010. Spec 032 (T029): every board sheet keeps its own,
 * under its key ('linked_content', 'linked_video' or its 'tasks:…' key), with
 * the same access check as its formatting.
 */
export async function setLinkedRowHeights(kind: 'linked_content' | 'linked_video' | `tasks:${string}`, entries: { taskId: string; height: number | null }[]): Promise<{ success: true } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  if (kind !== 'linked_content' && kind !== 'linked_video' && !/^tasks:(space|brand|me):[0-9a-f-]{36}$/i.test(kind)) return fail('invalid')
  if (kind.startsWith('tasks:') && !(await mayUseSheet(kind, m))) return fail('not_authorized')
  const list = entries.slice(0, 500)
  await prisma.$transaction(async tx => {
    for (const e of list) {
      const h = clampOrNull(e.height, { min: 21, max: 400 })
      if (h === null) await tx.linkedRowHeight.deleteMany({ where: { sheet_kind: kind, task_id: e.taskId } })
      else await tx.linkedRowHeight.upsert({
        where: { sheet_kind_task_id: { sheet_kind: kind, task_id: e.taskId } },
        create: { sheet_kind: kind, task_id: e.taskId, height: h },
        update: { height: h },
      })
    }
  })
  return { success: true }
}

/**
 * Formatting and comment markers on the Content or Video sheet (spec 015
 * FR-070–FR-075): keyed by task id and column key, so they follow the task.
 */
/** A linked sheet by id, or by its key ('linked_content', 'linked_video'), as the board's grids know it. */
const linkedWhere = (idOrKey: string) => (idOrKey === 'linked_content' || idOrKey === 'linked_video' || idOrKey.startsWith('tasks:') ? { linked_key: idOrKey } : { id: idOrKey })

/** Spec 037 (US4): this person's own sort on a Content-look sheet, and whether they may save it for everyone. */
export interface SheetSortView { unsaved: SortKey[] | null; maySave: boolean }

export async function loadLinkedSheetExtras(sheetId: string): Promise<{ success: true; extras: SheetExtras; sheetId: string; sortView: SheetSortView } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(sheetId, m))) return fail('not_authorized')
  const sheet = await prisma.sheet.findUnique({ where: linkedWhere(sheetId), select: { id: true, kind: true } })
  if (!sheet) return fail('gone')
  if (!isLinkedKind(sheet.kind)) return fail('not_linked')
  const extras = await loadExtras(sheet.id)
  const rows = await prisma.viewSettings.findMany({ where: { node: 'everything', view_key: `sheet:${sheet.id}`, who: { in: ['all', m.id] } }, select: { who: true, settings: true } })
  const all = cleanViewSettings(rows.find(r => r.who === 'all')?.settings)
  const mine = cleanViewSettings(rows.find(r => r.who === m.id)?.settings)
  const sortView: SheetSortView = {
    unsaved: mine.sheetSort ?? null,
    maySave: maySaveView({ kind: 'sheet', protected: isProtected('sheet', all.protected) }, m),
  }
  return { success: true, sheetId: sheet.id, extras: { ...extras, merges: [] }, sortView }
}

/**
 * Save formatting on the Content or Video sheet (FR-072): any member, like the
 * team's own columns, and never a change to the tasks. Merges aren't offered
 * there (FR-074), so a call with merges is refused as `linked`.
 */
export async function applyLinkedFormats(sheetId: string, changes: { formats?: FormatWrite[]; merges?: unknown; rules?: SheetChanges['rules']; view?: Pick<ViewWrite, 'filter' | 'sort' | 'filterArea' | 'groupBy' | 'words' | 'show' | 'colFields'>; tables?: unknown }): Promise<{ success: true; updatedAt: string } | Fail> {
  const m = await me()
  if (!m) return fail('not_authenticated')
  // Private workbooks (My tasks, a Space's) only for those who may open them.
  if (!(await mayUseSheet(sheetId, m))) return fail('not_authorized')
  if (changes.merges || changes.tables) return fail('linked')
  const formats = changes.formats ?? []
  if (formats.length > MAX_FORMATS_PER_CALL) return fail('too_many_formats')
  const sheet = await prisma.sheet.findUnique({ where: linkedWhere(sheetId), select: { id: true, kind: true, folder_id: true } })
  if (!sheet) return fail('gone')
  if (!isLinkedKind(sheet.kind)) return fail('not_linked')
  const now = new Date()
  const refused = await prisma.$transaction(async tx => {
    if (formats.length) await writeFormats(tx, sheet.id, m.id, formats)
    // Stage 3 (FR-075): rules over whole columns, and a sort and filter that live in the sheet, never on the board.
    if (changes.rules) await writeRules(tx, sheet.id, { put: changes.rules.put?.map(r => ({ ...r, range: { rows: 'all', cols: r.range?.cols ?? [] } })), remove: changes.rules.remove })
    if (changes.view) await writeViewJson(tx, sheet.id, { ...('filter' in changes.view ? { filter: changes.view.filter } : {}), ...('sort' in changes.view ? { sort: changes.view.sort } : {}), ...('filterArea' in changes.view ? { filterArea: changes.view.filterArea ? { header: null, cols: [] } : null } : {}), ...('groupBy' in changes.view ? { groupBy: changes.view.groupBy } : {}), ...('words' in changes.view ? { words: changes.view.words } : {}), ...('show' in changes.view ? { show: changes.view.show } : {}), ...('colFields' in changes.view ? { colFields: changes.view.colFields } : {}) })
    await bumpFolder(tx, sheet.folder_id, m.id)
    return null
  }, { timeout: 30_000 }).catch(e => { if (e instanceof Refuse) return e; throw e })
  if (refused) return fail(refused.code)
  return { success: true, updatedAt: now.toISOString() }
}
