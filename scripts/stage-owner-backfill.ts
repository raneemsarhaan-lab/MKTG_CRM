/**
 * Spec 038 (FR-007), one-time: tasks already sitting in a stage get that stage's owner.
 *
 *   DATABASE_URL=<copy> npx tsx scripts/stage-owner-backfill.ts            # dry run (default): report only
 *   DATABASE_URL=<copy> npx tsx scripts/stage-owner-backfill.ts --apply    # add owners (never removes anyone)
 *   … --apply --notify                                                      # plus one summary per person
 *
 * Add-only: people are added (and re-marked), nobody is removed, nothing is deleted. Counts are printed before and
 * after. Run on a copy of a fresh backup first; on production only after the owner approves the copy's report, once,
 * by hand (it is not part of the deploy).
 */
import { prisma } from '@/lib/prisma'
import { syncStageOwners } from '@/lib/stage-owner-server'
import { loadSpacesWithSettings } from '@/lib/space-settings-server'
import { notify, notifyAfter } from '@/lib/notify/notify'

const apply = process.argv.includes('--apply')
const tell = process.argv.includes('--notify')

async function counts() {
  const [tasks, assignees, byHand, byStage, members] = await Promise.all([
    prisma.task.count(),
    prisma.taskAssignee.count(),
    prisma.taskAssignee.count({ where: { via_stage: null } }),
    prisma.taskAssignee.count({ where: { NOT: { via_stage: null } } }),
    prisma.member.count(),
  ])
  return { tasks, assignees, byHand, byStage, members }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the database to work on.')
  const before = await counts()
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} — before:`, before)
  const actor = await prisma.member.findFirst({ where: { access: 'admin' }, orderBy: { created_at: 'asc' }, select: { id: true } })
  if (!actor) throw new Error('No admin to act as.')
  const open = await prisma.task.findMany({ where: { dropped_at: null, NOT: [{ kind: 'simple' }, { status: 'publish' }] }, select: { id: true }, orderBy: { created_at: 'asc' } })
  const added: { memberId: string; taskId: string; stage: string; spaceId: string | null }[] = []
  for (let i = 0; i < open.length; i += 50) {
    const r = await syncStageOwners(open.slice(i, i + 50).map(t => t.id), actor.id, { addOnly: true, quiet: true, dryRun: !apply })
    added.push(...r.added)
  }
  // The report: Space › stage › owner › tasks added.
  const [spaces, members] = await Promise.all([loadSpacesWithSettings(), prisma.member.findMany({ select: { id: true, name: true, role: true } })])
  const rows = new Map<string, number>()
  for (const a of added) {
    const space = spaces.find(s => s.id === a.spaceId)?.name ?? '(no Space)'
    const m = members.find(x => x.id === a.memberId)
    const k = `${space}\t${a.stage}\t${m ? `${m.name} (${m.role ?? '-'})` : a.memberId}`
    rows.set(k, (rows.get(k) ?? 0) + 1)
  }
  console.log(`\nOpen tasks looked at: ${open.length}. Owners ${apply ? 'added' : 'that would be added'}: ${added.length}. Removed: 0.`)
  console.log('Space\tStage\tOwner\tTasks')
  for (const [k, n] of [...rows].sort()) console.log(`${k}\t${n}`)
  if (apply && tell) {
    const byPerson = new Map<string, typeof added>()
    for (const a of added) byPerson.set(`${a.memberId}|${a.stage}`, [...(byPerson.get(`${a.memberId}|${a.stage}`) ?? []), a])
    for (const list of byPerson.values()) {
      const first = list[0]
      await notifyAfter(tx => notify(tx, { kind: 'assigned', actorId: actor.id, taskId: first.taskId, assigneeId: first.memberId, bulkCount: list.length }))
    }
    console.log(`Summary notifications sent: ${byPerson.size}`)
  }
  const after = await counts()
  console.log('\nafter:', after)
  // A task whose lead had no assignee row of its own gets one (so the lead stays first): that is the only other row added.
  const leadRows = after.byHand - before.byHand
  if (leadRows) console.log(`Lead rows added (the task's existing lead, so they stay first): ${leadRows}`)
  const unchanged = after.tasks === before.tasks && after.members === before.members && leadRows >= 0 && leadRows <= added.length
  const grewOnly = after.byStage - before.byStage === (apply ? added.length : 0)
  console.log(unchanged && grewOnly ? 'CHECK OK: only stage-added assignees grew; nothing else changed.' : 'CHECK FAILED: counts moved unexpectedly.')
  if (!(unchanged && grewOnly)) process.exitCode = 1
}

main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
