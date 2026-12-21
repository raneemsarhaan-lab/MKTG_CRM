# Tasks: Split the first column by brand (spec 039)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md),
[contracts/ui.md](contracts/ui.md), [quickstart.md](quickstart.md), design [design/039-split-by-brand.html](../../design/039-split-by-brand.html)
(approved 21 Dec 2026: labels "Split by brand" / "Merge"; brand columns in name order).
**Tests**: requested by the project's way of working (pure test + app checks on the lab copy; quickstart.md).
**Rules for every task**: lab database only; never production. No schema change. English and Arabic for every new
string. Restore `next-env.d.ts` before commits. Push to `claude/wonderful-dirac-k1wflu`; merge to main only when the
owner says so.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Start the lab: `service postgresql start`; confirm the lab copy (`momentum` DB) answers; build and start with `scratchpad/s035/rebuild.sh`.
- [X] T002 [P] Create the check file `scripts/spreadsheet-lab/realapp/split-brands.cjs` from the skeleton of `scripts/spreadsheet-lab/realapp/stage-owners.cjs` (logins admin/superuser/user, `ok`, `go`, `BLOCKS`, `ONLY`, cleanup in `finally`). Snapshot before/after: task count, `md5` of `(id, status, brand_id)` over all tasks, and the Content Board's `view_settings` rows. Seed: 3 "Lab S<rnd> …" Content tasks in To Do (two brands + one with no brand) and 1 in C-In Progress, removed in `finally`.

## Phase 2: Foundational (blocks every story)

- [X] T003 In `src/lib/view-settings.ts`: add `splitBrands?: boolean` to `ViewSettingsJson` (comment "Spec 039") and keep it in `cleanViewSettings` only when it is a boolean (next to `byBrand`, line ~58).
- [X] T004 [P] Add pure cases to `scripts/spaces-lab/pure.mjs` (near line 643): `cleanViewSettings({ splitBrands: true })` keeps it; `{ splitBrands: 'yes' }` drops it. Run `npm run lab:spaces` (pure part).
- [X] T005 [P] Strings in `messages/en.json` and `messages/ar.json` under `board`: `splitBrands` ("Split by brand" / "تقسيم حسب العلامة"), `mergeBrands` ("Merge" / "دمج"), `splitBrandsTip` ("One column per brand for this stage" / "عمود لكل علامة في هذه المرحلة"), `splitNoBrand` ("No brand" / "بدون علامة"), `splitWrongBrand` ("To change the brand, open the task." / "لتغيير العلامة، افتح المهمة.").
- [X] T006 In `src/components/kanban/KanbanBoard.tsx`: work out the split's inputs once —
  - `splitStage`: the Space Board's first column = `stagesInScope[0]` when `viewSpace` is set (with `spaceStageCols`, the first `ss.entries` entry's id); `null` on a Space › Brand folder (`sheetBrandId` set or `brandBoard`), the Board page, My tasks and brand pages (no `viewSpace`).
  - `splitOn = !!splitStage && boardView.shown.splitBrands === true`; `toggleSplit(v)` calls `boardView.change({ splitBrands: v })` (makes the view dirty → Save view, spec 037).
  - `splitCols`: when `splitOn`, `brands` in name order (`localeCompare` on name, as the sidebar) mapped to `{ key: brand.id, brand, tasks: tasksOfSplitStage.filter(t => t.brand_id === brand.id) }`, plus `{ key: 'none' }` with brand-less tasks only when non-empty. `tasksOfSplitStage` is the already sorted/filtered `tasksByStage[splitStage]` (or `tasksByEntry[entry.id]`).

**Checkpoint**: the setting exists and the board knows which column splits; nothing on screen yet.

## Phase 3: User Story 1 – Split the first column by brand (P1) 🎯 MVP

**Goal**: the Split by brand button turns the first column into one column per brand; Merge puts it back.
**Independent test**: quickstart blocks `split`, `only-first`, `new-task`.

- [X] T007 [US1] In `src/components/kanban/KanbanColumn.tsx`: new optional props `split?: { on: boolean; onToggle: (v: boolean) => void; showButton: boolean }` and `brandCol?: { id: string | null; name: string; mark: ReactNode }`.
  - Heading button `[data-split-brands]` "▥ Split by brand" (tooltip `splitBrandsTip`) when `split.showButton && !split.on`; `[data-merge-brands]` "Merge" when `split.on && split.showButton` (first brand column only), styled as in design 1–2 (small outlined pill, stage tint).
  - With `brandCol`: heading = stage pill + brand mark + brand name (or `splitNoBrand`); root gets `data-brand-column={id ?? 'none'}`; `data-column-count` = its own count; droppable id `` `${stage.id}::brand:${id ?? 'none'}` `` (or `` `ss:${entryId}::brand:…` `` for Space-stage columns).
  - With `brandCol`, skip the in-column brand headings (`useBrandGroup`) — each column is one brand (R3).
  - RTL-safe (logical margins); the empty state and "+ New task" stay as today.
- [X] T008 [US1] In `KanbanBoard.tsx` column rendering (`!spaceStageCols && shownStages.map…` ~line 1745 and the `spaceStageCols` branch ~1724): for the split stage, render one `KanbanColumn` per `splitCols` entry instead of the single column (key `` `${stageId}::${key}` ``); pass `split` with `showButton` only on the unsplit column and on the first brand column; every other column gets no `split`.
- [X] T009 [US1] "+ New task" in a brand column: add state `formBrandId` set by that column's `onAddTask` (`() => { setFormBrandId(brand.id); setShowTaskForm(true) }`); `TaskForm` gets `defaultBrandId={formBrandId ?? defaultBrandId ?? sheetBrandId}`; clear `formBrandId` when the form closes. Other columns keep today's behaviour.
- [X] T010 [US1] Bulk selection and keyboard order: `visibleOrder` (~line 1336) follows the drawn order — for the split stage, concatenate the brand columns' tasks in column order; "Select all" in a brand column selects only that column's cards (`onSelectAll` with its ids).
- [X] T011 [US1] Phone (`isPhone`, stacked): the split stage shows each non-empty brand column as its own section after the stage heading (empty brand columns hidden, as empty stages are); Merge button on the first section (design 5). Check Arabic at 390 px.
- [X] T012 [US1] Check blocks in `split-brands.cjs`:
  - `split`: Content Board → press `[data-split-brands]` on To Do → `[data-brand-column]` count = brands (+1 when a brand-less To Do task exists), names in name order, the counts add up to the old To Do count; each card's brand matches its column; press `[data-merge-brands]` → one To Do column.
  - `only-first`: no `[data-split-brands]` on any other column; none on Content › Forefront (Space › Brand folder), the Board page, My tasks; Design Board has it on Ready For Design.
  - `new-task`: "+ New task" in the Omnisight column → the form's Brand is Omnisight; cancel; nothing created.

**Checkpoint**: US1 works on its own (MVP).

## Phase 4: User Story 2 – Kept and shared like Sort (P1)

**Goal**: the split is the person's own change until Save view; Revert undoes it; protected Boards follow spec 037.
**Independent test**: quickstart block `kept`.

- [X] T013 [US2] Confirm `useViewState` carries `splitBrands` through `change`, `save`, `revert` and the server-side unsaved change with no extra code (it passes the whole `ViewSettingsJson` through `cleanViewSettings`); fix only if a key list filters it out (`grep -rn "byBrand" src/lib src/actions src/components/views`).
- [X] T014 [US2] Check block `kept` in `split-brands.cjs`: admin splits → reload → still split and `Save view` shows; user (another member) on the same Board → not split; admin Save view → user reloads → split; admin Revert/turns it off and saves → one column for both. Restore the Board's `view_settings` rows exactly as snapshotted.

**Checkpoint**: US1 + US2.

## Phase 5: User Story 3 – Moving cards (P1)

**Goal**: drops from other stages land in the card's own brand column; drops across brand columns are refused.
**Independent test**: quickstart block `drag`.

- [X] T015 [US3] In `KanbanBoard.tsx` `stageOfDropTarget` (~line 618): read the stage from ids with `::brand:` (the part before `::`, through the existing `ss:` lookup for Space-stage ids). Add `brandOfDropTarget(overId)`: from `::brand:<id|none>`, or — when dropped on a card in the split stage — that card's `brand_id`.
- [X] T016 [US3] In `handleDragEnd`: when `splitOn`, `toStage === fromStage === splitStage` and the target brand differs from `dragged.brand_id ?? null` → `setDragError(t('board.splitWrongBrand'))`, no state change, no server call; the error note gets `data-split-note` (~line 1668). Same brand → today's local reorder. From another stage → the usual move (`moveTo`), unchanged rules (pipeline, hand-off, `not_authorized`); the card shows in its own brand's column. `handleDragOver` highlight: only the drop column itself (brand column) lights up.
- [X] T017 [US3] Check block `drag` in `split-brands.cjs`: split → drag the seeded C-In Progress task (only if the admin may move it back; else move a seeded To Do task out to C-In Progress and back) onto a brand column of another brand → it moves to To Do and appears in its own brand's column; drag a seeded To Do Forefront card onto the Omnisight column → `[data-split-note]` shows, its `status` and `brand_id` in the DB are unchanged; drag out to C-In Progress → moves as today. Put every seeded task back.

**Checkpoint**: all three stories.

## Phase 6: Polish & cross-cutting

- [X] T018 [P] Check block `phone-ar` in `split-brands.cjs`: 390 px, Arabic locale, split on → brand sections stacked under To Do with Arabic labels (`دمج`), no sideways page scroll; screenshots EN/AR/phone at deviceScaleFactor 1 to `scratchpad/s039/`.
- [X] T019 Run `npx tsc --noEmit`, `node scripts/spreadsheet-lab/realapp/split-brands.cjs` (all blocks), and regressions `sort-and-views.cjs`, `stage-owners.cjs`, `npm run lab:spaces`, `npm run lab:sheet`; snapshot counts and task md5 equal before/after. Record the results in this file.
- [X] T020 Mark tasks `[X]`, set spec.md Status to "Built", restore `next-env.d.ts`, commit with the session trailer and push to `claude/wonderful-dirac-k1wflu` (no merge to main until the owner says so).

## Dependencies

- Phase 1 → Phase 2 → US1 (Phase 3). US2 and US3 need US1's columns (T008) but not each other: T013–T014 and T015–T017 can go in either order.
- T004, T005 [P] can run beside T003/T006 (different files). T002 [P] beside everything in Phase 2.
- Polish after all stories.

## Parallel examples

- Phase 2: T003 (`view-settings.ts`) ∥ T004 (`pure.mjs`) ∥ T005 (`messages/*.json`), then T006.
- After T008: T013 (US2 check of `useViewState`) ∥ T015 (US3 drop ids) — different files.

## Implementation strategy

1. MVP = Phases 1–3: the button, brand columns, new task with brand. Show screenshots.
2. Add US2 (kept like Sort) and US3 (drag rules); both small.
3. Polish: phone/Arabic, full checks, push. Merge only on the owner's word.

## Results (21 Dec 2026, lab copy)

- `split-brands.cjs`: 29/29 (split, only-first, new-task, kept, drag, phone-ar); tasks (count, every status and brand) and view settings equal before and after (455 → 455).
- Regressions: `tsc` clean; `lab:spaces` pure 36/36 and copy 44/44 equal; `sort-and-views.cjs` 72/72; `stage-owners.cjs` 21/21; `lab:sheet` 201/201.
- Found while building: a refresh from the server could undo a Board view change made a moment earlier (Split then Merge flipped back to split for a second). Fixed in `src/components/views/useViewState.ts`: changes still on their way are kept over a refresh. This also steadies quick Sort changes (spec 037).
- Brand columns show the sidebar's short brand name (Forefront, TSC). The column carrying Merge shows the brand name alone, since the "To Do" word didn't fit beside Merge; the columns beside it keep "To Do · Brand".

**Totals**: 20 tasks — Setup 2, Foundational 4, US1 6, US2 2, US3 3, Polish 3.
