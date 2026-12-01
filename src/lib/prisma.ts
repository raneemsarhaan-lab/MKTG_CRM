import { PrismaClient } from '@prisma/client'
import { watchWrites } from '@/lib/change-signal'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

function makeClient() {
  const client = new PrismaClient()
  // Speed audit SPD-05: writes boards show advance the change counter (src/lib/change-signal.ts).
  watchWrites(client)
  return client
}

export const prisma = globalForPrisma.prisma ?? makeClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
