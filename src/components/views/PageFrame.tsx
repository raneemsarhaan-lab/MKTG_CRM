'use client'

/**
 * Spec 034 (FR-004, design/034-fast-navigation.html §1, §4): what a page shows the instant it is
 * clicked — its one-row header (the page's real name and view tabs) and a grey outline of its board,
 * sheet or home — while its data is on its way. Rendered by each route's loading.tsx, so Next prefetches
 * it and shows it at once; the sidebar stays as it is. Mirrors in Arabic; the shimmer stops for people
 * who ask for reduced motion (.fx-skel in globals.css).
 */
import { useContext } from 'react'
import { useParams, usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { NavTreeContext } from '@/components/shared/nav-tree-context'

export type FrameKind = 'board' | 'sheet' | 'home'

/** The page's name, from the sidebar's tree (no request). */
function usePageName(): string {
  const tree = useContext(NavTreeContext)
  const params = useParams<{ key?: string; brandId?: string }>()
  const path = usePathname() ?? ''
  const ar = useLocale() === 'ar'
  const tn = useTranslations('nav')
  const tm = useTranslations('me')
  if (path.startsWith('/spaces/') && params.key) {
    const sp = tree?.spaces.find(s => s.key === params.key)
    const name = sp ? (ar && sp.name_ar ? sp.name_ar : sp.name) : params.key
    const folder = params.brandId ? sp?.folders?.find(f => f.id === params.brandId)?.name ?? tree?.brands.find(b => b.id === params.brandId)?.name : null
    return folder ? `${name} › ${folder}` : name
  }
  if (path.startsWith('/brands/') && params.brandId) {
    const b = tree?.brands.find(x => x.id === params.brandId)
    return b?.full_name ?? b?.name ?? ''
  }
  if (path.startsWith('/my-tasks')) return tn('myTasks')
  if (path.startsWith('/me')) return tm('title')
  return tn('home')
}

const widths = [[45, 85, 60], [40, 75], [85], [45, 85, 55], [80, 50], [70]]

export function PageFrame({ kind }: { kind: FrameKind }) {
  const name = usePageName()
  const tl = useTranslations('loading')
  const tv = useTranslations('views')
  return (
    <div className="fx-page-frame" data-page-frame={kind} aria-busy="true">
      <span className="sr-only" role="status">{tl('page', { name })}</span>
      {kind !== 'home' && (
        <div className="fx-page-frame-head">
          <span className="fx-page-frame-name">{name}</span>
          <span className="fx-page-frame-tabs" aria-hidden="true">
            {(['board', 'sheet', 'calendar', 'list'] as const).map((v, i) => <span key={v} className={i === 0 ? 'is-on' : undefined}>{tv(v)}</span>)}
          </span>
        </div>
      )}
      {kind === 'board' && (
        <div className="fx-page-frame-cols" aria-hidden="true">
          {[0, 1, 2, 3, 4].map(c => (
            <div key={c} className="fx-page-frame-col">
              <span className="fx-skel" style={{ height: 10, width: `${50 + (c * 7) % 20}%` }} />
              {Array.from({ length: c % 3 === 2 ? 1 : 3 - (c % 2) }, (_, i) => (
                <div key={i} className="fx-page-frame-card">
                  {(widths[(c + i) % widths.length]).map((w, j) => <span key={j} className="fx-skel" style={{ height: j === 1 ? 12 : 9, width: `${w}%` }} />)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {kind === 'sheet' && (
        <div className="fx-page-frame-sheet" aria-hidden="true">
          <div className="fx-page-frame-letters">{['', 'A', 'B', 'C', 'D'].map((l, i) => <span key={i}>{l}</span>)}</div>
          {Array.from({ length: 12 }, (_, r) => (
            <div key={r} className="fx-page-frame-row">
              <span className="fx-skel" style={{ height: 9, width: '60%' }} />
              {[78, 55, 62, 40].map((w, i) => <span key={i} className="fx-skel" style={{ height: 9, width: `${(w + r * 7) % 60 + 30}%` }} />)}
            </div>
          ))}
        </div>
      )}
      {kind === 'home' && (
        <div className="fx-page-frame-home" aria-hidden="true">
          <span className="fx-skel" style={{ height: 22, width: 260 }} />
          <div className="fx-page-frame-cards">{[0, 1, 2].map(i => <span key={i} className="fx-skel fx-page-frame-block" />)}</div>
        </div>
      )}
    </div>
  )
}
