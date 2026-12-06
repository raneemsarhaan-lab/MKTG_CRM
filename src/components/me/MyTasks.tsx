'use client'

/**
 * Me › My tasks (spec 021 FR-013b, design/noran-workspace.html): every task
 * assigned to me, plus every task I own that someone else is working on now
 * (handed off), across all brands and Spaces. Show: All mine, Assigned to me,
 * Handed off. The List groups them as Working on, Handed off · I own it,
 * Planning and Published.
 */
import { builtinInfo, savedViewInfo } from '@/lib/view-settings'
import { hydrateBoard } from '@/lib/board-hydrate'
import { useWithOpenTask } from '@/components/views/useWithOpenTask'
import { useFreshOnShow } from '@/components/views/useFreshOnShow'
import { useBoardFromCopy, type PageData } from '@/components/views/useBoardFromCopy'
import { PageFrame } from '@/components/views/PageFrame'
import { ViewFieldEditing } from '@/components/fields/ViewFieldEditing'
import { useFavourite } from '@/components/views/simple-head'
import { setWorkWeekend } from '@/lib/utils'
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useUIStore } from '@/store/useUIStore'
import type { Task } from '@/types/index'
import { PIPE } from '@/lib/pipeline-tokens'
import { ViewHost } from '@/components/views/ViewHost'
import { BoardView } from '@/components/views/BoardView'
import { viewTasks, viewOptions, fieldsSetup, fieldValuesOf, type BoardData, type ViewTask } from '@/components/views/types'
import { applyView } from '@/lib/view-config'
import { useFieldView } from '@/components/views/useFieldView'
import { ListView, CalendarView, TaskPanel, TaskSheet, NodeWorkbook } from '@/components/views/lazy'

type Show = 'all' | 'assigned' | 'handed'
const finished = (t: Task) => t.status === 'publish'

/** Spec 036: the page from the server's data, or from the workspace copy (its outline while the copy is read). */
export function MyTasks({ data }: { data: PageData }) {
  const board = useBoardFromCopy(data)
  return board ? <MyTasksView data={board} /> : <PageFrame kind="sheet" />
}

function MyTasksView({ data: rawData }: { data: BoardData }) {
  // Spec 034: a task opened from elsewhere joins the page's data (T011); brand and people objects back on each task (T009).
  const data = hydrateBoard(useWithOpenTask(rawData))
  // Spec 034 (R7): a copy from the browser's memory refreshes if anything changed since it was built.
  useFreshOnShow(rawData)
  setWorkWeekend(data.dueRule?.weekend)
  const t = useTranslations('me')
  const tv = useTranslations('views')
  const fv = useFieldView(data)
  const ts = useTranslations('spaces')
  const selectTask = useUIStore(s => s.selectTask)
  const me = data.currentUser.id
  const [show, setShow] = useState<Show>('all')
  const scope = useMemo(() => (x: Task) => {
    const assigned = x.assignee_id === me || !!x.assignee_ids?.includes(me)
    const handed = x.task_owner_id === me && x.assignee_id !== me
    return show === 'assigned' ? assigned : show === 'handed' ? handed : assigned || handed
  }, [me, show])
  const tasks = viewTasks(data).filter(x => !x.dropped_at && scope(x))
  const fav = useFavourite({ href: '/me', label: t('title') }, data.favourites)
  const open = (id: string) => selectTask(id)
  // Spec 023: custom fields and their values, for List rows.
  const custom = useMemo(() => ({ fields: data.taskFields, links: data.typeFields, values: fieldValuesOf(data), types: data.contentTypes, tags: data.tags }), [data])

  const baseGroups: [string, ViewTask[]][] = [
    [t('working'), tasks.filter(x => (x.assignee_id === me || !!x.assignee_ids?.includes(me)) && !finished(x))],
    [t('handedGroup'), tasks.filter(x => x.assignee_id !== me && !finished(x))],
    [t('published'), tasks.filter(finished)],
  ]

  const filter = (
    <div role="group" aria-label={t('show')} style={{ display: 'inline-flex', border: `1px solid ${PIPE.border}`, borderRadius: 10, overflow: 'hidden' }}>
      {(['all', 'assigned', 'handed'] as const).map(k => (
        <button key={k} type="button" data-show={k} aria-pressed={show === k} onClick={() => setShow(k)}
          style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, padding: '6px 11px', background: show === k ? PIPE.ink : '#FFFFFF', color: show === k ? '#FFFFFF' : PIPE.ink }}>
          {t(k)}
        </button>
      ))}
    </div>
  )

  return (
    <ViewHost
      // QA 26 Nov 2026 (F25): the same breadcrumb header as Spaces and Brands — My work / My tasks ☆.
      simple={{ crumbs: [{ label: ts('me'), icon: null }, { label: t('title'), icon: null }], favourite: fav, settings: null, add: null }}
      crumbs={[ts('me'), t('title')]}
      title={t('title')}
      tag={t('tag')}
      sub={t('lede')}
      actions={filter}
      tabs={[
        { key: 'list', label: tv('list') },
        { key: 'calendar', label: tv('calendar') },
        { key: 'board', label: tv('board') },
        { key: 'sheet', label: tv('sheet') },
      ]}
      node="me"
      viewState={{ rows: data.viewRows, me: data.currentUser, legacyBoardSort: data.boardSorts.me ?? data.boardSorts.board }}
      viewTypes={['list', 'calendar', 'board', 'sheet']}
      options={viewOptions(data, tasks)}
      fields={fieldsSetup(data, tasks)}
      fieldPicker={fv.picker(tasks)}
      // The Sheet tab's own Fields (in the tabs row) sets its columns; the page's Fields is for the other views.
      builtInFields={['board', 'list', 'calendar']}
      render={(tab, view, shownKeys) => {
        // A saved view: the same groups, narrowed and ordered by the view.
        const ids = view ? new Set(applyView(tasks, view.config, fv.valueOf).map(x => x.id)) : null
        const order = view ? applyView(tasks, view.config, fv.valueOf).map(x => x.id) : null
        const narrow = (g: ViewTask[]) => (ids && order ? g.filter(x => ids.has(x.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : g)
        const groups = baseGroups.map(([l, g]) => [l, narrow(g)] as [string, ViewTask[]])
        // Spec 037: My tasks has its own board sort (it used to share the main board's); its tabs are personal.
        if (tab === 'board') return <BoardView key={`${show}${view?.id ?? ''}`} data={data} scopeTasks={ids ? (x: Task) => scope(x) && ids.has(x.id) : scope} boardKey="me"
          viewInfo={view ? savedViewInfo(view.saved, data.currentUser) : builtinInfo('me', 'board', data.viewRows)} />
        // FR-013b: the same groups as the List, with a private My notes column.
        // T081: My tasks' Sheet is my own workbook: the Tasks tab (with My notes), then my blank tabs.
        if (tab === 'sheet') return <><NodeWorkbook key={view?.id} data={data} node="me"
          linked={<TaskSheet data={data} tasks={tasks} groups={groups.filter(([, g]) => g.length)} notes fields={shownKeys} sheetKey={`tasks:me:${data.currentUser.id}`} label={t('title')} />} /><TaskPanel data={data} /></>
        if (tab === 'calendar') return <><ViewFieldEditing data={data}><CalendarView tasks={ids ? tasks.filter(x => ids.has(x.id)) : tasks} brands={data.brands} colorBy="brand" onOpen={open} milestones={{ list: data.milestones, brandIds: [...new Set(tasks.map(x => x.brand_id).filter(Boolean))] as string[], canEdit: data.currentUser.access !== 'user' }} /></ViewFieldEditing><TaskPanel data={data} /></>
        return (
          <ViewFieldEditing data={data}><div data-my-tasks>
            {groups.filter(([, g]) => g.length).map(([label, g]) => (
              <section key={label} data-my-group={label}>
                <h2 style={{ margin: '16px 38px 0', fontSize: 12, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PIPE.textMuted }}>{label} · {g.length}</h2>
                <ListView fields={shownKeys} custom={custom} tasks={g} brands={data.brands} members={data.members} slaConfig={data.slaConfig} today={data.today} canGroupByBrand onOpen={open} />
              </section>
            ))}
            <TaskPanel data={data} />
          </div></ViewFieldEditing>
        )
      }}
    />
  )
}
