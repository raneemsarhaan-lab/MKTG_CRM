'use client'

/**
 * Owner, 13 Dec 2026 (design/sheet-sort-button.html): the Board's Sort button, on a Space's Sheet view and its linked tabs.
 *
 * The same panel as the Board's SortControl (rules, Ascending / Descending, drag or Alt+↑/↓ to reorder, ✕, + Add sort,
 * Clear), but the list is the columns on this sheet. Its rules are the sheet's own sort: a column-menu sort shows up here
 * and a rule set here is what "Sort sheet A to Z" would have set. Closed, it says what the sheet is sorted by
 * ("Publishing ↑", "Publishing ↑ +1"), or just "Sort". Colour sorts (Custom sort… by fill or text colour) are kept as they
 * are and listed by column, with their direction locked.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { HeaderMenu, ChevronIcon } from '@/components/board/HeaderMenu'
import { MAX_SORT_RULES } from '@/lib/sort'
import type { SortKey } from '@/types/index'

export function SheetSortButton({ cols, keys, onChange }: {
  /** The columns on this sheet, in order, with their names. */
  cols: { key: string; name: string }[]
  keys: SortKey[]
  onChange(next: SortKey[]): void
}) {
  const t = useTranslations('sorting')
  const [drag, setDrag] = useState<number | null>(null)
  const name = (col: string) => cols.find(c => c.key === col)?.name ?? col
  const rules = keys.filter(k => cols.some(c => c.key === k.col))
  const used = new Set(rules.map(k => k.col))
  const firstFree = () => cols.find(c => !used.has(c.key))?.key ?? null
  const isColour = (k: SortKey) => (k.on ?? 'value') !== 'value'

  const set = (i: number, k: SortKey) => onChange(rules.map((x, j) => (j === i ? k : x)))
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rules.length || from === to) return
    const next = [...rules]; const [k] = next.splice(from, 1); next.splice(to, 0, k); onChange(next)
  }
  const arrow = (k: SortKey) => (k.dir === 'desc' ? '↓' : '↑')
  const summary = rules.length ? `${name(rules[0].col)} ${arrow(rules[0])}${rules.length > 1 ? ` +${rules.length - 1}` : ''}` : ''

  return (
    <HeaderMenu
      label={t('title')}
      data="data-sheet-sort"
      align="end"
      width={400}
      className={rules.length ? 'is-active' : ''}
      trigger={<>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true"><path d="M3 7h12M3 12h8M3 17h4" strokeLinecap="round" /><path d="M17 6v14M21 16l-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="fx-hd-lbl-keep" data-sheet-sort-label="">{summary || t('button')}</span>
        <ChevronIcon />
      </>}
    >
      <div className="fx-sort" data-sort-panel="" data-sheet-sort-panel="">
        <div className="fx-sort-title">{t('title')}</div>
        {rules.length === 0 && <div className="fx-sort-empty" data-sort-empty="">{t('none')}</div>}
        {rules.map((k, i) => (
          <div key={k.col} className={`fx-sortc-row${drag === i ? ' is-drag' : ''}`} data-sort-rule={i}
               draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
               onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null) }}
               onKeyDown={e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(i, i + (e.key === 'ArrowUp' ? -1 : 1)) } }}>
            <span className="fx-sort-grip" data-sort-grip="" aria-hidden="true" title={t('move')}>⠿</span>
            <select data-sort-by={i} aria-label={t('by')} value={k.col} onChange={e => set(i, { col: e.target.value, dir: k.dir })}>
              <optgroup label={t('onSheet')}>
                {cols.filter(c => c.key === k.col || !used.has(c.key)).map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
              </optgroup>
            </select>
            <select data-sort-dir={i} aria-label={name(k.col)} value={k.dir} disabled={isColour(k)}
                    onChange={e => set(i, { ...k, dir: e.target.value === 'desc' ? 'desc' : 'asc' })}>
              <option value="asc">{t('asc')}</option>
              <option value="desc">{t('desc')}</option>
            </select>
            <button type="button" className="fx-sort-x" data-sort-remove={i} aria-label={t('remove')} title={t('remove')}
                    onClick={e => {
                      // Keep the focus in the panel (Escape still closes it) once this row is gone.
                      const panel = e.currentTarget.closest('[data-sort-panel]')
                      onChange(rules.filter((_, j) => j !== i))
                      requestAnimationFrame(() => panel?.querySelector<HTMLElement>('[data-sort-add]:not(:disabled), select')?.focus())
                    }}>✕</button>
          </div>
        ))}
        <div className="fx-sort-foot">
          <button type="button" className="fx-sort-add" data-sort-add="" disabled={rules.length >= MAX_SORT_RULES || !firstFree()}
                  onClick={() => { const col = firstFree(); if (col) onChange([...rules, { col, dir: 'asc' }]) }}>{t('add')}</button>
          <span className="fx-sort-sp" />
          {rules.length > 0 && <button type="button" className="fx-sort-clear" data-sort-clear="" onClick={() => onChange([])}>{t('clear')}</button>}
        </div>
      </div>
    </HeaderMenu>
  )
}
