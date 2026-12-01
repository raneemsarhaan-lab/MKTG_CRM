'use client'

/**
 * Spec 028 (FR-007): a task made from a blank sheet's row says so — "From sheet · <name>" on its
 * card, and in the panel with "· row N ↗", which opens the workbook at that sheet and row. When the
 * sheet or the row is gone, it reads "From sheet (deleted)" and isn't a link.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Task } from '@/types/index'
import { PIPE } from '@/lib/pipeline-tokens'
import { sheetOrigin } from '@/actions/sheet-links'

const chip = {
  display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%', minWidth: 0,
  height: 22, padding: '0 8px', borderRadius: 6, fontSize: 11.5, fontWeight: 600,
  background: PIPE.surface, color: PIPE.textSecondary, whiteSpace: 'nowrap',
} as const

const SheetGlyph = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" style={{ flexShrink: 0 }}>
    <rect x="1" y="1.5" width="10" height="9" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
    <path d="M1 4.6h10M4.4 4.6v5.9" stroke="currentColor" strokeWidth="1.2" />
  </svg>
)

/** The card's label: the sheet's name, no link (the card itself opens the panel). */
export function FromSheetChip({ origin }: { origin: NonNullable<Task['from_sheet']> }) {
  const t = useTranslations('panel')
  const text = t('fromSheet', { name: origin.name || t('fromSheetUntitled') })
  return (
    <span data-from-sheet={origin.id} title={text} style={chip}>
      <SheetGlyph />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
    </span>
  )
}

/** The panel's label: a link to the sheet at the row, or "(deleted)". */
export function FromSheetLink({ origin }: { origin: NonNullable<Task['from_sheet']> }) {
  const t = useTranslations('panel')
  const [where, setWhere] = useState<{ gone: boolean; href?: string; row?: number } | null>(null)
  useEffect(() => {
    let live = true
    void sheetOrigin(origin.id, origin.rowId).then(r => { if (live && r.success) setWhere(r) }).catch(() => {})
    return () => { live = false }
  }, [origin.id, origin.rowId])
  const name = origin.name || t('fromSheetUntitled')
  if (where?.gone) {
    return <span data-from-sheet={origin.id} data-from-sheet-gone="" style={{ ...chip, color: PIPE.textMuted }}><SheetGlyph />{t('fromSheetGone')}</span>
  }
  const text = t('fromSheet', { name })
  if (!where?.href) return <span data-from-sheet={origin.id} style={chip}><SheetGlyph /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span></span>
  return (
    <a data-from-sheet={origin.id} href={where.href} className="fx-focus fx-hov-tint" title={t('fromSheetOpen')}
       style={{ ...chip, textDecoration: 'none' }}>
      <SheetGlyph />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
      {where.row ? <span style={{ color: PIPE.textMuted }}>· {t('fromSheetRow', { n: where.row })}</span> : null}
      <span aria-hidden="true">↗</span>
    </a>
  )
}
