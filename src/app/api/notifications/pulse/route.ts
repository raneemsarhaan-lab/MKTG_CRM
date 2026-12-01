/**
 * The bell's pulse (spec 012 R7): the unread count and the newest unread ids,
 * polled every 5 s while the app is visible. `v` says whether the boards changed
 * (src/lib/change-version.ts). `active=1` records that the
 * member is using the app, which decides toast vs phone alert (FR-091).
 */
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'
import { changeVersion } from '@/lib/change-version'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' }

export async function GET(req: Request) {
  const me = await getSessionMember()
  if (!me) return NextResponse.json({ error: 'not_authenticated' }, { status: 401, headers: NO_STORE })
  const active = new URL(req.url).searchParams.get('active') === '1'
  const [unread, latest, settings, v] = await Promise.all([
    prisma.notification.count({ where: { recipient_id: me.id, read_at: null } }),
    prisma.notification.findMany({
      where: { recipient_id: me.id, read_at: null },
      orderBy: { last_event_at: 'desc' }, take: 5, select: { id: true, last_event_at: true },
    }),
    active
      ? prisma.member.update({ where: { id: me.id }, data: { last_active_at: new Date() }, select: { notify_dnd: true } })
      : prisma.member.findUnique({ where: { id: me.id }, select: { notify_dnd: true } }),
    // Speed audit SPD-05: boards compare this and reload only when something changed.
    changeVersion(),
  ])
  return NextResponse.json(
    {
      unread,
      latest: latest.map(l => ({ id: l.id, last_event_at: l.last_event_at.toISOString() })),
      // Toasts stay quiet with Do not disturb on (FR-037).
      dnd: !!settings?.notify_dnd,
      v,
    },
    { headers: NO_STORE },
  )
}
