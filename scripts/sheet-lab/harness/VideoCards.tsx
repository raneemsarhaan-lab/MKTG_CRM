'use client'

/**
 * The lab's Video sheet on a phone, as cards (design/sheets-ux.html: "Cards are the phone default for
 * Content, Video and team sheets that have a title column"). Brought back from the app's Video sheet
 * (removed by spec 026) as the live Content sheet keeps its cards. Each video is a heading that folds;
 * each clip is a card, and a plain row a plain card. Tapping a clip opens a drawer whose fields open the
 * sheet's own menus (through `onOpen`, the grid's cell handler), so the rules and the saving are the grid's.
 */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Member, SLAConfig, StageId, Task } from '@/types/index'
import { contentTypeColor } from '@/lib/tokens'
import { businessDaysBetween } from '@/lib/utils'
import { PersonChip } from '@/components/sheet/PersonChip'
import { StagePill } from '@/components/sheet/StatusCell'
import { splitFiles, hostOf } from '@/components/sheet/FilesCell'
import { clipLink, CLIP_LINK_COLS } from './SheetGrid'
import { CardDrawer, CardGroup, DraftCard, DrawerField } from '@/components/sheet/PhoneCards'
import type { GridCol } from './SheetGrid'
import type { VideoRow } from './lines'

/** Days in the current stage, and whether that is past the stage's limit (as the In stage column counts it). */
export function clipInStage(task: Pick<Task, 'status' | 'stage_date' | 'content_type_label'>, sla?: SLAConfig, now = new Date()):
  { hours: number; days: number; late: boolean } | null {
  if (task.status === 'todo' || task.status === 'publish' || !task.stage_date) return null
  const from = new Date(task.stage_date)
  const hours = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 3_600_000))
  const days = businessDaysBetween(from, now)
  const limit = sla?.[task.status]?.[task.content_type_label ?? '']
  return { hours, days, late: limit != null && days > limit }
}

type ClipRow = Extract<VideoRow, { kind: 'clip' }>

export function VideoCards({ rows, members, sla, stuckOnly, stageName, canEdit, onOpen, onOpenTask, onToggle, onAddClip, onCommitDraft, onCancelDraft }: {
  rows: VideoRow[]
  members: Member[]
  sla?: SLAConfig
  stuckOnly: boolean
  stageName(id: StageId): string
  canEdit(task: Task): boolean
  onOpen(row: VideoRow, col: GridCol, anchor: HTMLElement): void
  onOpenTask(id: string): void
  onToggle(videoId: string): void
  onAddClip(videoId: string): void
  onCommitDraft(row: Extract<VideoRow, { kind: 'draft' }>, title: string): void
  onCancelDraft(key: string): void
}) {
  const t = useTranslations('phoneCards')
  const ts = useTranslations('sheet')
  const locale = useLocale()
  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  const nf = (unit: 'hour' | 'day') => new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { style: 'unit', unit, unitDisplay: 'narrow' })
  const hoursFmt = useMemo(() => nf('hour'), [locale]) // eslint-disable-line react-hooks/exhaustive-deps
  const daysFmt = useMemo(() => nf('day'), [locale]) // eslint-disable-line react-hooks/exhaustive-deps
  const [openKey, setOpenKey] = useState<string | null>(null)

  const shown = useMemo(() => {
    if (!stuckOnly) return rows
    const keep = rows.filter(r => r.kind !== 'add' && r.kind !== 'line' && (r.kind !== 'clip' || !!clipInStage(r.task, sla)?.late))
    return keep.filter((r, i) => r.kind !== 'video' || keep[i + 1]?.kind === 'clip')
  }, [rows, stuckOnly, sla])

  const open = openKey ? rows.find(r => r.key === openKey && r.kind === 'clip') as ClipRow | undefined : undefined
  const stageText = (task: Task) => {
    const s = clipInStage(task, sla)
    if (!s) return null
    return { text: t('inStage', { time: s.hours < 24 ? hoursFmt.format(Math.max(1, s.hours)) : daysFmt.format(s.days) }), late: s.late }
  }

  function card(r: ClipRow) {
    const task = r.task
    const status = task.status as StageId
    const s = stageText(task)
    const { links, files } = splitFiles(task.attachments)
    const first = links[0]
    return (
      <div key={r.key} className={`fx-pc-card${task.dropped_at ? ' is-dropped' : ''}`} data-card={task.id}>
        <button type="button" className="fx-pc-card-main" onClick={() => setOpenKey(r.key)} aria-haspopup="dialog">
          <span className="fx-pc-title">{task.name}</span>
          <span className="fx-pc-meta">
            {task.content_type_label && <span className="fx-content-type" style={{ background: contentTypeColor(task.content_type_label) }}>{task.content_type_label}</span>}
            <StagePill stage={status} name={stageName(status)} />
          </span>
        </button>
        <span className="fx-pc-foot">
          <span className="fx-pc-foot-l">
            <PersonChip member={task.assignee_id ? byId.get(task.assignee_id) : undefined} empty={ts('unassigned')} />
            {s && <span className={s.late ? 'fx-pc-late' : 'fx-pc-muted'}>{s.text}</span>}
          </span>
          {first?.url
            ? <a className="fx-pc-tag is-green" href={first.url} target="_blank" rel="noopener noreferrer">{hostLabel(first.url)} <span aria-hidden="true">↗</span></a>
            : files.length > 0
              ? <span className="fx-pc-tag">{t('files', { n: files.length })}</span>
              : <button type="button" className="fx-pc-task" onClick={() => onOpenTask(task.id)}>{t('task')} <span aria-hidden="true">↗</span></button>}
        </span>
      </div>
    )
  }

  const anyCard = shown.some(r => r.kind === 'clip' || r.kind === 'draft')
  return (
    <div className="fx-pc-list" data-video-cards="">
      {!anyCard && stuckOnly && <p className="fx-pc-empty">{t('empty')}</p>}
      {shown.map(r => {
        switch (r.kind) {
          case 'video': {
            const live = r.clips.filter(x => !x.dropped_at)
            const published = live.filter(x => x.status === 'publish').length
            return <CardGroup key={r.key} name={r.task.name} sub={t('videoCount', { n: live.length, published })}
                              collapsed={r.collapsed} onToggle={() => onToggle(r.task.id)} />
          }
          case 'group': return <CardGroup key={r.key} name={r.label} sub={String(r.count)} />
          case 'clip': return card(r)
          case 'line': return (
            <div key={r.key} className="fx-pc-card is-line" data-line={r.rec.id}>
              <span className="fx-pc-title">{r.rec.title || '–'}</span>
            </div>
          )
          case 'draft': return <DraftCard key={r.key} onCommit={title => onCommitDraft(r, title)} onCancel={() => onCancelDraft(r.key.slice(2))} />
          case 'add': return <button key={r.key} type="button" className="fx-pc-add" onClick={() => onAddClip(r.video.id)}>{t('addClip')}</button>
          default: return null
        }
      })}

      {open && (() => {
        const task = open.task
        const can = canEdit(task) && !task.dropped_at
        const press = (col: GridCol) => (a: HTMLElement) => onOpen(open, col, a)
        const status = task.status as StageId
        const { links, files } = splitFiles(task.attachments)
        const reviewer = byId.get(task.task_owner_id)
        const linkField = (col: typeof CLIP_LINK_COLS[number]) => {
          const url = clipLink(task, col)
          if (!can) {
            return (
              <DrawerField key={col} col={col} label={t(`field.${col}`)} readOnly>
                {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="fx-pc-link">{hostLabel(url)}</a> : <span className="fx-pc-muted">–</span>}
              </DrawerField>
            )
          }
          return (
            <DrawerField key={col} col={col} label={t(`field.${col}`)} onPress={press(col)}>
              {url
                ? <span className="fx-pc-link">{hostLabel(url)}</span>
                : col === 'published' && status === 'publish'
                  ? <span className="fx-pc-tag is-amber">{t('missingLink')}</span>
                  : <span className="fx-pc-add-link">{t('addLink')}</span>}
            </DrawerField>
          )
        }
        return (
          <CardDrawer title={task.name} note={can ? undefined : t('readOnlyClip')} onClose={() => setOpenKey(null)} onOpenTask={() => onOpenTask(task.id)}>
            <DrawerField col="status" label={t('field.stage')} onPress={press('status')}>
              <StagePill stage={status} name={stageName(status)} chevron />
            </DrawerField>
            <DrawerField col="editor" label={t('field.owner')} onPress={press('editor')} readOnly={!can}>
              <PersonChip member={task.assignee_id ? byId.get(task.assignee_id) : undefined} empty={ts('unassigned')} />
            </DrawerField>
            <DrawerField col="reviewer" label={t('field.reviewer')} onPress={press('reviewer')} readOnly={!can}>
              <PersonChip member={reviewer} empty={ts('unassigned')} />
            </DrawerField>
            <DrawerField col="type" label={t('field.type')} onPress={press('type')} readOnly={!can}>
              {task.content_type_label
                ? <span className="fx-content-type" style={{ background: contentTypeColor(task.content_type_label) }}>{task.content_type_label}</span>
                : <span className="fx-pc-muted">{t('noType')}</span>}
            </DrawerField>
            <DrawerField col="files" label={t('field.files')} onPress={press('files')}>
              {links.length + files.length > 0
                ? <span className="fx-pc-link">{links[0]?.url ? hostLabel(links[0].url) : files[0]?.filename}{links.length + files.length > 1 ? ` +${links.length + files.length - 1}` : ''}</span>
                : <span className="fx-pc-add-link">{t('noFiles')}</span>}
            </DrawerField>
            {CLIP_LINK_COLS.map(linkField)}
          </CardDrawer>
        )
      })()}
    </div>
  )
}

/** "Drive" for Google Drive, else the site's name. */
function hostLabel(url: string): string {
  const h = hostOf(url) || url
  return /(^|\.)drive\.google\.com$/.test(h) ? 'Drive' : h.replace(/^www\./, '')
}
