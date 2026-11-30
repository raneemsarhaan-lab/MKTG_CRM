/** The public VAPID key, for subscribing this device to phone alerts (spec 012 R8): the environment's, or the app's own. */
import { NextResponse } from 'next/server'
import { vapidKeys } from '@/lib/notify/push'

export const dynamic = 'force-dynamic'

export async function GET() {
  const publicKey = (await vapidKeys())?.publicKey ?? null
  return NextResponse.json({ publicKey }, { headers: { 'Cache-Control': 'no-store' } })
}
