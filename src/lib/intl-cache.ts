/**
 * Speed audit SPD-01 (1 Dec 2026): building an Intl.DateTimeFormat costs about
 * 40 times more than using one (58 µs vs 1.5 µs measured), and the board built
 * several per card on every render. Every formatter is made once per locale and
 * options, then reused. Same output as `new Intl.DateTimeFormat(locale, options)`.
 */
const cache = new Map<string, Intl.DateTimeFormat>()

export function dtf(locale?: string | string[], options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify([locale ?? null, options ?? null])
  let f = cache.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options)
    if (cache.size > 500) cache.clear()
    cache.set(key, f)
  }
  return f
}
