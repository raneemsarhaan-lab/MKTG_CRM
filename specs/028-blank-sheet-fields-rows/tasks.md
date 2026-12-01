# Tasks: Blank sheets — fields without linking, and Create task per row

**Input**: `specs/028-blank-sheet-fields-rows/` (spec, plan, research, data model, contracts, quickstart)
**Design**: `design/028-blank-sheet-fields-rows.html` (approved 1 Dec 2026)
**Tests**: the running-app check `scripts/spreadsheet-lab/realapp/blank-fields.cjs` (requested by the quickstart).

## Phase 1: Foundation

- [X] T001 Add `from_sheet_id`, `from_row_id`, `from_sheet_name` (nullable, no foreign keys) to `Task` in `prisma/schema.prisma`
- [X] T002 [P] `SheetTaskMap.taskCol: string | null`; `TaskField` adds `` `f:${string}` ``; `Task.from_sheet` in `src/types/index.ts`
- [X] T003 [P] Map `from_sheet` in `src/lib/mappers.ts`
- [X] T004 `cleanMap` accepts no Task column and library fields; `libFieldId`, `libCell`, `libInput`, `MULTI_SEP` in `src/lib/sheet-links.ts`
- [X] T005 `linkedTasks` reads library field values and which types carry them in `src/lib/sheet-links-server.ts`
- [X] T006 Sheet load reads rows' tasks from `sheet_rows.task_id` with or without a map in `src/actions/sheets.ts`
- [X] T007 `RowTasksChange` rows carry `made` through undo in `src/lib/sheet-undo.ts`

## Phase 2: US1 — fields without linking (P1)

- [X] T008 [US1] `linkChoices` returns the field library in `src/actions/sheet-links.ts`
- [X] T009 [US1] `writeOne` / `writeTaskFields` route `f:<id>` to `setFieldValue`; `refreshTaskFields`, `taskValues` and `createTasksForRows` work with no Task column, in `src/actions/sheet-links.ts`
- [X] T010 [US1] `useTaskLinks`: `shown` for plain rows, `fieldText`, `isHeading`, `rowTitle`, `applyRouted` (plain-row library values read by the field's rules), `addField` with no map, null Task column everywhere, in `src/components/sheets/links/useTaskLinks.tsx`
- [X] T011 [P] [US1] Library field looks and controls (`LibValue`, `LibEditor`, `LIB_CONTROL_KINDS`, ☰ icon) in `src/components/sheets/links/FieldCells.tsx`
- [X] T012 [P] [US1] ＋ and ⚙ Fields: Board fields / Library fields / Regular, no "link first" (`fieldLabel`) in `src/components/sheets/links/FieldsPanel.tsx`
- [X] T013 [US1] Blank sheet: no `askLink` in `addFieldAtEnd`, "Use this column for a task field" on any sheet, plain-row controls (`FieldEditor` with the row's own value and every stage), headings row with linked first rows, in `src/components/sheets/BlankSheet.tsx`
- [X] T014 [P] [US1] Strings in `messages/en.json` and `messages/ar.json`; chip CSS in `src/app/globals.css`

## Phase 3: US2 — Create task per row, From sheet label (P1)

- [X] T015 [US2] `createRowTask`, `rowTaskHome`, `rowTaskPlaces`, `markOrigin`, `undoRowTask`, `sheetOrigin` in `src/actions/sheet-links.ts`; wired in `src/components/sheets/api.ts` and `types.ts`
- [X] T016 [US2] `makeTask`, `unlinkRow`, `rowActions`, Link to an existing task (`openChoose`/`chooseTask` with no Task column), `replayRowTasks` in `useTaskLinks.tsx`; `SpacePick` in `LinkDialogs.tsx`
- [X] T017 [US2] Row and cell menus, the Task field cell, the note with "Open task ↗" in `BlankSheet.tsx`; undo replay in `src/components/sheets/Workbook.tsx`
- [X] T018 [US2] A tab rename updates `from_sheet_name` in `renameSheet` (`src/actions/sheets.ts`)
- [X] T019 [P] [US2] `FromSheetChip` / `FromSheetLink` in `src/components/kanban/FromSheetChip.tsx`; on `TaskCard.tsx` and `TaskModal.tsx`
- [X] T020 [P] [US2] Filters › Source › From a sheet (`fromSheet`, `?src=sheet`) in `src/components/kanban/BoardFilters.tsx`

## Phase 4: Validation

- [X] T021 Running-app check `scripts/spreadsheet-lab/realapp/blank-fields.cjs` (37 checks)
- [X] T022 Type check and production build
- [X] T023 Old-style linked sheets (Task column + mapping) re-run on the Content workbook: link, choose, rename, due, create, add, delete, undo, Arabic, phone pass
- [X] T024 HANDOVER §7.zd
