/**
 * Speed audit SPD-05 (1 Dec 2026): "has anything on the boards changed?" in one
 * cheap read. Boards used to reload the whole page every 30 s to find out
 * (about 1 MB and 70 queries each time), so a colleague's change took about
 * 18 s to show. This sums Postgres's own write counters (inserts, updates,
 * deletes) for the tables a board shows. It is read-only, needs no schema
 * change, and any write to those tables changes the number (within about 10 s:
 * Postgres publishes the counters when a connection goes idle), so the app's own
 * writes also advance an instant counter (src/lib/change-signal.ts). Boards compare it
 * on every notification pulse and reload only when it moved.
 *
 * Returns null when the counters can't be read (the board then falls back to
 * reloading every 30 s).
 */
import { prisma } from '@/lib/prisma'
import { CHANGE_SEQ, ensureChangeSeq } from '@/lib/change-signal'

const TABLES = [
  'tasks', 'task_comments', 'task_attachments', 'task_spaces', 'task_assignees', 'task_followers', 'task_tags',
  'task_field_values', 'task_space_stages', 'task_clips', 'sheet_values', 'content_rows', 'content_themes', 'stages',
  'projects', 'project_steps', 'brands', 'team_spaces', 'team_space_members', 'space_stages',
]

export async function changeVersion(): Promise<string | null> {
  try {
    // The app's own writes, at once (src/lib/change-signal.ts); anything else, from Postgres's counters.
    const seq = (await ensureChangeSeq(prisma))
      ? await prisma.$queryRawUnsafe<{ n: string }[]>(`select last_value::text as n from ${CHANGE_SEQ}`).then(r => r[0]?.n ?? '0', () => '0')
      : '0'
    const rows = await prisma.$queryRawUnsafe<{ v: string | null }[]>(
      `select (coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) + count(*))::text as v from pg_stat_user_tables where relname = any($1::text[])`,
      TABLES,
    )
    const v = rows[0]?.v
    return v == null ? null : `${seq}.${v}`
  } catch {
    return null
  }
}
