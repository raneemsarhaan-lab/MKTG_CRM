'use server'

import { isCampaignColor } from '@/lib/stage-owner'
import { spaceSheetId } from '@/lib/sheet-columns'
import { datesFor } from '@/lib/due-dates-server'
import { needsHandoff } from '@/lib/spaces'
import { addAssigneeSpaces, addSpaces, loadSpaceContext } from '@/lib/spaces-server'

/**
 * The Content sheet's server actions (spec 009, contracts/server.md).
 *
 * Every value is re-read here with the same readers the preview uses
 * (src/lib/content-plan.ts): nothing from the browser is trusted, and a cell
 * that isn't a web address is never stored as a link (SC-005).
 */
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import type { Prisma } from '@prisma/client'
import type { AudienceKey, FrequencyPeriod, LinkRole, StageId } from '@/types/index'
import { LINK_CONTENT_TYPE } from '@/lib/attachments'
import { notify, follow, notifyAfter } from '@/lib/notify/notify'
import { pasteColumns, writePastedValues } from '@/lib/sheet-values'
import { periodStart } from '@/components/content/summary'
import {
  AUDIENCE_KEYS, KNOWN_TYPES, isWebLink, norm, readAudience, readFrequency, readStatus, readType, siteName, taskIdFromLink,
} from '@/lib/content-plan'

type Member = NonNullable<Awaited<ReturnType<typeof getSessionMember>>>
type Tx = Prisma.TransactionClient

const isAdmin = (m: { access: string }) => m.access === 'admin' || m.access === 'superuser'
const canAct = (t: { task_owner_id: string; assignee_id: string | null }, m: { id: string; access: string }) =>
  t.task_owner_id === m.id || t.assignee_id === m.id || isAdmin(m)

function done(paths: string[] = ['/board', '/overview', '/projects']) { paths.forEach(p => revalidatePath(p)) }

/** Whether the member may add pieces to a theme (research R7). */
async function mayAddPiece(db: Tx | typeof prisma, themeId: string, m: Member): Promise<boolean> {
  if (isAdmin(m)) return true
  const theme = await db.project.findUnique({ where: { id: themeId }, select: { owner_id: true, is_theme: true } })
  if (!theme?.is_theme) return false
  if (theme.owner_id === m.id) return true
  const mine = await db.task.count({
    where: { project_id: themeId, dropped_at: null, OR: [{ task_owner_id: m.id }, { assignee_id: m.id }] },
  })
  return mine > 0
}
async function mayEditTheme(themeId: string, m: Member): Promise<boolean> {
  if (isAdmin(m)) return true
  const theme = await prisma.project.findUnique({ where: { id: themeId }, select: { owner_id: true } })
  return theme?.owner_id === m.id
}

/** Sets (or clears) a piece's working-doc or design link: one per role. */
async function setRoleLink(db: Tx | typeof prisma, taskId: string, role: LinkRole, url: string | null, by: string, onlyIfEmpty = false) {
  const existing = await db.taskAttachment.findFirst({ where: { task_id: taskId, link_role: role } })
  if (onlyIfEmpty && existing) return existing
  if (!url) { if (existing) await db.taskAttachment.delete({ where: { id: existing.id } }); return null }
  if (existing) return db.taskAttachment.update({ where: { id: existing.id }, data: { url, filename: siteName(url) || 'Link' } })
  return db.taskAttachment.create({
    data: { task_id: taskId, url, filename: siteName(url) || 'Link', content_type: LINK_CONTENT_TYPE, link_role: role, uploaded_by: by },
  })
}

const link = (v: string | null | undefined) => (isWebLink(v) ? v!.trim() : null)

// ─── Paste plan ─────────────────────────────────────────────────────────────

export interface PlanRowInput {
  theme: string; owner?: string; frequency?: string; audience?: string; pillar?: string
  title: string; type?: string; status?: string
  working_doc?: string; design?: string; task_link?: string; post?: string; published?: string
  /** QA 26 Nov 2026 (F23): the publishing date (YYYY-MM-DD) read from the paste. */
  date?: string
  /** A matched task in another theme moves here only when this is true. */
  move?: boolean
  /** Custom column values by column id (spec 010); re-parsed here. */
  custom?: Record<string, string>
}
export interface AddPlanResult {
  success: boolean; error?: string
  created?: string[]; updated?: string[]; skipped?: string[]
  /** Sheet 2b: plain rows added (a paste on a theme, pillar or "+ Row" line). */
  rowsCreated?: string[]
  themesCreated?: string[]; pillarsCreated?: string[]
  problems?: { row: number; code: string }[]
  /** Custom values written (spec 010). */
  values?: number
  /** Spec 021 (FR-030a): rows skipped because they would need the hand-off box. */
  handoff?: number
}

/**
 * Bring the Content Library in (FR-030–FR-035, research R9). One transaction
 * under an advisory lock, so two pastes never create the same theme or piece
 * twice, and a second paste of the same rows adds nothing.
 */
export async function addPlan(rows: PlanRowInput[], opts: {
  useSheetTitleStatus: boolean
  /** Sheet 2b: pasted on a theme, pillar or "+ Row" line — rows that name no theme go there. */
  target?: { projectId: string; pillarId?: string | null } | null
  /** Spec 026: the Space whose sheet is pasted into; the Content Space when left out. */
  spaceId?: string | null
}): Promise<AddPlanResult> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  if (!Array.isArray(rows) || rows.length === 0) return { success: false, error: 'Nothing to add' }
  if (rows.length > 300) return { success: false, error: 'At most 300 rows at a time' }

  const members = await prisma.member.findMany({ select: { id: true, name: true } })
  const memberByName = (name: string | undefined) => {
    const n = norm(name)
    if (!n) return null
    const whole = members.find(x => norm(x.name) === n)
    if (whole) return whole.id
    const first = members.filter(x => norm(x.name.split(/\s+/)[0]) === n)
    return first.length === 1 ? first[0].id : null
  }
  const types = (await prisma.contentType.findMany({ select: { label: true } })).map(t => t.label)
  // Spec 021: pasted pieces show in the Content Space; a paste never opens the hand-off box.
  const spaceCtx = await loadSpaceContext()
  const contentSpace = spaceCtx.spaces.find(x => x.key === 'content')?.id
  // Spec 026 (§7): Paste plan only creates plain rows — no tasks, and no linking in bulk.
  const sheetSpace = spaceCtx.spaces.find(x => x.id === opts.spaceId) ?? spaceCtx.spaces.find(x => x.key === 'content')
  const sheetSpaceId = sheetSpace?.id ?? null
  void contentSpace

  try {
    const out = await prisma.$transaction(async tx => {
      // $executeRaw: the lock returns void, which $queryRaw cannot read back.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('content-plan'))`
      const res = { rowsCreated: [] as string[], created: [] as string[], updated: [] as string[], skipped: [] as string[], themesCreated: [] as string[], pillarsCreated: [] as string[], problems: [] as { row: number; code: string }[], values: 0, handoff: 0 }
      const columns = await pasteColumns(tx, sheetSpace ? spaceSheetId(sheetSpace) : 'content', members)
      const themeCache = new Map<string, { id: string; brand_id: string | null }>()
      const now = new Date()
      // A piece that arrives already Published was published on a day the sheet
      // doesn't say. Dated just before this week, so the import doesn't count
      // toward this week's cadence; only pieces published in Momentum do.
      const before = new Date(periodStart('week', now).getTime() - 864e5)
      const stageDateFor = (stage: string) => (stage === 'publish' ? before : now)

      for (const [i, r] of rows.entries()) {
        const row = i + 1
        const title = (r.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
        let themeName = (r.theme ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
        // Sheet 2b: a paste on a theme, pillar or "+ Row" line fills that theme when the rows name none.
        if (!themeName && opts.target) themeName = (await tx.project.findUnique({ where: { id: opts.target.projectId }, select: { name: true } }))?.name ?? ''
        if (!title) { res.problems.push({ row, code: 'noTitle' }); continue }
        if (!themeName) { res.problems.push({ row, code: 'noTheme' }); continue }
        const status = readStatus(r.status)
        if (!status) { res.problems.push({ row, code: 'badStatus' }); continue }

        // The theme: matched by name, or created by an admin.
        const tkey = norm(themeName)
        let theme = themeCache.get(tkey)
        if (!theme) {
          const all = await tx.project.findMany({ select: { id: true, name: true, brand_id: true, is_theme: true, owner_id: true, frequency_count: true, audience: true } })
          const found = all.find(p => norm(p.name) === tkey)
          const ownerId = memberByName(r.owner)
          const freq = readFrequency(r.frequency)
          const audience = readAudience(r.audience)
          if (found) {
            await tx.project.update({
              where: { id: found.id },
              data: {
                is_theme: true,
                ...(found.owner_id ? {} : ownerId ? { owner_id: ownerId } : {}),
                ...(found.frequency_count ? {} : freq ? { frequency_count: freq.count, frequency_period: freq.period } : {}),
                ...(found.audience.length ? {} : audience.length ? { audience } : {}),
              },
            })
            theme = { id: found.id, brand_id: found.brand_id }
          } else {
            if (!isAdmin(member)) { res.problems.push({ row, code: 'newThemeAdmin' }); continue }
            const created = await tx.project.create({
              data: {
                name: themeName, standing: true, is_theme: true, owner_id: ownerId,
                frequency_count: freq?.count ?? null, frequency_period: freq?.period ?? null, audience,
              },
            })
            theme = { id: created.id, brand_id: null }
            res.themesCreated.push(themeName)
          }
          themeCache.set(tkey, theme)
          // The theme is on this Space's sheet (the Content Space's sync would add it; other Spaces need it here).
          if (!(await tx.contentSheetTheme.findFirst({ where: { project_id: theme.id, space_id: sheetSpaceId }, select: { id: true } }))) {
            const last = await tx.contentSheetTheme.findFirst({ where: { space_id: sheetSpaceId }, orderBy: { position: 'desc' }, select: { position: true } })
            await tx.contentSheetTheme.create({ data: { project_id: theme.id, space_id: sheetSpaceId, position: (last?.position ?? 0) + 1, created_by: member.id } })
          }
        }
        // Anyone with access to the Space may add plain rows.

        // The pillar: matched by name within the theme, or created.
        let pillarId: string | null = null
        const pillarName = (r.pillar ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
        if (!pillarName && opts.target?.pillarId && opts.target.projectId === theme.id) {
          const tp = await tx.contentPillar.findUnique({ where: { id: opts.target.pillarId } })
          if (tp?.project_id === theme.id) pillarId = tp.id
        }
        if (pillarName) {
          const pillars = await tx.contentPillar.findMany({ where: { project_id: theme.id } })
          const p = pillars.find(x => norm(x.name) === norm(pillarName))
          if (p) pillarId = p.id
          else {
            const created = await tx.contentPillar.create({ data: { project_id: theme.id, name: pillarName, sort_order: pillars.length } })
            pillarId = created.id
            res.pillarsCreated.push(`${themeName} · ${pillarName}`)
          }
        }

        const type = readType(r.type, types.length ? types : KNOWN_TYPES)
        const links = { doc: link(r.working_doc), design: link(r.design), post: link(r.post), published: link(r.published) }
        // Spec 026: a pasted task link no longer links or updates a task; rows are linked one at a time with Make task.
        const taskId = null as string | null
        void taskIdFromLink

        if (taskId) {
          const task = await tx.task.findUnique({ where: { id: taskId } })
          if (!task) { res.problems.push({ row, code: 'missingTask' }); continue }
          // A task in another theme moves only when the preview ticked Move here.
          if (task.project_id && task.project_id !== theme.id && !r.move) {
            const other = await tx.project.findUnique({ where: { id: task.project_id }, select: { is_theme: true } })
            if (other?.is_theme) { res.skipped.push(title); continue }
          }
          const data: Prisma.TaskUpdateInput = {
            project: { connect: { id: theme.id } },
            pillar: pillarId ? { connect: { id: pillarId } } : undefined,
            updated_at: now,
            ...(type ? { content_type: { connect: { label: type } } } : {}),
            ...(!task.post_url && links.post ? { post_url: links.post } : {}),
            ...(!task.published_url && links.published ? { published_url: links.published } : {}),
          }
          if (opts.useSheetTitleStatus && !status.archived && status.stage !== task.status) {
            const shown = (await tx.taskSpace.findMany({ where: { task_id: taskId }, select: { space_id: true } })).map(x => x.space_id)
            if (needsHandoff(task, status.stage, shown, spaceCtx.spaces)) { res.handoff++; continue }
          }
          if (opts.useSheetTitleStatus) {
            data.name = title
            if (status.archived) data.dropped_at = task.dropped_at ?? now
            else if (status.stage !== task.status) {
              data.stage = { connect: { id: status.stage } }
              data.stage_date = stageDateFor(status.stage)
            }
          }
          await tx.task.update({ where: { id: taskId }, data })
          if (links.doc) await setRoleLink(tx, taskId, 'working_doc', links.doc, member.id, true)
          if (links.design) await setRoleLink(tx, taskId, 'design', links.design, member.id, true)
          res.values += await writePastedValues(tx, columns, taskId, r.custom, member.id, { onlyEmpty: !opts.useSheetTitleStatus })
          res.updated.push(taskId)
          continue
        }

        // A plain row of the same title in this theme is already in the sheet.
        if (await tx.contentRow.findFirst({ where: { project_id: theme.id, space_id: sheetSpaceId, task_id: null, title: { equals: title, mode: 'insensitive' } }, select: { id: true } })) {
          res.skipped.push(title); continue
        }
        // Already in this theme by title: nothing to add (FR-035).
        const same = await tx.task.findFirst({
          where: { project_id: theme.id, name: { equals: title, mode: 'insensitive' } },
          select: { id: true, task_owner_id: true, assignee_id: true, dropped_at: true },
        })
        if (same && await tx.contentRow.findFirst({ where: { space_id: sheetSpaceId, task_id: same.id }, select: { id: true } })) {
          // Already a linked row of this sheet: nothing is added, and the task isn't touched.
          res.skipped.push(title)
          continue
        }

        // A new line is a plain row (its custom values kept on the row).
        {
          const last = await tx.contentRow.findFirst({ where: { project_id: theme.id, space_id: sheetSpaceId }, orderBy: { position: 'desc' }, select: { position: true } })
          const values: Record<string, string> = {}
          for (const [colId, v] of Object.entries(r.custom ?? {})) { const c = columns.get(colId); if (c && typeof v === 'string' && v.trim()) values[(await tx.sheetColumn.findUnique({ where: { id: c.id }, select: { key: true } }))?.key ?? colId] = v.trim().slice(0, 5000) }
          const day = r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? new Date(`${r.date}T00:00:00Z`) : null
          // QA 26 Nov 2026 (QF-11): the row keeps its pasted Type (one of the task types, never added) and Status.
          if (r.type && await tx.contentType.findUnique({ where: { label: r.type }, select: { label: true } })) values.type = r.type
          if (r.status && status.stage) values.status = status.stage
          const made = await tx.contentRow.create({ data: { project_id: theme.id, space_id: sheetSpaceId, pillar_id: pillarId, title, position: (last?.position ?? 0) + 1, values, created_by: member.id, date: day } })
          res.rowsCreated.push(made.id)
          continue
        }
      }
      return res
    }, { timeout: 60_000 })
    // Spec 012: one notification per stage holder for the whole paste; owners follow their pieces.
    if (out.created.length) {
      const created = out.created
      await notifyAfter(async tx => {
        const owners = await tx.task.findMany({ where: { id: { in: created } }, select: { id: true, task_owner_id: true } })
        await tx.taskFollower.createMany({ data: owners.map(t => ({ task_id: t.id, member_id: t.task_owner_id })), skipDuplicates: true })
        return notify(tx, created.length === 1
          ? { kind: 'task_created_in_stage', actorId: member.id, taskId: created[0] }
          : { kind: 'task_created_in_stage', actorId: member.id, taskId: created[0], pasteId: `plan:${created[0]}`, pasteCount: created.length })
      })
    }
    done()
    return { success: true, ...out }
  } catch (e: unknown) {
    return { success: false, error: String(e).slice(0, 200) }
  }
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

/**
 * + Piece (FR-052, US7): a task in To Do, in the theme.
 *
 * The theme's owner owns it (the content plan's pieces all belong to its
 * owner, Samaa), so the sheet needs no Owner column. A member who is not the
 * owner and not an admin or superuser becomes its assignee, so they can still
 * work on what they added.
 */
export async function addPiece(themeId: string, input: { title: string; pillarId?: string | null }): Promise<{ success: boolean; error?: string; id?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const title = (input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!title) return { success: false, error: 'Task name cannot be empty' }
  const theme = await prisma.project.findUnique({ where: { id: themeId } })
  if (!theme?.is_theme) return { success: false, error: 'not_a_theme' }
  if (!(await mayAddPiece(prisma, themeId, member))) return { success: false, error: 'may_not_add' }
  let pillarId: string | null = null
  if (input.pillarId) {
    const p = await prisma.contentPillar.findUnique({ where: { id: input.pillarId } })
    if (p?.project_id === themeId) pillarId = p.id
  }
  const owner = theme.owner_id ?? member.id
  const assignee = owner !== member.id && !isAdmin(member) ? member.id : null
  const task = await prisma.task.create({
    data: {
      name: title, project_id: themeId, pillar_id: pillarId, brand_id: theme.brand_id, content_type_label: 'Post',
      task_owner_id: owner, assignee_id: assignee, initiator_role: member.role, status: 'todo', stage_date: new Date(),
      hours_estimate: 0, priority: 'Normal', created_by: member.id,
    },
  })
  // Spec 021: a piece is content work — it shows in the Content Space, and in its assignee's.
  {
    const ctx = await loadSpaceContext()
    const content = ctx.spaces.find(x => x.key === 'content')?.id
    if (content) await addSpaces(prisma, task.id, [content], 'created', member.id)
    await addAssigneeSpaces(prisma, task, task.assignee_id, member.id, ctx)
  }
  // Spec 012: the theme's people follow it; the stage holders and a new assignee hear about it.
  await notifyAfter(async tx => {
    for (const id of new Set([member.id, task.task_owner_id, task.assignee_id].filter((x): x is string => !!x))) await follow(tx, task.id, id)
    const ids = await notify(tx, { kind: 'task_created_in_stage', actorId: member.id, taskId: task.id })
    if (task.assignee_id && task.assignee_id !== member.id) ids.push(...await notify(tx, { kind: 'assigned', actorId: member.id, taskId: task.id, assigneeId: task.assignee_id }))
    return ids
  })
  done()
  return { success: true, id: task.id }
}

export interface PiecePatch {
  pillar_id?: string | null
  due_date?: string | null
  /** The Content sheet's Date: the day the piece goes live. Moves an automatic due date. */
  publish_date?: string | null
  post_url?: string | null
  published_url?: string | null
}

/** A piece's pillar, due date and post/published links (FR-053, FR-040). */
export async function updatePiece(taskId: string, patch: PiecePatch): Promise<{ success: boolean; error?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const task = await prisma.task.findUnique({ where: { id: taskId } })
  if (!task) return { success: false, error: 'not_found' }
  if (!canAct(task, member)) return { success: false, error: 'not_authorized' }
  const data: Prisma.TaskUncheckedUpdateInput = { updated_at: new Date() }
  if (patch.pillar_id !== undefined) {
    if (patch.pillar_id) {
      const p = await prisma.contentPillar.findUnique({ where: { id: patch.pillar_id } })
      if (!p || p.project_id !== task.project_id) return { success: false, error: 'not_a_theme' }
    }
    data.pillar_id = patch.pillar_id || null
  }
  if (patch.due_date !== undefined || patch.publish_date !== undefined) {
    const dates = await datesFor(task, { due_date: patch.due_date, publish_date: patch.publish_date })
    if (typeof dates === 'string') return { success: false, error: 'bad_date' }
    Object.assign(data, dates)
  }
  for (const k of ['post_url', 'published_url'] as const) {
    const v = patch[k]
    if (v === undefined) continue
    if (v && !isWebLink(v)) return { success: false, error: 'bad_link' }
    data[k] = v ? v.trim() : null
  }
  await prisma.task.update({ where: { id: taskId }, data })
  done(['/board'])
  return { success: true }
}

/** A piece's working doc or design link: one per role, shown in Attachments (FR-041). */
export async function setPieceLink(taskId: string, role: LinkRole, url: string): Promise<{ success: boolean; error?: string; row?: { id: string; filename: string; url: string; link_role: LinkRole; uploaded_at: string } | null }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  if (role !== 'working_doc' && role !== 'design') return { success: false, error: 'generic' }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { task_owner_id: true, assignee_id: true } })
  if (!task) return { success: false, error: 'not_found' }
  if (!canAct(task, member)) return { success: false, error: 'not_authorized' }
  const v = (url ?? '').trim()
  if (v && !isWebLink(v)) return { success: false, error: 'bad_link' }
  const row = await setRoleLink(prisma, taskId, role, v || null, member.id)
  if (row && v) await notifyAfter(tx => notify(tx, { kind: 'attachment', actorId: member.id, taskId, attachmentId: row.id, count: 1 }))
  done(['/board'])
  return { success: true, row: row ? { id: row.id, filename: row.filename, url: row.url ?? v, link_role: role, uploaded_at: row.uploaded_at.toISOString() } : null }
}

// ─── Themes and pillars ─────────────────────────────────────────────────────

/** + Theme: an existing project by name becomes a theme; otherwise a new standing project. Admins only. */
export async function addTheme(name: string): Promise<{ success: boolean; error?: string; id?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  if (!isAdmin(member)) return { success: false, error: 'may_not_edit_theme' }
  const n = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!n) return { success: false, error: 'generic' }
  const all = await prisma.project.findMany({ select: { id: true, name: true } })
  const found = all.find(p => norm(p.name) === norm(n))
  const id = found
    ? (await prisma.project.update({ where: { id: found.id }, data: { is_theme: true } })).id
    : (await prisma.project.create({ data: { name: n, standing: true, is_theme: true, owner_id: member.id } })).id
  done()
  return { success: true, id }
}

export interface ThemePatch {
  name?: string
  owner_id?: string | null
  frequency_count?: number | null
  frequency_period?: FrequencyPeriod | null
  audience?: AudienceKey[]
  /** Spec 033: a special campaign and its colour (a palette token). */
  campaign?: boolean
  campaign_color?: string | null
}

/** Edit a theme (FR-012): admin, superuser or its owner. */
export async function saveTheme(id: string, patch: ThemePatch): Promise<{ success: boolean; error?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const theme = await prisma.project.findUnique({ where: { id } })
  if (!theme?.is_theme) return { success: false, error: 'not_a_theme' }
  if (!(await mayEditTheme(id, member))) return { success: false, error: 'may_not_edit_theme' }
  const data: Prisma.ProjectUncheckedUpdateInput = {}
  if (patch.name !== undefined) {
    const n = patch.name.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!n) return { success: false, error: 'generic' }
    data.name = n
  }
  if (patch.owner_id !== undefined) {
    if (patch.owner_id && !(await prisma.member.findUnique({ where: { id: patch.owner_id } }))) return { success: false, error: 'not_found' }
    data.owner_id = patch.owner_id || null
  }
  if (patch.frequency_count !== undefined || patch.frequency_period !== undefined) {
    const c = patch.frequency_count ?? null
    const p = patch.frequency_period ?? null
    if (c !== null && (!Number.isInteger(c) || c < 1 || c > 50)) return { success: false, error: 'bad_frequency' }
    if (p !== null && p !== 'week' && p !== 'month') return { success: false, error: 'bad_frequency' }
    data.frequency_count = c
    data.frequency_period = c === null ? null : p ?? 'week'
  }
  if (patch.audience !== undefined) {
    if (!Array.isArray(patch.audience) || patch.audience.some(a => !AUDIENCE_KEYS.includes(a))) return { success: false, error: 'bad_audience' }
    data.audience = AUDIENCE_KEYS.filter(k => patch.audience!.includes(k))
  }
  if (patch.campaign !== undefined) data.campaign = !!patch.campaign
  if (patch.campaign_color !== undefined) data.campaign_color = isCampaignColor(patch.campaign_color) ? patch.campaign_color : null
  await prisma.project.update({ where: { id }, data })
  done()
  return { success: true }
}

/** Create or rename a pillar (FR-012). Names are unique per theme, ignoring case. */
export async function savePillar(themeId: string, input: { id?: string; name: string }): Promise<{ success: boolean; error?: string; id?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  if (!(await mayEditTheme(themeId, member))) return { success: false, error: 'may_not_edit_theme' }
  const name = (input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!name) return { success: false, error: 'generic' }
  const pillars = await prisma.contentPillar.findMany({ where: { project_id: themeId } })
  if (pillars.some(p => p.id !== input.id && norm(p.name) === norm(name))) return { success: false, error: 'duplicate_pillar' }
  if (input.id) {
    const p = pillars.find(x => x.id === input.id)
    if (!p) return { success: false, error: 'not_found' }
    await prisma.contentPillar.update({ where: { id: p.id }, data: { name } })
    done(['/board'])
    return { success: true, id: p.id }
  }
  const created = await prisma.contentPillar.create({ data: { project_id: themeId, name, sort_order: pillars.length } })
  done(['/board'])
  return { success: true, id: created.id }
}

/** Remove a pillar; its pieces stay in the theme with no pillar (FR-012). */
export async function removePillar(id: string): Promise<{ success: boolean; error?: string }> {
  const member = await getSessionMember()
  if (!member) return { success: false, error: 'not_authenticated' }
  const p = await prisma.contentPillar.findUnique({ where: { id } })
  if (!p) return { success: false, error: 'not_found' }
  if (!(await mayEditTheme(p.project_id, member))) return { success: false, error: 'may_not_edit_theme' }
  await prisma.contentPillar.delete({ where: { id } })
  done(['/board'])
  return { success: true }
}
