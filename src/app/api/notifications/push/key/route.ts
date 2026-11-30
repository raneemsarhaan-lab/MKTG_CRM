/** The app's public key, for turning on phone alerts on this device (spec 012 R8). */
import { NextResponse } from 'next/server'
import { vapidKeys } from '@/lib/notify/push'

export const dynamic = 'force-dynamic'

export async function GET() {
  const publicKey = (await vapidKeys())?.publicKey ?? null
  return NextResponse.json({ publicKey }, { headers: { 'Cache-Control': 'no-store' } })
}
