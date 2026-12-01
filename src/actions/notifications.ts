'use server'

/**
 * Notifications (spec 012 contracts/server.md). Every action acts only for
 * the signed-in member, on their own notifications, follows and settings.
 */
import { photoUrl } from '@/lib/photo'
import { prisma } from '@/lib/prisma'
import { sheetTarget } from '@/lib/notify/render'
import { getSessionMember } from '@/lib/authz'
import type { AppNotification, EmailMode, NotificationKind, NotificationMeta } from '@/types/index'
import { NOTIFICATION_KINDS } from '@/types/index'
import { mergeSettings, diffFromDefaults, DEFAULT_EMAIL_MODE, type KindSettings } from '@/lib/notify/settings'
import { setMuted } from '@/lib/notify/notify'
import { emailReady } from '@/lib/notify/email'

type Fail = { success: false; error: string }
const PAGE = 20

export interface NotificationActor { id: string; name: string; avatar_url: string | null; gender: string | null }

function shape(n: {
  id: string; kind: string; task_id: string | null; comment_id: string | null; attachment_id: string | null; stage_id: string | null
  actor_ids: string[]; count: number; meta: unknown; read_at: Date | null; last_event_at: Date
}): AppNotification {
  return {
    id: n.id, kind: n.kind as NotificationKind, taskId: n.task_id, commentId: n.comment_id, attachmentId: n.attachment_id,
    stageId: n.stage_id, actorIds: n.actor_ids, count: n.count, meta: n.meta as NotificationMeta,
    read: !!n.read_at, lastEventAt: n.last_event_at.toISOString(),
  }
}

/**
 * A page of notifications, newest first. The cursor is "lastEventAt|id" of
 * the last row, so pages never repeat or skip a row (US4).
 */
export async function listNotifications(input: {
  tab?: 'all' | 'unread'; before?: string | null; limit?: number
  kinds?: NotificationKind[]; from?: string | null; to?: string | null
} = {}): Promise<{ success: true; items: AppNotification[]; next: string | null; actors: NotificationActor[]; parents: Record<string, string> } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const limit = Math.min(50, Math.max(1, input.limit ?? PAGE))
  const where: Record<string, unknown> = { recipient_id: me.id }
  if (input.tab === 'unread') where.read_at = null
  if (input.kinds?.length) where.kind = { in: input.kinds.filter(k => NOTIFICATION_KINDS.includes(k)) }
  const range: Record<string, Date> = {}
  if (input.from) range.gte = new Date(input.from)
  if (input.to) range.lte = new Date(input.to)
  if (input.before) {
    const [at, id] = input.before.split('|')
    where.OR = [{ last_event_at: { lt: new Date(at) } }, { last_event_at: new Date(at), id: { lt: id } }]
  }
  if (Object.keys(range).length) where.last_event_at = range
  const rows = await prisma.notification.findMany({
    where, orderBy: [{ last_event_at: 'desc' }, { id: 'desc' }], take: limit + 1,
  })
  const page = rows.slice(0, limit)
  const actorIds = [...new Set(page.flatMap(r => r.actor_ids))]
  const actors = actorIds.length
    ? await prisma.member.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, avatar_url: true, gender: true } })
    : []
  // Replies: whether the recipient wrote the parent comment ("replied to your comment").
  const replyComments = page.filter(r => r.kind === 'reply' && r.comment_id).map(r => r.comment_id as string)
  const parents: Record<string, string> = {}
  if (replyComments.length) {
    const cs = await prisma.taskComment.findMany({ where: { id: { in: replyComments } }, select: { id: true, parent: { select: { author_id: true } } } })
    for (const c of cs) if (c.parent) parents[c.id] = c.parent.author_id
  }
  const last = page[page.length - 1]
  return {
    success: true,
    items: page.map(shape),
    next: rows.length > limit && last ? `${last.last_event_at.toISOString()}|${last.id}` : null,
    actors: actors.map(a => ({ ...a, avatar_url: photoUrl('member', a.id, a.avatar_url) ?? null })), parents,
  }
}

export async function unreadCount(): Promise<number> {
  const me = await getSessionMember()
  if (!me) return 0
  return prisma.notification.count({ where: { recipient_id: me.id, read_at: null } })
}

/** Mark one read or unread (FR-032). */
export async function markNotification(id: string, read: boolean): Promise<{ success: true; unread: number } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const r = await prisma.notification.updateMany({ where: { id, recipient_id: me.id }, data: { read_at: read ? new Date() : null } })
  if (!r.count) return { success: false, error: 'not_found' }
  return { success: true, unread: await prisma.notification.count({ where: { recipient_id: me.id, read_at: null } }) }
}

/** Owner, 1 Dec 2026: mark the selected ones read or unread (the history's bulk bar). Only the member's own. */
export async function markNotifications(ids: string[], read: boolean): Promise<{ success: true; unread: number } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const list = [...new Set(ids)].filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500)
  if (list.length) await prisma.notification.updateMany({ where: { id: { in: list }, recipient_id: me.id }, data: { read_at: read ? new Date() : null } })
  return { success: true, unread: await prisma.notification.count({ where: { recipient_id: me.id, read_at: null } }) }
}

/** Mark all as read (FR-033). */
export async function markAllRead(): Promise<{ success: true; unread: 0 } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  await prisma.notification.updateMany({ where: { recipient_id: me.id, read_at: null }, data: { read_at: new Date() } })
  return { success: true, unread: 0 }
}

/**
 * Open a notification: mark it read and return where it points (FR-034).
 * `target: null` means the task is gone ("This task is no longer available").
 */
export async function openNotification(id: string): Promise<{ success: true; target: { taskId: string; commentId?: string; section?: 'attachments' } | null; href?: string } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const n = await prisma.notification.findFirst({ where: { id, recipient_id: me.id } })
  if (!n) return { success: false, error: 'not_found' }
  if (!n.read_at) await prisma.notification.update({ where: { id }, data: { read_at: new Date() } })
  if (n.kind === 'test') return { success: true, target: null, href: '/notifications/settings' }
  // Spec 015: a sheet comment opens the sheet at the cell, if the sheet is still there.
  const sheet = sheetTarget(n)
  if (sheet) {
    const sid = (n.meta as { sheet_id?: string } | null)?.sheet_id
    const live = sid ? await prisma.sheet.findUnique({ where: { id: sid }, select: { id: true } }) : null
    return live ? { success: true, target: null, href: sheet } : { success: true, target: null }
  }
  if (!n.task_id) return { success: true, target: null }
  const task = await prisma.task.findUnique({ where: { id: n.task_id }, select: { id: true } })
  if (!task) return { success: true, target: null }
  if (n.kind === 'attachment') return { success: true, target: { taskId: task.id, section: 'attachments' } }
  if (n.comment_id) return { success: true, target: { taskId: task.id, commentId: n.comment_id } }
  return { success: true, target: { taskId: task.id } }
}

// ─── following ──────────────────────────────────────────────────────────────

export async function getFollow(taskId: string): Promise<{ success: true; following: boolean } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const f = await prisma.taskFollower.findUnique({ where: { task_id_member_id: { task_id: taskId, member_id: me.id } } })
  return { success: true, following: !!f && !f.muted }
}

/** Follow / Following (FR-011). Unfollowing is remembered (R3). */
export async function setFollow(taskId: string, following: boolean): Promise<{ success: true; following: boolean } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true } })
  if (!task) return { success: false, error: 'not_found' }
  await prisma.$transaction(tx => setMuted(tx, taskId, me.id, !following))
  return { success: true, following }
}

/** "Turn off notifications for this task" (FR-032): unfollow and stay unfollowed. */
export async function muteTaskNotifications(taskId: string): Promise<{ success: true } | Fail> {
  const r = await setFollow(taskId, false)
  return r.success ? { success: true } : r
}

// ─── settings ───────────────────────────────────────────────────────────────

export interface NotificationSettingsView {
  kinds: KindSettings
  emailMode: EmailMode
  dnd: boolean
  celebrations: boolean
  emailReady: boolean
  devices: { id: string; label: string; created_at: string }[]
  /** The language phone alerts and emails are written in (R13). */
  locale: 'en' | 'ar'
  /** For Arabic grammar (R6): 'f', 'm', or null for the neutral phrasing. */
  gender: 'f' | 'm' | null
}

function deviceLabel(ua: string | null): string {
  if (!ua) return 'Browser'
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Device'
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  return `${br} · ${os}`
}

export async function getNotificationSettings(): Promise<({ success: true } & NotificationSettingsView) | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const [rows, member, devices] = await Promise.all([
    prisma.notificationSetting.findMany({ where: { member_id: me.id } }),
    prisma.member.findUnique({ where: { id: me.id }, select: { notify_dnd: true, email_mode: true, locale: true, gender: true, celebrations: true } }),
    prisma.pushSubscription.findMany({ where: { member_id: me.id }, orderBy: { created_at: 'desc' } }),
  ])
  return {
    success: true,
    kinds: mergeSettings(rows),
    emailMode: (member?.email_mode ?? DEFAULT_EMAIL_MODE) as EmailMode,
    dnd: !!member?.notify_dnd,
    celebrations: !!member?.celebrations,
    emailReady: emailReady(),
    devices: devices.map(d => ({ id: d.id, label: deviceLabel(d.user_agent), created_at: d.created_at.toISOString() })),
    locale: member?.locale === 'ar' ? 'ar' : 'en',
    gender: member?.gender === 'f' || member?.gender === 'm' ? member.gender : null,
  }
}

/** Save a member's settings (FR-040): only what differs from the defaults is stored. */
export async function saveNotificationSettings(input: { kinds?: KindSettings; emailMode?: EmailMode; dnd?: boolean; celebrations?: boolean }): Promise<{ success: true } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  await prisma.$transaction(async tx => {
    if (input.kinds) {
      const clean = mergeSettings(NOTIFICATION_KINDS.map(k => ({ kind: k, ...input.kinds![k] })).filter(r => r.in_app !== undefined))
      await tx.notificationSetting.deleteMany({ where: { member_id: me.id } })
      const rows = diffFromDefaults(clean)
      if (rows.length) await tx.notificationSetting.createMany({ data: rows.map(r => ({ member_id: me.id, ...r })) })
    }
    const data: Record<string, unknown> = {}
    if (input.emailMode && ['instant', 'daily', 'off'].includes(input.emailMode)) data.email_mode = input.emailMode
    if (input.dnd !== undefined) data.notify_dnd = !!input.dnd
    if (input.celebrations !== undefined) data.celebrations = input.celebrations === true
    if (Object.keys(data).length) await tx.member.update({ where: { id: me.id }, data })
  })
  return { success: true }
}

/** The member's language, for push and email (R13). */
export async function setLocale(locale: 'en' | 'ar'): Promise<{ success: true } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  if (locale !== 'en' && locale !== 'ar') return { success: false, error: 'bad_locale' }
  await prisma.member.update({ where: { id: me.id }, data: { locale } })
  return { success: true }
}

/** How Arabic notifications refer to the member (R6); null is the neutral phrasing. */
export async function setGender(gender: 'f' | 'm' | null): Promise<{ success: true } | Fail> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  if (gender !== null && gender !== 'f' && gender !== 'm') return { success: false, error: 'bad_gender' }
  await prisma.member.update({ where: { id: me.id }, data: { gender } })
  return { success: true }
}

// ─── "Send a test" (design/notification-test.html) ──────────────────────────

/** One channel's outcome: ok, a warning (off or not set up), or a failure with the service's reason. */
export interface TestChannel { state: 'ok' | 'warn' | 'bad'; code: string; detail?: string; sent?: number; total?: number }
export interface TestResult { success: true; at: string; inApp: TestChannel; push: TestChannel; email: TestChannel }

const TEST_GAP_MS = 30_000

/** "r•••@forefront.consulting": enough to recognise, not the whole address on screen. */
const maskEmail = (e: string) => { const [u, d] = e.split('@'); return d ? `${u.slice(0, 1)}•••@${d}` : '•••' }

/**
 * Sends the member one test notification in the app, to their devices and by
 * email, following their settings, and says what happened on each. Only ever
 * to themselves; one every 30 seconds.
 */
export async function sendTestNotification(): Promise<TestResult | Fail | { success: false; error: 'too_soon'; wait: number }> {
  const me = await getSessionMember()
  if (!me) return { success: false, error: 'not_authenticated' }
  const last = await prisma.notification.findFirst({ where: { recipient_id: me.id, kind: 'test' }, orderBy: { created_at: 'desc' }, select: { created_at: true } })
  const since = last ? Date.now() - last.created_at.getTime() : Infinity
  if (since < TEST_GAP_MS) return { success: false, error: 'too_soon', wait: Math.ceil((TEST_GAP_MS - since) / 1000) }
  const m = await prisma.member.findUnique({ where: { id: me.id }, select: { id: true, name: true, email: true, locale: true, email_mode: true, notify_dnd: true, avatar_url: true } })
  if (!m) return { success: false, error: 'not_authenticated' }
  const { translatorFor } = await import('@/lib/notify/render')
  const { emailHtml, appUrl, emailReady: ready, sendEmailResult } = await import('@/lib/notify/email')
  const { avatarUrl } = await import('@/lib/notify/avatar')
  const { pushTest } = await import('@/lib/notify/push')
  const { t } = translatorFor(m.locale)
  const base = appUrl()

  // In the app: a real notification in the bell (it opens Notification settings).
  const n = await prisma.notification.create({
    data: { recipient_id: m.id, kind: 'test', actor_ids: [m.id], meta: { task_name: '' } },
  })
  const inApp: TestChannel = { state: 'ok', code: 'sent' }

  // Phone alerts: every device with alerts on, even while in the app; Do not disturb still wins.
  let push: TestChannel
  if (m.notify_dnd) push = { state: 'warn', code: 'dnd' }
  else {
    const r = await pushTest(m.id, {
      title: t('test.alertTitle'), body: t('test.alertBody'), icon: avatarUrl(base, m), tag: `test-${n.id}`, url: '/notifications/settings',
      dir: m.locale === 'ar' ? 'rtl' : 'ltr', lang: m.locale,
    })
    push = r.reason === 'not_set_up' ? { state: 'warn', code: 'not_set_up' }
      : !r.total ? { state: 'warn', code: 'no_device' }
      : r.sent ? { state: 'ok', code: 'sent', sent: r.sent, total: r.total }
      : { state: 'bad', code: 'failed', detail: r.reason, total: r.total }
  }

  // Email: straight away, even on Daily summary; Off says so.
  let email: TestChannel
  if (!ready()) email = { state: 'warn', code: 'not_set_up' }
  else if (m.email_mode === 'off') email = { state: 'warn', code: 'off' }
  else {
    const html = emailHtml(m.locale, [{ html: t.markup('test.emailLine', { b: c => `<b>${c}</b>` }), url: '/notifications/settings', avatar: avatarUrl(base, m), linkLabel: t('test.emailLink') }])
    const r = await sendEmailResult(m.email, t('test.emailSubject'), html)
    email = r.ok ? { state: 'ok', code: 'sent', detail: maskEmail(m.email) } : { state: 'bad', code: 'failed', detail: r.reason }
  }
  if (push.state === 'ok' || email.state === 'ok') {
    await prisma.notification.update({ where: { id: n.id }, data: { ...(push.state === 'ok' ? { pushed_at: new Date() } : {}), ...(email.state === 'ok' ? { emailed_at: new Date() } : {}) } })
  }
  return { success: true, at: new Date().toISOString(), inApp, push, email }
}
