'use client'

/**
 * The Sheets menus (contracts/ui.md §4, §5): the cell, row and heading menus,
 * the tab menu in Excel's order, and the folder menus. Opened at a point (a
 * right-click) or under an element, kept on screen, keyboard first: ↑/↓,
 * Home/End and a typed letter move; Enter or Space chooses; Esc or Tab closes
 * and focus goes back to where it was.
 *
 * A disabled item stays focusable so its reason is read aloud (FR-059d), and
 * the reason shows under it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { noteOpener } from './a11y'

export type PopItem =
  | { kind?: 'item'; key: string; label: string; kbd?: string; disabled?: boolean; why?: string; danger?: boolean; checked?: boolean; onSelect(): void
      /** Spec 029: the line's icon, as in Google Sheets (src/components/sheet/menuIcons.tsx). */
      icon?: ReactNode
      /** Spec 020: Excel's access key (press it to choose the item); an "&" in the label underlines its letter. */
      ak?: string
      /** Spec 018: opens a submenu (shows ▸). */
      sub?: boolean
      /** With `checked`: one choice of several (a radio item) rather than an on/off item. */
      radio?: boolean }
  | { kind: 'sep'; key: string }
  /** Anything else in the menu: the tab colour swatches. Its buttons join the arrow keys. */
  | { kind: 'node'; key: string; node: ReactNode }

/** A label with "&" before its access key's letter: that letter underlined (a "&&" is a plain "&"). */
function akLabel(label: string) {
  const i = label.search(/&(?=[\p{L}\p{N}])/u)
  if (i < 0) return label.replace(/&&/g, '&')
  return <>{label.slice(0, i).replace(/&&/g, '&')}<u className="fx-ak">{label[i + 1]}</u>{label.slice(i + 2).replace(/&&/g, '&')}</>
}

export function PopMenu({ at, label, items, onClose, returnTo, attr }: {
  at: { x: number; y: number }
  label: string
  items: PopItem[]
  onClose(): void
  /** Focus goes back here on close. */
  returnTo?: HTMLElement | null
  /** A data attribute for the labs (`data-tab-menu`, `data-cell-menu`…). */
  attr?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Spec 029: a menu with icons (the sheet's right-click menus) keeps a column for them on every line.
  const iconed = items.some(it => (it.kind === undefined || it.kind === 'item') && !!it.icon)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const typed = useRef({ text: '', at: 0 })
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    const rtl = getComputedStyle(el).direction === 'rtl'
    let left = rtl ? at.x - w : at.x
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
    let top = at.y + 2
    if (top + h > window.innerHeight - 8) top = Math.max(8, at.y - h - 2)
    setPos({ left, top })
  }, [at.x, at.y])

  const focusables = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]') ?? [])]

  useEffect(() => {
    requestAnimationFrame(() => {
      const list = focusables()
      ;(list.find(b => b.getAttribute('aria-disabled') !== 'true') ?? list[0])?.focus()
    })
  }, [])

  const close = (restore: boolean) => {
    closeRef.current()
    if (restore && returnTo?.isConnected) requestAnimationFrame(() => returnTo.focus())
  }
  /** An item chosen: a window it opens hands focus back to the menu's button. */
  const choose = (it: { onSelect(): void }) => { noteOpener(returnTo); close(false); it.onSelect() }

  useEffect(() => {
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(false) }
    // Opening can scroll the grid (selecting a whole column brings its cell into view): ignore that.
    const opened = Date.now()
    const scroll = (e: Event) => { if (Date.now() - opened > 400 && ref.current && !ref.current.contains(e.target as Node)) close(false) }
    const resize = () => close(false)
    document.addEventListener('pointerdown', down, true)
    window.addEventListener('resize', resize)
    document.addEventListener('scroll', scroll, true)
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('resize', resize); document.removeEventListener('scroll', scroll, true) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function onKeyDown(e: React.KeyboardEvent) {
    const list = focusables()
    const i = list.indexOf(document.activeElement as HTMLElement)
    const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus() }
    switch (e.key) {
      case 'ArrowDown': return go(i + 1)
      case 'ArrowUp': return go(i - 1)
      case 'Home': return go(0)
      case 'End': return go(list.length - 1)
      case 'Escape': e.preventDefault(); e.stopPropagation(); return close(true)
      case 'Tab': e.preventDefault(); return close(true)
    }
    // Excel's access keys (by the key's place too, so they work on an Arabic keyboard).
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const hit = items.find(it => it.kind !== 'sep' && it.kind !== 'node' && it.ak && (e.key.toLowerCase() === it.ak.toLowerCase() || e.code === `Key${it.ak.toUpperCase()}`))
      if (hit && hit.kind !== 'sep' && hit.kind !== 'node') { e.preventDefault(); if (!hit.disabled) choose(hit); return }
    }
    if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey) {
      const now = Date.now()
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now }
      const hit = list.find(b => (b.textContent ?? '').replace(/^\s*✓\s*/, '').trim().toLowerCase().startsWith(typed.current.text))
      if (hit) { e.preventDefault(); hit.focus() }
    }
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={`fx-sh-menu${iconed ? ' is-iconed' : ''}`}
      {...(attr ? { [attr]: '' } : {})}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
      onKeyDown={onKeyDown}
      onContextMenu={e => e.preventDefault()}
    >
      {items.map(it => {
        if (it.kind === 'sep') return <hr key={it.key} />
        if (it.kind === 'node') return <div key={it.key} role="none">{it.node}</div>
        const whyId = it.disabled && it.why ? `fx-sh-why-${it.key}` : undefined
        return (
          <div key={it.key} role="none">
            <button
              type="button"
              role={it.checked === undefined ? 'menuitem' : it.radio ? 'menuitemradio' : 'menuitemcheckbox'}
              aria-checked={it.checked}
              tabIndex={-1}
              data-item={it.key}
              aria-disabled={it.disabled || undefined}
              aria-describedby={whyId}
              aria-haspopup={it.sub ? 'menu' : undefined}
              className={`${it.danger ? 'is-danger' : ''}${it.disabled ? ' is-disabled' : ''}${iconed ? ' has-ic' : ''}`}
              // Spec 029 (FR-004): a greyed line says why on hover, not in a line of its own.
              title={it.disabled && it.why ? it.why : undefined}
              onClick={() => { if (it.disabled) return; choose(it) }}
              onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !it.disabled) { e.preventDefault(); choose(it) } }}
            >
              {iconed && <span className="fx-sh-mi-ic" aria-hidden="true">{it.icon ?? null}</span>}
              <span className="fx-sh-mi-lb">{it.checked && <span aria-hidden="true">✓ </span>}{akLabel(it.label)}</span>
              {it.kbd && <kbd>{it.kbd}</kbd>}
              {it.sub && <span className="fx-sh-subarrow" aria-hidden="true" />}
            </button>
            {whyId && <span className={`fx-sh-why${iconed ? ' is-tip' : ''}`} id={whyId}>{it.why}</span>}
          </div>
        )
      })}
    </div>
  )
}
