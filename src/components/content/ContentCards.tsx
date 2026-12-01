'use client'

/**
 * The Content sheet on a phone, as cards (design/sheets-ux.html). Each piece is
 * a card; tapping it opens a drawer whose fields open the sheet's own menus
 * (through `onOpen`, the grid's cell handler), so the rules and the saving are
 * the grid's.
 */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Member, StageId, Task } from '@/types/index'
import { contentTypeColor } from '@/lib/tokens'
import { PersonChip } from '@/components/sheet/PersonChip'
import { StagePill } from '@/components/sheet/StatusCell'
import { CardDrawer, CardGroup, DraftCard, DrawerField } from '@/components/sheet/PhoneCards'
import type { GridCol } from '@/components/sheet/GridCore'
import { pieceLink, LINK_COLS } from './ContentGrid'
import type { ContentRow } from './rows'
import { dtf } from '@/lib/intl-cache'

export type ContentCardFilter = { late: boolean; missing: boolean }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Past its due date and not yet published. */
export function isLatePiece(task: Pick<Task, 'due_date' | 'status' | 'dropped_at'>, today: string): boolean {
  return !task.dropped_at && !!task.due_date && task.due_date.slice(0, 10) < today && task.status !== 'publish'
}
/** Published with no published link. */
export function isMissingLink(task: Pick<Task, 'published_url' | 'status' | 'dropped_at'>): boolean {
  return !task.dropped_at && task.status === 'publish' && !task.published_url
}
/** The links a piece still needs before it is published: working doc and design, and LinkedIn for a Post. */
function linksToAdd(task: Task): number {
  const need: (typeof LINK_COLS[number])[] = ['doc', 'design', ...(task.content_type_label === 'Post' ? ['post' as const] : [])]
  return need.filter(c => !pieceLink(task, c)).length
}

export function ContentCards({ rows, members, filter, stageName, canEdit, onOpen, onOpenTask, onToggleTheme, onAddPiece, onCommitDraft, onCancelDraft, onDue }: {
  rows: ContentRow[]
  members: Member[]
  filter: ContentCardFilter
  stageName(id: StageId): string
  canEdit(task: Task): boolean
  onOpen(row: ContentRow, col: GridCol, anchor: HTMLElement): void
  onOpenTask(id: string): void
  onToggleTheme(id: string): void
  onAddPiece(row: Extract<ContentRow, { kind: 'add' }>): void
  onCommitDraft(row: Extract<ContentRow, { kind: 'draft' }>, title: string): void
  onCancelDraft(key: string): void
  onDue(task: Task, date: string): void
}) {
  const t = useTranslations('phoneCards')
  const ts = useTranslations('sheet')
  const locale = useLocale()
  const today = ymd(new Date())
  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  const dayFmt = useMemo(() => dtf(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), [locale])
  const dueText = (d: string) => dayFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`))
  const [openKey, setOpenKey] = useState<string | null>(null)

  // The filters keep a heading only while it still has a card under it.
  const shown = useMemo(() => {
    const keep = (r: ContentRow) => {
      if (r.kind === 'line') return !filter.late && !filter.missing
      if (r.kind !== 'piece') return true
      return (!filter.late || isLatePiece(r.task, today)) && (!filter.missing || isMissingLink(r.task))
    }
    const list = rows.filter(r => r.kind !== 'clip' && keep(r))
    if (!filter.late && !filter.missing) return list
    return list.filter((r, i) => {
      if (r.kind === 'add') return false
      if (r.kind !== 'theme' && r.kind !== 'pillar' && r.kind !== 'group') return true
      for (let j = i + 1; j < list.length; j++) {
        const n = list[j]
        if (n.kind === 'piece' || n.kind === 'draft') return true
        if (n.kind === 'theme' || n.kind === 'group' || (r.kind === 'pillar' && n.kind === 'pillar')) return false
      }
      return false
    })
  }, [rows, filter, today])

  const open = openKey ? rows.find(r => r.key === openKey && r.kind === 'piece') as Extract<ContentRow, { kind: 'piece' }> | undefined : undefined

  function card(r: Extract<ContentRow, { kind: 'piece' }>) {
    const task = r.task
    const late = isLatePiece(task, today)
    const missing = isMissingLink(task)
    const toAdd = linksToAdd(task)
    const status = task.status as StageId
    return (
      <div key={r.key} className={`fx-pc-card${task.dropped_at ? ' is-dropped' : ''}`} data-card={task.id}>
        <button type="button" className="fx-pc-card-main" onClick={() => setOpenKey(r.key)} aria-haspopup="dialog">
          <span className="fx-pc-title">{task.name}</span>
          <span className="fx-pc-meta">
            {task.content_type_label && <span className="fx-content-type" style={{ background: contentTypeColor(task.content_type_label) }}>{task.content_type_label}</span>}
            <StagePill stage={status} name={stageName(status)} />
            <PersonChip member={task.assignee_id ? byId.get(task.assignee_id) : undefined} empty={ts('unassigned')} />
          </span>
        </button>
        <span className="fx-pc-foot">
          <span className="fx-pc-foot-l">
            {task.due_date && <span className={late ? 'fx-pc-late' : 'fx-pc-muted'}>{t('due', { date: dueText(task.due_date) })}</span>}
            {missing
              ? <span className="fx-pc-tag is-amber">{t('publishedNoLink')}</span>
              : status === 'publish'
                ? <span className="fx-pc-tag is-green">✓ {t('published')}</span>
                : toAdd > 0 ? <span className="fx-pc-tag">{t('linksToAdd', { n: toAdd })}</span> : null}
          </span>
          <button type="button" className="fx-pc-task" onClick={() => onOpenTask(task.id)}>{t('task')} <span aria-hidden="true">↗</span></button>
        </span>
      </div>
    )
  }

  const anyCard = shown.some(r => r.kind === 'piece' || r.kind === 'draft')
  return (
    <div className="fx-pc-list" data-content-cards="">
      {!anyCard && (filter.late || filter.missing) && <p className="fx-pc-empty">{t('empty')}</p>}
      {shown.map(r => {
        switch (r.kind) {
          case 'theme': {
            const live = r.pieces.filter(x => !x.dropped_at)
            const published = live.filter(x => x.status === 'publish').length
            return <CardGroup key={r.key} name={r.theme.name} sub={t('themeCount', { n: live.length, published })}
                              collapsed={r.collapsed} onToggle={() => onToggleTheme(r.theme.id)} />
          }
          case 'pillar': return <div key={r.key} className="fx-pc-sub">{r.pillar.name} · {r.count}</div>
          case 'group': return <CardGroup key={r.key} name={r.label} sub={String(r.count)} />
          case 'piece': return card(r)
          case 'line': return (
            <div key={r.key} className="fx-pc-card is-line" data-line={r.rec.id}>
              <span className="fx-pc-title">{r.rec.title || '–'}</span>
            </div>
          )
          case 'draft': return <DraftCard key={r.key} onCommit={title => onCommitDraft(r, title)} onCancel={() => onCancelDraft(r.key.slice(2))} />
          case 'add': return <button key={r.key} type="button" className="fx-pc-add" onClick={() => onAddPiece(r)}>{t('addPiece')}</button>
          default: return null
        }
      })}

      {open && (() => {
        const task = open.task
        const can = canEdit(task) && !task.dropped_at
        const press = (col: GridCol) => (a: HTMLElement) => onOpen(open, col, a)
        const status = task.status as StageId
        const pillar = open.theme.pillars.find(pl => pl.id === task.pillar_id)
        const link = (col: typeof LINK_COLS[number]) => {
          const url = pieceLink(task, col)
          if (!can) {
            return url
              ? <DrawerField col={col} label={t(`field.${col}`)} readOnly><a href={url} target="_blank" rel="noopener noreferrer" className="fx-pc-link">{hostOf(url)}</a></DrawerField>
              : <DrawerField col={col} label={t(`field.${col}`)} readOnly><span className="fx-pc-muted">–</span></DrawerField>
          }
          return (
            <DrawerField col={col} label={t(`field.${col}`)} onPress={press(col)}>
              {url
                ? <span className="fx-pc-link">{hostOf(url)}</span>
                : col === 'published' && status === 'publish'
                  ? <span className="fx-pc-tag is-amber">{t('missingLink')}</span>
                  : <span className="fx-pc-add-link">{t('addLink')}</span>}
            </DrawerField>
          )
        }
        return (
          <CardDrawer title={task.name} note={can ? undefined : t('readOnly')} onClose={() => setOpenKey(null)} onOpenTask={() => onOpenTask(task.id)}>
            <DrawerField col="status" label={t('field.stage')} onPress={press('status')}>
              <StagePill stage={status} name={stageName(status)} chevron />
            </DrawerField>
            <DrawerField col="assignee" label={t('field.assignee')} onPress={press('assignee')} readOnly={!can}>
              <PersonChip member={task.assignee_id ? byId.get(task.assignee_id) : undefined} empty={ts('unassigned')} />
            </DrawerField>
            <DrawerField col="type" label={t('field.type')} onPress={press('type')} readOnly={!can}>
              {task.content_type_label
                ? <span className="fx-content-type" style={{ background: contentTypeColor(task.content_type_label) }}>{task.content_type_label}</span>
                : <span className="fx-pc-muted">{t('noType')}</span>}
            </DrawerField>
            {open.theme.pillars.length > 0 && (
              <DrawerField col="pillar" label={t('field.pillar')} onPress={press('pillar')} readOnly={!can}>
                {pillar ? pillar.name : <span className="fx-pc-muted">{t('noPillar')}</span>}
              </DrawerField>
            )}
            <div className="fx-pc-field" data-field="date">
              <label className="fx-pc-field-name" htmlFor={`due-${task.id}`}>{t('field.due')}</label>
              <input id={`due-${task.id}`} type="date" className="fx-pc-date" disabled={!can}
                     value={task.due_date ? task.due_date.slice(0, 10) : ''}
                     onChange={e => onDue(task, e.target.value)} />
            </div>
            {link('doc')}
            {link('design')}
            {(task.content_type_label === 'Post' || pieceLink(task, 'post')) && link('post')}
            {link('published')}
          </CardDrawer>
        )
      })()}
    </div>
  )
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}
