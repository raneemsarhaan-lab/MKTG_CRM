import { pageMember, requireSpace } from '@/lib/route-access'

/**
 * Spec 034: the Space's access check, run above the loading frames of the Space and its brand folders,
 * before the response starts, so a Space the member isn't in answers 404 (contracts/routes.md).
 */
export default async function SpaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  const { key } = await params
  await requireSpace(await pageMember(), key)
  return children
}
