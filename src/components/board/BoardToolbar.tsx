'use client'

/**
 * The Board view's toolbar (spec 011 FR-030–FR-035), the header's third row:
 *
 *   My tasks | Team tasks  ┊  All brands ▾  Filters  Sort ▾  (N no project assigned)      Board | Sheet  ┊  Display options
 *
 * Each control keeps what it did before; the brand logos became one
 * dropdown, and the dark "Board" label that did nothing is gone. The Sheet
 * and Content views draw their own bars in this row instead.
 */
import { useRef, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import type { Brand } from '@/types/index'
import { BrandMenu } from './BrandMenu'
import { SheetBarMine } from '@/components/views/SheetBarControls'

export function BoardToolbar({ me, scope, onScope, brands, brandIds, onBrandIds, noProject, filters, sort, save, display, hideBrands = false, noViewPair = false, search }: {
  /** Spec 037: the Save view button (shown once the view has an unsaved change). */
  save?: ReactNode
  /** Owner, 1 Dec 2026: the search box beside Filters and Sort (it was inside the Filters menu). */
  search?: { value: string; onChange(v: string): void }
  /** QA 26 Nov 2026 (F12): who "Mine" is — the avatar button replaces Mine / Everyone. */
  me?: { name: string; color?: string; avatar_url?: string }
  /** Spec 025: the page has its own brand filter (a Space) or is one brand (a folder, a brand page). */
  hideBrands?: boolean
  scope: 'me' | 'team'
  onScope(s: 'me' | 'team'): void
  brands: Brand[]
  brandIds: string[]
  onBrandIds(ids: string[]): void
  /** Tasks of the one selected brand with no project; null unless exactly one brand is chosen. */
  noProject: number | null
  /** The Filters button (BoardFilters' FiltersButton). */
  filters: ReactNode
  /** The Sort button (spec 037: SortControl, rules saved with the view) — how a column orders its own cards. */
  sort: ReactNode
  view: 'board' | 'sheet'
  onView(v: 'board' | 'sheet'): void
  /** Spec 027: on a Space page the pair is Cards | List (the same board), not Board | Sheet. */
  layoutToggle?: boolean
  /** Spec 027 (US2): above the sheet's Board tab — the filters only, no layout pair or display menu. */
  noViewPair?: boolean
  /** Display options (the View menu). */
  display: ReactNode
}) {
  const t = useTranslations('header')
  return (
    <div className="fx-hd-tools" data-toolbar="">
      {me
        ? <SheetBarMine me={me} on={scope === 'me'} onToggle={() => onScope(scope === 'me' ? 'team' : 'me')} />
        : <div className="fx-hd-pair" role="group" aria-label={t('scopeLabel')}>
            {(['me', 'team'] as const).map(v => (
              <button key={v} type="button" aria-pressed={scope === v} data-scope={v} onClick={() => onScope(v)}>
                {t(v === 'me' ? 'mine' : 'team')}
              </button>
            ))}
          </div>}
      <span className="fx-hd-vr" aria-hidden="true" />
      {!hideBrands && <BrandMenu brands={brands} selected={brandIds} onChange={onBrandIds} />}
      {filters}
      {sort}
      {search && <ToolbarSearch value={search.value} onChange={search.onChange} />}
      {noProject !== null && (
        <span className={`fx-hd-note${noProject > 0 ? ' is-warn' : ''}`} data-no-project="">
          {noProject > 0 ? t('noProject', { n: noProject }) : t('allAttached')}
        </span>
      )}
      <div className="fx-hd-end">
        {save}
        {/* Owner, 26 Nov 2026: no Cards | List (or Board | Sheet) pair on any view — the view tabs switch views. */}
        {!noViewPair && display}
      </div>
    </div>
  )
}

/** A search box that is always there: the board's task search (filters.search). Esc clears it. */
function ToolbarSearch({ value, onChange }: { value: string; onChange(v: string): void }) {
  const tf = useTranslations('filters')
  const ref = useRef<HTMLInputElement>(null)
  return (
    <label className={`fx-hd-findbox${value ? ' has-value' : ''}`} data-toolbar-search="">
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
      <input ref={ref} type="search" value={value} aria-label={tf('searchTasks')} placeholder={tf('searchTasks')} autoComplete="off"
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape' && value) { e.preventDefault(); e.stopPropagation(); onChange('') } }} />
      {value && (
        <button type="button" className="fx-hd-findbox-x" aria-label={tf('clearSearch')} title={tf('clearSearch')}
          onClick={() => { onChange(''); ref.current?.focus() }}>×</button>
      )}
    </label>
  )
}
