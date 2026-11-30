/**
 * One profile photo or brand logo, from its stored data URL (src/lib/photo.ts).
 * Signed-in members only. The link carries a version, so the browser may keep
 * the image for a year; a new photo gets a new link.
 */
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSessionMember } from '@/lib/authz'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  if (!(await getSessionMember())) return new NextResponse(null, { status: 401 })
  const { kind, id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id) || (kind !== 'member' && kind !== 'brand')) return new NextResponse(null, { status: 404 })
  const raw = kind === 'member'
    ? (await prisma.member.findUnique({ where: { id }, select: { avatar_url: true } }))?.avatar_url
    : (await prisma.brand.findUnique({ where: { id }, select: { logo_url: true } }))?.logo_url
  if (!raw) return new NextResponse(null, { status: 404 })
  if (!raw.startsWith('data:')) return NextResponse.redirect(raw)
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(raw)
  if (!m) return new NextResponse(null, { status: 404 })
  const type = m[1] || 'application/octet-stream'
  if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(type)) return new NextResponse(null, { status: 415 })
  const body = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]))
  return new NextResponse(new Uint8Array(body), {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      // An SVG logo must never run script when opened on its own.
      ...(type === 'image/svg+xml' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } : {}),
    },
  })
}
