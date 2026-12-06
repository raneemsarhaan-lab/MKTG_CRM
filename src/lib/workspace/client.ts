/**
 * Spec 036 (T008, research R2–R7): the workspace copy in the browser.
 *
 * The copy lives in memory for this tab and in IndexedDB (`momentum-copy`) for the next visit. It is only
 * ever changed with what the server sent (constitution §VI, 4.3.0). It is brought up to date:
 * - when a page arrives at another key: a navigation, the refresh after the member's own change, or the
 *   refresh a board makes when the pulse reports a colleague's change (held while someone types, as before);
 * - when it is read back from storage (always, by fingerprints).
 *
 * The cookie `momentum_copy=<member>.<release>` tells the server the browser holds a usable copy, so pages
 * come without tasks. Any failure (storage blocked, a read or sync that fails) means "no copy": the cookie
 * goes, and pages load from the server as before.
 */
import { fromPieces, type Copy } from '@/lib/workspace/pieces'

const DB = 'momentum-copy'
const COOKIE = 'momentum_copy'

export interface CopyState {
  member: string
  release: string
  at: string
  copy: Copy
  fps: Map<string, string>
  /** Moves on every change, so pages rebuild. */
  rev: number
}

type Answer = { release: string; at: string; member: string; full: boolean; pieces: [string, string, unknown][]; gone: string[] } | { needFingerprints: true }

let state: CopyState | null = null
let fromStorage = false
const listeners = new Set<() => void>()
let syncing: Promise<void> | null = null
let again = false
let broken = false

export const copyState = () => state

/**
 * The keys this tab's copy has been at. A page whose key is among them can be built from the copy as it is
 * (the copy is at that point or later); any other page waits for one sync before it is first shown.
 */
const seenKeys = new Set<string>()
const sawKey = (at: string) => { if (seenKeys.size > 200) seenKeys.clear(); seenKeys.add(at) }
export const copyHasBeenAt = (at: string) => seenKeys.has(at)
export function onCopyChange(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn) } }
const notify = () => { for (const fn of listeners) { try { fn() } catch { /* a page's own problem */ } } }

// ---- the cookie ----------------------------------------------------------------------------------------
function setCookie(member: string, release: string) {
  try { document.cookie = `${COOKIE}=${member}.${release}; path=/; max-age=31536000; samesite=lax` } catch { /* no cookies, no copy mode */ }
}
function clearCookie() {
  try { document.cookie = `${COOKIE}=; path=/; max-age=0; samesite=lax` } catch { /* nothing to clear */ }
}

// ---- IndexedDB -----------------------------------------------------------------------------------------
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'))
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      const db = r.result
      if (!db.objectStoreNames.contains('pieces')) db.createObjectStore('pieces')
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta')
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('blocked'))
  })
}
const done = (t: IDBTransaction) => new Promise<void>((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error) })
const req = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })

type Meta = { member: string; release: string; at: string }

async function readStored(): Promise<{ meta: Meta; entries: [string, { fp: string; v: unknown }][] } | null> {
  const db = await open()
  try {
    const t = db.transaction(['pieces', 'meta'], 'readonly')
    const [meta, keys, values] = await Promise.all([
      req(t.objectStore('meta').get('meta') as IDBRequest<Meta | undefined>),
      req(t.objectStore('pieces').getAllKeys()),
      req(t.objectStore('pieces').getAll() as IDBRequest<{ fp: string; v: unknown }[]>),
    ])
    if (!meta || keys.length !== values.length) return null
    return { meta, entries: keys.map((k, i) => [String(k), values[i]]) }
  } finally { db.close() }
}

async function writeStored(meta: Meta, put: [string, string, unknown][], gone: string[], full: boolean) {
  const db = await open()
  try {
    const t = db.transaction(['pieces', 'meta'], 'readwrite')
    const ps = t.objectStore('pieces')
    if (full) ps.clear()
    for (const id of gone) ps.delete(id)
    for (const [id, fp, v] of put) ps.put({ fp, v }, id)
    t.objectStore('meta').put(meta, 'meta')
    await done(t)
  } finally { db.close() }
}

/** Delete the copy: memory, storage and cookie (sign-out, another member, a copy that can't be used). */
export async function wipeCopy(): Promise<void> {
  state = null
  fromStorage = false
  clearCookie()
  try {
    await new Promise<void>(resolve => {
      if (typeof indexedDB === 'undefined') return resolve()
      const r = indexedDB.deleteDatabase(DB)
      r.onsuccess = r.onerror = r.onblocked = () => resolve()
    })
  } catch { /* nothing stored */ }
  notify()
}

// ---- sync ----------------------------------------------------------------------------------------------
async function post(body: unknown): Promise<Answer> {
  const r = await fetch('/api/workspace/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'same-origin' })
  if (!r.ok) throw new Error(`sync ${r.status}`)
  return r.json()
}

function apply(a: Exclude<Answer, { needFingerprints: true }>) {
  const prev = state && state.member === a.member && state.release === a.release && !a.full ? state : null
  if (!prev && !a.full) throw new Error('a change without a copy')
  if (prev && prev.at === a.at && !a.pieces.length && !a.gone.length) { sawKey(a.at); return false }
  const fps = prev ? new Map(prev.fps) : new Map<string, string>()
  const entries = new Map<string, unknown>()
  if (prev) {
    for (const [k, v] of Object.entries(prev.copy.lists)) entries.set(`l:${k}`, v)
    for (const [k, v] of prev.copy.tasks) entries.set(`t:${k}`, v)
  }
  for (const id of a.gone) { entries.delete(id); fps.delete(id) }
  for (const [id, fp, v] of a.pieces) { entries.set(id, v); fps.set(id, fp) }
  state = { member: a.member, release: a.release, at: a.at, copy: fromPieces(entries), fps, rev: (state?.rev ?? 0) + 1 }
  sawKey(a.at)
  return true
}

async function syncOnce(member: string) {
  let a: Answer
  if (!state || state.member !== member) a = await post({})
  else if (fromStorage) a = await post({ release: state.release, have: Object.fromEntries(state.fps) })
  else {
    a = await post({ release: state.release, at: state.at })
    if ('needFingerprints' in a) a = await post({ release: state.release, have: Object.fromEntries(state.fps) })
  }
  if ('needFingerprints' in a) throw new Error('no answer')
  if (a.member !== member) { await wipeCopy(); return }
  const changed = apply(a)
  fromStorage = false
  if (changed || a.full) notify()
  try {
    await writeStored({ member: a.member, release: a.release, at: a.at }, a.pieces, a.gone, a.full)
    setCookie(a.member, a.release)
  } catch {
    // Storage refused: keep the copy for this tab, but pages must keep coming with their tasks.
    clearCookie()
  }
}

/** Bring the copy up to the server's latest. Calls while one runs make one more run after it. */
export function syncCopy(member: string): Promise<void> {
  if (broken) return Promise.resolve()
  if (syncing) { again = true; return syncing }
  syncing = (async () => {
    try {
      do { again = false; await syncOnce(member) } while (again)
    } catch {
      // The page keeps working; the next pulse or page tries again.
    } finally { syncing = null }
  })()
  return syncing
}

/** The member's copy, from memory or read back from storage; null when there is none to use. */
let reading: Promise<CopyState | null> | null = null
export function readCopy(member: string, release: string): Promise<CopyState | null> {
  if (state && state.member === member && state.release === release) return Promise.resolve(state)
  reading ??= (async () => {
    try {
      const stored = await readStored()
      if (!stored) return null
      if (stored.meta.member !== member) { await wipeCopy(); return null }
      if (stored.meta.release !== release) return null
      const fps = new Map<string, string>()
      for (const [id, p] of stored.entries) fps.set(id, p.fp)
      state = { member, release, at: stored.meta.at, copy: fromPieces(stored.entries.map(([id, p]) => [id, p.v])), fps, rev: (state?.rev ?? 0) + 1 }
      fromStorage = true
      sawKey(stored.meta.at)
      notify()
      // A copy read back is always checked once, by fingerprints (another tab may have saved part of it).
      void syncCopy(member)
      return state
    } catch {
      return null
    } finally { reading = null }
  })()
  return reading
}

/**
 * A page came with its tasks (the browser had no copy). Once the page is idle, read the copy back or
 * fetch one, so the next pages come without tasks. Resolves true once the copy is saved and the cookie set
 * (only for the call that started it).
 */
let started = false
export function startCopy(member: string): Promise<boolean> {
  if (started || broken || typeof window === 'undefined') return Promise.resolve(false)
  started = true
  const go = async () => {
    try {
      const stored = await readStored().catch(() => null)
      if (stored && stored.meta.member !== member) await wipeCopy()
      else if (stored && !state) {
        const fps = new Map<string, string>()
        for (const [id, p] of stored.entries) fps.set(id, p.fp)
        state = { member, release: stored.meta.release, at: stored.meta.at, copy: fromPieces(stored.entries.map(([id, p]) => [id, p.v])), fps, rev: 1 }
        fromStorage = true
        sawKey(stored.meta.at)
      }
    } catch { /* fetch a fresh one */ }
    await syncCopy(member)
    return !!state && state.member === member && document.cookie.includes(`${COOKIE}=${member}.`)
  }
  return new Promise(resolve => {
    const run = () => { go().then(resolve, () => resolve(false)) }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 })
    else setTimeout(run, 1500)
  })
}

/** The copy can't be used on this device: stop trying for this tab, and load pages from the server. */
export function giveUpCopy() {
  broken = true
  clearCookie()
}
