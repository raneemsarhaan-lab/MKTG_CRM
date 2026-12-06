import { redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { pageData } from '@/lib/workspace/server'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/due-dates'
import { MyTasksPage } from '@/components/mytasks/MyTasksPage'
import { toTodo } from '@/actions/todos'

export const dynamic = 'force-dynamic'

/** My tasks (user, 2026-11-23): my pipeline tasks and my private to-dos, Reminders-style. */
export default async function MyTasksRoute() {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  const [data, todos] = await Promise.all([
    // Spec 034 (T017): only this member's tasks (and the tasks they link to).
    pageData(member, { scope: { me: true } }),
    prisma.todo.findMany({ where: { owner_id: member.id, done_at: null }, orderBy: [{ day: 'asc' }, { created_at: 'asc' }] }),
  ])
  return <MyTasksPage data={data} todos={await Promise.all(todos.map(toTodo))} today={cairoToday()} />
}
