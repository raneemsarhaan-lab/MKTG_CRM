/**
 * Spec 036 (T003, research R1–R2): the workspace copy as pieces.
 *
 * A copy is everything `loadBoardData(member, { scope: 'all' })` returns, cut into:
 * - one piece per task, `t:<id>`: the slim task and everything kept per task (its Space rows, sub-stages,
 *   field values, sheet values, row heights, this member's put-off, whether this member follows it, and its
 *   task-index row);
 * - one piece per other key, `l:<key>` (members, brands, content rows, this member's inbox settings…).
 *
 * Each piece has a fingerprint: a hash of its JSON. Two copies differ exactly where fingerprints differ.
 * Used by the server (to build and compare) and by the browser (to keep and rebuild pages).
 */

/** A task's piece. Short keys: the copy travels and is stored. */
export interface TaskPiece {
  t: Record<string, unknown>
  /** Its Space rows: [space id, added via]. */
  ts?: [string, string][]
  /** Its sub-stages. */
  ss?: { space_id: string; space_stage_id: string; stage_id: string }[]
  /** Its field values. */
  fv?: { field_id: string; value: unknown }[]
  /** Its sheet values, by column. */
  sv?: Record<string, string>
  /** Its row heights, by sheet. */
  rh?: Record<string, number>
  /** This member's put-off, until. */
  sz?: string
  /** This member follows it. */
  fo?: 1
  /** Its task-index row (spec 034 T011). */
  ix?: Record<string, unknown>
}

export interface Copy {
  lists: Record<string, unknown>
  tasks: Map<string, TaskPiece>
}

/** Keys that are rebuilt per page, or kept per task, and so are not list pieces. */
export const PER_PAGE_KEYS = new Set(['initialTasks', 'taskSpaces', 'taskSpaceStages', 'fieldValues', 'sheetValues', 'linkedRowHeights', 'taskIndex', 'scope', 'today', 'changeVersion'])

type Row = Record<string, unknown>

/** Cut a whole-workspace board data (already through JSON) into pieces. */
export function split(all: Row, extra: { follows: Set<string>; index: Row[] }): Copy {
  const tasks = new Map<string, TaskPiece>()
  for (const t of all.initialTasks as Row[]) tasks.set(t.id as string, { t })
  const at = (id: unknown) => tasks.get(id as string)
  const packed = all.taskSpaces as { packed?: 1; spaces: string[]; vias: string[]; t: string[]; s: number[]; v: number[] } | Row[]
  if (packed && !Array.isArray(packed) && packed.packed === 1) {
    packed.t.forEach((id, i) => { const p = at(id); if (p) (p.ts ??= []).push([packed.spaces[packed.s[i]], packed.vias[packed.v[i]]]) })
  } else {
    for (const r of (packed ?? []) as Row[]) { const p = at(r.task_id); if (p) (p.ts ??= []).push([r.space_id as string, r.added_via as string]) }
  }
  for (const r of all.taskSpaceStages as Row[]) { const p = at(r.task_id); if (p) (p.ss ??= []).push({ space_id: r.space_id as string, space_stage_id: r.space_stage_id as string, stage_id: r.stage_id as string }) }
  for (const r of all.fieldValues as Row[]) { const p = at(r.task_id); if (p) (p.fv ??= []).push({ field_id: r.field_id as string, value: r.value }) }
  for (const [col, byTask] of Object.entries(all.sheetValues as Record<string, Record<string, string>>)) {
    for (const [id, v] of Object.entries(byTask)) { const p = at(id); if (p) (p.sv ??= {})[col] = v }
  }
  const heights = all.linkedRowHeights as { byKey: Record<string, Record<string, number>> }
  for (const [kind, byTask] of Object.entries(heights.byKey)) {
    for (const [id, h] of Object.entries(byTask)) { const p = at(id); if (p) (p.rh ??= {})[kind] = h }
  }
  const inbox = all.inbox as Row & { snoozes: Record<string, string> }
  for (const [id, until] of Object.entries(inbox.snoozes)) { const p = at(id); if (p) p.sz = until }
  for (const id of extra.follows) { const p = at(id); if (p) p.fo = 1 }
  for (const r of extra.index) { const p = at(r.id); if (p) p.ix = r }
  const lists: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(all)) if (!PER_PAGE_KEYS.has(k)) lists[k] = k === 'inbox' ? { ...inbox, snoozes: {} } : v
  return { lists, tasks }
}

/** Piece ids: `t:<task id>` and `l:<key>`. */
export const taskPieceId = (id: string) => `t:${id}`
export const listPieceId = (k: string) => `l:${k}`

/** Every piece of a copy, by id. */
export function pieces(copy: Copy): Map<string, unknown> {
  const out = new Map<string, unknown>()
  for (const [k, v] of Object.entries(copy.lists)) out.set(listPieceId(k), v)
  for (const [id, p] of copy.tasks) out.set(taskPieceId(id), p)
  return out
}

/** A copy from pieces by id. */
export function fromPieces(all: Iterable<[string, unknown]>): Copy {
  const copy: Copy = { lists: {}, tasks: new Map() }
  for (const [id, v] of all) {
    if (id.startsWith('t:')) copy.tasks.set(id.slice(2), v as TaskPiece)
    else if (id.startsWith('l:')) copy.lists[id.slice(2)] = v
  }
  return copy
}

/** cyrb53: a fast 53-bit string hash (public domain, bryc). 11 characters in base 36. */
export function fingerprint(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** Every piece's fingerprint, by id. */
export function fingerprints(copy: Copy): Map<string, string> {
  const out = new Map<string, string>()
  for (const [id, v] of pieces(copy)) out.set(id, fingerprint(JSON.stringify(v)))
  return out
}
