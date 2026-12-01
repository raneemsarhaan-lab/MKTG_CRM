'use client'
/**
 * Speed audit SPD-06 (1 Dec 2026): a navigation link that does not prefetch just
 * because it is on screen. Every page showed the whole sidebar, so each page view
 * (and every refresh) prefetched every Space, brand and folder: about 2,857
 * background requests per person per hour. It prefetches when the pointer rests
 * on it or it gets focus instead, so a click still opens at once. Drop-in for
 * next/link.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { forwardRef, useRef, type ComponentProps } from 'react'

type Props = ComponentProps<typeof Link>

const NavLink = forwardRef<HTMLAnchorElement, Props>(function NavLink({ href, onMouseEnter, onFocus, onTouchStart, ...rest }, ref) {
  const router = useRouter()
  const done = useRef(false)
  const warm = () => {
    if (done.current) return
    done.current = true
    const to = typeof href === 'string' ? href : `${href.pathname ?? ''}${href.search ?? (href.query ? `?${new URLSearchParams(href.query as Record<string, string>)}` : '')}`
    try { router.prefetch(to) } catch { /* a prefetch is only a hint */ }
  }
  return (
    <Link ref={ref} href={href} prefetch={false} {...rest}
      onMouseEnter={e => { warm(); onMouseEnter?.(e) }}
      onFocus={e => { warm(); onFocus?.(e) }}
      onTouchStart={e => { warm(); onTouchStart?.(e) }} />
  )
})

export default NavLink
