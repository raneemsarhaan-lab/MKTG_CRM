import { loadBoardData } from '@/lib/board-data'
import { SpacePage } from '@/components/views/SpacePage'
import { pageMember, requireSpace } from '@/lib/route-access'

/**
 * A team Space (spec 021 US1): one team's work from every brand.
 * A Space the member isn't in (and isn't an admin for) is a 404, so it can't
 * be guessed at (contracts/routes.md). The layout above checks it first (spec 034).
 */
export default async function SpaceRoute({ params }: { params: Promise<{ key: string }> }) {
  const member = await pageMember()
  const { key } = await params
  const space = await requireSpace(member, key)
  // Spec 034 (R4): only this Space's tasks (and the tasks they link to).
  const data = await loadBoardData(member, { scope: { space: space.id } })
  return <SpacePage data={data} spaceId={space.id} />
}
