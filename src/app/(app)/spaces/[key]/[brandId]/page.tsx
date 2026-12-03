import { loadBoardData } from '@/lib/board-data'
import { SpacePage } from '@/components/views/SpacePage'
import { pageMember, requireBrand, requireSpace } from '@/lib/route-access'

/**
 * A Space › Brand folder (spec 025): one team's work for one brand. The same
 * page as the Space, narrowed to the brand; access is the Space's. The layouts
 * above check both first (spec 034).
 */
export default async function SpaceBrandRoute({ params }: { params: Promise<{ key: string; brandId: string }> }) {
  const member = await pageMember()
  const { key, brandId } = await params
  const space = await requireSpace(member, key)
  await requireBrand(brandId)
  // Spec 034 (R4): only this Space's tasks for this brand (and the tasks they link to).
  const data = await loadBoardData(member, { scope: { space: space.id, brand: brandId } })
  return <SpacePage data={data} spaceId={space.id} brandId={brandId} />
}
