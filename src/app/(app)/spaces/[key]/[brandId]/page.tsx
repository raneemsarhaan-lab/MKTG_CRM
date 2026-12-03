import { notFound, redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { loadBoardData, sharedLists } from '@/lib/board-data'
import { SpacePage } from '@/components/views/SpacePage'
import { mapSpace } from '@/lib/mappers'

/**
 * A Space › Brand folder (spec 025): one team's work for one brand. The same
 * page as the Space, narrowed to the brand; access is the Space's.
 */
export default async function SpaceBrandRoute({ params }: { params: Promise<{ key: string; brandId: string }> }) {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  const { key, brandId } = await params
  // Spec 034 (T015): the access check runs first, from the shared lists.
  const shared = await sharedLists()
  const space = shared.spaces.map(mapSpace).find(s => s.key === key)
  if (!space || !shared.brands.some(b => b.id === brandId)) notFound()
  const isMember = shared.spaceMembers.some(r => r.space_id === space.id && r.member_id === member.id)
  if (!isMember && member.access !== 'admin' && space.settings.visibility !== 'everyone') notFound()
  // Spec 034 (R4): only this Space's tasks for this brand (and the tasks they link to).
  const data = await loadBoardData(member, { scope: { space: space.id, brand: brandId } })
  return <SpacePage data={data} spaceId={space.id} brandId={brandId} />
}
