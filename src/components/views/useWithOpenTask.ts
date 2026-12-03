'use client'

/**
 * Spec 034 (T011): a page loads only its own tasks (src/lib/board-data.ts scopes). When the panel is asked
 * for a task the page didn't load — a notification, a link chip or a ?task= address pointing into another
 * Space — this fetches it (with its field values, Spaces and sheet values) and merges it into the page's
 * data, so the panel, its fields and every name lookup work as before. The page's own filters keep it off
 * its board. It is fetched again whenever the page's data refreshes, so the panel never shows it stale.
 */
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useUIStore } from '@/store/useUIStore'
import { loadBoardTasks, type BoardTasksExtra } from '@/actions/board-tasks'
import { unpackTaskSpaces } from '@/lib/board-hydrate'
import type { BoardData } from './types'

type Fetched = { from: BoardData; id: string; extra: BoardTasksExtra }

export function useWithOpenTask(data: BoardData): BoardData {
  const selected = useUIStore(s => s.selectedTaskId)
  const linked = useSearchParams().get('task')
  const want = selected ?? linked
  const missing = want && data.scope !== 'all' && !(data.initialTasks as { id: string }[]).some(t => t.id === want) ? want : null
  const [got, setGot] = useState<Fetched | null>(null)

  useEffect(() => {
    if (!missing || (got && got.from === data && got.id === missing)) return
    let live = true
    loadBoardTasks([missing]).then(r => { if (live && r.success) setGot({ from: data, id: missing, extra: r.extra }) }, () => undefined)
    return () => { live = false }
  }, [missing, data, got])

  return useMemo(() => {
    // The last fetch stays in place while a refreshed copy is on its way.
    if (!missing || !got || got.id !== missing || !got.extra.tasks.length) return data
    const have = new Set((data.initialTasks as { id: string }[]).map(t => t.id))
    const add = got.extra.tasks.filter(t => !have.has(t.id))
    if (!add.length) return data
    const ids = new Set(add.map(t => t.id))
    const sheetValues: Record<string, Record<string, string>> = { ...data.sheetValues }
    for (const v of got.extra.sheetValues) if (ids.has(v.task_id)) sheetValues[v.column_id] = { ...(sheetValues[v.column_id] ?? {}), [v.task_id]: v.value }
    return {
      ...data,
      initialTasks: [...data.initialTasks, ...add],
      taskSpaces: [...unpackTaskSpaces<BoardData['taskSpaces'][number]>(data.taskSpaces), ...got.extra.taskSpaces.filter(r => ids.has(r.task_id))],
      taskSpaceStages: [...data.taskSpaceStages, ...got.extra.taskSpaceStages.filter(r => ids.has(r.task_id))],
      fieldValues: [...data.fieldValues, ...got.extra.fieldValues.filter(r => ids.has(r.task_id))],
      sheetValues,
    }
  }, [data, missing, got])
}
