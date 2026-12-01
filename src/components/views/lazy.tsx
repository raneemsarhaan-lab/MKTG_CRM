'use client'
/**
 * Speed audit SPD-04 (1 Dec 2026): every Space, folder and brand page shipped
 * 886 KB of JavaScript (compressed) because each view, the task panel with its
 * rich-text editor, the spreadsheet and the forms were all loaded up front,
 * though a page shows one of them. Each is now its own file, fetched the first
 * time it is shown. The server still renders whichever one the page opens on.
 */
import dynamic from 'next/dynamic'

export const CalendarView = dynamic(() => import('./CalendarView').then(m => m.CalendarView))
export const ListView = dynamic(() => import('./ListView').then(m => m.ListView))
export const TaskSheet = dynamic(() => import('./TaskSheet').then(m => m.TaskSheet))
export const NodeWorkbook = dynamic(() => import('./NodeWorkbook').then(m => m.NodeWorkbook))
export const TaskPanel = dynamic(() => import('./TaskPanel').then(m => m.TaskPanel))
export const WorkloadView = dynamic(() => import('./WorkloadView').then(m => m.WorkloadView))
export const SpaceSettingsPanel = dynamic(() => import('@/components/spaces/SpaceSettings').then(m => m.SpaceSettingsPanel))
export const TaskForm = dynamic(() => import('@/components/shared/TaskForm').then(m => m.TaskForm))
export const TaskModal = dynamic(() => import('@/components/kanban/TaskModal').then(m => m.TaskModal))
export const ContentSheet = dynamic(() => import('@/components/content/ContentSheet').then(m => m.ContentSheet))
export const BrandAssetsTable = dynamic(() => import('@/components/brands/BrandAssetsTable').then(m => m.BrandAssetsTable))
export const BrandSettingsTab = dynamic(() => import('@/components/brands/BrandSettingsTab').then(m => m.BrandSettingsTab))
export const BrandLibrary = dynamic(() => import('@/components/brands/BrandLibrary').then(m => m.BrandLibrary))

/** Fetch the task panel's code when the browser is idle, so the first open does not wait for it. */
export function warmTaskPanel(now = false) {
  if (typeof window === 'undefined') return
  const go = () => { void import('@/components/kanban/TaskModal') }
  // A link that opens a task: fetch it straight away.
  if (now || new URLSearchParams(window.location.search).has('task')) { go(); return }
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 }); else window.setTimeout(go, 2000)
}
