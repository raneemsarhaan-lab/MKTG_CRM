import { pageMember, requireBrandPage } from '@/lib/route-access'

/**
 * Spec 034: the brand page's checks, run above its loading frame, before the response starts, so an
 * unknown brand or a refused folder answers 404 and an old folder address redirects.
 */
export default async function BrandLayout({ children, params }: { children: React.ReactNode; params: Promise<{ brandId: string; folder?: string[] }> }) {
  const { brandId, folder } = await params
  await requireBrandPage(await pageMember(), brandId, folder)
  return children
}
