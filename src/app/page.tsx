import { redirect } from 'next/navigation'
import { getSessionMember } from '@/lib/authz'
import { landingFor } from '@/lib/landing'

// Root / redirects to Home (middleware handles unauth → /login)
export default function RootPage() {
  redirect('/home')
}
