import { redirect } from 'next/navigation'

// Root / redirects to Home (middleware handles unauth → /login)
export default function RootPage() {
  redirect('/home')
}
