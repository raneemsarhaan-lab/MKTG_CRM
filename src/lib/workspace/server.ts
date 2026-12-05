/**
 * Spec 036 (T006, research R3–R5): the workspace copy on the server.
 *
 * - `release()`: this deploy's build id. A copy from another release is thrown away.
 * - `copyKey()`: the change number plus this process's write count, the key the copy is "at" (R3).
 * - `buildCopy(member)`: the member's whole workspace at the current key, cut into pieces with
 *   fingerprints, kept until the key moves; the fingerprint lists of the member's last 10 keys are kept to
 *   answer "what changed since" (R2).
 * - `pageData(member, scope)`: a page's data, or only a marker when the browser says it holds a copy (R4).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { loadBoardData, taskIndex, type BoardScope } from '@/lib/board-data'
import { changeVersion } from '@/lib/change-version'
import { localWrites } from '@/lib/change-signal'
import { dayDate, cairoToday } from '@/lib/due-dates'
import { split, fingerprints, pieces, type Copy } from '@/lib/workspace/pieces'

export const COPY_COOKIE = 'momentum_copy'

let releaseId: string | null = null
/** This deploy's build id ('dev' when there is none). */
export function release(): string {
  if (releaseId == null) {
    try { releaseId = readFileSync(join(process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim() || 'dev' } catch { releaseId = 'dev' }
  }
  return releaseId
}

/** The key a copy built now is at: the change number, and this process's own writes (which move it at once). */
export async function copyKey(): Promise<string> {
  return `${(await changeVersion()) ?? 'x'}|${localWrites()}`
}

type Member = Parameters<typeof loadBoardData>[0]

/** What the copy needs that the page data doesn't carry: which tasks this member follows, and the task index. */
export async function buildExtra(memberId: string) {
  const [follows, index] = await Promise.all([
    prisma.taskFollower.findMany({ where: { member_id: memberId }, select: { task_id: true } }),
    taskIndex(),
  ])
  return { follows: new Set(follows.map(f => f.task_id)), index: JSON.parse(JSON.stringify(index)) as Record<string, unknown>[] }
}

export interface Built { key: string; copy: Copy; all: Map<string, unknown>; fps: Map<string, string> }

type G = { __copyBuilt?: Map<string, Built>; __copyBuilding?: Map<string, Promise<Built>>; __copyHistory?: Map<string, { key: string; fps: Map<string, string> }[]> }
const g = globalThis as G
const built = (g.__copyBuilt ??= new Map<string, Built>())
const building = (g.__copyBuilding ??= new Map<string, Promise<Built>>())
const history = (g.__copyHistory ??= new Map<string, { key: string; fps: Map<string, string> }[]>())

/** The member's whole workspace at the current key. Built once per key; the same request twice waits for one build. */
export async function buildCopy(member: Member): Promise<Built> {
  const key = await copyKey()
  const have = built.get(member.id)
  if (have?.key === key) return have
  const tag = `${member.id}@${key}`
  let job = building.get(tag)
  if (!job) {
    job = (async () => {
      const [all, extra] = await Promise.all([loadBoardData(member, { scope: 'all' }), buildExtra(member.id)])
      const copy = split(JSON.parse(JSON.stringify(all)), extra)
      const b: Built = { key, copy, all: pieces(copy), fps: fingerprints(copy) }
      built.set(member.id, b)
      const h = history.get(member.id) ?? []
      if (!h.some(x => x.key === key)) h.push({ key, fps: b.fps })
      history.set(member.id, h.slice(-10))
      return b
    })().finally(() => building.delete(tag))
    building.set(tag, job)
  }
  return job
}

/** The fingerprints of the member's copy at a key built recently, or null when it's not remembered. */
export function fingerprintsAt(memberId: string, key: string): Map<string, string> | null {
  return history.get(memberId)?.find(x => x.key === key)?.fps ?? null
}

/** A page in copy mode: no tasks, only what the browser needs to build the page from its copy. */
export interface CopyPage {
  copyPage: 1
  scope: BoardScope
  /** The key the server is at now; the browser brings its copy up to it. */
  at: string
  release: string
  member: string
  today: Date
}

/** Does the browser say it holds a copy for this member and release? */
export async function browserHasCopy(memberId: string): Promise<boolean> {
  const v = (await cookies()).get(COPY_COOKIE)?.value
  return v === `${memberId}.${release()}`
}

/**
 * A page's board data: only a marker when the browser holds a copy for this member and release, otherwise
 * `loadBoardData` as before. Pages without tasks (a brand's Settings) always load as before.
 */
export async function pageData(member: Member, opts: { scope: BoardScope; withTasks?: boolean }) {
  if (opts.withTasks !== false && (await browserHasCopy(member.id))) {
    const page: CopyPage = { copyPage: 1, scope: opts.scope, at: await copyKey(), release: release(), member: member.id, today: dayDate(cairoToday()) }
    return page
  }
  return loadBoardData(member, opts)
}
