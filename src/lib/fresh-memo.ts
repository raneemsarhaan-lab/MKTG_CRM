/**
 * Spec 034 (R10): keep a server-side copy in memory until the data changes.
 *
 * A copy is reused while three things hold: the boards' change number (src/lib/change-version.ts) is
 * the same, this process has made no write since (src/lib/change-signal.ts `localWrites`), and it is
 * younger than `maxAgeMs`. The change number covers other processes and colleagues' writes; the local
 * counter covers this process's own writes at once (the change number moves 400 ms after a write); the
 * age covers tables neither watches. With no change number (null), nothing is reused.
 *
 * Server-only. One copy per name, per process.
 */
import { changeVersion } from '@/lib/change-version'
import { localWrites } from '@/lib/change-signal'

type Entry<T> = { key: string; at: number; value: Promise<T> }
const g = globalThis as { __momentumMemo?: Map<string, Entry<unknown>> }
const store = (g.__momentumMemo ??= new Map())

const recent = globalThis as { __momentumVersionAt?: { at: number; writes: number; v: Promise<string | null> } }
/** The boards' change number, read at most once per 250 ms (and again at once after this process writes). */
export function versionNow(): Promise<string | null> {
  const r = recent.__momentumVersionAt
  if (r && Date.now() - r.at < 250 && r.writes === localWrites()) return r.v
  const v = changeVersion().catch(() => null)
  recent.__momentumVersionAt = { at: Date.now(), writes: localWrites(), v }
  return v
}

/** The current freshness key: the change number and this process's write count, or null when unknown. */
export async function freshnessKey(): Promise<string | null> {
  const v = await versionNow()
  return v === null ? null : `${v}|${localWrites()}`
}

/** `load()` once per freshness key (and at most every `maxAgeMs`); concurrent callers share one load. */
export async function freshMemo<T>(name: string, load: () => Promise<T>, maxAgeMs = 60_000): Promise<T> {
  const key = await freshnessKey()
  const hit = store.get(name) as Entry<T> | undefined
  if (key !== null && hit && hit.key === key && Date.now() - hit.at < maxAgeMs) return hit.value
  const value = load()
  if (key !== null) {
    store.set(name, { key, at: Date.now(), value })
    // A failed load is never kept.
    value.catch(() => { if (store.get(name)?.value === value) store.delete(name) })
  }
  return value
}

/** Run `fn` at most once per freshness key (always when the key is unknown). */
export async function oncePerChange(name: string, fn: () => Promise<void>): Promise<void> {
  const key = await freshnessKey()
  const done = store.get(`once:${name}`) as Entry<void> | undefined
  if (key !== null && done && done.key === key) return done.value
  const value = fn()
  // Running fn may itself write (and move the key); remember the key it ran for, then the key after it.
  if (key !== null) store.set(`once:${name}`, { key, at: Date.now(), value })
  await value
  if (key !== null) {
    const after = await freshnessKey()
    if (after !== null) store.set(`once:${name}`, { key: after, at: Date.now(), value: Promise.resolve() })
  }
}
