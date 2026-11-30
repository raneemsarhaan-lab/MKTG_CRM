'use client'

/**
 * Owner, 30 Nov 2026: a board card's ⋯ menu — Archive (hidden from the board, with Undo) and Delete (asks first,
 * for good). It shows only to those who may edit the task (canActOn: owner, any assignee, admins, superusers);
 * the server checks the same rule. The board gives the actions; without them (other pages) there is no menu.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { archiveTask, bulkDeleteTasks, unarchiveTask } from '@/actions/tasks'
import { ConfirmDialog } from '@/components/sheets/Dialogs'
import { SheetMenu } from '@/components/sheet/SheetMenu'
import { canActOn } from '@/lib/task-access'

export interface CardActions {
  me: { id: string; access: string }
  /** A notice that stays after a bulk selection clears (e.g. "1 task wasn't deleted…"). */
  say(text: string, undo?: () => void): void
  archive(task: { id: string; name: string }): void
  remove(task: { id: string; name: string }): void
}
export const CardActionsContext = createContext<CardActions | null>(null)
export const useCardActions = () => useContext(CardActionsContext)

type CardTask = { id: string; name: string; task_owner_id: string; assignee_id?: string | null; assignee_ids?: string[] | null }

export function CardMoreMenu({ task }: { task: CardTask }) {
  const actions = useCardActions()
  const t = useTranslations('cardActions')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (!actions || !canActOn({ ...task, assignee_id: task.assignee_id ?? null }, actions.me)) return null
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <>
      <span className="fx-card-more" style={{ position: 'absolute', top: 14, insetInlineEnd: 14, zIndex: 2, display: 'block' }}>
        <button type="button" data-card-more={task.id} aria-haspopup="menu" aria-expanded={!!anchor} aria-label={t('more', { name: task.name })} title={t('more', { name: task.name })}
          className="fx-focus"
          onPointerDown={stop} onMouseDown={stop} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}
          onClick={e => { e.stopPropagation(); e.preventDefault(); setAnchor(a => (a ? null : e.currentTarget)) }}
          style={{ width: 26, height: 26, display: 'grid', placeItems: 'center', border: 'none', borderRadius: 7, cursor: 'pointer',
            background: 'rgba(255,255,255,.92)', color: '#14131A', boxShadow: '0 1px 4px rgba(20,19,26,.22)', fontSize: 15, fontWeight: 900, lineHeight: 1 }}>
          <span aria-hidden="true">⋯</span>
        </button>
      </span>
      {anchor && (
        <SheetMenu anchor={anchor} label={t('menu', { name: task.name })} onClose={() => setAnchor(null)}
          items={[
            { key: 'archive', text: t('archive'), label: <span data-card-archive="">{t('archive')}</span>, onSelect: () => { setAnchor(null); actions.archive(task) } },
            { key: 'delete', text: t('delete'), label: <span data-card-delete="">{t('delete')}</span>, tone: 'danger' as const, onSelect: () => { setAnchor(null); actions.remove(task) } },
          ]} />
      )}
    </>
  )
}

/**
 * The board's side: Archive (with Undo), Delete (asks first) and a notice that stays on screen after a selection
 * clears — used by the card menu and by the bulk bar's Delete (owner, 30 Nov 2026 (a)).
 */
export function CardActionsProvider({ me, children }: { me: { id: string; access: string }; children: React.ReactNode }) {
  const t = useTranslations('cardActions')
  const router = useRouter()
  const [note, setNote] = useState<{ text: string; undo?: () => void; n: number } | null>(null)
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const say = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(timer.current)
    setNote(prev => ({ text, undo, n: (prev?.n ?? 0) + 1 }))
    timer.current = window.setTimeout(() => setNote(null), undo ? 10000 : 6000)
  }, [])
  const why = (e?: string) => (e === 'not_authorized' ? t('notAllowed') : t('failed'))
  const value = useMemo<CardActions>(() => ({
    me,
    say,
    archive: task => void archiveTask(task.id).then(r => {
      if (!r.success) { say(why(r.error)); return }
      router.refresh()
      say(t('archived', { name: task.name }), () => void unarchiveTask(task.id).then(u => { if (u.success) { router.refresh(); say(t('restored', { name: task.name })) } else say(why(u.error)) }))
    }),
    remove: task => setAsking(task),
  }), [me, say, router]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <CardActionsContext.Provider value={value}>
      {children}
      {asking && (
        <ConfirmDialog attr="data-card-delete-confirm" danger title={t('deleteTitle', { name: asking.name })} body={t('deleteBody')}
          ok={t('delete')} cancel={t('cancel')} onCancel={() => setAsking(null)}
          onOk={() => {
            const task = asking
            setAsking(null)
            void bulkDeleteTasks([task.id]).then(r => {
              if (!r.success || r.refused) { say(r.refused ? t('notAllowed') : why(r.error)); return }
              router.refresh()
              say(t('deleted', { name: task.name }))
            })
          }} />
      )}
      <div role="status" aria-live="polite" style={{ position: 'fixed', left: '50%', bottom: 22, transform: 'translateX(-50%)', zIndex: 320 }}>
        {note && (
          <div key={note.n} data-card-note="" style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#17181A', color: '#F1F1EC', borderRadius: 12, padding: '10px 14px', fontSize: 13, maxWidth: 'min(560px, calc(100vw - 32px))' }}>
            <span>{note.text}</span>
            {note.undo && <button type="button" data-card-note-undo="" onClick={() => { const u = note.undo; setNote(null); u?.() }}
              style={{ border: 'none', background: '#C8F24E', color: '#111111', borderRadius: 8, padding: '3px 10px', fontWeight: 700, cursor: 'pointer' }}>{t('undo')}</button>}
            <button type="button" aria-label={t('close')} onClick={() => setNote(null)} style={{ border: 'none', background: 'transparent', color: '#F1F1EC', cursor: 'pointer' }}>×</button>
          </div>
        )}
      </div>
    </CardActionsContext.Provider>
  )
}
