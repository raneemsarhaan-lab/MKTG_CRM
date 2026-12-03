import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import type { Member } from '@prisma/client'
import { getSessionMember } from '@/lib/authz'
import { sharedLists } from '@/lib/board-data'
import { mapSpace } from '@/lib/mappers'
import type { TeamSpace } from '@/types/index'

/**
 * Spec 034: the access checks of the Space, folder and brand pages.
 *
 * These pages have a loading frame (`loading.tsx`), and a page with one starts its response (status 200)
 * before the page itself runs, so a `notFound()` in the page shows the not-found page but can no longer
 * answer 404. Each route therefore runs these checks twice: first in a layout above the loading frame,
 * before the response starts (so a refused or unknown address is a real 404), then in the page, which
 * needs their answer. Both read the shared lists kept in memory, so the second run costs nothing.
 */

/** The signed-in member, read once per page render (layout and page share it). */
export const pageMember = cache(async (): Promise<Member> => {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  return member
})

/** The Space at `key` if the member may open it; otherwise a 404 (so a Space can't be guessed at). */
export async function requireSpace(member: Member, key: string): Promise<TeamSpace> {
  const shared = await sharedLists()
  const space = shared.spaces.map(mapSpace).find(s => s.key === key)
  if (!space) notFound()
  const isMember = shared.spaceMembers.some(r => r.space_id === space.id && r.member_id === member.id)
  // Spec 024 (§1): a Space set to "everyone" opens for every member.
  if (!isMember && member.access !== 'admin' && space.settings.visibility !== 'everyone') notFound()
  return space
}

/** A real brand, or a 404. */
export async function requireBrand(brandId: string): Promise<void> {
  if (!(await sharedLists()).brands.some(b => b.id === brandId)) notFound()
}

export const BRAND_FOLDERS = ['calendar', 'assets', 'sheet', 'library', 'settings'] as const
export type BrandFolder = (typeof BRAND_FOLDERS)[number]

/**
 * A brand page's address (spec 025): Brand, Assets, Settings (admins only), the Library by address; the
 * old Calendar and Sheet folders lead to the Brand section's views. `none` is the virtual "No brand".
 * Returns the folder, or answers with a 404 or a redirect.
 */
export async function requireBrandPage(member: Member, brandId: string, folder: string[] | undefined): Promise<BrandFolder | null> {
  const slug = folder?.[0]
  if ((folder?.length ?? 0) > 1 || (slug && !(BRAND_FOLDERS as readonly string[]).includes(slug))) notFound()
  if (slug === 'calendar' || slug === 'sheet') redirect(`/brands/${brandId}?view=${slug}`)
  if (slug === 'settings' && (member.access !== 'admin' || brandId === 'none')) notFound()
  if (slug === 'assets' && brandId === 'none') notFound()
  if (brandId !== 'none') await requireBrand(brandId)
  return (slug as BrandFolder | undefined) ?? null
}
