/**
 * What the Sheets screens need from the server (spec 013 contracts/server.md),
 * as one object. The app passes the real actions (`api.ts`); the lab passes a
 * stub, so every screen can be checked without a database.
 */
import type { FolderSummary, FormatWrite, SheetChanges, SheetDoc, SheetExtras, SheetSummary, TabColor, ViewWrite } from '@/types/index'

export type Fail = { success: false; error: string }
export type Ok<T = object> = ({ success: true } & T) | Fail

export interface SheetsApi {
  listFolders(): Promise<Ok<{ folders: FolderSummary[]; pins: string[] }>>
  createFolder(name: string, opts?: { sheetPattern?: string }): Promise<Ok<{ folderId: string; sheetId: string }>>
  renameFolder(id: string, name: string): Promise<Ok<{ name: string }>>
  deleteFolder(id: string): Promise<Ok>
  setPins(ids: string[]): Promise<Ok<{ pins: string[] }>>
  listSheets(folderId: string): Promise<Ok<{ sheets: SheetSummary[] }>>
  createSheet(folderId: string, opts?: { before?: string | null; after?: string | null; pattern?: string }): Promise<Ok<{ sheet: SheetSummary }>>
  loadSheet(id: string): Promise<Ok<{ doc: SheetDoc; sheet: SheetSummary }>>
  applySheetChanges(id: string, changes: SheetChanges): Promise<Ok<{ updatedAt: string; skipped: { rowId?: string; colId?: string; reason: string }[]; positions?: { rows?: { id: string; position: number }[]; cols?: { id: string; position: number }[] }; replaced?: { rowId: string; colId: string; theirs: string; by: string | null }[] }>>
  renameSheet(id: string, name: string): Promise<Ok<{ name: string }>>
  deleteSheets(ids: string[]): Promise<Ok<{ deleted: string[] }>>
  moveSheets(ids: string[], folderId: string, beforeId: string | null, copy: boolean, opts?: { pattern?: string }): Promise<Ok<{ sheets: SheetSummary[] }>>
  colorSheets(ids: string[], color: TabColor | null): Promise<Ok>
  protectSheet(id: string, on: boolean): Promise<Ok<{ protectedBy: string | null }>>
  hideSheets(ids: string[], hidden: boolean): Promise<Ok>
  reorderSheets(folderId: string, ids: string[]): Promise<Ok>
  // ── spec 015 ──
  /** Spec 037 (US4): sortView is this person's own sort on the sheet and whether they may save it (absent in labs). */
  /** Spec 037 (US4): a Content-look sheet's sort — this person's own change (null drops it), or Save view for everyone. */
  saveSheetSort?(sheetId: string, sort: import('@/types/index').SortKey[] | null): Promise<{ success: boolean }>
  saveSheetSortForAll?(sheetId: string, sort: import('@/types/index').SortKey[]): Promise<{ success: boolean }>
  loadLinkedSheetExtras(sheetId: string): Promise<Ok<{ extras: SheetExtras; sheetId: string; sortView?: { unsaved: import('@/types/index').SortKey[] | null; maySave: boolean } }>>
  applyLinkedFormats(sheetId: string, changes: { formats?: FormatWrite[]; rules?: SheetChanges['rules']; view?: Pick<ViewWrite, 'filter' | 'sort' | 'filterArea' | 'groupBy' | 'words' | 'show' | 'colFields'> }): Promise<Ok<{ updatedAt: string }>>
  // ── spec 016 ──
  linkColumn: typeof import('@/actions/sheet-links').linkColumn
  resolveTaskCells: typeof import('@/actions/sheet-links').resolveTaskCells
  writeTaskFields: typeof import('@/actions/sheet-links').writeTaskFields
  refreshTaskFields: typeof import('@/actions/sheet-links').refreshTaskFields
  taskValues: typeof import('@/actions/sheet-links').taskValues
  searchTasks: typeof import('@/actions/sheet-links').searchTasks
  linkChoices: typeof import('@/actions/sheet-links').linkChoices
  createTasksForRows: typeof import('@/actions/sheet-links').createTasksForRows
  createRowTask: typeof import('@/actions/sheet-links').createRowTask
  undoRowTask: typeof import('@/actions/sheet-links').undoRowTask
  rowTaskPlaces: typeof import('@/actions/sheet-links').rowTaskPlaces
  /** Spec 019: + Theme from a team sheet (the Content sheet's own action; admins only). */
  addTheme: typeof import('@/actions/content').addTheme
}
