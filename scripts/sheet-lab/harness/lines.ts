/**
 * The lab's Video sheet copy, brought up to the live Content sheet (6 Dec 2026): rows a video holds besides
 * its clips. A plain row (spec 026) has no task yet: a title, a date, a stage as a label and its own
 * values; Make task turns it into a clip in its place. Each video keeps the order of its clips and plain
 * rows (row drag, Insert row above / below), as the Content sheet keeps its rows'. Pure.
 */
import type { Task } from '@/types/index'
import { matchesQuery, normQuery, type SheetRow } from '@/components/sheet/rows'

/** A plain row under a video. */
export interface LineRec {
  id: string
  video_id: string
  title: string
  date: string | null
  values: Record<string, string>
}

/** A new row not saved yet, beside another row (a clip's task id or a plain row's id) or at the video's end. */
export interface VideoDraft { key: string; videoId: string; anchor?: { id: string; where: 'above' | 'below' } | null }

export type VideoRow = SheetRow | { kind: 'line'; key: string; rec: LineRec; video: Task; n: number }

/** The id a row has in a video's order: a clip's task id or a plain row's id. */
export const orderId = (row: VideoRow): string | null =>
  row.kind === 'clip' ? row.task.id : row.kind === 'line' ? row.rec.id : null

/**
 * The rows with each video's plain rows and anchored drafts placed, in the video's saved order (rows not in
 * it keep clip order after the ones that are), and the rows numbered again.
 */
export function placeRows(rows: SheetRow[], o: {
  lines: LineRec[]; order: Record<string, string[]>; drafts: VideoDraft[]; query?: string
}): VideoRow[] {
  const q = normQuery(o.query)
  const out: VideoRow[] = []
  let i = 0
  while (i < rows.length) {
    const r = rows[i]
    if (r.kind !== 'video') { out.push(r); i++; continue }
    out.push(r)
    i++
    // The video's own rows up to its "+ Clip" row.
    const body: VideoRow[] = []
    while (i < rows.length && rows[i].kind !== 'video' && rows[i].kind !== 'group' && rows[i].kind !== 'add') body.push(rows[i++])
    const add = i < rows.length && rows[i].kind === 'add' ? rows[i++] : null
    if (r.collapsed) { if (add) out.push(add); continue }
    const lines: VideoRow[] = o.lines
      .filter(l => l.video_id === r.task.id && (!q || matchesQuery(l.title, q)))
      .map(rec => ({ kind: 'line', key: `l:${rec.id}`, rec, video: r.task, n: 0 }))
    const drafts = body.filter(b => b.kind === 'draft')
    const items = [...body.filter(b => b.kind !== 'draft'), ...lines]
    const saved = o.order[r.task.id] ?? []
    const at = (row: VideoRow) => { const k = orderId(row); const n = k ? saved.indexOf(k) : -1; return n < 0 ? Number.POSITIVE_INFINITY : n }
    const placed = items.map((row, n) => ({ row, n })).sort((a, b) => (at(a.row) - at(b.row)) || (a.n - b.n)).map(x => x.row)
    // A draft beside a row goes there; the rest stay at the end, before "+ Clip".
    const loose: VideoRow[] = []
    for (const d of drafts) {
      const key = d.key.slice(2)
      const anchor = o.drafts.find(x => x.key === key)?.anchor
      const k = anchor ? placed.findIndex(x => orderId(x) === anchor.id) : -1
      if (anchor && k >= 0) placed.splice(anchor.where === 'above' ? k : k + 1, 0, d)
      else loose.push(d)
    }
    out.push(...placed, ...loose)
    if (add) out.push(add)
  }
  let n = 1
  return out.map(row => (row.kind === 'add' ? row : { ...row, n: n++ }))
}

/** A video's rows in their order now, as ids (for the host to keep after a drag, an insert or Make task). */
export function videoOrder(rows: VideoRow[], videoId: string): string[] {
  return rows.filter(r => (r.kind === 'clip' || r.kind === 'line') && r.video.id === videoId).map(r => orderId(r)!).filter(Boolean)
}

/** The order with `id` taken out and put beside `anchor` (or at the end without one). */
export function placeIn(order: string[], id: string, anchor: { id: string; where: 'above' | 'below' } | null): string[] {
  const rest = order.filter(x => x !== id)
  const k = anchor ? rest.indexOf(anchor.id) : -1
  if (k < 0) return [...rest, id]
  rest.splice(anchor!.where === 'above' ? k : k + 1, 0, id)
  return rest
}

/**
 * Owner, 6 Dec 2026 ("for the Video sheet the theme = video"): Group by Stage, Assignee or Type, or None,
 * as the Content sheet groups its pieces (regroupContent): the video bands give way, and each clip or plain
 * row goes under its group (`keyOf(null)` for a plain row), numbered again. `keyOf` null: one flat list.
 */
export function regroupClips(rows: VideoRow[], keyOf: ((task: Task | null) => { key: string; label: string; order: string }) | null): VideoRow[] {
  const items = rows.filter(r => r.kind === 'clip' || r.kind === 'line')
  let n = 1
  const number = (r: VideoRow): VideoRow => ({ ...r, n: n++ } as VideoRow)
  if (!keyOf) return items.map(number)
  const groups = new Map<string, { label: string; order: string; rows: VideoRow[] }>()
  for (const r of items) {
    const k = keyOf(r.kind === 'clip' ? r.task : null)
    const g = groups.get(k.key)
    if (g) g.rows.push(r); else groups.set(k.key, { label: k.label, order: k.order, rows: [r] })
  }
  const out: VideoRow[] = []
  for (const [key, g] of [...groups.entries()].sort((a, b) => a[1].order.localeCompare(b[1].order))) {
    const count = g.rows.filter(r => r.kind !== 'clip' || !r.task.dropped_at).length
    out.push({ kind: 'group', key: `g:${key}`, label: g.label, count, n: n++ })
    out.push(...g.rows.map(number))
  }
  return out
}
