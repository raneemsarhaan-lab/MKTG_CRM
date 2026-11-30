/**
 * GET /api/avatar/[id]: a member's picture for phone alerts and emails
 * (design/notification-avatars.html). Their photo, or their initials on their
 * colour, in a circle, with the Momentum icon as a badge on the corner.
 *
 * Open without signing in, because mail apps and the phone fetch it without
 * Momentum's cookie. It shows only what an alert already shows: a name's
 * initials or the photo the member chose, behind an unguessable member id.
 */
import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { prisma } from '@/lib/prisma'
import { avatarColor, initials } from '@/lib/utils'

export const runtime = 'nodejs'

const SIZE = 192
let badge: string | null = null

async function badgeIcon(): Promise<string> {
  if (!badge) badge = `data:image/png;base64,${(await readFile(path.join(process.cwd(), 'public', 'icon-192.png'))).toString('base64')}`
  return badge
}

/** The member's photo as a data URL, or null: only PNG, JPEG or GIF, under 2 MB, within 3 seconds. */
async function photo(url: string | null): Promise<string | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim()
    if (!res.ok || !['image/png', 'image/jpeg', 'image/gif'].includes(type)) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length > 2_000_000 ? null : `data:${type};base64,${buf.toString('base64')}`
  } catch { return null }
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const m = /^[0-9a-f-]{36}$/i.test(id)
    ? await prisma.member.findUnique({ where: { id }, select: { name: true, avatar_url: true } })
    : null
  if (!m) return new Response('Not found', { status: 404 })
  const [face, icon] = await Promise.all([photo(m.avatar_url), badgeIcon()])
  const circle = 156
  return new ImageResponse(
    (
      <div style={{ width: SIZE, height: SIZE, display: 'flex', position: 'relative' }}>
        {face ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={face} width={circle} height={circle} style={{ borderRadius: circle / 2, objectFit: 'cover' }} alt="" />
        ) : (
          <div style={{
            width: circle, height: circle, borderRadius: circle / 2, background: avatarColor(m.name),
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontSize: 64, fontWeight: 700,
          }}>{initials(m.name)}</div>
        )}
        <div style={{
          position: 'absolute', right: 4, bottom: 4, width: 78, height: 78, borderRadius: 22,
          background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={icon} width={66} height={66} style={{ borderRadius: 16 }} alt="" />
        </div>
      </div>
    ),
    { width: SIZE, height: SIZE, headers: { 'Cache-Control': 'public, max-age=604800, immutable' } },
  )
}
