'use client'

/**
 * The linked sheets on a phone (design/sheets-ux.html, "Phone: cards with a
 * Grid switch"): each row is a card, and a card opens a drawer of its fields.
 * A field in the drawer opens the sheet's own menu or link prompt, so a change
 * made here goes through exactly the code a cell edit does.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'

const PHONE_QUERY = '(max-width: 767px)'
const VIEW_KEY = 'momentum.sheet.phoneView'

function subscribePhone(on: () => void) {
  const mq = window.matchMedia(PHONE_QUERY)
  mq.addEventListener('change', on)
  return () => mq.removeEventListener('change', on)
}

/** True on a phone-sized screen. The server renders the grid; a phone swaps to cards after it loads. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false)
}

export type PhoneView = 'cards' | 'grid'

/** Cards or Grid, remembered on this phone. Cards unless the person chose Grid. */
export function usePhoneView(): [PhoneView, (v: PhoneView) => void] {
  const [view, setView] = useState<PhoneView>('cards')
  useEffect(() => {
    try { if (window.localStorage.getItem(VIEW_KEY) === 'grid') setView('grid') } catch { /* private mode */ }
  }, [])
  return [view, v => {
    setView(v)
    try { window.localStorage.setItem(VIEW_KEY, v) } catch { /* private mode */ }
  }]
}

const CardsIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="4" width="18" height="6" rx="2" /><rect x="3" y="14" width="18" height="6" rx="2" />
  </svg>
)
const GridIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18" />
  </svg>
)

export function ViewSwitch({ view, onView }: { view: PhoneView; onView(v: PhoneView): void }) {
  const t = useTranslations('phoneCards')
  return (
    <span className="fx-pc-switch" role="group" aria-label={t('viewLabel')} data-phone-view={view}>
      <button type="button" aria-pressed={view === 'cards'} onClick={() => onView('cards')}><CardsIcon />{t('cards')}</button>
      <button type="button" aria-pressed={view === 'grid'} onClick={() => onView('grid')}><GridIcon />{t('grid')}</button>
    </span>
  )
}

export function Chip({ on, label, count, tone, onClick, data }: {
  on: boolean; label: string; count?: number; tone?: 'red' | 'amber'; onClick(): void; data?: string
}) {
  return (
    <button type="button" className="fx-pc-chip" aria-pressed={on} onClick={onClick} {...(data ? { [`data-chip-${data}`]: '' } : {})}>
      {label}
      {count != null && count > 0 && <span className={`fx-pc-chip-n${tone ? ` is-${tone}` : ''}`}>{count}</span>}
    </button>
  )
}

/** A card's list section heading: a theme or a video, which folds. */
export function CardGroup({ name, sub, collapsed, onToggle }: { name: string; sub?: string; collapsed?: boolean; onToggle?: () => void }) {
  const t = useTranslations('phoneCards')
  if (!onToggle) {
    return <div className="fx-pc-group"><span className="fx-pc-group-name">{name}</span>{sub && <small>{sub}</small>}</div>
  }
  return (
    <button type="button" className="fx-pc-group" aria-expanded={!collapsed} onClick={onToggle}
            aria-label={collapsed ? t('expand', { name }) : t('collapse', { name })}>
      <span className="fx-pc-caret" aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
      <span className="fx-pc-group-name">{name}</span>
      {sub && <small>{sub}</small>}
    </button>
  )
}

/** A new row's title, typed in place: Enter adds it, Esc or an empty title leaves nothing behind. */
export function DraftCard({ onCommit, onCancel }: { onCommit(title: string): void; onCancel(): void }) {
  const t = useTranslations('phoneCards')
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  useEffect(() => { ref.current?.focus() }, [])
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    const v = ref.current?.value.trim() ?? ''
    if (save && v) onCommit(v); else onCancel()
  }
  return (
    <div className="fx-pc-card is-draft" data-draft-card="">
      <input ref={ref} className="fx-pc-draft" aria-label={t('newTitle')} placeholder={t('newTitleHint')}
             enterKeyHint="done"
             onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finish(true) } else if (e.key === 'Escape') { e.preventDefault(); finish(false) } }}
             onBlur={() => finish(true)} />
    </div>
  )
}

/**
 * The bottom drawer with a row's fields. The sheet's menus open above it; a
 * tap on the dimmed page, Esc or Done closes it.
 */
export function CardDrawer({ title, note, onClose, onOpenTask, children }: {
  title: string
  note?: string
  onClose(): void
  onOpenTask(): void
  children: ReactNode
}) {
  const t = useTranslations('phoneCards')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[data-drawer-close]')?.focus({ preventScroll: true }))
    return () => { if (back?.isConnected) back.focus({ preventScroll: true }) }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A sheet menu open above the drawer takes Esc first (it stops it).
      if (e.key === 'Escape' && !document.querySelector('.fx-sheet-menu, .fx-sheet-pop')) { e.preventDefault(); onClose() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fx-pc-scrim" data-card-drawer="" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} className="fx-pc-drawer" role="dialog" aria-modal="true" aria-label={t('edit', { name: title })}>
        <span className="fx-pc-handle" aria-hidden="true" />
        <h2 className="fx-pc-drawer-title">{title}</h2>
        {note && <p className="fx-pc-drawer-note">{note}</p>}
        <div className="fx-pc-fields">{children}</div>
        <div className="fx-pc-drawer-foot">
          <button type="button" className="fx-pc-btn" data-drawer-task="" onClick={onOpenTask}>{t('openTask')} <span aria-hidden="true">↗</span></button>
          <button type="button" className="fx-pc-btn is-primary" data-drawer-close="" onClick={onClose}>{t('done')}</button>
        </div>
      </div>
    </div>
  )
}

/** One field in the drawer: its name, and its value as a button that opens the sheet's own editor. */
export function DrawerField({ label, onPress, children, col, readOnly }: {
  label: string
  onPress?: (anchor: HTMLElement) => void
  children: ReactNode
  col: string
  readOnly?: boolean
}) {
  const id = useId()
  return (
    <div className="fx-pc-field" data-field={col}>
      <span className="fx-pc-field-name" id={id}>{label}</span>
      {onPress && !readOnly
        ? <button type="button" id={`${id}v`} className="fx-pc-field-value" aria-labelledby={`${id} ${id}v`} aria-haspopup="true"
                  onClick={e => onPress(e.currentTarget)}>{children}<span className="fx-pc-field-chev" aria-hidden="true">›</span></button>
        : <span className="fx-pc-field-value is-static">{children}</span>}
    </div>
  )
}
