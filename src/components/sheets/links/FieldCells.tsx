'use client'

/**
 * Task fields in a blank sheet (spec 019): how a field cell looks on a linked
 * row, and the control it opens. The looks are the Content sheet's own
 * (StagePill, PersonChip, the type pill); the choices come from the task
 * (the stages this member may move it to) and the workspace (people, types,
 * a theme's pillars). Every choice is saved as the text the board's write path
 * already reads (a stage id, a name, a label, a date), so typing and picking
 * go through the same rules and undo.
 */
import { TypePill, useTypeLook } from '@/components/types/TypePill'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { LinkedTask, Priority, SheetTaskMap, StageId, TaskField, TaskFieldDef } from '@/types/index'
import { MULTI_SEP, libInput } from '@/lib/sheet-links'
import { fieldName as libName, formatValue } from '@/lib/task-fields'
import { STAGE_META } from '@/lib/stage-meta'
import { STAGE_COLORS, contentTypeColor } from '@/lib/tokens'
import { shownWord } from '@/lib/sheet-links'
import { StagePill } from '@/components/sheet/StatusCell'
import { PersonChip } from '@/components/sheet/PersonChip'
import { SheetMenu, type MenuItem } from '@/components/sheet/SheetMenu'
import { PRIORITY_COLOR } from '@/lib/priorities'
import { intlLocale } from '@/lib/sheet-format'
import { dtf } from '@/lib/intl-cache'

export interface FieldChoices {
  people: { id: string; name: string; color: string | null; avatar: string | null }[]
  types: string[]
  pillars: { id: string; name: string; projectId: string }[]
  projects: { id: string; name: string; isTheme?: boolean }[]
}

/** Fields that open a control (the rest are typed, like a team column's text). */
export const CONTROL_FIELDS = new Set<TaskField>(['stage', 'assignee', 'owner', 'type', 'pillar', 'theme', 'priority', 'due', 'link:doc', 'link:design', 'link:post', 'link:published'])
/** Spec 028: library field kinds that open a control (text, numbers and ratings are typed). */
export const LIB_CONTROL_KINDS = new Set(['choice', 'multi', 'checkbox', 'person', 'date', 'link'])
const PRIORITIES = ['Urgent', 'High', 'Normal', 'Low', 'None'] as const

const boardStage = (id: string, locale: string) => {
  const m = STAGE_META[id as StageId]
  return m ? (locale.startsWith('ar') ? m.label_ar : m.label_en) : id
}
/** A link's label: the site's name ("Google Docs", "Canva"), as on the Content sheet. */
export function siteName(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '')
    if (h === 'docs.google.com') return 'Google Docs'
    if (h === 'drive.google.com') return 'Google Drive'
    if (h.endsWith('canva.com')) return 'Canva'
    if (h.endsWith('figma.com')) return 'Figma'
    return h
  } catch { return url.replace(/^https?:\/\//, '').slice(0, 40) }
}

/** Today on this device's calendar, yyyy-mm-dd (a due date is a local day, not a UTC one). */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** What a field cell shows on a linked row. */
export function FieldValue({ field, raw, map, people, plain, def }: { field: TaskField; raw: string; map: SheetTaskMap; people: FieldChoices['people']; /** The Content look: the Content sheet's underlined "Open task". */ plain?: boolean; /** Spec 028: a library field's definition. */ def?: TaskFieldDef | null }) {
  const locale = useLocale()
  const typeLook = useTypeLook()
  const t = useTranslations('sheets.fields')
  if (def) return <LibValue def={def} raw={raw} people={people} />
  switch (field) {
    case 'stage':
      return raw ? <StagePill stage={raw as StageId} name={shownWord(raw, map.words?.stage, map.show, boardStage(raw, locale))} chevron /> : null
    case 'assignee': case 'owner': {
      const p = raw ? people.find(x => x.name === raw) : undefined
      return <PersonChip member={raw ? { name: raw, avatar_url: p?.avatar ?? undefined } : undefined} empty={t('unassigned')} />
    }
    case 'type':
      return raw ? <TypePill label={raw} word={shownWord(raw, map.words?.type, map.show, raw)} look={typeLook} /> : null
    case 'pillar': case 'theme':
      return raw ? <span className="fx-fd-chip">{raw}</span> : null
    case 'priority':
      return raw ? <span className="fx-fd-prio" style={{ color: PRIORITY_COLOR[raw as Priority] }}><span aria-hidden="true">⚑ </span>{shownWord(raw, map.words?.priority, map.show, raw)}</span> : null
    case 'due': {
      if (!raw) return null
      const d = new Date(`${raw}T00:00`)
      const late = raw < today()
      return <span className={`fx-fd-due${late ? ' is-late' : ''}`}>{Number.isNaN(+d) ? raw : dtf(intlLocale(locale), { day: 'numeric', month: 'short' }).format(d)}</span>
    }
    case 'task':
      if (raw && plain) return <a className="fx-sheet-link fx-sheet-ellipsis" href={raw} target="_blank" rel="noopener noreferrer" tabIndex={-1} data-open-task=""
                                  onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{t('openTask')}</a>
      return raw ? <a className="fx-sheet-link fx-lk-open" href={raw} target="_blank" rel="noopener noreferrer" tabIndex={-1} data-open-task=""
                      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{t('openTask')} <span aria-hidden="true">↗</span></a> : null
    default:
      if (field.startsWith('link:')) {
        return raw
          ? <a className="fx-sheet-link fx-sheet-ellipsis" href={raw} target="_blank" rel="noopener noreferrer" tabIndex={-1} onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{siteName(raw)}</a>
          : <span className="fx-fd-add">{t('addLink')}</span>
      }
      return <span className="fx-sheet-cell-text" dir="auto">{raw}</span>
  }
}

/** The control a field cell opens. `onPick` gets the text the board's write path reads. */
export function FieldEditor({ field, task, anchor, choices, map, onPick, onClose, def }: {
  field: TaskField
  task: LinkedTask
  anchor: HTMLElement
  choices: FieldChoices
  map: SheetTaskMap
  onPick(value: string): void
  onClose(restore: boolean): void
  /** Spec 028: a library field's definition. */
  def?: TaskFieldDef | null
}) {
  const typeLook = useTypeLook()
  const t = useTranslations('sheets.fields')
  const locale = useLocale()
  const raw = task.values[field] ?? ''
  const pick = (v: string) => { onClose(true); onPick(v) }
  if (def) return <LibEditor def={def} raw={raw} anchor={anchor} people={choices.people} onPick={pick} onClose={onClose} />
  if (field === 'due' || field.startsWith('link:')) return <InputPop field={field} value={raw} anchor={anchor} onSave={pick} onClose={onClose} />
  let items: MenuItem[] = []
  let label = t(`names.${field}`)
  if (field === 'stage') {
    const moves = task.moves ?? []
    const name = (id: string) => shownWord(id, map.words?.stage, map.show, boardStage(id, locale))
    items = [
      { key: raw, text: name(raw), label: <><StagePill stage={raw as StageId} name={name(raw)} /> <span className="fx-fd-now">{t('now')}</span></>, tone: 'next', onSelect: () => onClose(true) },
      ...moves.map(id => ({ key: id, text: name(id), dot: STAGE_COLORS[id], label: <StagePill stage={id as StageId} name={name(id)} />, onSelect: () => pick(id) })),
    ]
    if (!moves.length) items.push({ key: 'why', text: t('noMoves'), label: <span className="fx-fd-why">{t('noMoves')}</span>, onSelect: () => onClose(true) })
    label = t('names.stage')
  } else if (field === 'assignee' || field === 'owner') {
    items = choices.people.map(p => ({ key: p.id, text: p.name, label: <PersonChip member={{ name: p.name, avatar_url: p.avatar ?? undefined }} />, tone: p.name === raw ? 'next' as const : undefined, onSelect: () => pick(p.name) }))
    if (field === 'assignee') items.push({ key: '', text: t('unassigned'), label: <PersonChip member={undefined} empty={t('unassigned')} />, onSelect: () => pick('') })
  } else if (field === 'type') {
    items = choices.types.map(x => ({ key: x, text: x, label: <TypePill label={x} word={shownWord(x, map.words?.type, map.show, x)} look={typeLook} />, tone: x === raw ? 'next' as const : undefined, onSelect: () => pick(x) }))
  } else if (field === 'priority') {
    items = PRIORITIES.map(x => ({ key: x, text: x, label: <span className="fx-fd-prio" style={{ color: PRIORITY_COLOR[x] }}><span aria-hidden="true">⚑ </span>{shownWord(x, map.words?.priority, map.show, x)}</span>, tone: x === raw ? 'next' as const : undefined, onSelect: () => pick(x) }))
  } else if (field === 'theme') {
    items = choices.projects.filter(p => p.isTheme !== false).map(p => ({ key: p.id, text: p.name, label: <span className="fx-fd-chip">{p.name}</span>, tone: p.name === raw ? 'next' as const : undefined, onSelect: () => pick(p.name) }))
  } else if (field === 'pillar') {
    const theme = choices.projects.find(p => p.name === task.meta?.theme)
    items = choices.pillars.filter(p => p.projectId === theme?.id).map(p => ({ key: p.id, text: p.name, label: <span className="fx-fd-chip">{p.name}</span>, tone: p.name === raw ? 'next' as const : undefined, onSelect: () => pick(p.name) }))
    items.push({ key: '', text: t('noPillar'), label: <span className="fx-sheet-muted">{t('noPillar')}</span>, onSelect: () => pick('') })
  }
  return <SheetMenu anchor={anchor} label={label} items={items} onClose={onClose} />
}

/** A date or a link: a small box under the cell. */
function InputPop({ field, value, anchor, onSave, onClose, label: given, date: isDate }: { field: TaskField; value: string; anchor: HTMLElement; onSave(v: string): void; onClose(restore: boolean): void; label?: string; date?: boolean }) {
  const t = useTranslations('sheets.fields')
  const tu = useTranslations('sheets.ux')
  const ref = useRef<HTMLDivElement>(null)
  const [v, setV] = useState(value)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect(), el = ref.current
    if (!el) return
    const w = el.offsetWidth, rtl = getComputedStyle(anchor).direction === 'rtl'
    setPos({ left: Math.max(8, Math.min(rtl ? r.right - w : r.left, window.innerWidth - w - 8)), top: Math.min(r.bottom + 4, window.innerHeight - el.offsetHeight - 8) })
  }, [anchor])
  useEffect(() => {
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(false) }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [onClose])
  const date = isDate ?? field === 'due'
  const label = given ?? t(`names.${field}`)
  return (
    <div ref={ref} className="fx-fd-pop" role="dialog" aria-label={label} data-field-pop={field} style={pos ? pos : { left: -9999, top: -9999 }}
         onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(true) } }}>
      <input autoFocus type={date ? 'date' : 'url'} value={v} placeholder={date ? '' : tu('ph.link')} aria-label={label}
             name={date ? 'due' : 'link'} autoComplete="off" spellCheck={false}
             onChange={e => setV(e.target.value)}
             onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onSave(v.trim()) } }} />
      <div className="fx-fd-pop-row">
        {value && !date && <a href={value} target="_blank" rel="noopener noreferrer" className="fx-fd-open">{t('openLink')} <span aria-hidden="true">↗</span></a>}
        {value && <button type="button" onClick={() => onSave('')}>{t('clear')}</button>}
        <button type="button" className="is-go" onClick={() => onSave(v.trim())}>{t('save')}</button>
      </div>
    </div>
  )
}

/** A field heading's icon. */
export function FieldIcon({ field }: { field: TaskField | 'taskcol' | 'regular' }): ReactNode {
  if (field === 'stage') {
    return <span className="fx-fd-ic" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M5 1a4 4 0 0 1 0 8z" fill="currentColor" /></svg></span>
  }
  // The kind symbols of the New field tiles (user, 25 Nov 2026): Aa text, @ person, 31 date, ◉ choice, ↗ link, ⇢ task.
  const ch = field === 'taskcol' ? '⇢' : field === 'task' ? '⇢' : field === 'regular' ? 'Aa' : field === 'assignee' || field === 'owner' ? '@' : field === 'due' ? '31' : field === 'priority' ? '◉' : field === 'type' ? '▣' : field === 'theme' ? '◉' : field === 'pillar' ? '◉' : field === 'platform' ? '◉' : field === 'title' ? 'Aa' : field.startsWith('link:') ? '↗' : field.startsWith('f:') ? '☰' : 'Aa'
  // The glyph is drawn by CSS, so it isn't part of the heading's text (copy, find, a column's name).
  return <span className={`fx-fd-ic${field === 'regular' ? ' is-reg' : ''}`} data-ic={ch} aria-hidden="true" />
}

// ─── spec 028: library fields (Caption, Channels, custom fields) ──────────────

const optionsOf = (def: TaskFieldDef) => def.options.choices ?? []
const optName = (o: { en: string; ar?: string | null }, locale: string) => (locale.startsWith('ar') && o.ar ? o.ar : o.en)

/** A library field's value in a cell: choices as chips in their colours, a person as a chip, a link by its site. */
function LibValue({ def, raw, people }: { def: TaskFieldDef; raw: string; people: FieldChoices['people'] }) {
  const locale = useLocale()
  if (!raw) return null
  if (def.kind === 'choice' || def.kind === 'multi') {
    const ids = def.kind === 'multi' ? (libInput('multi', raw) as string[]) : [raw]
    const opts = ids.map(id => optionsOf(def).find(o => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o)
    if (!opts.length) return <span className="fx-sheet-cell-text" dir="auto">{raw.split(MULTI_SEP).join(', ')}</span>
    return <span className="fx-fd-chips">{opts.map(o => <span key={o.id} className="fx-fd-chip" style={o.color ? { background: o.color } : undefined} dir="auto">{optName(o, locale)}</span>)}</span>
  }
  if (def.kind === 'person') {
    const p = people.find(x => x.id === raw)
    return <PersonChip member={p ? { name: p.name, avatar_url: p.avatar ?? undefined } : undefined} empty="" />
  }
  if (def.kind === 'link') {
    return <a className="fx-sheet-link fx-sheet-ellipsis" href={raw} target="_blank" rel="noopener noreferrer" tabIndex={-1} onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{siteName(raw)}</a>
  }
  const text = formatValue(def, libInput(def.kind, raw), { locale, memberName: id => people.find(x => x.id === id)?.name })
  return <span className={`fx-sheet-cell-text${def.kind === 'checkbox' ? ' fx-fd-check' : ''}`} dir="auto">{text}</span>
}

/** A library field's control: its options (one, or several to switch on and off), a person, Yes, a date or a link. */
function LibEditor({ def, raw, anchor, people, onPick, onClose }: { def: TaskFieldDef; raw: string; anchor: HTMLElement; people: FieldChoices['people']; onPick(v: string): void; onClose(restore: boolean): void }) {
  const t = useTranslations('sheets.fields')
  const locale = useLocale()
  const label = libName(def, locale)
  if (def.kind === 'date' || def.kind === 'link') return <InputPop field={`f:${def.id}`} value={raw} anchor={anchor} label={label} date={def.kind === 'date'} onSave={onPick} onClose={onClose} />
  let items: MenuItem[] = []
  if (def.kind === 'choice') {
    items = optionsOf(def).map(o => ({ key: o.id, text: optName(o, locale), dot: o.color ?? undefined, label: <span className="fx-fd-chip" style={o.color ? { background: o.color } : undefined}>{optName(o, locale)}</span>, tone: o.id === raw ? 'next' as const : undefined, onSelect: () => onPick(o.id) }))
    if (raw) items.push({ key: '', text: t('clear'), label: <span className="fx-sheet-muted">{t('clear')}</span>, onSelect: () => onPick('') })
  } else if (def.kind === 'multi') {
    const on = raw ? (libInput('multi', raw) as string[]) : []
    items = optionsOf(def).map(o => {
      const has = on.includes(o.id)
      const next = has ? on.filter(x => x !== o.id) : [...on, o.id]
      return { key: o.id, text: optName(o, locale), label: <><span aria-hidden="true" className="fx-fd-tick">{has ? '✓' : ''}</span><span className="fx-fd-chip" style={o.color ? { background: o.color } : undefined}>{optName(o, locale)}</span></>, tone: has ? 'next' as const : undefined, onSelect: () => onPick(next.join(MULTI_SEP)) }
    })
  } else if (def.kind === 'checkbox') {
    items = [
      { key: 'yes', text: t('yes'), label: <span>✓ {t('yes')}</span>, tone: raw === '1' ? 'next' as const : undefined, onSelect: () => onPick('1') },
      { key: '', text: t('clear'), label: <span className="fx-sheet-muted">{t('clear')}</span>, onSelect: () => onPick('') },
    ]
  } else if (def.kind === 'person') {
    items = people.map(p => ({ key: p.id, text: p.name, label: <PersonChip member={{ name: p.name, avatar_url: p.avatar ?? undefined }} />, tone: p.id === raw ? 'next' as const : undefined, onSelect: () => onPick(p.id) }))
    if (raw) items.push({ key: '', text: t('clear'), label: <span className="fx-sheet-muted">{t('clear')}</span>, onSelect: () => onPick('') })
  }
  return <SheetMenu anchor={anchor} label={label} items={items} onClose={onClose} />
}
