import { redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { pageData } from '@/lib/workspace/server'
import { MyTasks } from '@/components/me/MyTasks'

/** Me › My tasks (spec 021 FR-013b): your tasks from every brand and Space. */
export default async function MePage() {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  // Spec 034 (T017): only this member's tasks (and the tasks they link to).
  const data = await pageData(member, { scope: { me: true } })
  return <MyTasks data={data} />
}
