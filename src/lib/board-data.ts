/**
 * Everything the board's views need, loaded once (spec 013 R2). The Board
 * page and the Sheets folders (whose linked tab is the board's own sheet)
 * both call this, so the two can never show different data.
 *
 * Server-only: it reads the database directly.
 */
import { loadViewRows } from '@/lib/view-settings-server'
import { homeSpace, slaFor, stageRoles } from '@/lib/space-settings'
import { setWorkWeekend } from '@/lib/utils'
import { syncContentSheet } from '@/lib/content-rows-server'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { freshMemo, versionNow } from '@/lib/fresh-memo'
import { packTaskSpaces, stripBlanks } from '@/lib/board-hydrate'
import { cleanFeatures, withResolvedFeatures } from '@/lib/brand-features'
import { cairoToday, dayDate, ruleFromSettings } from '@/lib/due-dates'
import { cleanFavourites } from '@/lib/favourites'
import { mapMember, mapTask, mapSlaConfig, mapTheme, mapSheetColumn, mapBrand, mapSpace, mapSpaceStage, mapContentType, mapTaskField, mapTypeField, mapMilestone, mapTemplate, mapContentRow } from '@/lib/mappers'
import { configured as storageConfigured } from '@/lib/storage'

type SessionMember = NonNullable<Awaited<ReturnType<typeof import('@/lib/authz').getSessionMember>>>

/** Columns no one else may load: My notes ('me:<id>') and other members' My tasks sheets. */
const privateSheets = (memberId: string) => ({
  NOT: [{ sheet: { startsWith: 'me:' } }, { AND: [{ sheet: { startsWith: 'tasks:me:' } }, { NOT: { sheet: `tasks:me:${memberId}` } }] }],
})

/** What each board task carries (cards, rows, the panel's header). */
const TASK_INCLUDE = {
  // Spec 034 (R3): no brand, owner or lead records here — `brands` and `members` carry them once and the
  // browser puts them back on each task (src/lib/board-hydrate.ts) — and no comments: a count, with the
  // comments themselves loaded by the panel when it opens (src/actions/task-detail.ts).
  // Names only — the card shows the project under the brand, and the
  // panel shows it in Fields. Two short strings per task.
  project:    { select: { id: true, name: true } },
  _count:     { select: { comments: true } },
  // Never `true` here. This query reads every task, and an uploaded
  // file is inlined in `data` — pulling those across 300 rows would be
  // megabytes on every board load. The card cover only needs `url`;
  // the task panel loads its own task's files when it opens.
  attachments: {
    select: {
      id: true, task_id: true, filename: true, url: true,
      uploaded_at: true, uploaded_by: true,
      // Tells a Drive link (text/uri-list) from a file (spec 008 R7).
      content_type: true,
      // Working doc or design, for the Content sheet (spec 009).
      link_role: true,
    },
  },
  // The plan step this task delivers, if any — names only, so the panel
  // can show which project a task belongs to without a second request.
  project_step: {
    select: { id: true, name: true, project: { select: { id: true, name: true } } },
  },
  parent:     { select: { id: true, name: true } },
  // Spec 023 (R9): the other assignees and each person's hours (the lead stays in assignee_id).
  assignees:  { select: { member_id: true, position: true, hours: true, via_stage: true }, orderBy: { position: 'asc' } },
  tags:       { select: { tag_id: true } },
  subtasks:   { select: { id: true, name: true, status: true, dropped_at: true }, orderBy: { created_at: 'asc' } },
  // A clip's details, for the video sheet (spec 008). Small: numbers and two short strings.
  clip: {
    select: { clip_no: true, source: true, file_name: true, in_ms: true, out_ms: true, video_id: true, created_at: true },
  },
} satisfies Prisma.TaskInclude

/**
 * Spec 034 (R4): which tasks a page loads.
 * - `'all'`: every task (the Board, reports);
 * - `{ space }`: the Space's tasks (task_spaces), with `brand` a Space › Brand folder;
 * - `{ brand }`: a brand's tasks (`null`: the "No brand" page);
 * - `{ me: true }`: tasks the member owns, leads, is assigned to or follows.
 * Each scope also brings the tasks its tasks link to (content task, media tasks, parent, subtasks),
 * and a Space brings the tasks its sheet rows point to, so links, chips and sheet rows still resolve.
 */
export type BoardScope = 'all' | { space: string; brand?: string } | { brand: string | null } | { me: true }

/** Spec 034 (T005): the ids a scope loads, or null for every task. */
async function scopedTaskIds(scope: BoardScope, memberId: string): Promise<string[] | null> {
  if (scope === 'all') return null
  const where: Prisma.TaskWhereInput =
    'space' in scope ? { spaces: { some: { space_id: scope.space } }, ...(scope.brand ? { brand_id: scope.brand } : {}) }
    : 'brand' in scope ? { brand_id: scope.brand }
    : { OR: [{ task_owner_id: memberId }, { assignee_id: memberId }, { assignees: { some: { member_id: memberId } } }, { followers: { some: { member_id: memberId } } }] }
  const [base, rows] = await Promise.all([
    prisma.task.findMany({ where, select: { id: true, content_task_id: true, parent_task_id: true } }),
    // A Space's sheet can hold rows for tasks in no Space (spec 026) and added tabs' rows; their tasks come too.
    'space' in scope
      ? prisma.contentRow.findMany({ where: { task_id: { not: null }, OR: [{ space_id: scope.space }, { space_id: null }, { sheet_id: { not: null } }] }, select: { task_id: true } })
      : Promise.resolve([] as { task_id: string | null }[]),
  ])
  const ids = new Set<string>()
  for (const t of base) { ids.add(t.id); if (t.content_task_id) ids.add(t.content_task_id); if (t.parent_task_id) ids.add(t.parent_task_id) }
  for (const r of rows) if (r.task_id) ids.add(r.task_id)
  if (ids.size) {
    const linked = await prisma.task.findMany({ where: { OR: [{ content_task_id: { in: [...ids] } }, { parent_task_id: { in: [...ids] } }] }, select: { id: true } })
    for (const t of linked) ids.add(t.id)
  }
  return [...ids]
}

/**
 * Spec 034 (T006, R10): the lists every page needs and that are the same for every member, read once and
 * kept in memory until anything changes (src/lib/fresh-memo.ts), instead of on every click.
 */
export function sharedLists() {
  return freshMemo('board-shared-lists', async () => {
    const [members, brands, contentTypes, slaRows, themes, spaces, spaceMembers, ws, spaceStages, taskFields, typeFields, milestones, tags, templates, contentRows] = await Promise.all([
      prisma.member.findMany({ orderBy: { name: 'asc' } }),
      prisma.brand.findMany({ orderBy: { name: 'asc' } }),
      prisma.contentType.findMany({ orderBy: { label: 'asc' } }),
      prisma.slaConfig.findMany(),
      // The Content sheet's themes (sheet 2b): the sheet's own list, in its order, each pointing at its project.
      prisma.contentSheetTheme.findMany({
        orderBy: [{ position: 'asc' }, { created_at: 'asc' }],
        select: {
          id: true, position: true, pillar_order: true, space_id: true, sheet_id: true,
          project: { select: {
            id: true, name: true, brand_id: true, owner_id: true, frequency_count: true, frequency_period: true, audience: true, campaign: true, campaign_color: true,
            pillars: { select: { id: true, name: true, sort_order: true } },
          } },
        },
      }),
      // Spec 021: team Spaces and who is in them — flat arrays beside the tasks, never a query per task (plan: SC-003).
      prisma.teamSpace.findMany({ where: { archived_at: null }, orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }] }),
      prisma.teamSpaceMember.findMany({ select: { space_id: true, member_id: true } }),
      // Spec 021 (US4, R11): the workspace's default feature switches for brands.
      prisma.workspaceSettings.findUnique({ where: { id: 1 }, select: { brand_feature_defaults: true, nine_stage_default: true, due_days_before: true, due_weekend_days: true, due_weekend_shift: true, standard_fields: true } }),
      // Spec 022: Space stages.
      prisma.spaceStage.findMany({ orderBy: [{ space_id: 'asc' }, { stage_id: 'asc' }, { position: 'asc' }] }),
      // Spec 023: the field library, what each type carries, and milestones.
      prisma.taskField.findMany({ orderBy: [{ position: 'asc' }, { created_at: 'asc' }] }),
      prisma.taskTypeField.findMany({ orderBy: { position: 'asc' } }),
      prisma.milestone.findMany({ orderBy: { day: 'asc' } }),
      // Spec 023 (R8): the workspace's tags.
      prisma.tag.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, color: true } }),
      // Spec 023 (US7): task templates, for + Task › From template.
      prisma.taskTemplate.findMany({ orderBy: [{ type_label: 'asc' }, { name: 'asc' }] }),
      // Sheet 2b: the Content sheet's rows.
      prisma.contentRow.findMany({ orderBy: [{ position: 'asc' }] }),
    ])
    return { members, brands, contentTypes, slaRows, themes, spaces, spaceMembers, ws, spaceStages, taskFields, typeFields, milestones, tags, templates, contentRows }
  })
}

type ViewCtx = {
  liveSpaces: ReturnType<typeof mapSpace>[]
  madeIn: Map<string, string>
  rolesBySpace: Map<string, ReturnType<typeof stageRoles>>
}
/** Board tasks as views get them: mapped, with the brand's resolved switches and the rules of the task's home Space. */
function toViewTasks(tasks: Parameters<typeof mapTask>[0][], c: ViewCtx) {
  return tasks.map(mapTask).map(x => {
    const home = homeSpace(x, c.liveSpaces, c.madeIn.get(x.id))
    // Spec 034 (R3): the description is the panel's (TaskDetail); brand, owner and lead come back in the browser from
    // `brands` and `members`. Left out entirely (an `undefined` would still travel, as "$undefined").
    const { description: _description, brand: _brand, task_owner: _owner, assignee: _lead, ...card } = x
    void _description; void _brand; void _owner; void _lead
    // Spec 034 follow-up: empty fields stay out too; hydrateTask puts them back in the browser.
    return stripBlanks({
      ...card,
      home_space_id: home?.id ?? null,
      stage_roles: home ? c.rolesBySpace.get(home.id) ?? null : null,
      space_sla_days: slaFor(home?.settings, x.status),
    })
  })
}

/**
 * Spec 034 (T011): tasks a scoped page didn't load but needs now (a task opened from a notification, a link
 * chip or a ?task= address in another Space), as board tasks, with their field values, Spaces, sub-stages
 * and sheet values — so the panel shows them exactly as on a page that loaded everything. Every signed-in
 * member received every task before spec 034, so this widens nothing.
 */
export async function loadTasksByIds(member: SessionMember, ids: string[]) {
  const list = [...new Set(ids)].slice(0, 50)
  const byTask = { task_id: { in: list } }
  const [tasks, shared, taskSpaces, taskSpaceStages, fieldValues, sheetValues] = await Promise.all([
    prisma.task.findMany({ where: { id: { in: list } }, include: TASK_INCLUDE }),
    sharedLists(),
    prisma.taskSpace.findMany({ where: byTask, select: { task_id: true, space_id: true, added_via: true } }),
    prisma.taskSpaceStage.findMany({ where: byTask, select: { task_id: true, space_id: true, space_stage_id: true, stage_id: true } }),
    prisma.taskFieldValue.findMany({ where: byTask, select: { task_id: true, field_id: true, value: true } }),
    prisma.sheetValue.findMany({ where: { column: { deleted_at: null, ...privateSheets(member.id) }, ...byTask }, select: { column_id: true, task_id: true, value: true } }),
  ])
  const liveSpaces = shared.spaces.map(mapSpace)
  const madeIn = new Map(taskSpaces.filter(r => r.added_via === 'created').map(r => [r.task_id, r.space_id]))
  const rolesBySpace = new Map(liveSpaces.map(sp => [sp.id, stageRoles(sp.settings)]))
  return {
    tasks: toViewTasks(tasks, { liveSpaces, madeIn, rolesBySpace }),
    taskSpaces: taskSpaces as import('@/types/index').TaskSpace[],
    taskSpaceStages: taskSpaceStages as import('@/types/index').TaskSpaceStage[],
    fieldValues: fieldValues as import('@/types/index').TaskFieldValueRow[],
    sheetValues,
  }
}

/**
 * Spec 034 (T011): every task, a few short fields each, for what a scoped page must still reach across the
 * workspace: the Task link pickers, the media link box, and linked tasks' names on chips. Kept in memory
 * until anything changes. About 150 bytes a task.
 */
export function taskIndex() {
  return freshMemo('board-task-index', async () => (await prisma.task.findMany({
    select: { id: true, name: true, brand_id: true, status: true, kind: true, simple_status: true, dropped_at: true, media_board: true, content_task_id: true, content_type_label: true, assignee_id: true },
    orderBy: { created_at: 'desc' },
  })).map(t => ({ ...t, dropped_at: t.dropped_at ? t.dropped_at.toISOString() : null })))
}
/** One row of the task index (see `taskIndex`). */
export type TaskIndexRow = Awaited<ReturnType<typeof taskIndex>>[number]

export async function loadBoardData(member: SessionMember, opts: { withTasks?: boolean; scope?: BoardScope } = {}) {
  const now = new Date()
  // Speed audit SPD-03 (1 Dec 2026): a page that shows no tasks (a brand's Settings) skips them.
  const withTasks = opts.withTasks !== false
  const scope: BoardScope = opts.scope ?? 'all'
  // Sheet 2b: every theme's pieces have rows, and linked rows follow their tasks.
  // Spec 034 (T007): at most once per change (src/lib/content-rows-server.ts).
  if (withTasks) await syncContentSheet().catch(e => console.error('[content] sync failed', e))
  // Spec 034 (T005): the scope's task ids (null: every task). Per-task lists below are narrowed to them.
  const ids = withTasks ? await scopedTaskIds(scope, member.id) : []
  const byTask = ids === null ? {} : { task_id: { in: ids } }
  // Spec 034 (R7): the change number this data is built at, read before the data, so a page shown later from the browser's memory knows whether to refresh.
  const builtAt = await versionNow()
  const [tasks, shared, reads, snoozes, prefs, sheetColumns, sheetValues, rowHeights, taskSpaces, taskSpaceStages, fieldValues, index, viewRows] = await Promise.all([
    withTasks ? prisma.task.findMany({
      ...(ids === null ? {} : { where: { id: { in: ids } } }),
      include: TASK_INCLUDE,
      orderBy: [
        { due_date: { sort: 'asc', nulls: 'last' } },
        { created_at: 'desc' },
      ],
    }) : Promise.resolve([]),
    sharedLists(),
    // The Inbox (spec 006): this member's read mentions, live put-offs and prefs.
    prisma.mentionRead.findMany({ where: { member_id: member.id }, select: { comment_id: true } }),
    prisma.taskSnooze.findMany({ where: { member_id: member.id, until: { gt: now }, ...byTask }, select: { task_id: true, until: true } }),
    prisma.member.findUnique({ where: { id: member.id }, select: { inbox_since: true, inbox_pinned: true, show_week: true, board_sorts: true, sheet_layouts: true, favourites: true } }),
    // Sheet columns the team has shaped, and custom values (spec 010).
    // Spec 021: a member's private My notes columns (sheet 'me:<id>') are never loaded for anyone's sheets.
    // T081: a My tasks sheet's columns ('tasks:me:<id>') reach only their owner.
    prisma.sheetColumn.findMany({ where: { deleted_at: null, ...privateSheets(member.id) }, include: { updater: { select: { name: true } } }, orderBy: { position: 'asc' } }),
    prisma.sheetValue.findMany({ where: { column: { deleted_at: null, ...privateSheets(member.id) }, ...byTask }, select: { column_id: true, task_id: true, value: true } }),
    // Row heights on the linked sheets (spec 013 FR-045), shared by the team.
    prisma.linkedRowHeight.findMany({ where: byTask, select: { sheet_kind: true, task_id: true, height: true } }),
    // Spec 021: the Shows in rows; spec 022: each task's sub-stage; spec 023: every field value.
    prisma.taskSpace.findMany({ where: byTask, select: { task_id: true, space_id: true, added_via: true } }),
    prisma.taskSpaceStage.findMany({ where: byTask, select: { task_id: true, space_id: true, space_stage_id: true, stage_id: true } }),
    prisma.taskFieldValue.findMany({ where: byTask, select: { task_id: true, field_id: true, value: true } }),
    // Spec 034 (T011): a scoped page still reaches every task's name for links and pickers.
    withTasks && scope !== 'all' ? taskIndex() : Promise.resolve(null),
    // Spec 037: views' saved settings and this member's unsaved changes.
    loadViewRows(member.id),
  ])
  const { members, brands, contentTypes, slaRows, themes, spaces, spaceMembers, ws, spaceStages, taskFields, typeFields, milestones, tags, templates, contentRows } = shared
  // Spec 032 (T029): each board sheet's own heights, by its key; Content and Video also under their names.
  const linkedRowHeights: { content: Record<string, number>; video: Record<string, number>; byKey: Record<string, Record<string, number>> } = { content: {}, video: {}, byKey: {} }
  for (const h of rowHeights) {
    (linkedRowHeights.byKey[h.sheet_kind] ??= {})[h.task_id] = h.height
    if (h.sheet_kind === 'linked_content' || h.sheet_kind === 'linked_video') linkedRowHeights[h.sheet_kind === 'linked_video' ? 'video' : 'content'][h.task_id] = h.height
  }
  const values: Record<string, Record<string, string>> = {}
  for (const v of sheetValues) (values[v.column_id] ??= {})[v.task_id] = v.value

  // Today is Cairo's day, at UTC midnight like every stored date (src/lib/due-dates.ts).
  const today = dayDate(cairoToday())

  // Spec 021 (US4): brands carry their switches resolved, and so does each task's brand.
  const brandFeatureDefaults = cleanFeatures(ws?.brand_feature_defaults)
  const resolvedBrands = brands.map(b => withResolvedFeatures(mapBrand(b), brandFeatureDefaults))
  // Spec 024: each task carries the Space whose rules apply to it, that Space's role per stage
  // and its SLA for the task's current stage (when the Space sets one).
  const liveSpaces = spaces.map(mapSpace)
  const madeIn = new Map(taskSpaces.filter(r => r.added_via === 'created').map(r => [r.task_id, r.space_id]))
  const rolesBySpace = new Map(liveSpaces.map(sp => [sp.id, stageRoles(sp.settings)]))
  const viewTaskRows = toViewTasks(tasks, { liveSpaces, madeIn, rolesBySpace })

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    initialTasks: viewTaskRows as any,
    currentUser: mapMember(member),
    members: members.map(mapMember),
    brands: resolvedBrands,
    brandFeatureDefaults,
    workspaceNineStage: ws?.nine_stage_default ?? false,
    // This member's sort per board; a missing board means due date (the default).
    boardSorts: (prefs?.board_sorts ?? {}) as Record<string, string>,
    viewRows,
    // The due-date rule (Settings › Due Dates).
    dueRule: (() => { const r = ruleFromSettings(ws); setWorkWeekend(r.weekend); return r })(),
    contentTypes: [...contentTypes].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.label.localeCompare(b.label)).map(mapContentType),
    taskFields: taskFields.map(mapTaskField),
    typeFields: typeFields.map(mapTypeField),
    fieldValues: fieldValues as import('@/types/index').TaskFieldValueRow[],
    milestones: milestones.map(mapMilestone),
    tags: tags as import('@/types/index').Tag[],
    templates: templates.map(mapTemplate),
    spaceStages: spaceStages.map(mapSpaceStage),
    taskSpaceStages: taskSpaceStages as import('@/types/index').TaskSpaceStage[],
    slaConfig: mapSlaConfig(slaRows),
    // Spec 026: every Space's sheet has its own themes; each carries its Space.
    // Spec 027: the Board tabs' themes and rows; added tabs' themes and rows apart, so nothing else sees them twice.
    themes: themes.filter(th => !th.sheet_id).map(th => mapTheme({ ...th.project, sheet_theme_id: th.id, position: th.position, pillar_order: th.pillar_order, space_id: th.space_id })),
    tabThemes: themes.filter(th => th.sheet_id).map(th => mapTheme({ ...th.project, sheet_theme_id: th.id, position: th.position, pillar_order: th.pillar_order, space_id: null, sheet_id: th.sheet_id })),
    contentRows: contentRows.filter(r => !r.sheet_id).map(mapContentRow),
    tabRows: contentRows.filter(r => r.sheet_id).map(mapContentRow),
    hasStorage: storageConfigured(),
    sheetColumns: sheetColumns.map(mapSheetColumn),
    sheetValues: values,
    linkedRowHeights,
    spaces: liveSpaces,
    // This member's tab choices per page (home, pinned, hidden, last view), so a page opens on the right view at once.
    // Simple sheet header (25 Nov 2026): the pages this member starred.
    favourites: cleanFavourites(prefs?.favourites),
    viewPrefs: ((member as { view_prefs?: unknown }).view_prefs ?? {}) as Record<string, unknown>,
    // Fields (25 Nov 2026): custom fields promoted to Standard, and this person's own sheet columns per view.
    standardFields: (ws?.standard_fields ?? []) as string[],
    myLayouts: ((prefs?.sheet_layouts ?? {}) as Record<string, { cols: string[]; widths?: Record<string, number> }>),
    spaceMembers,
    // Spec 034 follow-up: packed for the page; useWithOpenTask and hydrateBoard unpack it before anything reads it.
    taskSpaces: packTaskSpaces(taskSpaces) as unknown as import('@/types/index').TaskSpace[],
    inbox: {
      readIds:  reads.map(r => r.comment_id),
      snoozes:  Object.fromEntries(snoozes.map(z => [z.task_id, z.until.toISOString()])),
      since:    (prefs?.inbox_since ?? now).toISOString(),
      pinned:   prefs?.inbox_pinned ?? false,
      showWeek: prefs?.show_week ?? false,
    },
    today,
    // Spec 034 (T004): which tasks this page carries; with a scope, every task's short index row (T011).
    scope,
    // Only the tasks this page didn't load (it has the rest in full).
    taskIndex: index ? (() => { const have = new Set(ids ?? []); return (index as TaskIndexRow[]).filter(r => !have.has(r.id)) })() : null,
    changeVersion: builtAt,
  }
}
