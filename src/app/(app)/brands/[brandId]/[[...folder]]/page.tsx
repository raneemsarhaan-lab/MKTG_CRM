import { loadBoardData } from '@/lib/board-data'
import { BrandPage } from '@/components/views/BrandPage'
import { pageMember, requireBrandPage } from '@/lib/route-access'

/**
 * A brand's page (spec 025): three sections — Brand (`/brands/<id>`), Assets
 * and Settings (admins only). The old Calendar and Sheet folders are views of
 * the Brand section now, so their addresses lead there; the Library stays
 * reachable by address. `/brands/none` is the virtual "No brand" brand: tasks
 * with no brand. The layout above checks the address first (spec 034).
 */
export default async function BrandRoute({ params }: { params: Promise<{ brandId: string; folder?: string[] }> }) {
  const member = await pageMember()
  const { brandId, folder } = await params
  const slug = await requireBrandPage(member, brandId, folder)
  // Speed audit SPD-03: Settings shows the brand's switches, not its tasks.
  // Spec 034 (R4): only this brand's tasks (and the tasks they link to); "none" is the tasks with no brand.
  const data = await loadBoardData(member, { withTasks: slug !== 'settings', scope: { brand: brandId === 'none' ? null : brandId } })
  return <BrandPage data={data} brandId={brandId === 'none' ? null : brandId} folder={slug} />
}
