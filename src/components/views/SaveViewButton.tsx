'use client'

/**
 * Spec 037 (contracts/ui.md §2): the Save view button, shown once a view has an unsaved change.
 * - Allowed to save: "Save view" with ▾ → Save view · Save as new view · Revert changes.
 * - A protected view the person may not save: "Save as new view" and "Revert".
 * - My tasks: hidden (changes there are the person's own, saved as they go).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { SheetPopover } from '@/components/sheet/SheetMenu'
/** What the button needs: a view's state (useViewState), or a sheet's sort (no "Save as new view" there). */
export interface SaveViewModel {
  personal: boolean; dirty: boolean; maySave: boolean
  save(): Promise<{ success: boolean }>
  revert(): Promise<{ success: boolean }>
  saveNew?(name: string, isPrivate: boolean): Promise<{ success: boolean }>
}

/** Spec 037 (US4): above a Content-look sheet when this person's sort differs from the sheet's saved one. */
export function SheetSaveBar({ state }: { state?: SaveViewModel }) {
  const t = useTranslations('viewSave')
  if (!state?.dirty) return null
  return (
    <div className="fx-sheet-savebar" data-sheet-savebar="" role="region" aria-label={t('save')}>
      <span>{t('sheetSorted')}</span>
      <SaveViewButton view={state} />
    </div>
  )
}

export function SaveViewButton({ view, defaultName }: { view: SaveViewModel; defaultName?: string }) {
  const t = useTranslations('viewSave')
  const [menu, setMenu] = useState(false)
  const [asNew, setAsNew] = useState(false)
  const [note, setNote] = useState('')
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(''), 3000); return () => clearTimeout(id) }, [note])

  if (view.personal) return null
  const status = note ? <span className="fx-save-note" role="status" data-save-view-note="">{note}</span> : null
  if (!view.dirty) return status
  const run = async (p: Promise<{ success: boolean }>, ok: string) => { const r = await p; setNote(r.success ? ok : t('notSaved')) }

  return (
    <div className="fx-save-view" ref={wrap}>
      {view.maySave ? (
        <span className="fx-save-split">
          <button type="button" className="fx-save-main" data-save-view="" title={t('saveHint')} onClick={() => void run(view.save(), t('saved'))}>{t('save')}</button>
          <button type="button" className="fx-save-more" aria-label={t('more')} aria-haspopup="menu" aria-expanded={menu} data-save-view-more="" onClick={() => setMenu(v => !v)}>▾</button>
        </span>
      ) : (
        <>
          {view.saveNew && <button type="button" className="fx-save-main is-solo" data-save-new="" title={t('protectedNote')} onClick={() => setAsNew(true)}>{t('saveNew')}</button>}
          <button type="button" className="fx-save-ghost" data-revert="" onClick={() => void run(view.revert(), t('reverted'))}>{t('revert')}</button>
        </>
      )}
      {menu && (
        <div className="fx-save-menu" role="menu" data-save-view-menu="">
          <button type="button" role="menuitem" data-menu-item="save" onClick={() => { setMenu(false); void run(view.save(), t('saved')) }}>
            <b>{t('save')}</b><small>{t('saveHint')}</small></button>
          {view.saveNew && <button type="button" role="menuitem" data-menu-item="saveNew" onClick={() => { setMenu(false); setAsNew(true) }}>
            <b>{t('saveNew')}</b><small>{t('saveNewHint')}</small></button>}
          <span className="fx-save-sep" role="separator" />
          <button type="button" role="menuitem" data-menu-item="revert" onClick={() => { setMenu(false); void run(view.revert(), t('reverted')) }}>
            <b>{t('revert')}</b></button>
        </div>
      )}
      {asNew && <SaveNewDialog anchor={wrap.current} defaultName={defaultName ?? ''} onCancel={() => setAsNew(false)}
        onSave={async (name, priv) => { const r = await view.saveNew!(name, priv); if (r.success) setAsNew(false); else setNote(t('notSaved')) }} />}
      {status}
    </div>
  )
}

function SaveNewDialog({ anchor, defaultName, onCancel, onSave }: { anchor: HTMLElement | null; defaultName: string; onCancel(): void; onSave(name: string, priv: boolean): Promise<void> }) {
  const t = useTranslations('viewSave')
  const [name, setName] = useState(defaultName)
  const [priv, setPriv] = useState(true)
  const [busy, setBusy] = useState(false)
  return (
    <SheetPopover anchor={anchor} label={t('saveNew')} onClose={onCancel}>
      <form className="fx-sheet-pop-form" data-save-new-dialog="" onSubmit={async e => { e.preventDefault(); if (!name.trim() || busy) return; setBusy(true); await onSave(name.trim().slice(0, 40), priv); setBusy(false) }}>
        <label className="fx-sheet-pop-title">{t('name')}<input name="name" autoComplete="off" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="fx-content-check" title={t('privateHint')}>
          <input type="checkbox" role="switch" data-private="" checked={priv} onChange={e => setPriv(e.target.checked)} />
          {t('private')} <span className="fx-sheet-muted">· {t('privateHint')}</span>
        </label>
        <span className="fx-sheet-pop-row">
          <button type="button" className="fx-sheet-btn" onClick={onCancel}>{t('cancel')}</button>
          <button type="submit" className="fx-sheet-btn is-primary" disabled={!name.trim() || busy}>{t('create')}</button>
        </span>
      </form>
    </SheetPopover>
  )
}
