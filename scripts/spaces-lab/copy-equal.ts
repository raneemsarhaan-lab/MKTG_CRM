/**
 * Spec 036 (T005, SC-005): every page built from the workspace copy equals the page the server builds.
 *
 *   DATABASE_URL=… npx tsx scripts/spaces-lab/copy-equal.ts
 *
 * For an admin and a user, for every Space, every Space × brand with tasks, every brand, "No brand" and
 * My tasks: `assembleBoard(split(loadBoardData(all)), scope)` must equal `loadBoardData(scope)`, both
 * through JSON as they travel. Row lists the server reads without an order (Space rows, sub-stages, field
 * values) are compared as sets; tasks and the task index are compared in order.
 */
import { prisma } from '@/lib/prisma'
import { loadBoardData, type BoardScope } from '@/lib/board-data'
import { unpackTaskSpaces } from '@/lib/board-hydrate'
import { assembleBoard } from '@/lib/workspace/assemble'
import { split, fingerprints, pieces, fromPieces } from '@/lib/workspace/pieces'
import { buildExtra } from '@/lib/workspace/server'

type Row = Record<string, unknown>
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x))

/** JSON with object keys sorted, so key order doesn't count. */
function canon(x: unknown): string {
  return JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v))
}
const asSet = (rows: unknown[]) => rows.map(canon).sort()

function compare(server: Row, built: Row): string[] {
  const bad: string[] = []
  const keys = new Set([...Object.keys(server), ...Object.keys(built)])
  for (const k of keys) {
    let a: unknown = server[k], b: unknown = built[k]
    if (k === 'taskSpaces') { a = asSet(unpackTaskSpaces(a)); b = asSet(unpackTaskSpaces(b)) }
    else if (k === 'taskSpaceStages' || k === 'fieldValues') { a = asSet(a as unknown[]); b = asSet(b as unknown[]) }
    if (canon(a) === canon(b)) continue
    if (k === 'initialTasks' || k === 'taskIndex') {
      const ia = ((a ?? []) as Row[]).map(t => t.id), ib = ((b ?? []) as Row[]).map(t => t.id)
      const sa = new Set(ia), sb = new Set(ib)
      const missing = ia.filter(x => !sb.has(x)), extra = ib.filter(x => !sa.has(x))
      if (missing.length || extra.length) { bad.push(`${k}: ${missing.length} missing, ${extra.length} extra (${[...missing, ...extra].slice(0, 3).join(', ')})`); continue }
      const firstOrder = ia.findIndex((x, i) => x !== ib[i])
      if (firstOrder >= 0) { bad.push(`${k}: order differs at ${firstOrder} of ${ia.length}`); continue }
      const i = ((a ?? []) as Row[]).findIndex((t, n) => canon(t) !== canon(((b ?? []) as Row[])[n]))
      bad.push(`${k}: task ${(a as Row[])[i]?.id} differs: ${canon((a as Row[])[i]).slice(0, 160)} vs ${canon((b as Row[])[i]).slice(0, 160)}`)
      continue
    }
    bad.push(`${k}: ${canon(a).slice(0, 140)} vs ${canon(b).slice(0, 140)}`)
  }
  return bad
}

async function main() {
  const admin = await prisma.member.findFirstOrThrow({ where: { access: 'admin', password_hash: { not: null } }, orderBy: { created_at: 'asc' } })
  const user = await prisma.member.findFirst({ where: { access: 'user', password_hash: { not: null } }, orderBy: { created_at: 'asc' } })
  const spaces = await prisma.teamSpace.findMany({ select: { id: true, key: true } })
  const brands = await prisma.brand.findMany({ select: { id: true, name: true } })
  let ok = 0, failed = 0
  for (const member of [admin, user].filter(Boolean) as (typeof admin)[]) {
    const all = json(await loadBoardData(member as never, { scope: 'all' })) as Row
    const copy = split(all, await buildExtra(member.id))
    // Through the pieces and back, as the browser keeps them.
    const kept = fromPieces(json([...pieces(copy)]))
    if (fingerprints(kept).size !== fingerprints(copy).size) throw new Error('pieces lost on the way')
    const scopes: [string, BoardScope][] = [['my tasks', { me: true }], ['no brand', { brand: null }]]
    for (const b of brands) scopes.push([`brand ${b.name}`, { brand: b.id }])
    for (const s of spaces) {
      scopes.push([`space ${s.key}`, { space: s.id }])
      const inSpace = await prisma.task.findMany({ where: { spaces: { some: { space_id: s.id } }, brand_id: { not: null } }, select: { brand_id: true }, distinct: ['brand_id'] })
      for (const r of inSpace) scopes.push([`space ${s.key} × ${brands.find(b => b.id === r.brand_id)?.name}`, { space: s.id, brand: r.brand_id! }])
    }
    for (const [name, scope] of scopes) {
      const server = json(await loadBoardData(member as never, { scope })) as Row
      const built = json(assembleBoard(kept, scope, member.id, { today: server.today, changeVersion: server.changeVersion as string | null })) as Row
      const bad = compare(server, built)
      if (bad.length) { failed++; console.log(`FAIL ${member.access} ${name} (${(server.initialTasks as unknown[]).length} tasks)`); for (const b of bad.slice(0, 4)) console.log('   ', b) }
      else ok++
    }
  }
  console.log(`copy-equal: ${ok} pages equal, ${failed} differ`)
  await prisma.$disconnect()
  if (failed) process.exit(1)
}
main()
