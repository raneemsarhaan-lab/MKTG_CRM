/**
 * Speed audit SPD-05 (1 Dec 2026): an instant "something changed" counter.
 *
 * Postgres publishes a connection's write counters only after it has sat idle
 * for about 10 s (PG 15+), so a board learned of a colleague's change 10 s late.
 * Every write the app makes to a table a board shows now also advances one
 * Postgres sequence, `momentum_changes`: shared by every app process, instant,
 * and a new object only (no table or column changes; Prisma leaves standalone
 * sequences alone). If the sequence can't be made or read, boards fall back to
 * the write counters (src/lib/change-version.ts).
 *
 * Kept apart from src/lib/prisma.ts's client so neither imports the other.
 */
import type { PrismaClient } from '@prisma/client'

export const CHANGE_SEQ = 'momentum_changes'

/** Prisma models whose writes a board, sheet or task panel shows. */
const WATCHED = new Set([
  'Task', 'TaskComment', 'TaskAttachment', 'TaskSpace', 'TaskAssignee', 'TaskFollower', 'TaskTag', 'TaskFieldValue',
  'TaskSpaceStage', 'TaskClip', 'SheetValue', 'ContentRow', 'ContentSheetTheme', 'ContentPillar', 'Project', 'ProjectStep',
  // Spec 037: a view's saved settings and unsaved changes (the workspace copy must see them after a reload).
  'ViewSettings', 'SavedView',
  'Brand', 'TeamSpace', 'TeamSpaceMember', 'SpaceStage', 'Stage', 'ContentType', 'TaskField', 'TaskTypeField', 'Milestone', 'Tag',
])
const WRITES = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany'])

type G = { __momentumSeq?: Promise<boolean>; __momentumBump?: ReturnType<typeof setTimeout> | null; __momentumWrites?: number }
const g = globalThis as G

/** Make the sequence once per process; false when the database refuses. */
export function ensureChangeSeq(db: PrismaClient): Promise<boolean> {
  g.__momentumSeq ??= db.$executeRawUnsafe(`create sequence if not exists ${CHANGE_SEQ}`).then(() => true, () => false)
  return g.__momentumSeq
}

/** Advance the counter a moment after a write, so a reload that follows sees the committed data. Several writes in a row advance it once. */
function bump(db: PrismaClient) {
  if (g.__momentumBump) return
  g.__momentumBump = setTimeout(() => {
    g.__momentumBump = null
    void ensureChangeSeq(db).then(ok => { if (ok) return db.$queryRawUnsafe(`select nextval('${CHANGE_SEQ}')`).then(() => undefined) }).catch(() => undefined)
  }, 400)
}

/**
 * Spec 034 (R10): every write this process makes, to any table, counted at once. Server-side copies kept
 * in memory (the shared lists in board-data.ts, the Content sheet sync) are keyed on it together with the
 * change number, so a page loaded right after this process's own write never sees the copy from before it.
 */
export function localWrites(): number { return g.__momentumWrites ?? 0 }

/** Watch the client's writes (Prisma 5 middleware). */
export function watchWrites(db: PrismaClient) {
  db.$use(async (params, next) => {
    const result = await next(params)
    if (WRITES.has(params.action)) g.__momentumWrites = (g.__momentumWrites ?? 0) + 1
    if (params.model && WATCHED.has(params.model) && WRITES.has(params.action)) bump(db)
    return result
  })
}
