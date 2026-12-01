/**
 * Phone alerts (spec 012 R8, FR-091–FR-093). Server-only.
 *
 * Web Push, signed with a key pair the app makes once and keeps in
 * workspace_settings: phone alerts work with nothing to set up, and there are
 * no keys to add anywhere. A notification is pushed
 * when the kind is on for the phone, Do not disturb is off, and the member
 * hasn't been active in Momentum for a minute (otherwise they get a toast).
 * The alert's tag is the notification id, so a growing group replaces its
 * alert instead of adding one. Subscriptions the push service says are gone
 * (404, 410) are deleted.
 */
import webpush from 'web-push'
import { prisma } from '@/lib/prisma'
import { mergeSettings, effective } from './settings'
import { renderNotification, targetPath, translatorFor } from './render'
import type { NotificationKind, NotificationMeta } from '@/types/index'
import { appUrl } from './email'
import { alertWords, avatarUrl } from './avatar'

const ACTIVE_MS = 60_000
let keys: Promise<{ publicKey: string; privateKey: string } | null> | null = null

/**
 * The key pair phone alerts are signed with, kept in workspace_settings and
 * made on first use. Two instances starting at
 * once can't end up with different pairs: only the first write lands, and both
 * read back what was stored.
 */
export function vapidKeys(): Promise<{ publicKey: string; privateKey: string } | null> {
  if (!keys) {
    keys = (async () => {
      const read = () => prisma.workspaceSettings.findUnique({ where: { id: 1 }, select: { vapid_public_key: true, vapid_private_key: true } })
      let row = await read()
      if (!row) return null
      if (!row.vapid_public_key || !row.vapid_private_key) {
        const made = webpush.generateVAPIDKeys()
        await prisma.workspaceSettings.updateMany({
          where: { id: 1, vapid_public_key: null },
          data: { vapid_public_key: made.publicKey, vapid_private_key: made.privateKey },
        })
        row = await read()
      }
      return row?.vapid_public_key && row.vapid_private_key ? { publicKey: row.vapid_public_key, privateKey: row.vapid_private_key } : null
    })().catch(e => { console.error('[notify] phone alert keys unavailable', e); keys = null; return null })
  }
  return keys
}

/** Whether phone alerts can be sent; sets up web-push's signing the first time. */
export async function pushReady(): Promise<boolean> {
  const k = await vapidKeys()
  if (!k) return false
  // The push services' contact for the sender; fixed, nothing to set.
  webpush.setVapidDetails('mailto:notifications@forefront.consulting', k.publicKey, k.privateKey)
  return true
}

/** Send phone alerts for these notifications, to whoever should get one. Never throws. */
export async function pushNotifications(ids: string[]): Promise<void> {
  if (!ids.length || !(await pushReady())) return
  const rows = await prisma.notification.findMany({
    where: { id: { in: ids }, read_at: null },
    include: {
      recipient: { select: { id: true, locale: true, notify_dnd: true, last_active_at: true, notification_settings: true, push_subscriptions: true } },
      comment: { select: { parent: { select: { author_id: true } } } },
    },
  })
  const now = Date.now()
  const actorIds = [...new Set(rows.flatMap(r => r.actor_ids))]
  const actors = new Map((await prisma.member.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, gender: true, avatar_url: true } })).map(a => [a.id, a]))
  const base = appUrl()
  for (const n of rows) {
    const r = n.recipient
    // Why an alert didn't go out, in the server log (audit, 1 Dec 2026): "I didn't get it" can be answered.
    const skip = !r.push_subscriptions.length ? 'no device turned on' : r.notify_dnd ? 'do not disturb'
      : r.last_active_at && now - r.last_active_at.getTime() < ACTIVE_MS ? 'using Momentum (shown as a toast)'
      : !effective(mergeSettings(r.notification_settings), n.kind as NotificationKind, 'push') ? 'turned off for the phone' : null
    if (skip) { console.log(`[notify] no phone alert: ${n.kind} ${n.id} for ${r.id}: ${skip}`); continue }
    const ownParent = n.kind === 'reply' ? n.comment?.parent?.author_id === r.id : undefined
    const { text } = renderNotification(
      { kind: n.kind as NotificationKind, actorIds: n.actor_ids, count: n.count, meta: n.meta as unknown as NotificationMeta, stageId: n.stage_id },
      actors, r.locale, { ownParent },
    )
    // Like Facebook (design/notification-avatars.html): the latest person's name leads, their picture
    // with the Momentum badge is the alert's image (Android, computers; iPhone keeps the app icon).
    const actor = n.actor_ids[0] ? actors.get(n.actor_ids[0]) : undefined
    const words = alertWords(text, actor?.name, n.actor_ids.length, (n.meta as unknown as NotificationMeta)?.snippet)
    const payload = JSON.stringify({
      title: words.title, body: words.body, icon: avatarUrl(base, actor), tag: n.id, url: targetPath(n),
      dir: r.locale === 'ar' ? 'rtl' : 'ltr', lang: r.locale,
      openLabel: translatorFor(r.locale).t('title'),
    })
    let sent = false
    for (const s of r.push_subscriptions) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 })
        sent = true
        await prisma.pushSubscription.update({ where: { id: s.id }, data: { last_ok_at: new Date() } })
      } catch (e: unknown) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {})
        else console.error('[notify] push failed', code ?? e)
      }
    }
    if (sent) await prisma.notification.update({ where: { id: n.id }, data: { pushed_at: new Date() } })
  }
}

/**
 * "Send a test" (design/notification-test.html): one alert to every device the
 * member turned alerts on for, even while they're in the app, with what happened.
 */
export async function pushTest(memberId: string, payload: object): Promise<{ sent: number; total: number; reason?: string }> {
  if (!(await pushReady())) return { sent: 0, total: 0, reason: 'not_set_up' }
  const subs = await prisma.pushSubscription.findMany({ where: { member_id: memberId } })
  let sent = 0, reason: string | undefined
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 60 * 10 })
      sent++
      await prisma.pushSubscription.update({ where: { id: s.id }, data: { last_ok_at: new Date() } })
    } catch (e: unknown) {
      const err = e as { statusCode?: number; body?: string; message?: string }
      if (err.statusCode === 404 || err.statusCode === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {})
      reason = `${err.statusCode ?? ''} ${err.body || err.message || ''}`.trim().slice(0, 200)
    }
  }
  return { sent, total: subs.length, reason }
}
