/**
 * Spec 035: who may edit a theme (its name, owner, frequency, audience, campaign and pillars).
 *
 * This mirrors `mayEditTheme` in src/actions/content.ts, which stays the source of truth:
 * the client only hides what the server would refuse. Admins and superusers may edit any
 * theme; anyone else only the themes they own.
 */
export const isLead = (access?: string | null) => access === 'admin' || access === 'superuser'

export const mayEditTheme = (
  theme: { owner_id: string | null } | null | undefined,
  me: { id: string; access?: string | null } | null | undefined,
) => !!theme && !!me && (isLead(me.access) || theme.owner_id === me.id)
