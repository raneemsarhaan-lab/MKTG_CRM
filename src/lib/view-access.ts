/**
 * Who may use a page's views (spec 021), shared by the views and view-settings actions.
 * On a Space, only its members (or an admin or superuser).
 */
import { prisma } from '@/lib/prisma'
import { validNode } from '@/lib/views-data'
import { isLead } from '@/lib/theme-rights'

export type Who = { id: string; access: string }
export const lead = (m: Who) => isLead(m.access)

export async function mayUseNode(node: string, m: Who): Promise<boolean> {
  if (!validNode(node)) return false
  if (!node.startsWith('space:') || lead(m)) return true
  return !!(await prisma.teamSpaceMember.findFirst({ where: { space_id: node.slice(6, 42), member_id: m.id } }))
}
