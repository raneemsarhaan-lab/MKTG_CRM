/**
 * The sheet's host contract (spec 008 contracts/sheet-ui.md §2).
 *
 * KanbanBoard supplies all of it in the app; the lab supplies stubs with the
 * same shape. Every `api` call updates the host's shared task state
 * optimistically, so the sheet keeps no copy of task data.
 */
import type { Member, MoveTaskResult, StageId, Task, BoardView, SLAConfig, ContentTheme } from '@/types/index'
import type { UploadFn } from '@/components/kanban/attachments/useUploadQueue'
import type { PasteTarget, PasteValueColumn } from '@/lib/sheet-columns'
import type { BulkPatch } from '@/components/kanban/BulkBar'

export type Result = { success: boolean; error?: string }

export interface SheetTaskPatch {
  name?: string
  assignee_id?: string
  content_type_label?: string
  /** Owner, 26 Nov 2026: set from the Brand cell; '' clears it. */
  brand_id?: string
  /** Owner, 26 Nov 2026: every field is editable in the sheet. */
  task_owner_id?: string
  priority?: import('@/types/index').Priority
  due_date?: string | null
  start_date?: string | null
}
export interface SheetClipPatch {
  clip_no?: number | null
  source?: string | null
  file_name?: string | null
  in_ms?: number | null
  out_ms?: number | null
  published_url?: string | null
}
export interface SheetClipRow {
  title: string; file_name?: string | null; link?: string | null
  /** Custom column values by column id (spec 010); re-parsed on the server. */
  custom?: Record<string, string>
}
export interface AddClipsResult extends Result { created?: { id: string }[]; skipped?: string[]; values?: number }

/** The sheet's columns, as a paste sees them (spec 010 FR-050–FR-052). */
export interface PasteColumns {
  targets: PasteTarget[]
  values: PasteValueColumn[]
  /** Adds a Text column; an error message, or null when it worked. */
  addColumn(name: string): Promise<string | null>
}

export interface SheetApi {
  /** The board's own move: optimistic, rollback, refresh, celebration. */
  move(taskId: string, to: StageId): Promise<MoveTaskResult>
  update(taskId: string, patch: SheetTaskPatch): Promise<Result>
  updateClip(taskId: string, patch: SheetClipPatch): Promise<Result>
  addClips(videoId: string, rows: SheetClipRow[]): Promise<AddClipsResult>
  addLink(taskId: string, url: string): Promise<Result>
  upload(taskId: string): UploadFn
  drop(taskId: string): Promise<Result>
  restore(taskId: string): Promise<Result>
  /** A board field of a clip, from a column linked to it (design/video-sheet-v5.html). */
  writeField?(taskId: string, field: string, value: string): Promise<Result>
  /**
   * Remove a clip's file or link: it leaves the sheet at once; `commit` sends the
   * delete (the board's own), `undo` puts it back. The sheet commits once its
   * Undo message has gone.
   */
  removeFile?(taskId: string, attachmentId: string): { undo(): void; commit(): Promise<Result> } | null
  /** The board's bulk save (design/video-sheet-bulk-bar.html): every clip at once, with the board's rules. */
  bulkUpdate?(taskIds: string[], patch: BulkPatch): Promise<{ success: boolean; changed: number; refused: number; handoff?: number; error?: string }>
  /** Owner, 30 Nov 2026: the bulk bar's Space choice — add the selected tasks to a Space, or take them off it. */
  bulkSpace?(taskIds: string[], spaceId: string, op: 'add' | 'remove'): Promise<{ success: boolean; changed: number; refused: number; kept: number; error?: string }>
  /** Owner, 30 Nov 2026: delete tasks for good (only those the member may delete; the rest are counted as refused). */
  bulkDelete?(taskIds: string[]): Promise<{ success: boolean; changed: number; refused: number; error?: string }>
  /** "+ Video": a new video, ready for clips. */
  addVideo?(name: string): Promise<Result & { id?: string }>
  /** Spec 013 FR-044: a row's height on a linked sheet, shared by the team (null: the default). Spec 032 (T029): any board sheet's key. */
  setRowHeights?(kind: 'linked_content' | 'linked_video' | `tasks:${string}`, entries: { taskId: string; height: number | null }[]): Promise<Result>
}

export interface VideoSheetProps {
  /** Spec 022 (US4): the linked Space's stages. */
  stages?: import('@/components/spaces/useSpaceStages').SpaceStagesApi | null
  /** Every task, dropped ones included: the sheet filters. */
  tasks: Task[]
  me: Member
  members: Member[]
  contentTypes: { id: string; label: string }[]
  hasStorage: boolean
  /** One video's sheet, or null for every video with clips. */
  videoId: string | null
  /** A row to scroll to and highlight (?row=). */
  highlightId: string | null
  onOpenVideo(id: string | null): void
  onOpenTask(id: string, opts?: { previewId?: string }): void
  /** The toolbar's Board | Sheet switch. */
  onView(view: BoardView): void
  /** The header's search (spec 011 R6): narrows rows by title. */
  query?: string
  api: SheetApi
  /** The sheet's shaped columns and custom values (spec 010). */
  columns: ColumnsBundle
  /** Spec 013: saved row heights by task id. */
  rowHeights?: Record<string, number>
  /** Each stage's time limit by content type, for In stage (business days). */
  slaConfig?: SLAConfig
  /** Themes, for columns linked to Theme or Pillar. */
  themes?: ContentTheme[]
}

// ─── Sheet columns (spec 010) ─────────────────────────────────────────────────
import type { ChoiceOption, ColumnKind, SheetColumnRecord, SheetId, SheetValues } from '@/types/index'

export interface ColumnInput {
  name: string
  kind: ColumnKind
  options?: Partial<ChoiceOption>[]
  before?: string
  after?: string
  set?: string
}
export interface ColumnPatch {
  name?: string
  kind?: ColumnKind
  options?: Partial<ChoiceOption>[]
  replace?: Record<string, string | null>
}
/** The host's column calls: optimistic where the change is known, then the server decides. */
export interface ColumnsApi {
  add(sheet: SheetId, input: ColumnInput): Promise<Result & { column?: SheetColumnRecord }>
  rename(sheet: SheetId, key: string, name: string | null): Promise<Result>
  move(sheet: SheetId, key: string, before: string | null): Promise<Result>
  setShown(sheet: SheetId, key: string, set: string, shown: boolean): Promise<Result>
  resize(sheet: SheetId, key: string, width: number): Promise<Result>
  update(id: string, patch: ColumnPatch): Promise<Result & { cleared?: number }>
  remove(id: string): Promise<Result & { values?: number }>
  restore(id: string): Promise<Result>
  setValue(columnId: string, taskId: string, raw: string): Promise<Result & { value?: string }>
  /** Admins: a new content type from a Type cell, starting with Post's deadlines. */
  addContentType(label: string): Promise<Result & { label?: string }>
}
/** What a sheet needs to shape its columns. */
export interface ColumnsBundle {
  records: SheetColumnRecord[]
  values: SheetValues
  api: ColumnsApi
  /** Spec 021: what Task link fields pick from and create in, when the host has it. */
  taskLinks?: import('./LinkTaskPicker').TaskLinkCtx
}
