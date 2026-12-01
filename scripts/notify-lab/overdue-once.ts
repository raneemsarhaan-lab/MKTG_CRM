/**
 * An overdue task is announced once, whatever the nightly clean-up and restarts do (audit, 1 Dec 2026).
 * Run: DATABASE_URL=… npx tsx --tsconfig scripts/spreadsheet-lab/smoke/tsconfig.json scripts/notify-lab/overdue-once.ts
 */
import { prisma } from '@/lib/prisma'
import { runDueReminders, runCleanup } from '@/lib/notify/scheduler'
async function main() {
  const admin = (await prisma.member.findFirst({ where: { access: 'admin', password_hash: { not: null } }, orderBy: { created_at: 'asc' } }))!
  const old = new Date(Date.now() - 40 * 86400_000), recent = new Date(Date.now() - 5 * 86400_000)
  const mk = (name: string, due: Date) => prisma.task.create({ data: { name, task_owner_id: admin.id, assignee_id: admin.id, initiator_role: admin.role ?? 'x', due_date: due, status: 'c-prog' } })
  const [a, b] = [await mk('Repro overdue 40d', old), await mk('Repro overdue 5d', recent)]
  const count = (id: string) => prisma.notification.count({ where: { task_id: id, kind: 'overdue' } })
  try {
    await runDueReminders(); console.log('after 1st run: 40d', await count(a.id), '5d', await count(b.id))
    await runDueReminders(); console.log('after 2nd run: 40d', await count(a.id), '5d', await count(b.id))
    await runCleanup();      await runDueReminders(); console.log('after cleanup + run (= a restart after 3:00): 40d', await count(a.id), '5d', await count(b.id))
    await runCleanup();      await runDueReminders(); console.log('again: 40d', await count(a.id), '5d', await count(b.id))
    const ok = (await count(a.id)) === 1 && (await count(b.id)) === 1
    console.log(ok ? 'PASS each overdue task is announced once' : 'FAIL an overdue task was announced again')
    process.exitCode = ok ? 0 : 1
  } finally {
    await prisma.task.deleteMany({ where: { id: { in: [a.id, b.id] } } })
    await prisma.$disconnect()
  }
}
main()
