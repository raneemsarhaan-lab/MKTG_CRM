/**
 * Profile photos and brand logos are stored in Postgres as data URLs (see
 * ImageUpload). Putting that text in a page repeats it for every task and
 * comment a person or brand appears on, which made the Board and Sheets pages
 * megabytes larger. Pages get a short link instead; /api/photo serves the
 * image once and the browser caches it.
 */
export type PhotoKind = 'member' | 'brand'

const PREFIX = '/api/photo/'

/** Changes whenever the image does, so a new photo is never served from the old cache. Cheap: no full hash. */
function version(raw: string): string {
  let h = 2166136261
  const tail = raw.slice(-256)
  for (let i = 0; i < tail.length; i++) h = Math.imul(h ^ tail.charCodeAt(i), 16777619)
  return `${raw.length.toString(36)}${(h >>> 0).toString(36)}`
}

/** The link a page shows for a stored photo or logo: unchanged for a web address, a short link for a data URL. */
export function photoUrl(kind: PhotoKind, id: string, raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  if (!raw.startsWith('data:')) return raw
  return `${PREFIX}${kind}/${id}?v=${version(raw)}`
}

/** True for a link made by photoUrl: saving it back means "unchanged", never a new value. */
export function isPhotoLink(v: string | null | undefined): boolean {
  return typeof v === 'string' && v.startsWith(PREFIX)
}
