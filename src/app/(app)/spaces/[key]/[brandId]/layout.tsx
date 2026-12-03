import { requireBrand } from '@/lib/route-access'

/** Spec 034: the folder's brand is checked above its loading frame, so an unknown brand answers 404. */
export default async function SpaceBrandLayout({ children, params }: { children: React.ReactNode; params: Promise<{ brandId: string }> }) {
  const { brandId } = await params
  await requireBrand(brandId)
  return children
}
