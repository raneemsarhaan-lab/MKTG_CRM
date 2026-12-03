import { notFound, redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { loadBoardData, sharedLists } from '@/lib/board-data'
import { SpacePage } from '@/components/views/SpacePage'
import { mapSpace } from '@/lib/mappers'

/**
 * A team Space (spec 021 US1): one team's work from every brand.
 * A Space the member isn't in (and isn't an admin for) is a 404, so it can't
 * be guessed at (contracts/routes.md).
 */
export default async function SpaceRoute({ params }: { params: Promise<{ key: string }> }) {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  const { key } = await params
  // Spec 034 (T010): the access check runs first, from the shared lists, so a refused member never loads tasks.
  const shared = await sharedLists()
  const space = shared.spaces.map(mapSpace).find(s => s.key === key)
  if (!space) notFound()
  const isMember = shared.spaceMembers.some(r => r.space_id === space.id && r.member_id === member.id)
  // Spec 024 (§1): a Space set to "everyone" opens for every member.
  if (!isMember && member.access !== 'admin' && space.settings.visibility !== 'everyone') notFound()
  // Spec 034 (R4): only this Space's tasks (and the tasks they link to).
  const data = await loadBoardData(member, { scope: { space: space.id } })
  return <SpacePage data={data} spaceId={space.id} />
}
