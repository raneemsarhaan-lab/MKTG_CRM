/**
 * Home (design/home.html): what's assigned to you, and your unread mentions
 * and replies. Server-only.
 */
import { photoUrl } from '@/lib/photo'
import { prisma } from '@/lib/prisma'
import type { NotificationKind, NotificationMeta } from '@/types/index'
import { renderNotification, targetPath } from '@/lib/notify/render'

export type Folder = 'content' | 'video' | 'board'

export interface HomeTask { id: string; name: string; folder: Folder; due: string | null; state: 'late' | 'today' | 'later' | 'none'; daysLate: number }
export interface HomeMention { id: string; html: string; snippet: string | null; href: string; at: string; actor: { name: string; avatar_url: string | null } | null }
export interface HomeData { tasks: HomeTask[]; mentions: HomeMention[] }

const MENTION_KINDS: NotificationKind[] = ['mention', 'reply', 'sheet_mention', 'sheet_reply']
const day = (d: Date) => d.toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/**
 * Which folder a task lives in, as the sheets see it: a video or one of its
 * clips is in Video, a piece under a content theme (a project flagged as a
 * theme) is in Content, anything else is on the Board.
 */
export function folderOf(t: { content_type_label: string | null; parent_task_id: string | null }, parentIsVideo: boolean, inTheme: boolean): Folder {
  if ((t.content_type_label === 'Video' && !t.parent_task_id) || parentIsVideo) return 'video'
  return inTheme ? 'content' : 'board'
}

/** Overdue first (most late first), then by due date, then undated, then by name. */
export function sortAssigned(a: HomeTask, b: HomeTask): number {
  const rank = (t: HomeTask) => (t.state === 'late' ? 0 : t.due ? 1 : 2)
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1
  return a.name.localeCompare(b.name)
}

export async function loadHome(member: { id: string; locale?: string | null }, today: string): Promise<HomeData> {
  const live = { dropped_at: null, NOT: { status: 'publish' } }
  const rows = await prisma.task.findMany({
    where: { assignee_id: member.id, ...live },
    select: { id: true, name: true, due_date: true, content_type_label: true, parent_task_id: true, project_id: true },
    take: 200,
  })
  const parentIds = [...new Set(rows.map(r => r.parent_task_id).filter((x): x is string => !!x))]
  const videoParents = new Set((parentIds.length
    ? await prisma.task.findMany({ where: { id: { in: parentIds }, content_type_label: 'Video', parent_task_id: null }, select: { id: true } })
    : []).map(p => p.id))
  const projectIds = [...new Set(rows.map(r => r.project_id).filter((x): x is string => !!x))]
  const themes = new Set((projectIds.length
    ? await prisma.project.findMany({ where: { id: { in: projectIds }, is_theme: true }, select: { id: true } })
    : []).map(p => p.id))
  const tasks = rows.map(r => {
    const due = r.due_date ? day(r.due_date) : null
    const state: HomeTask['state'] = !due ? 'none' : due < today ? 'late' : due === today ? 'today' : 'later'
    return { id: r.id, name: r.name, folder: folderOf(r, !!r.parent_task_id && videoParents.has(r.parent_task_id), !!r.project_id && themes.has(r.project_id)), due, state, daysLate: due && state === 'late' ? daysBetween(due, today) : 0 }
  }).sort(sortAssigned)

  const notes = await prisma.notification.findMany({
    where: { recipient_id: member.id, read_at: null, kind: { in: MENTION_KINDS } },
    orderBy: { last_event_at: 'desc' }, take: 5,
    include: { comment: { select: { parent: { select: { author_id: true } } } } },
  })
  const actorIds = [...new Set(notes.flatMap(n => n.actor_ids))]
  const actors = new Map((actorIds.length ? await prisma.member.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, gender: true, avatar_url: true } }) : []).map(a => [a.id, a]))
  const mentions = notes.map(n => {
    const meta = n.meta as unknown as NotificationMeta
    const { html } = renderNotification(
      { kind: n.kind as NotificationKind, actorIds: n.actor_ids, count: n.count, meta, stageId: n.stage_id },
      actors, member.locale ?? 'en', { ownParent: n.kind === 'reply' ? n.comment?.parent?.author_id === member.id : undefined },
    )
    const a = n.actor_ids[0] ? actors.get(n.actor_ids[0]) : undefined
    return { id: n.id, html, snippet: meta?.snippet ?? null, href: targetPath(n), at: n.last_event_at.toISOString(), actor: a ? { name: a.name, avatar_url: photoUrl('member', a.id, a.avatar_url) ?? null } : null }
  })

  return { tasks, mentions }
}
