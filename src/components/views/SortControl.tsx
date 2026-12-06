'use client'

/**
 * Spec 037 (contracts/ui.md §1): the Sort button, the same in every view.
 *
 * Each sort rule is a field and a direction (Ascending / Descending). "+ Add sort" adds another (up to 5);
 * rules can be reordered by dragging the handle, or with Alt+↑/↓; ✕ removes one; Clear removes them all.
 * The fields are the standard ones plus the custom fields switched on for the page. On phones the panel opens
 * from the bottom (HeaderMenu's phone style).
 */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { HeaderMenu, ChevronIcon } from '@/components/board/HeaderMenu'
import { defaultDir, MAX_SORT_RULES, STANDARD_SORTS, type SortBy, type SortRule } from '@/lib/sort'
import { fieldName } from '@/lib/task-fields'
import type { TaskFieldDef } from '@/types/index'

/** Custom field kinds that sort meaningfully. */
const SORTABLE_KINDS = new Set(['text', 'number', 'money', 'date', 'choice', 'multi', 'checkbox', 'rating', 'person', 'link'])

export function SortControl({ rules, onChange, fields = [], hide = [] }: {
  rules: SortRule[]
  onChange(next: SortRule[]): void
  /** Custom fields switched on for the page (retired ones are left out). */
  fields?: Pick<TaskFieldDef, 'id' | 'name_en' | 'name_ar' | 'kind' | 'retired'>[]
  /** Standard fields that mean nothing on this page (e.g. Priority when no brand uses it). */
  hide?: SortBy[]
}) {
  const t = useTranslations('sorting')
  const locale = useLocale()
  const [drag, setDrag] = useState<number | null>(null)
  const custom = useMemo(() => fields.filter(f => !f.retired && SORTABLE_KINDS.has(f.kind)), [fields])
  const label = (by: SortBy) => {
    if (by.startsWith('f:')) { const f = custom.find(x => x.id === by.slice(2)); return f ? fieldName(f, locale) : '—' }
    return t(`key.${by}` as 'key.due')
  }
  const standard = STANDARD_SORTS.filter(k => !hide.includes(k))
  const used = new Set(rules.map(r => r.by))
  const firstFree = (): SortBy | null => [...standard, ...custom.map(f => `f:${f.id}` as SortBy)].find(k => !used.has(k)) ?? null

  const set = (i: number, r: SortRule) => onChange(rules.map((x, j) => (j === i ? r : x)))
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rules.length || from === to) return
    const next = [...rules]; const [r] = next.splice(from, 1); next.splice(to, 0, r); onChange(next)
  }
  const options = (current: SortBy) => (
    <>
      <optgroup label={t('standard')}>
        {standard.filter(k => k === current || !used.has(k)).map(k => <option key={k} value={k}>{label(k)}</option>)}
      </optgroup>
      {custom.length > 0 && (
        <optgroup label={t('custom')}>
          {custom.map(f => `f:${f.id}` as SortBy).filter(k => k === current || !used.has(k)).map(k => <option key={k} value={k}>{label(k)}</option>)}
        </optgroup>
      )}
    </>
  )
  const summary = rules.length ? `${label(rules[0].by)} ${rules[0].dir === 'desc' ? '↓' : '↑'}${rules.length > 1 ? ` +${rules.length - 1}` : ''}` : t('none')

  return (
    <HeaderMenu
      label={t('title')}
      data="data-sort-control"
      width={400}
      className={rules.length ? 'is-active' : ''}
      trigger={<>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true"><path d="M3 7h12M3 12h8M3 17h4" strokeLinecap="round" /><path d="M17 6v14M21 16l-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="fx-hd-lbl-keep">{t('button')}</span>
        {rules.length > 0 && <span className="fx-sort-count" data-sort-count={rules.length} title={summary}>{rules.length}</span>}
        <ChevronIcon />
      </>}
    >
      <div className="fx-sort" data-sort-panel="">
        <div className="fx-sort-title">{t('title')}</div>
        {rules.map((r, i) => (
          <div key={r.by} className={`fx-sortc-row${drag === i ? ' is-drag' : ''}`} data-sort-rule={i}
               draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
               onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null) }}
               onKeyDown={e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(i, i + (e.key === 'ArrowUp' ? -1 : 1)) } }}>
            <span className="fx-sort-grip" data-sort-grip="" aria-hidden="true" title={t('move')}>⠿</span>
            <select data-sort-by={i} aria-label={t('by')} value={r.by} onChange={e => set(i, { by: e.target.value as SortBy, dir: defaultDir(e.target.value as SortBy) })}>
              {options(r.by)}
            </select>
            <select data-sort-dir={i} aria-label={label(r.by)} value={r.dir} onChange={e => set(i, { ...r, dir: e.target.value === 'desc' ? 'desc' : 'asc' })}>
              <option value="asc">{t('asc')}</option>
              <option value="desc">{t('desc')}</option>
            </select>
            <button type="button" className="fx-sort-x" data-sort-remove={i} aria-label={t('remove')} title={t('remove')}
                    onClick={() => onChange(rules.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div className="fx-sort-foot">
          <button type="button" className="fx-sort-add" data-sort-add="" disabled={rules.length >= MAX_SORT_RULES || !firstFree()}
                  onClick={() => { const by = firstFree(); if (by) onChange([...rules, { by, dir: defaultDir(by) }]) }}>{t('add')}</button>
          <span className="fx-sort-sp" />
          {rules.length > 0 && <button type="button" className="fx-sort-clear" data-sort-clear="" onClick={() => onChange([])}>{t('clear')}</button>}
        </div>
      </div>
    </HeaderMenu>
  )
}
