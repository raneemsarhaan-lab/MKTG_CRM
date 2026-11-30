'use client'

/**
 * Owner, 30 Nov 2026 (part 3): a task's fields in a small panel next to a Calendar item. Every field the task has
 * is listed with its value, and a click on a value edits it in place (the card editor). Fields a brand has
 * switched off, and custom fields its type doesn't use, are left out — as on the card and in the panel.
 */
import { useEffect, useRef } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { CardEditTarget, type CardEditKey, type EditableTask } from '@/components/fields/CardEditor'
import { useCardFields } from '@/components/fields/CardFields'
import { applies, fieldName, formatValue, isEmpty } from '@/lib/task-fields'
import { featureOn } from '@/lib/brand-features'
import { formatDay } from '@/lib/due-dates'
import { typeName } from '@/lib/task-types'
import { PIPE } from '@/lib/pipeline-tokens'
import type { Brand, BrandFeatures } from '@/types/index'

export type FieldsTask = EditableTask & {
  name: string
  assignee_ids?: string[] | null
  brand?: { features?: BrandFeatures | null } | null
}

export function TaskFieldsPopover({ task, brands, at, onClose }: {
  task: FieldsTask
  brands: Pick<Brand, 'id' | 'name'>[]
  /** Where to show it: the edit button's box. */
  at: DOMRect
  onClose(): void
}) {
  const ctx = useCardFields()
  const locale = useLocale()
  const t = useTranslations('cardEdit')
  const tPanel = useTranslations('panel')
  const tPri = useTranslations('priority')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus() }, [])

  const none = t('empty')
  const person = (id: string | null | undefined) => (id ? ctx?.members.find(m => m.id === id)?.name : undefined)
  const day = (d: string | null | undefined) => (d ? formatDay(d.slice(0, 10), locale) : none)
  const type = ctx?.types.find(x => x.label === task.content_type_label)
  const theme = ctx?.themes.find(th => th.id === task.project_id)
  const pillar = theme?.pillars.find(p => p.id === task.pillar_id)
  const people = (task.assignee_ids?.length ? task.assignee_ids : task.assignee_id ? [task.assignee_id] : []).map(person).filter(Boolean)
  const priority = !task.priority || task.priority === 'Medium' ? 'Normal' : task.priority
  const on = (k: 'type' | 'tags' | 'priorities') => featureOn(task.brand, k)

  const rows: { key: CardEditKey; label: string; value: string }[] = [
    { key: 'brand', label: tPanel('brand'), value: brands.find(b => b.id === task.brand_id)?.name ?? none },
    ...(on('type') ? [{ key: 'type' as const, label: tPanel('type'), value: type ? typeName(type, locale) : task.content_type_label || none }] : []),
    ...(on('priorities') ? [{ key: 'priority' as const, label: tPanel('priority'), value: tPri(priority as 'Normal') }] : []),
    { key: 'assignee', label: t('assignee'), value: people.join(', ') || t('unassigned') },
    { key: 'owner', label: t('owner'), value: person(task.task_owner_id) ?? none },
    { key: 'publish', label: t('publish'), value: day(task.publish_date) },
    { key: 'due', label: tPanel('dueDate'), value: day(task.due_date) },
    { key: 'start', label: t('start'), value: day(task.start_date) },
    ...(on('tags') ? [{ key: 'tags' as const, label: t('tags'), value: (task.tag_ids ?? []).map(id => ctx?.tags.find(g => g.id === id)?.name).filter(Boolean).join(', ') || none }] : []),
    { key: 'theme', label: t('theme'), value: theme?.name ?? t('noTheme') },
    { key: 'pillar', label: t('pillar'), value: pillar?.name ?? t('noPillar') },
    ...(ctx?.fields ?? []).filter(f => !f.retired && applies(task.content_type_label ?? null, f.id, ctx?.links ?? [])).map(f => {
      const v = ctx?.values.get(task.id)?.get(f.id)
      return { key: `f:${f.id}` as const, label: fieldName(f, locale), value: isEmpty(v) ? none : formatValue(f, v, { locale, memberName: id => person(id) ?? '' }) }
    }),
  ]

  // Kept inside the window: below the button, or above it near the bottom; flipped for right-to-left.
  const W = 300
  const left = Math.max(8, Math.min(window.innerWidth - W - 8, at.left))
  const below = at.bottom + 6, maxH = Math.min(420, window.innerHeight - 16)
  const top = below + maxH > window.innerHeight - 8 ? Math.max(8, at.top - 6 - maxH) : below

  return (
    <div ref={box} role="dialog" aria-label={t('fieldsOf', { name: task.name })} data-task-fields={task.id} tabIndex={-1}
      onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose() } }}
      style={{ position: 'fixed', top, left, width: W, maxHeight: maxH, overflowY: 'auto', zIndex: 55 /* under the field menus (60) it opens */, background: '#FFFFFF', border: `1px solid ${PIPE.border}`,
        borderRadius: 12, boxShadow: '0 12px 32px rgba(20,19,26,.18)', padding: 12, display: 'grid', gap: 8, outline: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ flex: 1, minWidth: 0, fontSize: 13, color: PIPE.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.name}</strong>
        <button type="button" data-task-fields-close="" onClick={onClose} aria-label={t('close')}
          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: PIPE.textMuted }}>×</button>
      </div>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '6px 12px', fontSize: 12.5 }}>
        {rows.map(r => (
          <div key={r.key} style={{ display: 'contents' }}>
            <dt style={{ color: PIPE.textMuted, fontWeight: 600 }}>{r.label}</dt>
            <dd style={{ margin: 0, minWidth: 0 }}>
              <CardEditTarget task={task} field={r.key} label={t('change', { field: r.label })}>
                <span data-task-field={r.key} style={{ color: PIPE.ink, overflowWrap: 'anywhere' }}>{r.value}</span>
              </CardEditTarget>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
