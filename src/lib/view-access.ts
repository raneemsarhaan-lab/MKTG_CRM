/**
 * Who may use a page's views (spec 021), shared by the views and view-settings actions.
 * On a Space, its members, an admin or superuser, or everyone when the Space is open to everyone.
 */
import { prisma } from '@/lib/prisma'
import { validNode } from '@/lib/views-data'
import { isLead } from '@/lib/theme-rights'

export type Who = { id: string; access: string }
export const lead = (m: Who) => isLead(m.access)

export async function mayUseNode(node: string, m: Who): Promise<boolean> {
  if (!validNode(node)) return false
  if (!node.startsWith('space:') || lead(m)) return true
  const spaceId = node.slice(6, 42)
  if (await prisma.teamSpaceMember.findFirst({ where: { space_id: spaceId, member_id: m.id }, select: { member_id: true } })) return true
  // A Space set to "everyone can see it" opens for every member (route-access requireSpace), so its views do too.
  const space = await prisma.teamSpace.findUnique({ where: { id: spaceId }, select: { settings: true } })
  return (space?.settings as { visibility?: string } | null)?.visibility === 'everyone'
}
