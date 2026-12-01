'use server'

/**
 * A blank sheet's columns linked to board tasks (spec 016, contracts/server.md).
 *
 * Every change to a task goes through the board's own actions, so the same
 * people may change the same things, stage moves follow the same rules and
 * celebrate the same way, and links and members are checked the same way
 * (research R5). This file only routes, checks the sheet, and keeps snapshots.
 */
import { photoUrl } from '@/lib/photo'
import { visibleTaskWhere } from '@/lib/task-visibility-server'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import type { LinkedTask, SheetTaskMap, StageId, TaskField, TaskFieldDef, TaskFieldResult, TaskFieldValues, TaskFieldWrite } from '@/types/index'
import { mapTaskField } from '@/lib/mappers'
import { STAGE_META } from '@/lib/stage-meta'
import { cleanMap, libFieldId, libInput, matchMember, matchPriority, matchStage, readDay, taskLink, wordValue } from '@/lib/sheet-links'
import { linkedTasks, resolveCells, snapshotOf, teamColumns } from '@/lib/sheet-links-server'
import { createTask, setTaskStage, updateTask } from './tasks'
import { setPieceLink, updatePiece } from './content'
import { setValue } from './sheet-columns'
import { setFieldValue } from './task-fields'
import { loadSpacesWithSettings } from '@/lib/space-settings-server'
import { mayCreateIn } from '@/lib/space-settings'

type Fail = { success: false; error: string }
const fail = (error: string): Fail => ({ success: false, error })
const MAX_WRITES = 2000
const MAX_CREATE = 200
const isAdmin = (m: { access: string }) => m.access === 'admin'
const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)

type SheetOk = { ok: true; m: NonNullable<Awaited<ReturnType<typeof getSessionMember>>>; map: SheetTaskMap | null }
/** The sheet, checked: it exists, it is blank, and this member may edit it (spec 013 protection). */
async function sheetFor(sheetId: string): Promise<SheetOk | { ok: false; error: string }> {
  const m = await getSessionMember()
  if (!m) return { ok: false, error: 'not_authenticated' }
  if (typeof sheetId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sheetId)) return { ok: false, error: 'gone' }
  const sheet = await prisma.sheet.findUnique({ where: { id: sheetId }, select: { kind: true, protected_by: true, task_map: true } })
  if (!sheet) return { ok: false, error: 'gone' }
  if (sheet.kind !== 'blank') return { ok: false, error: 'not_blank' }
  if (sheet.protected_by && sheet.protected_by !== m.id && !isAdmin(m)) return { ok: false, error: 'protected' }
  return { ok: true, m, map: (sheet.task_map ?? null) as SheetTaskMap | null }
}

// ─── linking rows (US1) ──────────────────────────────────────────────────────

export interface LinkAnswer {
  success: true
  linked: { rowId: string; taskId: string }[]
  ambiguous: { rowId: string; text: string; choices: { id: string; name: string; stage: string; project: string; assignee: string }[] }[]
  unmatched: { rowId: string; text: string }[]
  /** Rows that were linked and now aren't (their Task cell is empty or names nothing). */
  cleared: string[]
  tasks: Record<string, LinkedTask>
}

/** Resolve Task cells and save each row's task (R3). The client records the undo step from the answer. */
export async function resolveTaskCells(sheetId: string, cells: { rowId: string; text: string }[]): Promise<LinkAnswer | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  const list = (Array.isArray(cells) ? cells : []).filter(c => c && isId(c.rowId) && typeof c.text === 'string').slice(0, MAX_WRITES).map(c => ({ rowId: c.rowId, text: c.text.slice(0, 500) }))
  const rows = await prisma.sheetRow.findMany({ where: { sheet_id: sheetId, id: { in: list.map(c => c.rowId) } }, select: { id: true, task_id: true } })
  const real = new Map(rows.map(r => [r.id, r.task_id]))
  const mine = list.filter(c => real.has(c.rowId))
  const r = await resolveCells(mine)
  // A row whose cell names nothing (or several tasks) is no longer linked.
  const cleared = [...r.empty, ...r.unmatched.map(x => x.rowId), ...r.ambiguous.map(x => x.rowId)].filter(id => real.get(id))
  const sets = [...r.linked.map(x => ({ rowId: x.rowId, taskId: x.taskId as string | null })), ...cleared.map(rowId => ({ rowId, taskId: null }))]
  if (sets.length) {
    await prisma.$executeRaw`UPDATE sheet_rows s SET task_id = t.tid FROM unnest(${sets.map(x => x.rowId)}::uuid[], ${sets.map(x => x.taskId)}::text[]::uuid[]) AS t(rid, tid)
      WHERE s.id = t.rid AND s.sheet_id = ${sheetId}::uuid`
  }
  const choiceIds = [...new Set(r.ambiguous.flatMap(a => a.choices))]
  const choiceRows = choiceIds.length ? await prisma.task.findMany({
    where: { id: { in: choiceIds } },
    select: { id: true, name: true, status: true, project: { select: { name: true } }, assignee: { select: { name: true } } },
  }) : []
  const byId = new Map(choiceRows.map(c => [c.id, { id: c.id, name: c.name, stage: c.status, project: c.project?.name ?? '', assignee: c.assignee?.name ?? '' }]))
  return {
    success: true,
    linked: r.linked,
    ambiguous: r.ambiguous.map(a => ({ rowId: a.rowId, text: a.text, choices: a.choices.map(id => byId.get(id)!).filter(Boolean) })),
    unmatched: r.unmatched,
    cleared,
    tasks: await linkedTasks(r.linked.map(x => x.taskId), s.map, s.m),
  }
}

/** Make a column the Task column (keeping the other fields) and resolve every row in it. */
export async function linkColumn(sheetId: string, colId: string): Promise<(LinkAnswer & { taskMap: SheetTaskMap }) | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  const col = await prisma.sheetCol.findFirst({ where: { id: colId, sheet_id: sheetId }, select: { id: true } })
  if (!col) return fail('gone')
  const fields = { ...(s.map?.fields ?? {}) }
  delete fields[colId]
  const taskMap: SheetTaskMap = { taskCol: colId, fields }
  await prisma.sheet.update({ where: { id: sheetId }, data: { task_map: taskMap as never } })
  const cells = await prisma.sheetRow.findMany({ where: { sheet_id: sheetId }, select: { id: true, cells: { where: { col_id: colId }, select: { value: true } } } })
  const res = await resolveTaskCells(sheetId, cells.map(r => ({ rowId: r.id, text: r.cells[0]?.value ?? '' })))
  if (!res.success) return res
  return { ...res, taskMap, tasks: await linkedTasks(res.linked.map(x => x.taskId), taskMap, s.m) }
}

// ─── writing mapped cells (US2) ──────────────────────────────────────────────

const LINK_ROLE = { 'link:doc': 'working_doc', 'link:design': 'design' } as const
const stageList = () => (Object.keys(STAGE_META) as StageId[]).map(id => ({ id, names: [STAGE_META[id].label_en, STAGE_META[id].label_ar] }))

/** One mapped cell to its task, through the board's own action. Null = saved; otherwise the reason. */
async function writeOne(taskId: string, field: TaskField, raw: string, ctx: { members: { id: string; name: string }[]; themes: { id: string; name: string }[]; types: string[]; words?: SheetTaskMap['words']; lib?: Map<string, string> }): Promise<{ error?: string; celebrate?: boolean }> {
  const v = raw.trim()
  const r = (x: { success: boolean; error?: string }) => (x.success ? {} : { error: x.error ?? 'generic' })
  switch (field) {
    case 'title': return v ? r(await updateTask(taskId, { name: v })) : { error: 'bad_value' }
    case 'due': { if (!v.trim()) return r(await updateTask(taskId, { due_date: null })); const d = readDay(v); return d ? r(await updateTask(taskId, { due_date: d })) : { error: 'bad_date' } }
    case 'priority': { const p = matchPriority(v, ctx.words?.priority); return p ? r(await updateTask(taskId, { priority: p })) : { error: 'bad_value' } }
    case 'platform': return r(await updateTask(taskId, { platform: v }))
    case 'type': { const w = wordValue(v, ctx.words?.type); const t = ctx.types.find(x => x.toLowerCase() === (w ?? v).toLowerCase()); return v && !t ? { error: 'bad_value' } : r(await updateTask(taskId, { content_type_label: t ?? '' })) }
    case 'assignee': case 'owner': {
      if (!v) return field === 'owner' ? { error: 'bad_value' } : r(await updateTask(taskId, { assignee_id: null }))
      const m = matchMember(v, ctx.members)
      if (m === 'none') return { error: 'unknown_member' }
      if (m === 'ambiguous') return { error: 'ambiguous_member' }
      return r(await updateTask(taskId, field === 'owner' ? { task_owner_id: m.id } : { assignee_id: m.id }))
    }
    case 'stage': {
      const id = matchStage(v, stageList(), ctx.words?.stage)
      if (!id) return { error: 'bad_stage' }
      const res = await setTaskStage(taskId, id as StageId)
      return res.success ? { celebrate: res.shouldCelebrate } : { error: res.error === 'not_authorized' ? 'not_allowed_move' : res.error ?? 'generic' }
    }
    case 'theme': {
      const t = ctx.themes.find(x => x.name.trim().toLowerCase() === v.toLowerCase())
      return t ? r(await updateTask(taskId, { project_id: t.id })) : { error: 'bad_value' }
    }
    case 'pillar': {
      if (!v) return r(await updatePiece(taskId, { pillar_id: null }))
      const task = await prisma.task.findUnique({ where: { id: taskId }, select: { project_id: true } })
      const p = task?.project_id ? await prisma.contentPillar.findFirst({ where: { project_id: task.project_id, name: { equals: v, mode: 'insensitive' } }, select: { id: true } }) : null
      return p ? r(await updatePiece(taskId, { pillar_id: p.id })) : { error: 'bad_value' }
    }
    case 'link:doc': case 'link:design': return r(await setPieceLink(taskId, LINK_ROLE[field], v))
    case 'link:post': return r(await updatePiece(taskId, { post_url: v || null }))
    case 'link:published': return r(await updatePiece(taskId, { published_url: v || null }))
    case 'task': return { error: 'bad_value' }
    default: {
      // Spec 028: a library field, through the panel's own write (its parse, its rules).
      const lib = libFieldId(field)
      if (lib) {
        const kind = ctx.lib?.get(lib) ?? (await prisma.taskField.findUnique({ where: { id: lib }, select: { kind: true } }))?.kind
        if (!kind) return { error: 'gone' }
        let input = libInput(kind, v)
        if (kind === 'person' && typeof input === 'string' && !/^[0-9a-f-]{36}$/i.test(input)) {
          const who = matchMember(input, ctx.members.length ? ctx.members : await prisma.member.findMany({ select: { id: true, name: true } }))
          if (who === 'none') return { error: 'unknown_member' }
          if (who === 'ambiguous') return { error: 'ambiguous_member' }
          input = who.id
        }
        const res = await setFieldValue(taskId, lib, input)
        return res.success ? {} : { error: res.error === 'invalid' ? 'bad_value' : res.error }
      }
      const res = await setValue(field.slice(4), taskId, v)
      return res.success ? {} : { error: res.error }
    }
  }
}

/**
 * Save mapped cells to their tasks (R5). Each write is checked on its own;
 * a refusal never stops the rest. Saved writes keep a snapshot in the sheet
 * cell (R7), so unmapping or a deleted task leaves the last value.
 */
export async function writeTaskFields(sheetId: string, writes: TaskFieldWrite[], mapNow?: SheetTaskMap | null): Promise<{ success: true; results: TaskFieldResult[]; tasks: Record<string, LinkedTask> } | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  // Spec 019: the sheet's mapping as the screen has it (a field just added, words just saved) may not have reached the server yet.
  if (mapNow) {
    const [colRows, team] = await Promise.all([prisma.sheetCol.findMany({ where: { sheet_id: sheetId }, select: { id: true } }), teamColumns()])
    const clean = cleanMap(mapNow, new Set(colRows.map(c => c.id)), new Set(team.map(c => c.id)))
    if (clean) s.map = clean
  }
  if (!s.map) return fail('not_linked')
  const list = (Array.isArray(writes) ? writes : []).filter(w => w && isId(w.rowId) && typeof w.field === 'string')
  if (list.length > MAX_WRITES) return fail('too_many')
  const colOf = new Map(Object.entries(s.map.fields).map(([c, f]) => [f, c]))
  const rows = await prisma.sheetRow.findMany({ where: { sheet_id: sheetId, id: { in: list.map(w => w.rowId) } }, select: { id: true, task_id: true } })
  const taskOf = new Map(rows.map(r => [r.id, r.task_id]))
  const before = await linkedTasks([...new Set(rows.map(r => r.task_id).filter((x): x is string => !!x))], s.map, s.m)
  const needs = (f: string) => list.some(w => w.field === f)
  const libIds = [...new Set(list.map(w => libFieldId(w.field)).filter((x): x is string => !!x))]
  const [members, themes, types, libRows] = await Promise.all([
    needs('assignee') || needs('owner') || libIds.length ? prisma.member.findMany({ select: { id: true, name: true } }) : [],
    needs('theme') ? prisma.project.findMany({ where: { is_theme: true }, select: { id: true, name: true } }) : [],
    needs('type') ? prisma.contentType.findMany({ select: { label: true } }).then(r => r.map(x => x.label)) : [],
    libIds.length ? prisma.taskField.findMany({ where: { id: { in: libIds } }, select: { id: true, kind: true } }) : [],
  ])
  const lib = new Map(libRows.map(f => [f.id, f.kind]))
  const results: TaskFieldResult[] = []
  const snaps: { rowId: string; colId: string; value: string }[] = []
  for (const w of list) {
    const field = w.field, value = typeof w.value === 'string' ? w.value.slice(0, 5000) : ''
    const taskId = taskOf.get(w.rowId)
    const col = colOf.get(field)
    if (!col) { results.push({ rowId: w.rowId, field, ok: false, reason: 'not_mapped' }); continue }
    if (!taskId) { results.push({ rowId: w.rowId, field, ok: false, reason: 'not_linked' }); continue }
    const t = before[taskId]
    if (!t) { results.push({ rowId: w.rowId, field, ok: false, reason: 'gone' }); continue }
    if (!t.applies.includes(field)) { results.push({ rowId: w.rowId, field, ok: false, reason: 'not_applicable' }); continue }
    if (t.dropped && field !== 'stage') { results.push({ rowId: w.rowId, field, ok: false, reason: 'dropped' }); continue }
    if (field !== 'stage' && !t.editable) { results.push({ rowId: w.rowId, field, ok: false, reason: 'not_authorized' }); continue }
    if ((t.values[field] ?? '') === value.trim()) { results.push({ rowId: w.rowId, field, ok: true, shown: value.trim() }); continue }
    // Spec 019: a stage named by this sheet's word, already the task's stage, is no change.
    if (field === 'stage' && matchStage(value, stageList(), s.map.words?.stage) === t.stage) { results.push({ rowId: w.rowId, field, ok: true }); continue }
    const out = await writeOne(taskId, field, value, { members, themes, types, words: s.map.words, lib })
    if (out.error) { results.push({ rowId: w.rowId, field, ok: false, reason: out.error }); continue }
    const stageLabel = field === 'stage' ? STAGE_META[matchStage(value, stageList(), s.map.words?.stage) as StageId]?.label_en : undefined
    results.push({ rowId: w.rowId, field, ok: true, celebrate: out.celebrate, stageLabel })
  }
  const after = await linkedTasks(Object.keys(before), s.map, s.m)
  for (const r of results) {
    if (!r.ok) continue
    const tid = taskOf.get(r.rowId)!
    const shown = after[tid]?.values[r.field] ?? ''
    r.shown = shown
    snaps.push({ rowId: r.rowId, colId: colOf.get(r.field)!, value: snapshotOf(r.field, shown) })
  }
  await writeSnapshots(sheetId, s.m.id, snaps)
  if (results.some(r => r.ok)) revalidatePath('/board')
  return { success: true, results, tasks: after }
}

/** Snapshot cells (R7): the last value the sheet showed for a mapped field. */
async function writeSnapshots(sheetId: string, by: string, snaps: { rowId: string; colId: string; value: string }[]) {
  const put = snaps.filter(x => x.value !== ''), clear = snaps.filter(x => x.value === '')
  if (clear.length) {
    await prisma.$executeRaw`DELETE FROM sheet_cells WHERE sheet_id = ${sheetId}::uuid AND (row_id, col_id) IN (
      SELECT * FROM unnest(${clear.map(c => c.rowId)}::uuid[], ${clear.map(c => c.colId)}::uuid[]))`
  }
  if (put.length) {
    await prisma.$executeRaw`INSERT INTO sheet_cells (sheet_id, row_id, col_id, value, updated_by, updated_at)
      SELECT ${sheetId}::uuid, r, c, v, ${by}::uuid, now()
      FROM unnest(${put.map(c => c.rowId)}::uuid[], ${put.map(c => c.colId)}::uuid[], ${put.map(c => c.value)}::text[]) AS t(r, c, v)
      ON CONFLICT (row_id, col_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`
  }
}

/**
 * Board changes for an open sheet (R6): linked tasks' mapped fields, with
 * snapshots brought up to date. Rows whose task was deleted are listed as gone.
 */
export async function refreshTaskFields(sheetId: string): Promise<{ success: true; tasks: Record<string, LinkedTask>; rowTasks: Record<string, string>; gone: string[]; cells: { rowId: string; colId: string; value: string }[] } | Fail> {
  const m = await getSessionMember()
  if (!m) return fail('not_authenticated')
  const sheet = await prisma.sheet.findUnique({ where: { id: sheetId }, select: { kind: true, task_map: true } })
  if (!sheet || sheet.kind !== 'blank') return fail('gone')
  const map = (sheet.task_map ?? null) as SheetTaskMap | null
  const rows = await prisma.sheetRow.findMany({ where: { sheet_id: sheetId, task_id: { not: null } }, select: { id: true, task_id: true } })
  // Spec 028: rows link one by one, with or without a field map.
  const tasks = rows.length ? await linkedTasks(rows.map(r => r.task_id!), map, m) : {}
  const cells: { rowId: string; colId: string; value: string }[] = []
  if (map) {
    const have = await prisma.sheetCell.findMany({ where: { sheet_id: sheetId, row_id: { in: rows.map(r => r.id) }, col_id: { in: [...Object.keys(map.fields), ...(map.taskCol ? [map.taskCol] : [])] } }, select: { row_id: true, col_id: true, value: true } })
    const cur = new Map(have.map(c => [`${c.row_id}|${c.col_id}`, c.value]))
    for (const r of rows) {
      const t = tasks[r.task_id!]
      if (!t) continue
      // Spec 019: a linked row's Task cell is the task's title (a pasted link, or a rename on the board, becomes the current title).
      if (map.taskCol && t.name && (cur.get(`${r.id}|${map.taskCol}`) ?? '') !== t.name) cells.push({ rowId: r.id, colId: map.taskCol, value: t.name })
      for (const [colId, f] of Object.entries(map.fields)) {
        if (!t.applies.includes(f)) continue
        const v = snapshotOf(f, t.values[f] ?? '')
        if ((cur.get(`${r.id}|${colId}`) ?? '') !== v) cells.push({ rowId: r.id, colId, value: v })
      }
    }
    if (cells.length) await writeSnapshots(sheetId, m.id, cells)
  }
  // `task_id` is set null when a task is deleted; rows the client still thinks are linked find out here.
  return { success: true, tasks, rowTasks: Object.fromEntries(rows.map(r => [r.id, r.task_id!])), gone: [], cells }
}

/** Values of these tasks under a mapping not saved yet (linking, Choose a task, Add tasks). Snapshots are left to the client's undo step. */
export async function taskValues(sheetId: string, taskIds: string[], map: SheetTaskMap | null): Promise<{ success: true; tasks: Record<string, LinkedTask> } | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  const ids = (Array.isArray(taskIds) ? taskIds : []).filter(x => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, MAX_WRITES)
  const m = map ?? s.map
  if (!m || typeof m.fields !== 'object') return { success: true, tasks: await linkedTasks(ids, null, s.m) }
  const team = new Set((await teamColumns()).map(c => c.id))
  const fields = Object.fromEntries(Object.entries(m.fields).filter(([, f]) => typeof f === 'string' && (!f.startsWith('col:') || team.has(f.slice(4))))) as SheetTaskMap['fields']
  return { success: true, tasks: await linkedTasks(ids, { taskCol: typeof m.taskCol === 'string' ? m.taskCol : null, fields }, s.m) }
}

// ─── finding and creating tasks (US3, US4) ───────────────────────────────────

/**
 * Owner, 30 Nov 2026: where a spreadsheet tab's new tasks go — the tab's Space (its tag, else the Space whose
 * workbook it sits in, else the Content or Video folder's Space) and its brand (its tag, else its brand
 * folder's). Neither: the creator's default Spaces and no brand, as before.
 */
async function tabHome(sheetId: string): Promise<{ spaceId: string | null; brandId: string | null }> {
  const s = await prisma.sheet.findUnique({ where: { id: sheetId }, select: { space_id: true, brand_id: true, folder: { select: { kind: true, linked_key: true, brand_id: true } } } })
  if (!s) return { spaceId: null, brandId: null }
  const key = s.folder.linked_key ?? ''
  let spaceId = s.space_id ?? (key.startsWith('node:space:') ? key.slice('node:space:'.length) : null)
  if (!spaceId && (s.folder.kind === 'content' || s.folder.kind === 'video')) spaceId = (await prisma.teamSpace.findFirst({ where: { key: s.folder.kind }, select: { id: true } }))?.id ?? null
  return { spaceId, brandId: s.brand_id ?? s.folder.brand_id ?? null }
}

export interface TaskHit { id: string; name: string; stage: string; project: string; assignee: string; dropped: boolean }
/** Tasks for Choose a task and Add tasks…: title matches first, then the rest; up to 50. */
export async function searchTasks(query: string, filters: { stage?: string; personId?: string; projectId?: string } = {}): Promise<{ success: true; tasks: TaskHit[] } | Fail> {
  const m = await getSessionMember()
  if (!m) return fail('not_authenticated')
  const q = (typeof query === 'string' ? query : '').trim().slice(0, 200)
  const where = {
    ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
    ...(filters.stage ? { status: filters.stage } : {}),
    ...(filters.personId ? { OR: [{ assignee_id: filters.personId }, { task_owner_id: filters.personId }] } : {}),
    ...(filters.projectId ? { project_id: filters.projectId } : {}),
  }
  // UT-09 (28 Nov 2026): only tasks this member may see (src/lib/task-visibility.ts).
  const rows = await prisma.task.findMany({
    where: { AND: [where, await visibleTaskWhere(m)] }, take: 50, orderBy: [{ dropped_at: { sort: 'asc', nulls: 'first' } }, { updated_at: 'desc' }],
    select: { id: true, name: true, status: true, dropped_at: true, project: { select: { name: true } }, assignee: { select: { name: true } } },
  })
  const exact = (n: string) => (q && n.toLowerCase() === q.toLowerCase() ? 0 : 1)
  return {
    success: true,
    tasks: rows.sort((a, b) => exact(a.name) - exact(b.name)).map(t => ({ id: t.id, name: t.name, stage: t.status, project: t.project?.name ?? '', assignee: t.assignee?.name ?? '', dropped: !!t.dropped_at })),
  }
}

/** What Add tasks… and the mapping dialog offer: projects, people and the team columns. */
export interface LinkChoices {
  success: true
  projects: { id: string; name: string; isTheme: boolean }[]
  /** Spec 019: colour and photo for the people picker; the workspace's content types; each theme's pillars. */
  people: { id: string; name: string; color: string | null; avatar: string | null }[]
  types: string[]
  pillars: { id: string; name: string; projectId: string }[]
  teamCols: { id: string; name: string; sheet: string }[]
  canCreate: boolean
  /** Spec 019: who is asking (the team sheet's Mine), and whether they may add a theme (admins). */
  me: string
  canAddTheme: boolean
  /** Spec 028: the field library (Caption, Channels, custom fields), retired ones left out. */
  library: TaskFieldDef[]
}
export async function linkChoices(): Promise<LinkChoices | Fail> {
  const m = await getSessionMember()
  if (!m) return fail('not_authenticated')
  const [projects, people, teamCols, types, pillars, library] = await Promise.all([
    prisma.project.findMany({ select: { id: true, name: true, is_theme: true }, orderBy: { name: 'asc' } }),
    prisma.member.findMany({ select: { id: true, name: true, color: true, avatar_url: true }, orderBy: { name: 'asc' } }),
    teamColumns(),
    prisma.contentType.findMany({ select: { label: true }, orderBy: { label: 'asc' } }),
    prisma.contentPillar.findMany({ select: { id: true, name: true, project_id: true }, orderBy: { name: 'asc' } }),
    prisma.taskField.findMany({ where: { retired_at: null }, orderBy: [{ position: 'asc' }, { name_en: 'asc' }] }),
  ])
  return {
    success: true,
    projects: projects.map(p => ({ id: p.id, name: p.name, isTheme: p.is_theme })),
    people: people.map(p => ({ id: p.id, name: p.name, color: p.color, avatar: photoUrl('member', p.id, p.avatar_url) ?? null })),
    types: types.map(t => t.label),
    pillars: pillars.map(p => ({ id: p.id, name: p.name, projectId: p.project_id })),
    // Spec 021 (FR-027a): everyone may create tasks they own; createTask checks the owner.
    teamCols, canCreate: true, me: m.id, canAddTheme: m.access === 'admin' || m.access === 'superuser',
    library: library.map(mapTaskField),
  }
}

/**
 * Create a plain board task for each row (R8, clarified Q2): in the first
 * stage, with no project, theme or pillar, owned by the creator unless an
 * owner is given; then link the rows and put the task's link in the Task cell.
 */
export async function createTasksForRows(sheetId: string, rows: { rowId: string; values: TaskFieldValues }[], shared: { due?: string }): Promise<{ success: true; created: { rowId: string; taskId: string; link: string }[]; problems: { rowId: string; reason: string }[]; tasks: Record<string, LinkedTask> } | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  // Spec 021 (R10): users may create rows' tasks for themselves; createTask
  // refuses any other owner or assignee, row by row.
  if (!s.map) return fail('not_linked')
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && isId(r.rowId))
  if (list.length > MAX_CREATE) return fail('too_many')
  const real = new Map((await prisma.sheetRow.findMany({ where: { sheet_id: sheetId, id: { in: list.map(r => r.rowId) } }, select: { id: true, task_id: true } })).map(r => [r.id, r.task_id]))
  const [members, types] = await Promise.all([prisma.member.findMany({ select: { id: true, name: true } }), prisma.contentType.findMany({ select: { label: true } }).then(r => r.map(x => x.label))])
  const sharedDue = readDay(shared?.due ?? '')
  const home = await tabHome(sheetId)
  const created: { rowId: string; taskId: string; link: string }[] = []
  const problems: { rowId: string; reason: string }[] = []
  for (const row of list) {
    if (!real.has(row.rowId)) { problems.push({ rowId: row.rowId, reason: 'gone' }); continue }
    if (real.get(row.rowId)) { problems.push({ rowId: row.rowId, reason: 'already_linked' }); continue }
    const v = row.values ?? {}
    const name = (v.title ?? '').trim()
    if (!name) { problems.push({ rowId: row.rowId, reason: 'no_title' }); continue }
    const due = v.due ? readDay(v.due) : sharedDue
    if (!due) { problems.push({ rowId: row.rowId, reason: 'bad_date' }); continue }
    const who = (k: 'assignee' | 'owner') => { const t = (v[k] ?? '').trim(); if (!t) return null; const m = matchMember(t, members); return m === 'none' || m === 'ambiguous' ? 'bad' as const : m.id }
    const assignee = who('assignee'), owner = who('owner')
    if (assignee === 'bad' || owner === 'bad') { problems.push({ rowId: row.rowId, reason: 'unknown_member' }); continue }
    const type = v.type ? types.find(x => x.toLowerCase() === v.type!.trim().toLowerCase()) : undefined
    if (v.type && !type) { problems.push({ rowId: row.rowId, reason: 'bad_type' }); continue }
    const res = await createTask({
      name, brand_id: home.brandId ?? '', content_type_label: type ?? '', task_owner_id: owner ?? s.m.id, assignee_id: assignee ?? undefined,
      due_date: due, platform: v.platform?.trim() || undefined, project_id: null, space_id: home.spaceId,
      priority: v.priority ? matchPriority(v.priority) ?? undefined : undefined,
    })
    if (!res.success || !res.id) { problems.push({ rowId: row.rowId, reason: res.error ?? 'generic' }); continue }
    await markOrigin(res.id, sheetId, row.rowId)
    created.push({ rowId: row.rowId, taskId: res.id, link: taskLink(res.id) })
  }
  if (created.length) {
    await prisma.$executeRaw`UPDATE sheet_rows s SET task_id = t.tid FROM unnest(${created.map(x => x.rowId)}::uuid[], ${created.map(x => x.taskId)}::text[]::uuid[]) AS t(rid, tid)
      WHERE s.id = t.rid AND s.sheet_id = ${sheetId}::uuid`
    const taskCol = s.map.taskCol
    if (taskCol) await writeSnapshots(sheetId, s.m.id, created.map(c => ({ rowId: c.rowId, colId: taskCol, value: c.link })))
  }
  return { success: true, created, problems, tasks: await linkedTasks(created.map(c => c.taskId), s.map, s.m) }
}

// ─── spec 028: Create task on one row ────────────────────────────────────────

/** The task's origin: this sheet and row, and the sheet's name as it is now ("From sheet · <name>"). */
async function markOrigin(taskId: string, sheetId: string, rowId: string) {
  const sheet = await prisma.sheet.findUnique({ where: { id: sheetId }, select: { name: true } })
  // updated_at is left alone: undo deletes the task only if nobody changed it since (research R7).
  await prisma.task.update({ where: { id: taskId }, data: { from_sheet_id: sheetId, from_row_id: rowId, from_sheet_name: sheet?.name ?? null } })
}

/** The Spaces this member may create tasks in, for "Which Space?". */
async function creatableSpaces(m: { id: string; access: string }) {
  const [spaces, members, order] = await Promise.all([
    loadSpacesWithSettings(),
    prisma.teamSpaceMember.findMany({ select: { space_id: true, member_id: true } }),
    // The sidebar's order.
    prisma.teamSpace.findMany({ where: { archived_at: null }, orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }], select: { id: true } }),
  ])
  const at = new Map(order.map((x, i) => [x.id, i]))
  return spaces.filter(sp => mayCreateIn(sp.settings, m, members.filter(x => x.space_id === sp.id).map(x => x.member_id)))
    .sort((a, b) => (at.get(a.id) ?? 99) - (at.get(b.id) ?? 99))
    .map(sp => ({ id: sp.id, name: sp.name, key: sp.key }))
}

/**
 * Where Create task puts a row's task (research R4): a Space tab's Space; a
 * brand tab's Content Space; a My tasks tab asks (`home` null, `ask` true).
 */
async function rowTaskHome(sheetId: string): Promise<{ spaceId: string | null; brandId: string | null }> {
  const home = await tabHome(sheetId)
  if (home.spaceId || !home.brandId) return home
  const content = await prisma.teamSpace.findFirst({ where: { key: 'content', archived_at: null }, select: { id: true } })
  return { spaceId: content?.id ?? null, brandId: home.brandId }
}

export interface RowTaskPlaces {
  success: true
  /** The Space a row's task goes to, or null (My tasks: ask). */
  home: { id: string; name: string } | null
  /** Spaces to choose from (My tasks), with the home first when there is one. */
  spaces: { id: string; name: string }[]
}
export async function rowTaskPlaces(sheetId: string): Promise<RowTaskPlaces | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  const [home, spaces] = await Promise.all([rowTaskHome(sheetId), creatableSpaces(s.m)])
  const homeSpace = home.spaceId ? await prisma.teamSpace.findUnique({ where: { id: home.spaceId }, select: { id: true, name: true } }) : null
  return { success: true, home: homeSpace, spaces: spaces.map(x => ({ id: x.id, name: x.name })) }
}

export interface RowTaskAnswer {
  success: true
  taskId: string
  space: { id: string; name: string } | null
  /** The task's updated_at right after it was made: undo deletes it only while it is unchanged. */
  at: string
  tasks: Record<string, LinkedTask>
  /** Values that stayed on the row: the field and why (not on this type, not allowed, not understood). */
  kept: { field: TaskField; reason: string }[]
}

/**
 * Spec 028 (US2): one plain row becomes a task in the sheet's home Space
 * (FR-003–FR-007). The task is made by the board's createTask (the Space's start
 * stage, defaults, create rules); the row's other values go through the same
 * writes as a linked cell; values a task can't take stay on the row.
 */
export async function createRowTask(sheetId: string, rowId: string, values: TaskFieldValues, opts: { spaceId?: string } = {}): Promise<RowTaskAnswer | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  if (!isId(rowId)) return fail('gone')
  const row = await prisma.sheetRow.findFirst({ where: { id: rowId, sheet_id: sheetId }, select: { task_id: true } })
  if (!row) return fail('gone')
  if (row.task_id) return fail('already_linked')
  const v: TaskFieldValues = {}
  for (const [k, x] of Object.entries(values ?? {})) if (typeof x === 'string' && x.trim()) v[k as TaskField] = x.slice(0, 5000)
  const name = (v.title ?? '').trim().slice(0, 500)
  if (!name) return fail('no_title')
  const home = await rowTaskHome(sheetId)
  let spaceId = home.spaceId
  if (opts.spaceId) {
    if (!isId(opts.spaceId)) return fail('no_space')
    spaceId = opts.spaceId
  }
  if (!spaceId) return fail('no_space')
  const [members, types, themes] = await Promise.all([
    prisma.member.findMany({ select: { id: true, name: true } }),
    prisma.contentType.findMany({ select: { label: true } }).then(r => r.map(x => x.label)),
    prisma.project.findMany({ where: { is_theme: true }, select: { id: true, name: true } }),
  ])
  const kept: { field: TaskField; reason: string }[] = []
  const who = (k: 'assignee' | 'owner') => {
    const t = (v[k] ?? '').trim()
    if (!t) return undefined
    const hit = matchMember(t, members)
    if (hit === 'none' || hit === 'ambiguous') { kept.push({ field: k, reason: hit === 'none' ? 'unknown_member' : 'ambiguous_member' }); return undefined }
    return hit.id
  }
  const assignee = who('assignee'), owner = who('owner')
  const typeWord = v.type ? wordValue(v.type, s.map?.words?.type) ?? v.type : ''
  const type = typeWord ? types.find(x => x.toLowerCase() === typeWord.trim().toLowerCase()) : undefined
  if (v.type && !type) kept.push({ field: 'type', reason: 'bad_value' })
  const due = v.due ? readDay(v.due) : null
  if (v.due && !due) kept.push({ field: 'due', reason: 'bad_date' })
  const priority = v.priority ? matchPriority(v.priority, s.map?.words?.priority) ?? undefined : undefined
  if (v.priority && !priority) kept.push({ field: 'priority', reason: 'bad_value' })
  const res = await createTask({
    name, brand_id: home.brandId ?? '', content_type_label: type ?? '', task_owner_id: owner ?? s.m.id,
    ...(assignee ? { assignee_id: assignee } : {}),
    ...(due ? { due_date: due } : {}), platform: v.platform?.trim() || undefined, project_id: null, space_id: spaceId, priority,
  })
  if (!res.success || !res.id) return fail(res.error ?? 'generic')
  const taskId = res.id
  await markOrigin(taskId, sheetId, rowId)
  await prisma.sheetRow.update({ where: { id: rowId }, data: { task_id: taskId } })

  // The rest, as a linked cell would write them: theme before pillar, the stage last (its move may need the others).
  const later: TaskField[] = ['theme', 'pillar', 'link:doc', 'link:design', 'link:post', 'link:published']
  const rest = (Object.keys(v) as TaskField[]).filter(f => f.startsWith('col:') || f.startsWith('f:'))
  const libIds = rest.map(f => libFieldId(f)).filter((x): x is string => !!x)
  const lib = new Map((libIds.length ? await prisma.taskField.findMany({ where: { id: { in: libIds } }, select: { id: true, kind: true } }) : []).map(f => [f.id, f.kind]))
  const after = await linkedTasks([taskId], { taskCol: null, fields: Object.fromEntries([...later, ...rest, 'stage'].map(f => [f, f as TaskField])) }, s.m)
  const applies = new Set(after[taskId]?.applies ?? [])
  for (const f of [...later, ...rest, 'stage' as TaskField]) {
    const x = v[f]
    if (!x) continue
    // A theme makes the task a piece (then a pillar fits); the writes themselves refuse what doesn't.
    if (!applies.has(f) && f !== 'theme' && f !== 'pillar') { kept.push({ field: f, reason: 'not_applicable' }); continue }
    if (f === 'stage') {
      const id = matchStage(x, stageList(), s.map?.words?.stage)
      if (!id) { kept.push({ field: f, reason: 'bad_stage' }); continue }
      const now = await prisma.task.findUnique({ where: { id: taskId }, select: { status: true } })
      if (now?.status === id) continue
    }
    const out = await writeOne(taskId, f, x, { members, themes, types, words: s.map?.words, lib })
    if (out.error) kept.push({ field: f, reason: out.error })
  }
  const [space, stamp] = await Promise.all([
    prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { id: true, name: true } }),
    prisma.task.findUnique({ where: { id: taskId }, select: { updated_at: true } }),
  ])
  revalidatePath('/board')
  return { success: true, taskId, space, at: stamp?.updated_at.toISOString() ?? '', tasks: await linkedTasks([taskId], s.map, s.m), kept }
}

/**
 * Undo of Create task (research R7): the row is unlinked by the undo step
 * itself; the task is deleted only if it is still as it was made (same
 * updated_at, no comments or files) and was made by this member from this row.
 */
export async function undoRowTask(sheetId: string, rowId: string, taskId: string, at: string): Promise<{ success: true; deleted: boolean } | Fail> {
  const s = await sheetFor(sheetId)
  if (!s.ok) return fail(s.error)
  if (!isId(rowId) || !isId(taskId)) return fail('gone')
  const t = await prisma.task.findUnique({
    where: { id: taskId },
    select: { created_by: true, from_row_id: true, from_sheet_id: true, updated_at: true, _count: { select: { comments: true, attachments: true, subtasks: true } } },
  })
  if (!t) return { success: true, deleted: false }
  const same = t.created_by === s.m.id && t.from_sheet_id === sheetId && t.from_row_id === rowId && t.updated_at.toISOString() === at
  if (!same || t._count.comments || t._count.attachments || t._count.subtasks) return { success: true, deleted: false }
  await prisma.sheetRow.updateMany({ where: { id: rowId, task_id: taskId }, data: { task_id: null } })
  await prisma.task.delete({ where: { id: taskId } })
  revalidatePath('/board')
  return { success: true, deleted: true }
}

/**
 * Spec 028: where a task's "From sheet" label leads — the workbook at the sheet and row — or
 * `gone` when the sheet or the row was deleted (the label then reads "From sheet (deleted)").
 */
export async function sheetOrigin(sheetId: string, rowId: string | null): Promise<{ success: true; gone: boolean; href?: string; row?: number } | Fail> {
  const m = await getSessionMember()
  if (!m) return fail('not_authenticated')
  if (!isId(sheetId)) return { success: true, gone: true }
  const sheet = await prisma.sheet.findUnique({ where: { id: sheetId }, select: { folder_id: true, kind: true } })
  if (!sheet || sheet.kind !== 'blank') return { success: true, gone: true }
  const row = rowId && isId(rowId) ? await prisma.sheetRow.findFirst({ where: { id: rowId, sheet_id: sheetId }, select: { id: true, position: true } }) : null
  if (rowId && !row) return { success: true, gone: true }
  const [before, firstCol] = await Promise.all([
    row ? prisma.sheetRow.count({ where: { sheet_id: sheetId, position: { lt: row.position } } }) : Promise.resolve(0),
    prisma.sheetCol.findFirst({ where: { sheet_id: sheetId }, orderBy: { position: 'asc' }, select: { id: true } }),
  ])
  const q = new URLSearchParams({ sheet: sheetId, ...(row && firstCol ? { cell: `${row.id}:${firstCol.id}` } : {}) })
  return { success: true, gone: false, href: `/sheets/${sheet.folder_id}?${q.toString()}`, row: row ? before + 1 : undefined }
}

// ─── The Video sheet's board-linked columns (design/video-sheet-v5.html) ─────

/** The fields a Video sheet column can follow. */
const CLIP_FIELDS = ['priority', 'platform', 'theme', 'pillar', 'owner', 'due'] as const

/**
 * One board field of one clip, from a Video sheet column linked to it: the
 * same parsing as a team sheet's mapped cell (names, dates, stage words) and
 * the board's own action, so the sheet can never do what the board refuses.
 */
export async function writeClipField(taskId: string, field: string, value: string): Promise<{ success: true } | Fail> {
  const m = await getSessionMember()
  if (!m) return fail('not_authenticated')
  if (!isId(taskId) || !(CLIP_FIELDS as readonly string[]).includes(field)) return fail('bad_value')
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { dropped_at: true } })
  if (!task) return fail('gone')
  if (task.dropped_at) return fail('dropped')
  const [members, themes] = await Promise.all([
    field === 'owner' ? prisma.member.findMany({ select: { id: true, name: true } }) : [],
    field === 'theme' ? prisma.project.findMany({ where: { is_theme: true }, select: { id: true, name: true } }) : [],
  ])
  const out = await writeOne(taskId, field as TaskField, typeof value === 'string' ? value.slice(0, 500) : '', { members, themes, types: [] })
  if (out.error) return fail(out.error)
  revalidatePath('/board')
  return { success: true }
}
