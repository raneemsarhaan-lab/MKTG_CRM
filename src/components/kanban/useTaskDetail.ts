'use client'

/**
 * Spec 034 (R5, T026): the opened task's description and comments, which board data no longer carries.
 *
 * - `prefetchTaskDetail(id)` starts the request early (a card hovered or focused, a ?task= link); one
 *   request per task at a time.
 * - `useTaskDetail(task)` gives the detail for the panel. It shows the last one it has at once (from a
 *   hover, or an earlier opening) and fetches a fresh one whenever the task object changes — every save in
 *   the panel ends in a page refresh, which hands the panel a new task object — so it never shows old
 *   comments after a change.
 */
import { useEffect, useState } from 'react'
import { loadTaskDetail } from '@/actions/task-detail'
import type { TaskDetail } from '@/types/index'

const cache = new Map<string, TaskDetail>()
const inflight = new Map<string, Promise<TaskDetail | null>>()

function fetchDetail(id: string): Promise<TaskDetail | null> {
  const running = inflight.get(id)
  if (running) return running
  const p = loadTaskDetail(id)
    .then(r => { if (r.success) { cache.set(id, r.detail); return r.detail } return null }, () => null)
    .finally(() => inflight.delete(id))
  inflight.set(id, p)
  return p
}

/** Start loading a task's detail ahead of its panel opening. */
export function prefetchTaskDetail(id: string | null | undefined) {
  if (id && !cache.has(id)) void fetchDetail(id)
}

/** The detail the browser holds for a task, if any (for checks that don't need to wait). */
export function cachedTaskDetail(id: string): TaskDetail | undefined { return cache.get(id) }

/** Fetch a task's detail now (fresh), e.g. to find a comment a link points to. */
export function loadTaskDetailNow(id: string): Promise<TaskDetail | null> { return fetchDetail(id) }

/** The opened task's detail: the last known at once, refreshed whenever the task object changes. */
export function useTaskDetail(task: { id: string }): TaskDetail | null {
  const [detail, setDetail] = useState<TaskDetail | null>(() => cache.get(task.id) ?? null)
  useEffect(() => {
    let live = true
    const known = cache.get(task.id)
    setDetail(prev => (prev?.id === task.id ? prev : known ?? null))
    // A fresh copy each time the task object changes (a save refreshes the page and hands over a new one).
    inflight.delete(task.id)
    fetchDetail(task.id).then(d => { if (live && d) setDetail(d) })
    return () => { live = false }
  }, [task])
  return detail?.id === task.id ? detail : null
}
