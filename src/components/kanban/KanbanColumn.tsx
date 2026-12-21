'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { useBrandGroup } from '@/components/spaces/brandGroup'
import { useLocale, useTranslations } from 'next-intl'
import { SortableContext, type SortingStrategy } from '@dnd-kit/sortable'

/**
 * Cards keep the board's sort (due date by default): dragging one only moves
 * it to another stage, never reorders it within a column, so cards don't
 * shuffle out of the way while it is carried.
 */
const keepOrder: SortingStrategy = () => null
/** Speed audit SPD-09: how many cards a finished column shows before "Show all". */
const FOLD_AT = 20
/** Spec 034 (R9): how many cards a column draws at first, and how many more each time its end scrolls into view. */
const CHUNK = 30
/** Spec 034 follow-up: the cards a column draws before the first paint (about a screen's worth); the rest of the first chunk follows STEP at a time while the browser is idle. */
const FIRST = 8
const STEP = 4
/** Newest first: the day it reached the stage, then the last change, then when it was made. */
const doneKey = (t: { stage_date?: string | null; updated_at?: string | null; created_at?: string | null }) => `${t.stage_date ?? ''}|${t.updated_at ?? ''}|${t.created_at ?? ''}`
import type { Task, Member, SLAConfig, StageMeta, StageId } from '@/types/index'
import { PIPE, PIPE_ACCENT, PIPE_ACCENT_INK } from '@/lib/pipeline-tokens'
import { TaskCard } from './TaskCard'
import { Avatar } from '@/components/people/AssigneesPicker'

/**
 * Pipeline column — handoff §7 "Column shell".
 *
 * 244px wide, no outline: an uppercase title against a count chip. "Add task" closes the column body.
 *
 * The header is a section washed with the stage's colour at 14%, a dot in the
 * colour itself and the titles in ink; it alone carries the colour. The body
 * below is the same light grey for every stage, so empty columns stay quiet
 * and the white cards stand off it.
 * Where the colour has to be read (the count) or seen as a control (the
 * select box), it's the darkened shade (PIPE_ACCENT_INK): the light accents
 * on white fall well short of 4.5:1 (amber 2.2:1).
 */

interface KanbanColumnProps {
  stage: StageMeta
  tasks: (Task & { brand: { id: string; name: string; color: string; logo_url?: string }; task_owner: Member })[]
  currentUser: Member
  members: Member[]
  slaConfig: SLAConfig
  today: Date
  /** Set by the board when the pointer is over this column mid-drag. */
  highlight?: boolean
  onSelectTask: (id: string) => void
  onAddTask?: () => void
  /** Spec 024 (§3): the Space's own text for the add button. */
  addLabel?: string
  selectedIds?: Set<string>
  selecting?: boolean
  onToggleSelect?: (id: string, shiftKey: boolean) => void
  onSelectAll?: (stageId: StageId, on: boolean) => void
  /** Spec 021 (US5): a simple-status column, drawn dashed after the pipeline. */
  dashed?: boolean
  /** Spec 022 (US4): a Space stage column — its own drop id and name, the original stage underneath. */
  spaceStage?: { id: string; name: string; named?: boolean }
  /** Spec 038: who owns this stage on this Space's board (the Space's person, else the role rule). */
  owner?: { id: string; name: string } | null
  /** Spec 039: the Split by brand / Merge button on this column's heading (the Space's first column only). */
  split?: { on: boolean; onToggle: (on: boolean) => void }
  /** Spec 039: this column is one brand's part of a split stage (`id` null = tasks with no brand). */
  brandCol?: { id: string | null; name: string; color?: string | null }
}

export function KanbanColumn({
  stage, tasks, currentUser, members, slaConfig, today, highlight, onSelectTask, onAddTask, addLabel,
  selectedIds, selecting, onToggleSelect, onSelectAll, dashed = false, spaceStage, owner = null, split, brandCol,
}: KanbanColumnProps) {
  // Spec 039: a brand column of a split stage drops as `<stage>::brand:<id|none>`; the stage part reads as before.
  const dropBase = spaceStage ? `ss:${spaceStage.id}` : stage.id
  const { setNodeRef, isOver } = useDroppable({ id: brandCol ? `${dropBase}::brand:${brandCol.id ?? 'none'}` : dropBase })
  const active = isOver || Boolean(highlight)
  const accent = PIPE_ACCENT[stage.id] ?? PIPE.purpleStroke
  const ink = PIPE_ACCENT_INK[stage.id] ?? PIPE.ink
  // The title in the reader's language. Arabic takes no extra tracking: it
  // would pull the joined letters apart.
  const arabic = useLocale() === 'ar'

  const allSelected = tasks.length > 0 && tasks.every(t => selectedIds?.has(t.id))
  // Spec 025: "Group by brand" — the column's cards under their brand's name, the sort kept inside each.
  // Spec 039: a brand column holds one brand, so it never repeats brand headings inside.
  const byBrand = useBrandGroup() && !brandCol
  const brandKey = (t: { brand?: { name?: string } | null }) => t.brand?.name ?? '\uffff'
  const sortedTasks = byBrand ? [...tasks].sort((a, b) => brandKey(a).localeCompare(brandKey(b))) : tasks
  // Speed audit SPD-09 (1 Dec 2026): finished work no longer draws in full. The
  // Published column (and a simple board's done column) shows the latest
  // FOLD_AT cards to reach it, in the board's sort, with "Show all" for the
  // rest. 349 of the Content board's 452 cards were published, and every one
  // was redrawn on each change. The header still counts them all.
  const t = useTranslations('board')
  const [unfolded, setUnfolded] = useState(false)
  const foldable = (stage.id === 'publish' || String(stage.id) === 's-done') && sortedTasks.length > FOLD_AT
  const keep = foldable && !unfolded
    ? new Set([...sortedTasks].sort((a, b) => doneKey(b).localeCompare(doneKey(a))).slice(0, FOLD_AT).map(x => x.id))
    : null
  const shownTasks = keep ? sortedTasks.filter(x => keep.has(x.id)) : sortedTasks

  // Spec 034 (R9, T019): a long column draws its first CHUNK cards, then CHUNK more as its end scrolls into
  // view. The count, search, filters and selection work on the column's data, so they still cover every card.
  const tl = useTranslations('loading')
  const [limit, setLimit] = useState(FIRST)
  const first = shownTasks[0]?.id ?? ''
  // A new sort or filter (another card on top) starts from the first chunk again.
  useEffect(() => { setLimit(FIRST) }, [first])
  // Once the first cards are on screen, the rest of the first chunk follows a few at a time while the browser is
  // idle, so a click never waits behind more than one small step.
  const total = shownTasks.length
  useEffect(() => {
    if (limit >= CHUNK || limit >= total) return
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    const step = () => setLimit(n => (n < CHUNK ? Math.min(CHUNK, n + STEP) : n))
    // The first step waits a moment, so moving quickly from page to page never pays for cards off screen.
    let idle = 0
    const wait = window.setTimeout(() => { idle = w.requestIdleCallback ? w.requestIdleCallback(step, { timeout: 1000 }) : window.setTimeout(step, 50) }, limit === FIRST ? 250 : 0)
    return () => { clearTimeout(wait); if (w.cancelIdleCallback) w.cancelIdleCallback(idle); else clearTimeout(idle) }
  }, [limit, total])
  // A card carried over the column, or a selected card further down, draws the whole column.
  const lastSelected = selectedIds?.size ? shownTasks.reduce((n, x, i) => (selectedIds.has(x.id) ? i : n), -1) : -1
  const need = isOver ? shownTasks.length : lastSelected + 1
  const drawn = Math.max(limit, need)
  const drawnTasks = drawn >= shownTasks.length ? shownTasks : shownTasks.slice(0, drawn)
  const more = useRef<HTMLDivElement>(null)
  const hasMore = drawnTasks.length < shownTasks.length
  useEffect(() => {
    const el = more.current
    if (!el || !hasMore || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setLimit(n => Math.max(n, CHUNK) + CHUNK) }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, drawnTasks.length])

  const stageOwner = stage.owner_role
    ? members.find(m => m.role === stage.owner_role) ?? null
    : null

  return (
    // The whole column is the drop target, not just the card list — a column
    // holding one card would otherwise offer a 100px-tall place to aim at.
    <div
      role="region"
      aria-label={`${spaceStage?.name ?? stage.label_en} column`}
      ref={setNodeRef}
      data-space-stage={spaceStage?.id}
      data-simple-column={dashed ? stage.id : undefined}
      data-brand-column={brandCol ? (brandCol.id ?? 'none') : undefined}
      style={{
        // One neutral grey for every column: the header alone carries the
        // stage colour, and the white cards still stand off the panel.
        // Boards UI (user, 25 Nov 2026): each column carries a light tint of its stage colour.
        background: dashed ? 'transparent' : `color-mix(in srgb, ${accent} 7%, #FFFFFF)`,
        // No outline at rest; the stage colour draws it while a card is dragged
        // over. Transparent, not none, so the column doesn't shift by a pixel.
        border: dashed ? `1.5px dashed ${active ? accent : PIPE.border}` : `1px solid ${active ? accent : 'transparent'}`,
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: active ? `0 0 0 3px ${accent}22` : 'none',
        transition: 'box-shadow .15s, border-color .15s',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
      }}
    >
      {/* Boards UI (user, 25 Nov 2026): the header is a small pill in the stage's colour with a status icon
          and the stage's name, and the count beside it in the same colour (no boxed count). */}
      <div data-column-head="" style={{ padding: '12px 10px 10px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span data-stage-pill="" style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%',
            padding: '4px 10px 4px 8px', borderRadius: 999, background: `color-mix(in srgb, ${accent} 20%, #FFFFFF)`, color: ink, overflow: 'hidden',
            fontSize: 11.5, lineHeight: 1.25, fontWeight: 800, letterSpacing: arabic ? 0 : '0.03em', textTransform: 'uppercase',
          }}>
            {brandCol ? <BrandMark name={brandCol.name} color={brandCol.color} /> : <StageIcon stageId={stage.id} color={ink} />}
            {/* A Space's own name for the stage (spec 022), else the stage's name in the reader's language. */}
            {/* Spec 039: the brand is what tells the columns apart. The column carrying Merge has no room for the
                stage's name as well; the brand columns beside it still say it. */}
            {!(brandCol && split) && (
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: brandCol ? 18 : undefined }}
                    title={brandCol ? `${spaceStage?.name ?? (arabic ? stage.label_ar : stage.label_en)} · ${brandCol.name}` : spaceStage?.named ? (arabic ? stage.label_ar : stage.label_en) : undefined}>
                {spaceStage?.name ?? (arabic ? stage.label_ar : stage.label_en)}
              </span>
            )}
            {brandCol && (
              <span data-brand-column-name="" title={`${spaceStage?.name ?? (arabic ? stage.label_ar : stage.label_en)} · ${brandCol.name}`}
                    style={{ textTransform: 'none', letterSpacing: 0, flexShrink: 0, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {split ? '' : '· '}{brandCol.name}
              </span>
            )}
          </span>
          <span data-column-count={tasks.length} style={{ fontSize: 12.5, fontWeight: 700, color: ink, flexShrink: 0 }}>{tasks.length}</span>
          {owner && (
            <span data-column-owner={owner.id} title={t('stageOwnerTip', { name: owner.name })} aria-label={t('stageOwnerTip', { name: owner.name })} style={{ display: 'inline-flex', flexShrink: 0 }}>
              <Avatar name={owner.name} size={20} title={t('stageOwnerTip', { name: owner.name })} />
            </span>
          )}
        </div>
        {split && (
          <button
            type="button"
            {...(split.on ? { 'data-merge-brands': '' } : { 'data-split-brands': '' })}
            onClick={() => split.onToggle(!split.on)}
            title={split.on ? undefined : t('splitBrandsTip')}
            aria-pressed={split.on}
            className="fx-focus fx-hov-tint"
            style={{
              marginInlineStart: 'auto', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4,
              padding: '3px 8px', borderRadius: 999, border: `1px solid color-mix(in srgb, ${accent} 45%, #FFFFFF)`,
              background: split.on ? `color-mix(in srgb, ${accent} 20%, #FFFFFF)` : '#FFFFFF', color: ink,
              fontSize: 11.5, fontWeight: 700, lineHeight: 1.3, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
            }}
          >
            <span aria-hidden="true">▥</span>{split.on ? t('mergeBrands') : t('splitBrands')}
          </button>
        )}
        {onSelectAll && tasks.length > 0 && (
          <button
            type="button"
            onClick={() => onSelectAll(stage.id as StageId, !allSelected)}
            title={allSelected ? `Deselect all in ${stage.label_en}` : `Select all in ${stage.label_en}`}
            // One name for both states; aria-pressed says which it is in.
            aria-label={`Select all in ${stage.label_en}`}
            aria-pressed={allSelected}
            className="fx-focus"
            style={{
              width: 18, height: 18, borderRadius: 5, cursor: 'pointer', flexShrink: 0,
              border: `1.5px solid ${ink}`,
              background: allSelected ? ink : '#FFFFFF',
              color: '#FFFFFF', fontSize: 11, fontWeight: 900, lineHeight: '15px',
              padding: 0, fontFamily: 'inherit',
            }}
          >
            <span aria-hidden="true">{allSelected ? '✓' : ''}</span>
          </button>
        )}
      </div>

      <div style={{
        padding: '0 6px 10px', display: 'flex', flexDirection: 'column', gap: 10,
        flex: 1, minHeight: 96, overflowY: 'auto',
      }}>
        <SortableContext items={drawnTasks.map(t => t.id)} strategy={keepOrder}>
          {drawnTasks.map((task, i) => (
            <Fragment key={task.id}>
            {byBrand && (i === 0 || brandKey(drawnTasks[i - 1]) !== brandKey(task)) && (
              <div data-brand-group={task.brand?.name ?? ''} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 4px 0', fontSize: 11.5, fontWeight: 700, color: PIPE.textMuted }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: task.brand?.color ?? PIPE.textFaint }} />
                {task.brand?.name ?? '—'}
              </div>
            )}
            <TaskCard
              task={task}
              currentStageOwner={stageOwner}
              currentUser={currentUser}
              slaConfig={slaConfig}
              today={today}
              onSelect={onSelectTask}
              selected={selectedIds?.has(task.id)}
              selecting={selecting}
              onToggleSelect={onToggleSelect}
            />
            </Fragment>
          ))}
        </SortableContext>

        {hasMore && (
          <div ref={more} className="fx-col-more" data-col-more={shownTasks.length - drawnTasks.length} aria-hidden="true">{tl('more')}</div>
        )}

        {foldable && (
          <button type="button" data-fold-toggle={unfolded ? 'open' : 'folded'} onClick={() => setUnfolded(v => !v)}
            className="fx-hov-tint fx-focus"
            style={{ padding: '6px 6px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, color: ink, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'start' }}>
            {unfolded ? t('showLatestDone', { count: FOLD_AT }) : t('showAllDone', { count: sortedTasks.length })}
          </button>
        )}

        {onAddTask && (
          <button
            type="button"
            onClick={onAddTask}
            className="fx-hov-tint fx-focus"
            style={{
              // The same 10px above the label as before, split between margin
              // and padding so the hover tint has a little room round the text.
              display: 'flex', alignItems: 'center', gap: 7,
              marginTop: 'auto', padding: '6px 6px', borderRadius: 8,
              fontSize: 12.5, fontWeight: 700, color: ink,
              background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={ink}
                 strokeWidth="2.6" aria-hidden="true">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            {addLabel ?? 'Add task'}
          </button>
        )}
      </div>
    </div>
  )
}

/** Spec 039: a brand's mark in a brand column's pill — its first letter on its colour ("–" for no brand). */
function BrandMark({ name, color }: { name: string; color?: string | null }) {
  return (
    <span aria-hidden="true" style={{
      width: 15, height: 15, borderRadius: 4, flexShrink: 0, display: 'inline-grid', placeItems: 'center',
      background: color || PIPE.textFaint, color: '#FFFFFF', fontSize: 9, fontWeight: 800, letterSpacing: 0,
    }}>{color ? (name.trim()[0] ?? '').toUpperCase() : '–'}</span>
  )
}

/** The stage's status icon in its pill: an empty circle to start, a part-filled one in progress, a tick when done. */
function StageIcon({ stageId, color }: { stageId: string; color: string }) {
  const done = stageId === 'publish' || stageId === 'scheduled' || stageId === 'ready-publish'
  const start = stageId === 'todo'
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" style={{ flexShrink: 0 }}>
      {done
        ? <><circle cx="8" cy="8" r="7" fill={color} /><path d="m4.8 8.2 2.2 2.2 4.2-4.6" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></>
        : start
          ? <circle cx="8" cy="8" r="6.2" fill="none" stroke={color} strokeWidth="1.8" strokeDasharray="2.4 1.9" />
          : <><circle cx="8" cy="8" r="6.2" fill="none" stroke={color} strokeWidth="1.8" /><path d="M8 4.2a3.8 3.8 0 0 1 0 7.6z" fill={color} /></>}
    </svg>
  )
}
