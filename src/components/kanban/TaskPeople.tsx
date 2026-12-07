'use client'

/**
 * Spec 031 (research R5): the owner and the assignees as one group of avatars —
 * the owner with a ★, a divider, the assignees with the lead marked "1", then "+".
 * One click opens a card to change the owner, make someone lead, remove or add.
 *
 * Saving is today's: the owner through the panel's `onOwner` (the same save the
 * Owner row made), the assignees through `setAssignees` (the lead is the first id;
 * each person's hours are kept as they were).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { Member } from '@/types/index'
import { setAssignees } from '@/actions/assignees'
import { Avatar } from '@/components/people/AssigneesPicker'

type Row = { member_id: string; hours: number | null }

export function TaskPeople({ taskId, ownerId, ownerName, assigneeIds, hours, via = {}, stageName, members, canEdit, onOwner }: {
  taskId: string
  ownerId: string
  ownerName: string
  assigneeIds: string[]
  hours: Record<string, number>
  /** Spec 033: who a stage's owner rule added, by stage. */
  via?: Record<string, string>
  stageName?: (stage: string) => string
  members: Member[]
  canEdit: boolean
  onOwner: (memberId: string) => void
}) {
  const t = useTranslations('taskPanel')
  const tAs = useTranslations('assignees')
  const router = useRouter()
  const toRows = () => assigneeIds.map(id => ({ member_id: id, hours: typeof hours[id] === 'number' ? hours[id] : null }))
  const [rows, setRows] = useState<Row[]>(toRows)
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState<null | 'owner' | 'assignee'>(null)
  const [query, setQuery] = useState('')
  const [err, setErr] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => { setRows(toRows()) }, [assigneeIds.join(','), JSON.stringify(hours)]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setPicking(null) } }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); setPicking(null); btn.current?.focus() } }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc, true) }
  }, [open])

  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  const nameOf = (id: string) => byId.get(id)?.name ?? (id === ownerId ? ownerName : '')
  const save = async (next: Row[]) => {
    const before = rows
    setRows(next)
    const r = await setAssignees(taskId, next)
    if (!r.success) { setRows(before); setErr(true); return }
    setErr(false); router.refresh()
  }
  const choices = (picking === 'assignee' ? members.filter(m => !rows.some(r => r.member_id === m.id)) : members)
    .filter(m => !query.trim() || m.name.toLowerCase().includes(query.trim().toLowerCase()))
  const pick = (id: string) => {
    if (picking === 'owner') { if (id !== ownerId) onOwner(id) }
    else void save([...rows, { member_id: id, hours: null }])
    setPicking(null); setQuery('')
  }

  const group = (
    <>
      <span className="fx-tp-av" data-tp-role="owner" title={t('ownerTip', { name: ownerName })}>
        <Avatar name={ownerName} size={26} title={t('ownerTip', { name: ownerName })} />
        <span className="fx-tp-badge is-owner" aria-hidden="true">★</span>
      </span>
      <span className="fx-tp-sep" aria-hidden="true" />
      {rows.map((r, i) => {
        const name = nameOf(r.member_id)
        if (!name) return null
        const stage = i > 0 ? via[r.member_id] : undefined
        const tip = i === 0 ? t('leadTip', { name }) : stage ? `${name} · ${t('stageOwner', { stage: stageName?.(stage) ?? stage })}` : t('assigneeTip', { name })
        return (
          <span key={r.member_id} className="fx-tp-av" data-tp-role={i === 0 ? 'lead' : 'assignee'} data-assignee={name} data-tp-via-stage={stage} title={tip}>
            <Avatar name={name} size={26} title={tip} />
            {i === 0 && <span className="fx-tp-badge is-lead" aria-hidden="true">1</span>}
            {stage && <span className="fx-tp-badge is-stage" aria-hidden="true">S</span>}
          </span>
        )
      })}
      {canEdit && <span className="fx-tp-plus" aria-hidden="true">+</span>}
    </>
  )
  // What a screen reader hears: every name with its role.
  const label = [t('ownerTip', { name: ownerName }), ...rows.map((r, i) => (i === 0 ? t('leadTip', { name: nameOf(r.member_id) }) : via[r.member_id] ? `${nameOf(r.member_id)} · ${t('stageOwner', { stage: stageName?.(via[r.member_id]) ?? via[r.member_id] })}` : t('assigneeTip', { name: nameOf(r.member_id) })))].join(', ')

  return (
    <div ref={box} className="fx-tp-people-wrap" data-assignees="">
      {canEdit ? (
        <button ref={btn} type="button" className="fx-tp-people" aria-haspopup="dialog" aria-expanded={open}
          aria-label={`${label}. ${t('peopleGroup')}`} onClick={() => { setOpen(v => !v); setPicking(null) }}>{group}</button>
      ) : (
        <span className="fx-tp-people" role="group" aria-label={label} style={{ cursor: 'default' }}>{group}</span>
      )}
      {open && (
        <div className="fx-tp-pop fx-tp-people-card" role="dialog" aria-label={t('people')} data-tp-people="">
          {picking ? (
            <>
              <input type="search" autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('peopleSearch')} aria-label={t('peopleSearch')} />
              {choices.map(m => (
                <button key={m.id} type="button" className="fx-tp-opt" data-tp-person={m.name} onClick={() => pick(m.id)}>
                  <Avatar name={m.name} size={22} />{m.name}
                  {picking === 'owner' && m.id === ownerId && <span className="fx-tp-check" aria-hidden="true">✓</span>}
                </button>
              ))}
              {!choices.length && <div className="fx-tp-none">{t('peopleNone')}</div>}
            </>
          ) : (
            <>
              <div className="fx-tp-h">{t('peopleOwner')}</div>
              <div className="fx-tp-prow" data-tp-owner-row="">
                <span className="fx-tp-av"><Avatar name={ownerName} size={26} /><span className="fx-tp-badge is-owner" aria-hidden="true">★</span></span>
                <span className="fx-tp-pname">{ownerName}</span>
                <button type="button" className="fx-tp-link" data-tp-owner-change="" onClick={() => setPicking('owner')}>{t('peopleChange')}</button>
              </div>
              <div className="fx-tp-h">{t('peopleAssignees')}</div>
              {!rows.length && <div className="fx-tp-none">{t('peopleNone')}</div>}
              {rows.map((r, i) => {
                const name = nameOf(r.member_id)
                if (!name) return null
                return (
                  <div key={r.member_id} className="fx-tp-prow" data-tp-assignee-row={name}>
                    <span className="fx-tp-av"><Avatar name={name} size={26} />{i === 0 && <span className="fx-tp-badge is-lead" aria-hidden="true">1</span>}</span>
                    <span className="fx-tp-pname">{name}</span>
                    {i > 0 && via[r.member_id] && <span className="fx-tp-stagetag" data-tp-stage-tag="" title={t('stageTagTip', { stage: stageName?.(via[r.member_id]) ?? via[r.member_id] })}>{t('stageOwnerTag')}</span>}
                    {i === 0
                      ? <span className="fx-tp-link" style={{ cursor: 'default' }}>{t('peopleLead')}</span>
                      : <button type="button" className="fx-tp-link" data-make-lead={name} onClick={() => void save([r, ...rows.filter(x => x.member_id !== r.member_id)])}>{t('peopleMakeLead')}</button>}
                    <button type="button" className="fx-tp-link" data-tp-remove={name} aria-label={t('peopleRemove', { name })}
                      onClick={() => void save(rows.filter(x => x.member_id !== r.member_id))}>✕</button>
                  </div>
                )
              })}
              <button type="button" className="fx-tp-link is-strong" data-tp-add-person="" onClick={() => setPicking('assignee')} style={{ margin: '4px 4px 2px' }}>＋ {t('peopleAdd')}</button>
              {err && <div role="alert" className="fx-tp-none" style={{ color: 'var(--tp-danger)' }}>{tAs('failed')}</div>}
            </>
          )}
        </div>
      )}
    </div>
  )
}
