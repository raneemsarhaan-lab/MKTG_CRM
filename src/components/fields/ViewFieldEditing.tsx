'use client'

/**
 * Owner, 30 Nov 2026 (part 3): a List or Calendar edits a task's fields in place, as a board card does. This gives
 * the view what the card editor needs: the page's field data (types, people, tags, themes, custom fields and
 * their values) and the editor itself. A view already inside a board (KanbanBoard) has both.
 */
import type { ReactNode } from 'react'
import { CardFieldsProvider } from '@/components/fields/CardFields'
import { CardEditProvider } from '@/components/fields/CardEditor'
import { ThemeEditProvider } from '@/components/content/ThemeEditProvider'
import type { BoardData } from '@/components/views/types'

export function ViewFieldEditing({ data, spaceId = null, children }: { data: BoardData; spaceId?: string | null; children: ReactNode }) {
  return (
    <CardFieldsProvider fields={data.taskFields} links={data.typeFields} values={data.fieldValues} types={data.contentTypes} members={data.members}
      tags={data.tags} spaces={data.spaces} viewSpaceId={spaceId} promoted={data.standardFields} themes={data.themes}>
      {/* Spec 035: Edit theme… from List and Calendar rows and List headings. */}
      <ThemeEditProvider themes={[...data.themes, ...(data.tabThemes ?? [])]} members={data.members} me={{ id: data.currentUser.id, access: data.currentUser.access }}>
        <CardEditProvider brands={data.brands}>{children}</CardEditProvider>
      </ThemeEditProvider>
    </CardFieldsProvider>
  )
}
