/**
 * Spec 036 (T007, research R2): bring the browser's workspace copy up to date.
 *
 * POST { release?, at?, have? }
 * - no copy (or another release): every piece;
 * - `have` (the browser's fingerprints, after reading its copy back from storage): the pieces that differ;
 * - `at` (the key its copy is at): the pieces that changed since, when the server remembers that key;
 *   otherwise `{ needFingerprints: true }` and the browser asks again with `have`.
 *
 * Answers `{ release, at, full?, pieces: [id, fingerprint, value][], gone: id[] }`. Only the signed-in
 * member's own copy is ever built (constitution §VI, 4.3.0).
 */
import { NextResponse } from 'next/server'
import { getSessionMember } from '@/lib/authz'
import { buildCopy, fingerprintsAt, release } from '@/lib/workspace/server'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' }

export async function POST(req: Request) {
  const me = await getSessionMember()
  if (!me) return NextResponse.json({ error: 'not_authenticated' }, { status: 401, headers: NO_STORE })
  let body: { release?: unknown; at?: unknown; have?: unknown } = {}
  try { body = await req.json() } catch { /* an empty body asks for everything */ }
  const b = await buildCopy(me)
  const rel = release()
  const answer = (pieces: [string, string, unknown][], gone: string[], full = false) =>
    NextResponse.json({ release: rel, at: b.key, member: me.id, full, pieces, gone }, { headers: NO_STORE })

  const every = () => answer([...b.all].map(([id, v]) => [id, b.fps.get(id)!, v]), [], true)
  if (body.release !== rel) return every()

  let theirs: Map<string, string> | null = null
  if (body.have && typeof body.have === 'object' && !Array.isArray(body.have)) {
    theirs = new Map(Object.entries(body.have as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'))
  } else if (typeof body.at === 'string') {
    if (body.at === b.key) return answer([], [])
    theirs = fingerprintsAt(me.id, body.at)
    if (!theirs) return NextResponse.json({ needFingerprints: true }, { headers: NO_STORE })
  } else {
    return every()
  }
  const pieces: [string, string, unknown][] = []
  for (const [id, fp] of b.fps) if (theirs.get(id) !== fp) pieces.push([id, fp, b.all.get(id)])
  const gone = [...theirs.keys()].filter(id => !b.fps.has(id))
  return answer(pieces, gone)
}
