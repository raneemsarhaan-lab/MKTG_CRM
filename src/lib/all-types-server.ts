/**
 * Spec 033 (US3): a task field switched to "All types" applies to every task type through optional
 * links marked via_all_types. Server-side helpers for the field actions and for making a new type.
 */
import type { Prisma, PrismaClient } from '@prisma/client'

type Db = Prisma.TransactionClient | PrismaClient

/** Optional links from every type (or the given ones) to these fields, where none exist yet. */
export async function linkAllTypes(db: Db, fieldIds: string[], typeLabels?: string[]): Promise<void> {
  if (!fieldIds.length) return
  const fields = await db.taskField.findMany({ where: { id: { in: fieldIds } }, select: { id: true, position: true } })
  const types = typeLabels ?? (await db.contentType.findMany({ select: { label: true } })).map(t => t.label)
  await db.taskTypeField.createMany({
    data: types.flatMap(type_label => fields.map(f => ({ type_label, field_id: f.id, required_from: null, position: f.position, via_all_types: true }))),
    skipDuplicates: true,
  })
}

/** Spec 033: the fields switched to "All types", for a new type to pick up. */
export async function allTypesFieldIds(db: Db): Promise<string[]> {
  const rows = await db.taskField.findMany({ where: { retired_at: null }, select: { id: true, options: true } })
  return rows.filter(r => (r.options as Record<string, unknown> | null)?.all_types === true).map(r => r.id)
}


/** A new content type picks up every "All types" field (optional). */
export async function linkNewType(db: Db, typeLabel: string): Promise<void> {
  await linkAllTypes(db, await allTypesFieldIds(db), [typeLabel])
}
