# Implementation Plan: Sorting and saved views, the ClickUp way

**Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `037-sorting-saved-views`) | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/037-sorting-saved-views/spec.md`
**Design**: `design/037-sorting-saved-views.html`, ✅ approved by the owner (6 Dec 2026), after the owner asked for the ClickUp way ("just make it as clickup").

## Summary

Sorting lives in five places today, each with its own choices and its own idea of who it's saved for (spec background). This plan makes it work the ClickUp way:

1. **Sort rules** (R1, R2). A Sort button in every view.
   - **Rules**: each is a field and a direction; up to 5, which can be added, dragged into a new order and cleared.
   - **Fields**: the same in every view, including custom fields.
   - **One comparer**: `src/lib/sort.ts`, used by Board, List, Calendar, My tasks, brand pages and saved views. It keeps Urgent first and puts empty values last.
2. **Save view** (R3). A change stays as the person's **unsaved change**, kept on the server for every device. Save view appears with:
   - **Save view**: everyone who uses the view sees the change;
   - **Save as new view**: with a Private switch;
   - **Revert changes**.
3. **Private and Protect** (R4). Switches in a view's ⋯ menu.
   - **Private**: `SavedView.owner_id`, as today.
   - **Protect**: `config.protected`, or a flag on a built-in tab's row.
   - **Protected views** can be saved only by admins, superusers and their creator. A Space's own Board, Sheet, List and Calendar start protected.
4. **Storage**:
   - **New table**: one table, `view_settings`, holds a built-in tab's saved settings (`who='all'`) and each person's unsaved changes (`who=<member>`).
   - **Existing stores stay**: Space settings `views.sort`, `SavedView.config` and `Sheet.view.sort` remain the saved settings where they already are.
5. **Fixes** (R6):
   - Revert restores the Space default;
   - My tasks gets its own sort;
   - a saved Sheet view's sort is applied;
   - saved Board and Calendar views keep their sort;
   - `cleanConfig` keeps `order`.
6. **Day one is unchanged** (R5):
   - nothing is copied;
   - a person's old board sort shows as their unsaved change;
   - device filters are adopted once;
   - shared sorts stay shared.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router; this version's guides in `node_modules/next/dist/docs/`), Prisma 5.22, PostgreSQL 16

**Primary Dependencies** (all existing):

| Change | Where |
|---|---|
| Sort model and comparer | NEW `src/lib/sort.ts` (SortRule, `compareTasks(rules, ctx)`, labels). It replaces `sortTasks` in `src/components/board/SortMenu.tsx` and the sort in `applyView` (`src/lib/view-config.ts` L231–262). It reuses `compareByDue` / `compareByPublish` (`src/lib/due-dates.ts`) and `urgentFirst` / `priorityRank` (`src/lib/priorities.ts`). |
| Saved settings and unsaved changes | `prisma/schema.prisma`: NEW model `ViewSettings` (`view_settings`). NEW `src/lib/view-settings.ts` (types, `cleanViewSettings`, `shown = unsaved ?? saved`, fallbacks, rights). NEW `src/lib/view-settings-server.ts` (load for a node). `src/lib/board-data.ts` adds `viewSettings` to `BoardData`, which the spec 036 workspace copy carries as an `l:` piece with no extra work. |
| Server actions | NEW `src/actions/view-settings.ts`: `saveUnsaved`, `revertView`, `saveViewSettings`, `setViewProtected`. `src/actions/views.ts`: `setViewPrivate`, `duplicateView`, `saveView` (sort kept for every type). `src/actions/spaces.ts` (Space default sort is the Board's saved sort). `src/actions/sheets.ts` (a member's sheet sort becomes their unsaved change). |
| Sort control | NEW `src/components/views/SortControl.tsx` (replaces `SortMenu` in `BoardToolbar.tsx`). Added to the `ListView`, `CalendarView` ("No date" list), `MyTasks` and `BrandPage` toolbars, and to the `ViewHost` config bar for every view type. |
| Save view button | NEW `src/components/views/SaveViewButton.tsx` (split button: Save view · Save as new view · Revert) in each view's toolbar (Board, List, Calendar, saved views) and the sheet toolbar. |
| Board state on the server | `src/components/kanban/KanbanBoard.tsx` (filters L300–380, scope L467–476 and byBrand L469–472 become the person's unsaved change instead of localStorage; sort L485–497) |
| Sheets | `src/components/sheets/useLinkedFormats.ts` / `useLinkedView.ts` (the sort comes from `unsaved ?? saved`). A column's A→Z becomes a rule. `FormatToolbar.tsx` shows Sort and Save view. |
| Strings | `messages/en.json`, `messages/ar.json` (`sort.*`, `views.saveView`, `views.saveNew`, `views.revert`, `views.private*`, `views.protect*`) |

**Storage**: one new table `view_settings` (additive; the schema guard passes). No column is dropped or renamed. Today's `board_sorts`, `view_prefs`, `SavedView.config`, `Sheet.view` and Space settings stay, and are read as fallbacks or as saved settings.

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
- saving an unsaved change is fire-and-forget, debounced 500 ms;
- a page load adds no query beyond one `view_settings` read for the node (inside `loadBoardData`, cached by change number as spec 034's shared lists are).

**Constraints**:
- §III: Save view on protected views, Private and Protect are checked in the server actions;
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
| I. Design System Fidelity | The Sort popover and Save view button use the existing menu, popover and button tokens. No new colour literals. | ✅ planned |
| II. Workflow Integrity | Sorting and views change only what is shown. No stage, move or required-field rule is touched. Drag still never reorders cards inside a column. | ✅ |
| III. Role-Based Access | Saving a protected view, the Private and Protect switches and the Space default are checked in the server actions: admin, superuser or the view's creator. An unsaved change is written only for the signed-in member. | ✅ planned |
| IV. Design-Driven Development | `design/037-sorting-saved-views.html` (Sort, Save view, Private/Protect, sheets, phone/AR). | ✅ approved 6 Dec 2026 |
| V. Cultural UX | EN and AR labels. Direction arrows mirror in RTL. Phone bottom sheet. | ✅ planned |
| VI. State Architecture | View settings and unsaved changes are stored in Postgres (`view_settings`). Board filters and scope leave localStorage, which closes spec 027 T016's deviation. | ✅ improves |

No violations.

**Post-design re-check (Phase 1)**:
- data-model.md adds one table and changes no existing column;
- contracts keep today's `saveView` and `setBoardSort` callers working until they are switched over;
- all gates hold.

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
src/lib/sort.ts                                   # NEW SortRule, comparer, fields, labels
src/lib/view-settings.ts                          # NEW types, clean, shown = unsaved ?? saved, fallbacks, rights
src/lib/view-settings-server.ts                   # NEW load a node's saved settings + the person's unsaved changes
src/actions/view-settings.ts                      # NEW saveUnsaved, revertView, saveViewSettings, setViewProtected
src/actions/views.ts                              # setViewPrivate, duplicateView; saveView keeps sort for every type
src/actions/spaces.ts                             # Space default sort = the Board's saved sort
src/actions/sheets.ts                             # a member's sheet sort is their unsaved change
src/lib/board-data.ts                             # BoardData.viewSettings
src/lib/view-config.ts                            # ViewConfig.sort becomes SortRule[] (old string read as one rule); protected; cleanConfig keeps order
src/components/views/SortControl.tsx              # NEW the Sort button and rules
src/components/views/SaveViewButton.tsx           # NEW Save view · Save as new view · Revert
src/components/views/ViewHost.tsx                 # ⋯ menu: Private / Protect switches, Duplicate; + View Private switch; sort for every type
src/components/kanban/KanbanBoard.tsx, src/components/board/BoardToolbar.tsx   # Sort button, Save view, unsaved change on the server
src/components/views/ListView.tsx, CalendarView.tsx, SpacePage.tsx, BrandPage.tsx, src/components/me/MyTasks.tsx
src/components/sheets/useLinkedFormats.ts, useLinkedView.ts, FormatToolbar.tsx, StyleTools.tsx
src/components/spaces/SpaceSettings.tsx           # Default sort edits the same setting
messages/en.json, messages/ar.json
scripts/spaces-lab/pure.mjs                       # pure-sort-*, pure-view-settings-*
scripts/spreadsheet-lab/realapp/sort-and-views.cjs   # NEW running-app check
```

**Structure decision**: one table keyed by `(node, view_key, who)` for built-in tabs' saved settings and everyone's unsaved changes, so every view type behaves the same. Today's stores stay where they already hold saved settings and are read as fallbacks, so no data is copied or deleted.

## Delivery order

1. **Design** (preview, then owner approval).
2. **Foundation**: `sort.ts`, `view_settings`, the loader, the actions, pure tests. No visible change.
3. **US1** Sort, and **US2** Save view (P1, the MVP).
4. **US3** Private and Protect; **US4** Sheets.
5. **Polish**: the day-one check, rights, phone/AR, regressions.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R7.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [contracts/server-actions.md](./contracts/server-actions.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks`.

## Complexity Tracking

None.
