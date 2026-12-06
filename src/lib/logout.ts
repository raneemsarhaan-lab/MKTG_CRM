/**
 * Sign out by deleting the cookie, then load /login as a real navigation.
 *
 * Shared because there are two ways out of the product now — the account menu
 * in the sidebar, and the More sheet on a phone — and two copies of the way
 * you sign out is one copy that will quietly stop matching the other.
 *
 * The navigation is deliberate: a client-side route change would leave the
 * old session's data sitting in React's cache. A full load starts clean.
 * Errors are swallowed on purpose — if the request fails the cookie may still
 * be gone, and leaving someone on a page they believe they have left is the
 * worse outcome of the two.
 */
export async function logout(): Promise<void> {
  // Phone alerts stop for this device when its person signs out (spec 012 FR-093).
  try {
    const { unsubscribeThisDevice } = await import('@/components/notifications/PushOffer')
    await unsubscribeThisDevice()
  } catch { /* sign out regardless */ }
  // Spec 036 (R7): the workspace copy leaves the device with the person.
  try {
    const { wipeCopy } = await import('@/lib/workspace/client')
    await wipeCopy()
  } catch { /* the server's Clear-Site-Data still removes it */ }
  try {
    await fetch('/api/logout', { method: 'POST', cache: 'no-store', credentials: 'same-origin' })
  } catch { /* navigate regardless */ }
  window.location.assign('/login')
}
