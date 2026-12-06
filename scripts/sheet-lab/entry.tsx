/**
 * Sheet lab: mounts the real VideoSheet with a stub host, so scenarios.mjs can
 * drive it in a browser without a database or a login (spec 008 quickstart §2).
 *
 * Modes come from the hash, e.g. `#me=lina&video=v1&locale=ar&storage=0`:
 *   me       raneem | yosra | mona | lina | omar | hadi | sara   (default raneem)
 *   video    v1 | v2 | v3 | all                                  (default v1)
 *   row      a task id to highlight
 *   storage  1 | 0                                                hasStorage
 *   locale   en | ar
 *   delay    ms for every api call (default 60)
 *
 *   fs       1: the field library's ＋ and My view / Default view (fieldSystem)
 *
 * The stub decides moves with the real shared rule (src/lib/stage-moves.ts)
 * and celebrates under the board's rule, so the menu can be checked against
 * what the server would accept. Everything scenarios assert on is on
 * `window.__sheet`.
 */
import React, { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import en from '../../messages/en.json'
import ar from '../../messages/ar.json'
import type { MoveTaskResult, StageId, Task, TaskAttachment, BoardView } from '@/types/index'
import { VideoSheet, type LabVideoApi } from './harness/VideoSheet'
import type { SheetClipRow } from '@/components/sheet/types'
import { placeIn, type LineRec } from './harness/lines'
import { clipsOf } from '@/components/sheet/rows'
import { CardFieldsProvider } from '@/components/fields/CardFields'
import { LinkedFormatsContext, type LinkedFormatsApi } from '@/components/sheets/format/context'
import type { SheetView } from '@/types/index'

/** `view=1`: an in-memory store for the sheet's view (Group by, sort, filter), as the workbook hands one down. */
function labViewStore(): LinkedFormatsApi {
  let view: SheetView = {} as SheetView
  return {
    async loadLinkedSheetExtras(sheetId) {
      return { success: true, sheetId, extras: { formats: [], merges: [], view, threads: [], rules: [] } } as Awaited<ReturnType<LinkedFormatsApi['loadLinkedSheetExtras']>>
    },
    async applyLinkedFormats(_sheetId, changes) {
      if (changes.view) view = { ...view, ...changes.view } as SheetView
      return { success: true, updatedAt: new Date().toISOString() }
    },
  }
}
import { allowedStages, holdsStage } from '@/lib/stage-moves'
import { NINE_STAGE, EIGHT_STAGE } from '@/lib/stage-meta'
import { parseClipFileName, fileNameKey } from '@/lib/clip-file-name'
import { businessDaysBetween, subtractBusinessDays } from '@/lib/utils'
import { MEMBERS, makeTasks, sheetsHtml } from './fixtures'
import { ContentApp, type ContentLab } from './content-entry'
import { labWritePasted, useLabColumns } from './columns-stub'
import { columnFixtures, customClipText, customPlanText, videoAllColumns } from './column-fixtures'
import { CONTENT_MEMBERS, referenceHtml, referenceText } from './content-fixtures'

const params  = new URLSearchParams(location.hash.slice(1))
const locale  = params.get('locale') === 'ar' ? 'ar' : 'en'
const storage = params.get('storage') !== '0'
const meId    = params.get('me') ?? 'raneem'
const video0  = params.get('video') === 'all' ? null : (params.get('video') ?? 'v1')
const row0    = params.get('row')
const delay   = Number(params.get('delay') ?? 60)
export const withCols = params.get('cols') === '1'
document.documentElement.lang = locale
document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'

type Call = { fn: string; args: unknown[]; at: number }
type Lab = {
  tasks: Task[]
  calls: Call[]
  celebrations: { taskName: string; stage: StageId }[]
  opened: { id: string; opts?: unknown }[]
  views: BoardView[]
  /** Make the next call of this api function fail with this error code. */
  failNext: Record<string, string>
  /** Upload: fail at this percentage (0 = never). */
  uploadFailAt: number
  uploads: { name: string; size: number }[]
  /** Read bytes? Set when an upload reaches the reader (never for refused sizes). */
  bytesRead: number
  sheetsHtml: typeof sheetsHtml
  setTasks(fn: (t: Task[]) => Task[]): void
  /** Plain rows under videos, and each video's order of clips and plain rows (ids). */
  lines: LineRec[]
  order: Record<string, string[]>
  setLines(fn: (l: LineRec[]) => LineRec[]): void
}
declare global { interface Window { __sheet: Lab } }

const contentView = params.get('view') === 'content'
const me = (contentView ? CONTENT_MEMBERS : MEMBERS).find(m => m.id === meId) ?? MEMBERS[0]
const wait = (ms = delay) => new Promise(r => setTimeout(r, ms))
const canAct = (t: Task) => t.task_owner_id === me.id || t.assignee_id === me.id || me.access === 'admin' || me.access === 'superuser'

const lab: Lab = window.__sheet = {
  tasks: makeTasks(), calls: [], celebrations: [], opened: [], views: [],
  failNext: {}, uploadFailAt: 0, uploads: [], bytesRead: 0, sheetsHtml,
  setTasks: () => {}, lines: [], order: {}, setLines: () => {},
}
/** The Content sheet's brands, Spaces and tags, for the cells and the bulk bar. */
const BRANDS = [{ id: 'b1', name: 'Acme', color: '#2563eb' }, { id: 'b2', name: 'Globex', color: '#16a34a' }]
const SPACES = [{ id: 's-video', name: 'Video' }, { id: 's-social', name: 'Social' }]
const TAGS = [{ id: 'tg1', name: 'Launch', color: '#dc2626' }, { id: 'tg2', name: 'Evergreen', color: '#0891b2' }]
// The content mode's helpers, for scenarios: the reference rows as Sheets copies them.
Object.assign(lab, { themes: [], referenceHtml, referenceText, customPlanText, customClipText })

function App() {
  const [tasks, setTasksState] = useState<Task[]>(lab.tasks)
  const [videoId, setVideoId] = useState<string | null>(video0)
  const [rowId, setRowId] = useState<string | null>(row0)
  const setTasks = (fn: (t: Task[]) => Task[]) => setTasksState(prev => { const next = fn(prev); lab.tasks = next; return next })
  lab.setTasks = setTasks
  const [lines, setLinesState] = useState<LineRec[]>(lab.lines)
  const [order, setOrderState] = useState<Record<string, string[]>>(lab.order)
  const setLines = (fn: (l: LineRec[]) => LineRec[]) => setLinesState(prev => { const next = fn(prev); lab.lines = next; return next })
  lab.setLines = setLines
  const setOrder = (videoId: string, ids: string[]) => setOrderState(prev => { const next = { ...prev, [videoId]: ids }; lab.order = next; return next })
  /** A video's rows as the sheet shows them: its saved order, then clips in clip order, then plain rows. */
  const orderNow = (videoId: string) => {
    const clips = clipsOf(lab.tasks, videoId).map(t => t.id), own = lab.lines.filter(l => l.video_id === videoId).map(l => l.id)
    const saved = (lab.order[videoId] ?? []).filter(id => clips.includes(id) || own.includes(id))
    return [...saved, ...clips.filter(id => !saved.includes(id)), ...own.filter(id => !saved.includes(id))]
  }
  const asClip = (t: Task, vid: string, at: string): Partial<Task> => ({
    parent_task_id: vid, clip: { ...(t.clip ?? { clip_no: null, source: null, file_name: null, in_ms: null, out_ms: null }), video_id: vid, created_at: t.clip?.created_at ?? at },
  })
  const patch = (id: string, p: Partial<Task>) => setTasks(ts => ts.map(t => (t.id === id ? { ...t, ...p } : t)))
  const find = (id: string) => lab.tasks.find(t => t.id === id)
  const record = (fn: string, ...args: unknown[]) => lab.calls.push({ fn, args, at: performance.now() })
  const failed = (fn: string) => { const e = lab.failNext[fn]; if (e) { delete lab.failNext[fn]; return e } return null }

  const api: LabVideoApi = {
    async move(taskId, to): Promise<MoveTaskResult> {
      record('move', taskId, to)
      const t = find(taskId)!
      const from = { status: t.status, stage_date: t.stage_date }
      patch(taskId, { status: to, stage_date: new Date().toISOString().slice(0, 10) })
      await wait()
      const forced = failed('move')
      const path = t.nine_stage ? NINE_STAGE : EIGHT_STAGE
      const ok = !forced && allowedStages(t, me).includes(to)
      if (!ok) { patch(taskId, from); return { success: false, shouldCelebrate: false, error: forced ?? 'not_authorized' } }
      const celebrate = holdsStage(t, me) && path.indexOf(to) > path.indexOf(t.status as StageId)
      if (celebrate) lab.celebrations.push({ taskName: t.name, stage: to })
      return { success: true, shouldCelebrate: celebrate }
    },
    async update(taskId, p) {
      record('update', taskId, p)
      const t = find(taskId)!
      const before = { name: t.name, assignee_id: t.assignee_id, content_type_label: t.content_type_label, task_owner_id: t.task_owner_id, priority: t.priority, brand_id: t.brand_id, brand: t.brand, due_date: t.due_date, start_date: t.start_date }
      const q = p as Partial<Task>
      patch(taskId, {
        ...q,
        ...(q.assignee_id !== undefined ? { assignee_id: q.assignee_id || null, assignee: MEMBERS.find(m => m.id === q.assignee_id) } : {}),
        ...(q.task_owner_id !== undefined ? { task_owner: MEMBERS.find(m => m.id === q.task_owner_id) } : {}),
        ...(q.brand_id !== undefined ? { brand_id: q.brand_id || null, brand: BRANDS.find(b => b.id === q.brand_id) as Task['brand'] } : {}),
      } as Partial<Task>)
      await wait()
      const e = failed('update') ?? (canAct(t) ? null : 'not_authorized')
      if (e) { patch(taskId, before); return { success: false, error: e } }
      return { success: true }
    },
    async updateClip(taskId, p) {
      record('updateClip', taskId, p)
      const t = find(taskId)!
      const { published_url, ...cp } = p
      const base = t.clip ?? { clip_no: null, source: null, file_name: null, in_ms: null, out_ms: null, video_id: t.parent_task_id ?? null }
      const next = { ...base, ...cp }
      patch(taskId, { clip: next, ...(published_url !== undefined ? { published_url } : {}) })
      await wait()
      let e = failed('updateClip') ?? (canAct(t) ? null : 'not_authorized')
      if (!e && next.in_ms != null && next.out_ms != null && !(next.out_ms > next.in_ms)) e = 'bad_times'
      if (e) { patch(taskId, { clip: t.clip, published_url: t.published_url }); return { success: false, error: e } }
      return { success: true }
    },
    async addClips(vid, rows: SheetClipRow[]) {
      record('addClips', vid, rows)
      await wait()
      const e = failed('addClips')
      if (e) return { success: false, error: e }
      const seen = new Set(lab.tasks.filter(t => t.parent_task_id === vid).map(t => fileNameKey(t.clip?.file_name)).filter(Boolean))
      const created: Task[] = [], skipped: string[] = []
      const now = new Date().toISOString()
      let values = 0
      for (const r of rows) {
        const file = r.file_name?.trim() || null
        if (file) {
          const k = fileNameKey(file)
          if (seen.has(k)) {
            skipped.push(file)
            const had = lab.tasks.find(t => t.parent_task_id === vid && fileNameKey(t.clip?.file_name) === k)
            if (had && !had.dropped_at && canAct(had)) values += labWritePasted(had.id, r.custom, true)
            continue
          }
          seen.add(k)
        }
        const p = parseClipFileName(file)
        const id = `n${Math.random().toString(36).slice(2, 8)}`
        values += labWritePasted(id, r.custom, false)
        created.push({
          ...find(vid)!, id, name: r.title, parent_task_id: vid, content_type_label: 'Reel', status: 'todo',
          task_owner_id: me.id, task_owner: me, assignee_id: null, assignee: undefined, created_at: now, updated_at: now,
          published_url: null, dropped_at: null, subtasks: [], comments: [],
          clip: { clip_no: p?.clip_no ?? null, source: p?.source ?? null, file_name: file, in_ms: p?.in_ms ?? null, out_ms: p?.out_ms ?? null, video_id: vid, created_at: now },
          attachments: r.link ? [{ id: `att-${id}`, task_id: id, filename: 'Google Drive', url: r.link, content_type: 'text/uri-list', uploaded_at: now }] : [],
        })
      }
      setTasks(ts => [...created, ...ts])
      return { success: true, created: created.map(c => ({ id: c.id })), skipped, values }
    },
    async addLink(taskId, url) {
      record('addLink', taskId, url)
      await wait()
      const e = failed('addLink') ?? (canAct(find(taskId)!) ? null : 'not_authorized')
      if (e) return { success: false, error: e }
      const a: TaskAttachment = { id: `att-${Math.random().toString(36).slice(2, 8)}`, task_id: taskId, filename: /google\.com/.test(url) ? 'Google Drive' : new URL(url).hostname, url, content_type: 'text/uri-list', uploaded_at: new Date().toISOString() }
      patch(taskId, { attachments: [...(find(taskId)!.attachments ?? []), a] })
      return { success: true }
    },
    // The board's bulk save: each clip on its own, with the same edit rule.
    async bulkUpdate(ids: string[], change: Record<string, unknown>) {
      record('bulkUpdate', ids, change)
      await wait()
      let changed = 0, refused = 0
      for (const id of ids) {
        const t = find(id)
        if (!t || !canAct(t)) { refused++; continue }
        patch(id, (change.status !== undefined ? { status: change.status } : change) as Partial<Task>)
        changed++
      }
      return { success: true, changed, refused }
    },
    // Remove a file or link: gone at once, back on Undo; the delete is recorded when committed.
    removeFile(taskId: string, attachmentId: string) {
      const t = find(taskId), gone = t?.attachments?.find(a => a.id === attachmentId)
      if (!t || !gone) return null
      patch(taskId, { attachments: (t.attachments ?? []).filter(a => a.id !== attachmentId) })
      return {
        undo: () => patch(taskId, { attachments: [...(find(taskId)!.attachments ?? []), gone] }),
        commit: async () => { record('removeAttachment', attachmentId); return { success: true } },
      }
    },
    // "+ Video" (design/video-sheet-v5.html): a new video in To do, owned by the member.
    async addVideo(name: string) {
      record('addVideo', name)
      await wait()
      const id = `v${Math.random().toString(36).slice(2, 7)}`
      const now = new Date().toISOString()
      const base = find('v1')!
      setTasks(ts => [{ ...base, id, name, status: 'todo', stage_date: now.slice(0, 10), due_date: null, task_owner_id: me.id, assignee_id: me.id, created_at: now, updated_at: now, attachments: [], clip: null, dropped_at: null, published_url: null }, ...ts])
      return { success: true, id }
    },
    async writeField(taskId: string, field: string, value: string) {
      record('writeField', taskId, field, value)
      await wait()
      return { success: true }
    },
    // The Content sheet's link actions, which the Video sheet's link columns use (design/video-sheet-v4.html).
    async setPieceLink(taskId: string, role: 'working_doc' | 'design', url: string) {
      record('setPieceLink', taskId, role, url)
      await wait()
      const others = (find(taskId)!.attachments ?? []).filter(x => x.link_role !== role)
      // Empty clears the link (nothing to parse).
      const a: TaskAttachment | null = url ? { id: `att-${Math.random().toString(36).slice(2, 8)}`, task_id: taskId, filename: new URL(url).hostname, url, content_type: 'text/uri-list', link_role: role, uploaded_at: new Date().toISOString() } : null
      patch(taskId, { attachments: a ? [...others, a] : others })
      return { success: true }
    },
    async updatePiece(taskId, p) {
      record('updatePiece', taskId, p)
      await wait()
      patch(taskId, p)
      return { success: true }
    },
    async setTags(taskId, tagIds) {
      record('setTags', taskId, tagIds)
      await wait()
      if (!canAct(find(taskId)!)) return { success: false, error: 'not_authorized' }
      patch(taskId, { tag_ids: tagIds } as Partial<Task>)
      return { success: true }
    },
    // Owner, 30 Nov 2026: delete for good — only the tasks the member may act on; the rest are refused.
    async bulkDelete(ids) {
      record('bulkDelete', ids)
      await wait()
      const e = failed('bulkDelete')
      if (e) return { success: false, changed: 0, refused: 0, error: e }
      const gone = ids.filter(id => { const t = find(id); return !!t && canAct(t) })
      setTasks(ts => ts.filter(t => !gone.includes(t.id)))
      return { success: true, changed: gone.length, refused: ids.length - gone.length }
    },
    async bulkSpace(ids, spaceId, op) {
      record('bulkSpace', ids, spaceId, op)
      await wait()
      const changed = ids.filter(id => { const t = find(id); return !!t && canAct(t) }).length
      return { success: true, changed, refused: ids.length - changed, kept: 0 }
    },
    // ── plain rows (spec 026, as the Content sheet's) ──
    async addRow({ videoId, title, anchor }) {
      record('addRow', videoId, title, anchor)
      await wait()
      const e = failed('addRow')
      if (e) return { success: false, error: e }
      const row: LineRec = { id: `l${Math.random().toString(36).slice(2, 8)}`, video_id: videoId, title, date: null, values: {} }
      const ids = orderNow(videoId)
      setLines(l => [...l, row])
      setOrder(videoId, placeIn(ids, row.id, anchor ?? null))
      return { success: true, row }
    },
    async updateRow(id, p) {
      record('updateRow', id, p)
      await wait()
      const e = failed('updateRow')
      if (e) return { success: false, error: e }
      setLines(l => l.map(x => (x.id !== id ? x : {
        ...x, ...(p.title !== undefined ? { title: p.title } : {}), ...(p.date !== undefined ? { date: p.date } : {}),
        values: Object.fromEntries(Object.entries({ ...x.values, ...(p.values ?? {}) }).filter((kv): kv is [string, string] => !!kv[1])),
      })))
      return { success: true }
    },
    async deleteRow(id) {
      record('deleteRow', id)
      await wait()
      const rec = lab.lines.find(x => x.id === id)
      if (!rec) return { success: false, error: 'not_found' }
      setLines(l => l.filter(x => x.id !== id))
      setOrder(rec.video_id, orderNow(rec.video_id).filter(x => x !== id))
      return { success: true }
    },
    async moveRow(id, to) {
      record('moveRow', id, to)
      await wait()
      const rec = lab.lines.find(x => x.id === id), t = find(id)
      const from = rec?.video_id ?? t?.parent_task_id
      if (!from) return { success: false, error: 'not_found' }
      if (t && !canAct(t)) return { success: false, error: 'not_authorized' }
      const into = orderNow(to.videoId)
      if (from !== to.videoId) {
        setOrder(from, orderNow(from).filter(x => x !== id))
        if (rec) setLines(l => l.map(x => (x.id === id ? { ...x, video_id: to.videoId } : x)))
        if (t) patch(id, asClip(t, to.videoId, new Date().toISOString()))
      }
      setOrder(to.videoId, placeIn(into, id, to.anchor ?? null))
      return { success: true }
    },
    // Make task: the plain row becomes a clip of its video, in its place.
    async makeTask(id) {
      record('makeTask', id)
      await wait()
      const rec = lab.lines.find(x => x.id === id)
      if (!rec) return { success: false, error: 'not_found' }
      const now = new Date().toISOString()
      const taskId = `n${Math.random().toString(36).slice(2, 8)}`
      const ids = orderNow(rec.video_id).map(x => (x === id ? taskId : x))
      setTasks(ts => [{
        ...find(rec.video_id)!, id: taskId, name: rec.title, parent_task_id: rec.video_id, content_type_label: 'Reel', status: 'todo',
        task_owner_id: me.id, task_owner: me, assignee_id: null, assignee: undefined, created_at: now, updated_at: now, publish_date: rec.date,
        published_url: null, dropped_at: null, subtasks: [], comments: [], attachments: [],
        clip: { clip_no: null, source: null, file_name: null, in_ms: null, out_ms: null, video_id: rec.video_id, created_at: now },
      } as Task, ...ts])
      setLines(l => l.filter(x => x.id !== id))
      setOrder(rec.video_id, ids)
      return { success: true, taskId }
    },
    // Link a task…: an existing task becomes a clip of the row's video, in the row's place.
    async linkRowTask(id, taskId) {
      record('linkRowTask', id, taskId)
      await wait()
      const rec = lab.lines.find(x => x.id === id), t = find(taskId)
      if (!rec || !t) return { success: false, error: 'not_found' }
      const ids = orderNow(rec.video_id).map(x => (x === id ? taskId : x))
      patch(taskId, asClip(t, rec.video_id, new Date().toISOString()))
      setLines(l => l.filter(x => x.id !== id))
      setOrder(rec.video_id, ids)
      return { success: true }
    },
    upload: taskId => async (file, name, onProgress) => {
      record('upload', taskId, name, file.size)
      lab.uploads.push({ name, size: file.size })
      lab.bytesRead += 1
      for (let pct = 20; pct <= 100; pct += 20) {
        await wait(80)
        if (lab.uploadFailAt && pct >= lab.uploadFailAt) {
          lab.uploadFailAt = 0
          return { ok: false, retryable: true, error: 'Connection lost' }
        }
        onProgress(Math.min(99, pct))
      }
      const a: TaskAttachment = { id: `att-${Math.random().toString(36).slice(2, 8)}`, task_id: taskId, filename: name, content_type: file.type, size_bytes: file.size, uploaded_at: new Date().toISOString() }
      patch(taskId, { attachments: [...(find(taskId)!.attachments ?? []), a] })
      onProgress(100)
      return { ok: true, attachment: a }
    },
    async drop(taskId) {
      record('drop', taskId)
      patch(taskId, { dropped_at: new Date().toISOString() })
      await wait()
      return { success: true }
    },
    async restore(taskId) {
      record('restore', taskId)
      const t = find(taskId)!
      const spent = t.dropped_at ? businessDaysBetween(new Date(t.stage_date), new Date(t.dropped_at)) : 0
      patch(taskId, { dropped_at: null, stage_date: subtractBusinessDays(new Date(), spent).toISOString().slice(0, 10) })
      await wait()
      return { success: true }
    },
  }

  const cols = useLabColumns({
    me, members: MEMBERS, lab, seed: withCols ? columnFixtures() : params.get('plain') === '1' ? { records: [], values: {} } : videoAllColumns(),
    types: ['Post', 'Video', 'Reel', 'Design', 'Story'].map(l => ({ id: l, label: l })),
  })
  const viewStore = useMemo(() => (params.get('view') === '1' ? labViewStore() : null), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <LinkedFormatsContext.Provider value={viewStore}>
    <CardFieldsProvider types={cols.types as unknown as import('@/types/index').ContentType[]} members={MEMBERS} tags={TAGS}>
    <VideoSheet
      tasks={tasks}
      lines={lines}
      order={order}
      brands={BRANDS}
      spaces={SPACES}
      fieldSystem={params.get('fs') === '1' ? { promoted: [], layouts: {}, viewKey: 'video:lab', space: null, spaces: [], library: [] } : undefined}
      me={me}
      members={MEMBERS}
      contentTypes={cols.types}
      columns={cols.bundle}
      hasStorage={storage}
      videoId={videoId}
      highlightId={rowId}
      onOpenVideo={id => { setVideoId(id); setRowId(null) }}
      onOpenTask={(id, opts) => lab.opened.push({ id, opts })}
      onView={v => lab.views.push(v)}
      query={params.get('q') ?? undefined}
      api={api}
    />
    </CardFieldsProvider>
    </LinkedFormatsContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="UTC">
    {contentView ? <ContentApp me={me} lab={lab as unknown as ContentLab} /> : <App />}
  </NextIntlClientProvider>,
)
