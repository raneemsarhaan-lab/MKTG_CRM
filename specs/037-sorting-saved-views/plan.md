# Implementation Plan: One way to sort, and views saved for everyone or just for me

**Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `037-sorting-saved-views`) | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/037-sorting-saved-views/spec.md`
**Design**: `design/037-sorting-saved-views.html`, ⏳ **to be made and approved by the owner before any UI task** (constitution §IV).

## Summary

Sorting lives in five places today, each with its own options and its own idea of who it is saved for (spec background). This plan puts it behind **one sort model** and **one rule for views**:

1. **One sort model** (R1, R2):
   - `SortSpec = { keys: [{ by, dir }] (1–2), urgentFirst }`, where `by` is any standard field or a custom field (`f:<id>`).
   - One comparer, `src/lib/sort.ts`, used by Board, List, Calendar's lists, My tasks, brand pages and saved views.
   - It replaces `sortTasks` (SortMenu) and the sorts in `applyView`.
   - Content-look sheets keep their column-based multi-level sort (spec 015). Their columns are the same fields, plus sheet-only columns and colour sorts.
2. **One Sort control** (R3): a toolbar button showing the current sort ("Due date ↑"). It opens Sort by + direction, Then by + direction, Urgent first, and Reset. On sheets, the same button opens the existing Sort dialog.
3. **Two layers per view** (R4, R5):
   - **Everyone**: the shared settings.
   - **Mine**: one person's changes to sort, filters, grouping, shown fields and Mine/Everyone.
   - Changes save to **Mine** automatically, on the server. The bar then shows "Your changes · Reset · Save for everyone".
   - A new table `view_settings` holds both layers for built-in views and for personal layers on saved views. Existing stores stay the source where they already are "everyone":
     - Space settings `views.sort`;
     - `SavedView.config`;
     - `Sheet.view.sort`.
   - They are read through one loader.
4. **Sharing a saved view** (R6): `setViewSharing` (Share with everyone / Make it only mine) and `duplicateView(who)`.
5. **Fixes** (R8): the board Reset/Due bug, My tasks' own board key, saved Sheet view sort on Space/brand pages, saved Board/Calendar views keeping a sort, `cleanConfig` keeping `order`.
6. **Day one is unchanged** (R7): there is no copy job. The loader falls back to today's stores:
   - `Member.board_sorts`;
   - device filters (adopted once);
   - shared sheet sorts.

   So everyone sees what they saw yesterday. Old columns stay.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router; this version's guides in `node_modules/next/dist/docs/`), Prisma 5.22, PostgreSQL 16

**Primary Dependencies** (all existing):

| Change | Where |
|---|---|
| Sort model and comparer | NEW `src/lib/sort.ts` (SortSpec, `sortTasks(tasks, spec, ctx)`, labels). It replaces `sortTasks` in `src/components/board/SortMenu.tsx` and the sort in `applyView` (`src/lib/view-config.ts` L231–262). It reuses `compareByDue` / `compareByPublish` (`src/lib/due-dates.ts`) and `urgentFirst` / `priorityRank` (`src/lib/priorities.ts`). |
| View settings (two layers) | `prisma/schema.prisma`: NEW model `ViewSettings` (`view_settings`). NEW `src/lib/view-settings.ts` (types, `cleanViewSettings`, merge Everyone + Mine, fallbacks). NEW `src/lib/view-settings-server.ts` (load for a node). `src/lib/board-data.ts` adds `viewSettings` to `BoardData`, which the spec 036 workspace copy carries as an `l:` piece with no extra work. |
| Server actions | NEW `src/actions/view-settings.ts`: `saveMyView`, `resetMyView`, `saveViewForEveryone`. `src/actions/views.ts`: `setViewSharing`, `duplicateView`, `saveView` (sort kept for every type). `src/actions/spaces.ts` (Space default sort is the Board's Everyone sort). `src/actions/sheets.ts` (`applyLinkedFormats` sort goes to Mine unless "for everyone"). |
| Sort control | NEW `src/components/views/SortControl.tsx` (replaces `SortMenu` in `BoardToolbar.tsx`). Added to the `ListView`, `CalendarView` ("No date" list), `MyTasks` and `BrandPage` toolbars, and to the `ViewHost` config bar for every view type. |
| Your changes bar | NEW `src/components/views/ViewChangesBar.tsx` in `ViewHost` (built-in and saved views) and in `NodeWorkbook` (sheets). |
| Board state on the server | `src/components/kanban/KanbanBoard.tsx` (filters L300–380, scope L467–476 and byBrand L469–472 read and write Mine instead of localStorage; sort L485–497) |
| Sheets | `src/components/sheets/useLinkedFormats.ts` / `useLinkedView.ts` (the sort comes from merged Mine/Everyone). `FormatToolbar.tsx` and `StyleTools.tsx` SortDialog (a "For everyone" checkbox for those allowed). |
| Strings | `messages/en.json`, `messages/ar.json` (`sort.*`, `viewChanges.*`, `views.share*`) |

**Storage**: one new table `view_settings` (additive; the schema guard passes). No column is dropped or renamed. Today's `board_sorts`, `view_prefs`, `SavedView.config`, `Sheet.view` and Space settings stay, and are read as fallbacks or as the Everyone layer.

**Testing**:
- pure tests in `scripts/spaces-lab/pure.mjs` (`pure-sort-*`, `pure-view-settings-*`): the comparer, missing values, ties, the merge, fallbacks;
- NEW running-app check `scripts/spreadsheet-lab/realapp/sort-and-views.cjs`, one block per story plus `day-one` and `rights`;
- regressions:
  - `theme-edit-everywhere.cjs`;
  - spec 036's `workspace-copy` checks;
  - `npm run lab:sheet`;
  - `npm run lab:spaces`.

**Target Platform**: web, on desktop and phone, in English and Arabic.

**Project Type**: a single Next.js web app.

**Performance Goals**:
- re-sorting is local: under 100 ms for 400 cards (SC-004);
- saving Mine is fire-and-forget, debounced 500 ms;
- a page load adds no query beyond one `view_settings` read for the node (inside `loadBoardData`, cached by change number as spec 034's shared lists are).

**Constraints**:
- §III: Save for everyone and sharing are checked in the server action;
- §IV: design approval before UI tasks;
- §VI: view state moves from localStorage to Postgres;
- FR-014: day one unchanged, nothing deleted.

**Scale/Scope**:
- about 20 files, 1 new table, 5 server actions;
- about 40 strings in EN and AR.

## Constitution Check

*Gate before Phase 0; re-checked after Phase 1.*

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | The Sort control and the changes bar use the existing menu, popover and pill tokens (`SheetMenu`, `SheetPopover`, toolbar buttons). No new colour literals. | ✅ planned |
| II. Workflow Integrity | Sorting and views change only what is shown. No stage, move or required-field rule is touched. Drag still never reorders cards inside a column. | ✅ |
| III. Role-Based Access | Save for everyone, sharing and the Space default are checked in the server actions: admin or superuser; for shared saved views, the creator too. Mine is written only for the signed-in member. | ✅ planned |
| IV. Design-Driven Development | The new Sort control, the changes bar and the sharing items → `design/037-sorting-saved-views.html`, approved before the UI tasks. | ⏳ design pending |
| V. Cultural UX | EN and AR labels. Direction arrows mirror in RTL. Phone bottom sheet. | ✅ planned |
| VI. State Architecture | View state is stored in Postgres (`view_settings`). Board filters and scope leave localStorage, which closes spec 027 T016's deviation. Zustand isn't used for it. | ✅ improves |

No violations.

**Post-design re-check (Phase 1)**:
- data-model.md adds one table and changes no existing column;
- contracts keep today's `saveView` and `setBoardSort` callers working until they are switched over;
- all gates hold, and §IV is the only open gate.

## Project Structure

### Documentation (this feature)

```text
specs/037-sorting-saved-views/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/ui.md · contracts/server-actions.md
└── tasks.md            # /speckit-tasks
```

### Source Code (repository root)

```text
design/037-sorting-saved-views.html               # NEW design preview (owner approval first)
prisma/schema.prisma                              # NEW model ViewSettings (view_settings)
src/lib/sort.ts                                   # NEW SortSpec, comparer, keys, labels
src/lib/view-settings.ts                          # NEW types, clean, merge, fallbacks
src/lib/view-settings-server.ts                   # NEW load a node's Everyone + Mine
src/actions/view-settings.ts                      # NEW saveMyView, resetMyView, saveViewForEveryone
src/actions/views.ts                              # setViewSharing, duplicateView; saveView keeps sort for every type
src/actions/spaces.ts                             # Space default sort = Board's Everyone sort
src/actions/sheets.ts                             # linked sheet sort: Mine, or Everyone when allowed
src/lib/board-data.ts                             # BoardData.viewSettings
src/lib/view-config.ts                            # ViewConfig.sort becomes SortSpec (old string read as one key); cleanConfig keeps order
src/components/views/SortControl.tsx              # NEW the one Sort control
src/components/views/ViewChangesBar.tsx           # NEW Your changes · Reset · Save for everyone
src/components/views/ViewHost.tsx                 # sharing items, duplicate asks who, changes bar, sort for every type
src/components/kanban/KanbanBoard.tsx, src/components/board/BoardToolbar.tsx   # Sort control, Mine on the server
src/components/views/ListView.tsx, CalendarView.tsx, SpacePage.tsx, BrandPage.tsx, src/components/me/MyTasks.tsx
src/components/sheets/useLinkedFormats.ts, useLinkedView.ts, FormatToolbar.tsx, StyleTools.tsx
src/components/spaces/SpaceSettings.tsx           # Default sort edits the same setting
messages/en.json, messages/ar.json
scripts/spaces-lab/pure.mjs                       # pure-sort-*, pure-view-settings-*
scripts/spreadsheet-lab/realapp/sort-and-views.cjs   # NEW running-app check
```

**Structure decision**: one table for both layers, keyed by `(node, view_key, who)`, rather than a column per store. Every view type (Board, List, Sheet, Calendar, saved views, sheet tabs) then saves Mine and Everyone the same way. Today's stores are read as fallbacks, so no data is copied or deleted.

## Delivery order

1. **Design** (preview, then owner approval).
2. **Foundation**: `sort.ts`, `view_settings`, the loader, the actions, pure tests. No visible change.
3. **US1** One Sort control, and **US2** Mine / Save for everyone (P1, the MVP).
4. **US3** Sharing a saved view; **US4** Sheets.
5. **Polish**: the day-one check, rights, phone/AR, regressions.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R9.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [contracts/server-actions.md](./contracts/server-actions.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks`.

## Complexity Tracking

None.
