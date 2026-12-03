/**
 * Spec 016's server-side reads, shared by the sheet loader and the link
 * actions: linked tasks' values for the mapped fields (R6), the team columns a
 * sheet may map, and resolving Task cells (R3). Not a server action file.
 */
import { prisma } from '@/lib/prisma'
import type { LinkedTask, SheetTaskMap, TaskField } from '@/types/index'
import { TASK_FIELDS } from '@/types/index'
import { STAGE_META } from '@/lib/stage-meta'
import { allowedStages } from '@/lib/stage-moves'
import { fieldApplies, libCell, libFieldId, matchCells, normTitle, type MatchResult } from '@/lib/sheet-links'
import { applies as libApplies } from '@/lib/task-fields'

type Who = { id: string; access: string; role?: string }
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')
export const mayActOn = (t: { task_owner_id: string; assignee_id: string | null }, m: Who) =>
  t.task_owner_id === m.id || t.assignee_id === m.id || m.access === 'admin' || m.access === 'superuser'

/** The team's own Content and Video columns a sheet can map (spec 010), by id. */
export async function teamColumns(): Promise<{ id: string; name: string; sheet: string }[]> {
  const cols = await prisma.sheetColumn.findMany({ where: { deleted_at: null, kind: { not: null }, sheet: { in: ['content', 'video'] } }, select: { id: true, name: true, key: true, sheet: true }, orderBy: [{ sheet: 'asc' }, { position: 'asc' }] })
  return cols.map(c => ({ id: c.id, name: c.name ?? c.key, sheet: c.sheet }))
}

/** A stage's name, for snapshots and matching. */
export const stageName = (id: string, lang: 'en' | 'ar' = 'en') => {
  const m = STAGE_META[id as keyof typeof STAGE_META]
  return m ? (lang === 'ar' ? m.label_ar : m.label_en) : id
}

/** Linked tasks as a sheet sees them: the shown text of every mapped field (R6). */
export async function linkedTasks(taskIds: string[], map: SheetTaskMap | null, me: Who): Promise<Record<string, LinkedTask>> {
  const ids = [...new Set(taskIds)]
  if (!ids.length) return {}
  const fields = new Set<TaskField>(map ? Object.values(map.fields) : [])
  // Spec 028: library fields (`f:<id>`), their values and the types they're on.
  const libIds = [...fields].map(f => libFieldId(f)).filter((x): x is string => !!x)
  const [libVals, libLinks] = libIds.length ? await Promise.all([
    prisma.taskFieldValue.findMany({ where: { task_id: { in: ids }, field_id: { in: libIds } }, select: { task_id: true, field_id: true, value: true } }),
    prisma.taskTypeField.findMany({ where: { field_id: { in: libIds } }, select: { type_label: true, field_id: true, position: true } }),
  ]) : [[], []]
  const links = libLinks.map(l => ({ ...l, required_from: null, default_value: null }))
  const [tasks, members] = await Promise.all([
    prisma.task.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, name: true, status: true, due_date: true, assignee_id: true, task_owner_id: true, priority: true, platform: true, nine_stage: true,
        content_type_label: true, parent_task_id: true, dropped_at: true, post_url: true, published_url: true, project_id: true,
        project: { select: { name: true, is_theme: true } }, pillar: { select: { name: true } },
        parent: { select: { content_type_label: true, parent_task_id: true } },
        attachments: fields.has('link:doc') || fields.has('link:design') ? { where: { link_role: { in: ['working_doc', 'design'] } }, select: { link_role: true, url: true } } : false,
        sheet_values: [...fields].some(f => f.startsWith('col:')) ? { where: { column_id: { in: [...fields].filter(f => f.startsWith('col:')).map(f => f.slice(4)) } }, select: { column_id: true, value: true } } : false,
      },
    }),
    // Spec 019: names always, for grouping by assignee.
    prisma.member.findMany({ select: { id: true, name: true } }),
  ])
  const name = new Map(members.map(m => [m.id, m.name]))
  const out: Record<string, LinkedTask> = {}
  for (const t of tasks) {
    const video = t.content_type_label === 'Video' && !t.parent_task_id
    const clip = !!t.parent && t.parent.content_type_label === 'Video' && !t.parent.parent_task_id
    const kind = { piece: !!t.project?.is_theme && !clip && !video, video, clip }
    const values: LinkedTask['values'] = {}
    const atts = (t as { attachments?: { link_role: string | null; url: string | null }[] }).attachments ?? []
    const svals = (t as { sheet_values?: { column_id: string; value: string }[] }).sheet_values ?? []
    for (const f of fields) {
      if (!fieldApplies(kind, f)) continue
      switch (f) {
        case 'title': values.title = t.name; break
        case 'stage': values.stage = t.status; break
        case 'due': values.due = day(t.due_date); break
        case 'assignee': values.assignee = t.assignee_id ? name.get(t.assignee_id) ?? '' : ''; break
        case 'owner': values.owner = name.get(t.task_owner_id) ?? ''; break
        case 'priority': values.priority = t.priority; break
        case 'platform': values.platform = t.platform ?? ''; break
        case 'type': values.type = t.content_type_label ?? ''; break
        case 'theme': values.theme = t.project?.name ?? ''; break
        case 'pillar': values.pillar = t.pillar?.name ?? ''; break
        case 'link:doc': values['link:doc'] = atts.find(a => a.link_role === 'working_doc')?.url ?? ''; break
        case 'link:design': values['link:design'] = atts.find(a => a.link_role === 'design')?.url ?? ''; break
        case 'link:post': values['link:post'] = t.post_url ?? ''; break
        case 'link:published': values['link:published'] = t.published_url ?? ''; break
        // The row's task on the board (the Content sheet's Task Link): shown as "Open task", never typed.
        case 'task': values.task = `/board?task=${t.id}`; break
        default: {
          const lib = libFieldId(f)
          if (lib) { values[f] = libCell(libVals.find(v => v.task_id === t.id && v.field_id === lib)?.value); break }
          values[f] = svals.find(v => v.column_id === f.slice(4))?.value ?? ''
        }
      }
    }
    out[t.id] = {
      id: t.id, name: t.name, values, stage: t.status, dropped: !!t.dropped_at,
      editable: mayActOn(t, me),
      applies: [
        ...[...TASK_FIELDS, ...[...fields].filter(f => f.startsWith('col:'))].filter(f => fieldApplies(kind, f as TaskField)) as TaskField[],
        ...[...fields].filter(f => { const lib = libFieldId(f); return !!lib && libApplies(t.content_type_label, lib, links) }),
      ],
      // Spec 019: the stage menu's choices, and what rows group by.
      moves: me.role ? allowedStages({ status: t.status, nine_stage: t.nine_stage, task_owner_id: t.task_owner_id, assignee_id: t.assignee_id, dropped_at: t.dropped_at }, { id: me.id, role: me.role, access: me.access }) : undefined,
      meta: { theme: t.project?.name ?? '', themeId: t.project?.is_theme ? t.project_id : null, pillar: t.pillar?.name ?? '', stage: t.status, assignee: t.assignee_id ? name.get(t.assignee_id) ?? '' : '', assigneeId: t.assignee_id, type: t.content_type_label ?? '', ownerId: t.task_owner_id },
    }
  }
  return out
}

/** The text a snapshot cell keeps for a field (R7): a stage's English name, others as shown. */
export const snapshotOf = (field: TaskField, value: string) => (field === 'stage' ? stageName(value) : value)

/** Resolve Task cells to tasks in two queries (R3, R12). */
export async function resolveCells(cells: { rowId: string; text: string }[]): Promise<MatchResult & { names: Record<string, string> }> {
  const idLike = cells.map(c => c.text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]?.toLowerCase()).filter((x): x is string => !!x)
  const titles = [...new Set(cells.map(c => normTitle(c.text)).filter(Boolean))]
  const [byIdRows, byTitleRows] = await Promise.all([
    idLike.length ? prisma.task.findMany({ where: { id: { in: idLike } }, select: { id: true, name: true } }) : Promise.resolve([]),
    titles.length ? prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT id, name FROM tasks WHERE lower(regexp_replace(trim(name), '\\s+', ' ', 'g')) = ANY(${titles}::text[])` : Promise.resolve([]),
  ])
  const byTitle = new Map<string, string[]>()
  for (const r of byTitleRows) { const k = normTitle(r.name); byTitle.set(k, [...(byTitle.get(k) ?? []), r.id]) }
  const names: Record<string, string> = {}
  for (const r of [...byIdRows, ...byTitleRows]) names[r.id] = r.name
  return { ...matchCells(cells, new Set(byIdRows.map(r => r.id)), byTitle), names }
}
