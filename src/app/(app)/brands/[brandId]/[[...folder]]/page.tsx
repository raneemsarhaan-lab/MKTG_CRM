import { notFound, redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { loadBoardData, sharedLists } from '@/lib/board-data'
import { BrandPage, type BrandFolderSlug } from '@/components/views/BrandPage'

const FOLDERS: BrandFolderSlug[] = ['calendar', 'assets', 'sheet', 'library', 'settings']

/**
 * A brand's page (spec 021, restructured in spec 025): three sections —
 * Brand (`/brands/<id>`), Assets and Settings (admins only). The old Calendar
 * and Sheet folders are views of the Brand section now, so their addresses
 * lead there; the Library stays reachable by address.
 * `/brands/none` is the virtual "No brand" brand: tasks with no brand.
 */
export default async function BrandRoute({ params }: { params: Promise<{ brandId: string; folder?: string[] }> }) {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  const { brandId, folder } = await params
  const slug = folder?.[0]
  if ((folder?.length ?? 0) > 1 || (slug && !FOLDERS.includes(slug as BrandFolderSlug))) notFound()
  if (slug === 'calendar' || slug === 'sheet') redirect(`/brands/${brandId}?view=${slug}`)
  if (slug === 'settings' && (member.access !== 'admin' || brandId === 'none')) notFound()
  if (slug === 'assets' && brandId === 'none') notFound()
  // Spec 034 (T016): the brand is checked first, from the shared lists.
  if (brandId !== 'none' && !(await sharedLists()).brands.some(b => b.id === brandId)) notFound()
  // Speed audit SPD-03: Settings shows the brand's switches, not its tasks.
  // Spec 034 (R4): only this brand's tasks (and the tasks they link to); "none" is the tasks with no brand.
  const data = await loadBoardData(member, { withTasks: slug !== 'settings', scope: { brand: brandId === 'none' ? null : brandId } })
  return <BrandPage data={data} brandId={brandId === 'none' ? null : brandId} folder={(slug as BrandFolderSlug | undefined) ?? null} />
}
