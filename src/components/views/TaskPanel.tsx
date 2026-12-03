'use client'

/**
 * The task panel for views that aren't the Board (List, Calendar, Sheet):
 * the same TaskModal, opened from the shared `selectedTaskId`.
 */
import { prefetchTaskDetail } from '@/components/kanban/useTaskDetail'
import { pickableTasks } from '@/lib/board-hydrate'
import { createTask } from '@/actions/tasks'
import { useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { setValue } from '@/actions/sheet-columns'
import { TaskLinksSection, taskLinkFields } from '@/components/kanban/TaskLinks'
import { MediaPanelSection } from '@/components/media/MediaLinks'
import { useUIStore } from '@/store/useUIStore'
import { CardFieldsProvider } from '@/components/fields/CardFields'
import { ThemeEditProvider } from '@/components/content/ThemeEditProvider'
import { useSpaceStages } from '@/components/spaces/useSpaceStages'
import { viewTasks, type BoardData } from './types'
import { TaskModal } from '@/components/views/lazy'

export function TaskPanel({ data, spaceId = null }: { data: BoardData; /** Spec 024: the Space this page is, for its field rules. */ spaceId?: string | null }) {
  const selectedTaskId = useUIStore(s => s.selectedTaskId)
  const selectTask = useUIStore(s => s.selectTask)
  // A task link (?task=<id>) opens its panel here too, as it does on the Board.
  const linked = useSearchParams().get('task')
  const router = useRouter()
  useEffect(() => { if (linked) selectTask(linked) }, [linked, selectTask])
  // Spec 034 (R5): start loading the selected task's description and comments at once.
  useEffect(() => { prefetchTaskDetail(selectedTaskId ?? linked) }, [selectedTaskId, linked])
  // Spec 024 (§8): inside a Space, the panel's stages carry that Space's names.
  const ss = useSpaceStages(spaceId ?? undefined, data.spaceStages, data.taskSpaceStages)
  const tasks = viewTasks(data)
  const task = tasks.find(t => t.id === selectedTaskId)
  // Spec 034 (T011): names, link pickers and media links reach every task, not only this page's.
  const pick = pickableTasks({ initialTasks: tasks, taskIndex: data.taskIndex, brands: data.brands })
  if (!task) return null
  return (
    // Spec 023: the panel's task fields (Channels, Caption, TOV…) read the page's field data.
    <CardFieldsProvider fields={data.taskFields} links={data.typeFields} values={data.fieldValues} types={data.contentTypes} members={data.members} tags={data.tags} spaces={data.spaces} viewSpaceId={spaceId} promoted={data.standardFields} themes={data.themes}
      taskName={id => pick.find(x => x.id === id)?.name}>
    {/* Spec 035: Edit theme… from the panel's Theme row and campaign badge. */}
    <ThemeEditProvider themes={[...data.themes, ...(data.tabThemes ?? [])]} members={data.members} me={{ id: data.currentUser.id, access: data.currentUser.access }}>
    <TaskModal
      stageNameOf={spaceId && ss ? s => ss.stageName(s) : undefined}
      sectionOrder={spaceId ? data.spaces.find(x => x.id === spaceId)?.settings.section_order : undefined}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      task={task as any}
      currentUser={data.currentUser}
      stages={[]}
      slaConfig={data.slaConfig}
      today={data.today}
      dueDaysBefore={data.dueRule.daysBefore}
      brands={data.brands}
      members={data.members}
      contentTypes={data.contentTypes}
      themes={data.themes}
      allTasks={pick.map(t => ({ id: t.id, name: t.name, status: t.status }))}
      hasStorage={data.hasStorage}
      spaces={data.spaces}
      taskSpaces={data.taskSpaces}
      linksSection={<>
        <MediaPanelSection key={`m-${task.id}`} task={task as never} tasks={pick as never} onOpenTask={id => selectTask(id)} />
        <TaskLinksSection key={task.id} taskId={task.id} brandId={task.brand_id}
          fields={taskLinkFields(data.sheetColumns, data.sheetValues, task.id)}
          ctx={{ tasks: pick, spaces: data.spaces, brands: data.brands, me: data.currentUser, workspaceNineStage: data.workspaceNineStage,
            openTask: id => selectTask(id), onCreated: () => router.refresh(), create: createTask }}
          set={async (columnId, value) => { const r = await setValue(columnId, task.id, value).catch(() => ({ success: false })); router.refresh(); return r.success }} />
      </>}
      onClose={() => selectTask(null)}
    />
    </ThemeEditProvider>
    </CardFieldsProvider>
  )
}
