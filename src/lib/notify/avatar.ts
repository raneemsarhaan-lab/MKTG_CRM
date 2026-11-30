/**
 * The person's picture on phone alerts and emails (design/notification-avatars.html):
 * their photo, or their initials on their colour, with the Momentum icon as a
 * badge on the corner, like Facebook. Served by /api/avatar/[id] as a PNG.
 */
import { createHash } from 'node:crypto'

export interface AvatarMember { id: string; name: string; avatar_url: string | null }

/** Changes whenever the picture would, so phones and mail apps don't keep an old one. */
export function avatarVersion(m: AvatarMember): string {
  return createHash('sha1').update(`${m.name}|${m.avatar_url ?? ''}|1`).digest('hex').slice(0, 10)
}

/** The picture's address, or undefined when the app's own address isn't known (no APP_URL). */
export function avatarUrl(base: string, m: AvatarMember | undefined): string | undefined {
  if (!base || !m) return undefined
  return `${base}/api/avatar/${m.id}?v=${avatarVersion(m)}`
}

/**
 * A phone alert's title and text: the person's name leads, the rest follows,
 * then the comment itself. The name is taken off the front of the sentence
 * only when it is there alone ("Raneem commented…", not "Raneem and 2 others…"
 * or an Arabic sentence that starts with the verb).
 */
export function alertWords(text: string, actor: string | undefined, actorCount: number, snippet?: string | null): { title: string; body: string } {
  const quote = snippet ? `: “${snippet}”` : ''
  if (!actor) return { title: 'Momentum', body: text + quote }
  const lead = `${actor} `
  const body = actorCount === 1 && text.startsWith(lead) ? text.slice(lead.length) : text
  return { title: actor, body: body + quote }
}
