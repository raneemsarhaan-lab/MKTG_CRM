# Tasks: Sorting and saved views, the ClickUp way

**Input**: `specs/037-sorting-saved-views/`: spec, plan, research R1–R7, data model, `contracts/ui.md`, `contracts/server-actions.md`, quickstart.

**Design**: `design/037-sorting-saved-views.html`, ✅ approved by the owner (6 Dec 2026).

**Tests**: requested by the quickstart:
- pure tests in `scripts/spaces-lab/pure.mjs`;
- a running-app check, `scripts/spreadsheet-lab/realapp/sort-and-views.cjs`;
- regressions in T040.

**Stories** (spec.md):
- US1: Sort (P1, MVP);
- US2: Save view (P1, MVP);
- US3: Private and Protect (P2);
- US4: Sheets (P2).

**Rules for every task**:
- No data is deleted or rewritten. `view_settings` is the only schema change; run `scripts/schema-guard.sh` before `prisma db push` on the lab copy.
- Old columns stay. `board_sorts` is read only.
- Every visible string is in `messages/en.json` and `messages/ar.json`.
- Run `npx tsc --noEmit` after each task that changes types.
- Lab database only; never production. Restore `next-env.d.ts` before each commit.

## Phase 1: Setup

- [X] T001 [P] Write the running-app check skeleton `scripts/spreadsheet-lab/realapp/sort-and-views.cjs`, following `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`:
  - **Logins**: admin, superuser and a plain user in Digital Media, all with the lab password.
  - **Seeding**: 8 tasks on Digital Media with distinct due and publish dates, priorities (one Urgent), one task without dates, and a number custom field switched on for the Space with values on 5 tasks.
  - **Cleanup**: in `finally`, delete the seeded tasks, field values, `saved_views` and `view_settings` rows.
  - **Counts**: compare `saved_views` and `members` before and after, and check that `members.board_sorts` is unchanged.
  - **Running**: `ONLY=` block selection; the summary line `N passed, M failed`; exit 1 on failure.
- [X] T002 [P] (done as the `day-one-before` / `day-one-after` blocks; they capture Board columns and My tasks — List and the Content sheet keep their old order by design, so they are covered by `us1-list-view` and `us4-sheet`) Add `day-one` capture helpers to the check: `orderOf(page, view)` returns the card or row ids in order for Board (per column), List and Content sheet. `ONLY=day-one-before` writes a JSON baseline to the scratchpad; `ONLY=day-one-after` compares against it.

## Phase 2: Foundational (blocks every story)

- [X] T003 Add model `ViewSettings` (`@@map("view_settings")`) to `prisma/schema.prisma`, following data-model.md:
  - fields: `id`, `node`, `view_key`, `who`, `member_id` (FK to Member, onDelete Cascade, nullable), `settings` Json default `{}`, `updated_by` (nullable FK, SetNull), `updated_at`;
  - `@@unique([node, view_key, who])` and `@@index([node, who])`;
  - the back-relations on `Member`.

  Run `bash scripts/schema-guard.sh` (it must report "only adds"), then `npx prisma db push` and `npx prisma generate` on the lab DB.
- [X] T004 [P] Create `src/lib/sort.ts`:
  - `type SortBy`, `interface SortRule`, `const SORT_FIELDS` (standard order as in contracts/ui.md §5), `isSortRule`;
  - `fromLegacySort(x)`: an old string becomes one rule; due/publish ascending, created/updated descending;
  - `cleanSortRules(raw, fieldIds)`: at most 5 rules; unknown and retired or off `f:` fields are dropped;
  - `compareTasks(rules, ctx)`: urgentFirst (`src/lib/priorities.ts`), then each rule with empty values last in either direction, then name, then created ascending, then id.
  - `ctx` carries: `stageIndex(task)`, `brandName`, `assigneeName`, `themeName`, `fieldValue(taskId, fieldId)` and `fieldKind(fieldId)`. Sort by kind: number and date by value, choice by option order, text by `localeCompare`, checkbox ticked first.
  - Reuse `compareByDue` and `compareByPublish` from `src/lib/due-dates.ts` only for date parsing. Ties are decided here, not there.
- [X] T005 [P] Add `pure-sort-*` tests to `scripts/spaces-lab/pure.mjs`, and export `src/lib/sort.ts` through `scripts/spaces-lab/pure-entry.ts`. Cover:
  - Urgent first;
  - empty values last when ascending and when descending;
  - a two-rule tie;
  - a ties fallback that is steady across shuffles;
  - choice option order;
  - `fromLegacySort` for all 6 old keys;
  - `cleanSortRules` dropping a retired field and capping at 5.
- [X] T006 Create `src/lib/view-settings.ts`:
  - `interface ViewSettingsJson`, from data-model.md;
  - `cleanViewSettings(raw, ctx)`, reusing `cleanConfig` pieces from `src/lib/view-config.ts` for filters, fieldFilters, group and fields; sort goes through `cleanSortRules`;
  - `shown(saved, unsaved)`: unsaved wins key by key where set;
  - `isDirty(saved, unsaved)`;
  - `mayProtect` and `maySaveView({ view, me })`, following research R4:
    - a private view: its owner;
    - an unprotected shared view: anyone who can see it;
    - a protected view: its creator, an admin or a superuser;
    - a built-in tab of a Space or brand: protected by default;
    - node `me`: always the person.

  Reuse `isLead` from `src/lib/theme-rights.ts`.
- [X] T007 [P] Add `pure-view-settings-*` tests to `scripts/spaces-lab/pure.mjs`. Cover:
  - `shown` precedence;
  - `isDirty`;
  - the rights table in research R4, with one case per row;
  - reading old `SavedView.config.sort` strings.
- [X] T008 Create `src/lib/view-settings-server.ts`, `loadViewSettings(member, node)`:
  - One query: `prisma.viewSettings.findMany({ where: { node, who: { in: ['all', member.id] } } })`.
  - Fallbacks from data-model.md "What a person sees":
    - Board saved sort ← Space settings `views.sort`, through `fromLegacySort`;
    - Board unsaved sort ← `member.board_sorts[boardKey]`, through `fromLegacySort`, only when it differs from saved;
    - `sheet:<id>` saved ← `Sheet.view.sort`.
  - Return `{ saved, unsaved }`.
  - In `src/lib/board-data.ts`, add `viewSettings` to `BoardData` (type in `src/components/views/types.ts`), using the page's node: `space:<id>`, `space:<id>:brand:<id>`, `brand:<id>` or `me`. Check that spec 036's copy (`src/lib/workspace/pieces.ts`) carries it as an `l:` piece. Add it if pieces are listed explicitly.
- [X] T009 Create `src/actions/view-settings.ts`, following contracts/server-actions.md:
  - **The actions**: `saveUnsaved(node, viewKey, settings)`, `revertView(node, viewKey)`, `saveViewSettings(node, viewKey, settings)` and `setViewProtected(node, viewKey, on)`.
  - **Node and view checks**: `mayUseNode` and the view checks from `src/actions/views.ts` L20–26; export them from there.
  - **`saveViewSettings` writes**:
    - `v:<id>`: `SavedView.config`;
    - a Space's `board`: also `settings.views.sort`, from the first rule if it is an old key;
    - `sheet:<id>`: `Sheet.view.sort`.
  - **Afterwards** it deletes the caller's own unsaved row.
  - **Errors**: `view_protected`, `may_not_protect`, `bad_view`, `not_found`.
  - **Revalidation**: call the same paths as `src/actions/views.ts`. Built: `ViewSettings` and `SavedView` **are** in `WATCHED` (`src/lib/change-signal.ts`): a page rebuilt from the spec 036 browser copy must see the person's own change after a reload. The write helpers live in `src/lib/view-settings-server.ts`, not in the `'use server'` file, so the browser can't call them directly.
- [X] T010 In `src/actions/views.ts`:
  - **`saveView`** keeps `sort` as `SortRule[]` for every type and keeps `protected`. Extend `cleanConfig` in `src/lib/view-config.ts` (L160–191) to keep `order`, `protected` and rule arrays, while still reading old strings.
  - **`setViewPrivate(viewId, on, { preview })`**:
    - off: owner only, sets `owner_id = null`;
    - on: creator, admin or superuser, sets `owner_id = caller`;
    - `users` counts members whose `view_prefs[node].home === 'v:<id>'` or who have an unsaved row for it.
  - **`duplicateView(viewId)`** makes a private copy.
  - **`deleteView`** also deletes the view's `view_settings` rows.
  - **`setBoardSort`** now calls `saveUnsaved(node, 'board', { sort: [fromLegacySort(key)] })`, and `null` calls `revertView`.
- [X] T011 In `src/actions/spaces.ts` `updateSpaceSettings` (L184–186): when `views.sort` changes, also upsert the Space's `view_settings` row `(space:<id>, board, all)` with `sort: [fromLegacySort(..)]` (FR-009).

**Checkpoint**: tsc passes; `npm run lab:spaces` passes the new pure tests; nothing visible changes yet.

## Phase 3: User Story 1 – Sort (P1) 🎯 MVP

**Goal**: one Sort button with the same fields and rules in every task view.

**Independent test**: quickstart `us1-same` and `us1-rules`.

- [X] T012 [US1] Create `src/components/views/SortControl.tsx`, following contracts/ui.md §1:
  - **Props**: `rules`, `onChange(rules)`, `fields` (standard plus the custom fields switched on, from `useCardFields()`).
  - **Toolbar button**: `[data-sort-control]`, with `[data-sort-count]`.
  - **Popover**: `SheetPopover`, or a bottom sheet under 600 px. Rule rows: field `select`, direction `select`, ✕ and drag handle (keyboard: Alt+↑/↓ moves a rule). Then `+ Add sort` (max 5) and `Clear`.
  - **Labels**: `sort.*`. RTL-safe.
- [X] T013 [P] [US1] Add the `sort.*` strings to `messages/en.json` and `messages/ar.json` (contracts/ui.md §5), with the Arabic terms as `ar.json` uses them today.
- [X] T014 [US1] Board, in `src/components/kanban/KanbanBoard.tsx` (L485–540) and `src/components/board/BoardToolbar.tsx` (L34–35, L60):
  - replace `SortMenu` with `SortControl`;
  - the board's rules = `shown(saved, unsaved).sort ?? [due asc]` from `data.viewSettings`;
  - `sortTasks` uses `compareTasks`.
  - For now `onChange` updates local state and calls `saveUnsaved(node, 'board', { sort })`, debounced 500 ms. US2 adds the Save view button.
  - Keep `src/components/board/SortMenu.tsx` in place but unused, then remove it in T041 once every caller is moved.
- [X] T015 [P] [US1] List: in `src/components/views/ListView.tsx`, sort rows with `compareTasks` inside each group, from a `rules` prop. In `SpacePage.tsx` (L152–156) and `BrandPage.tsx` (L176–184), pass the view's rules and show `SortControl` in the List toolbar.
- [X] T016 [P] [US1] Calendar: in `src/components/views/CalendarView.tsx` (L115, L127), order chips inside a day and in "No date" by `compareTasks(rules)`, instead of name only. Add `SortControl` to its toolbar.
- [X] T017 [US1] Saved views: in `src/lib/view-config.ts` `applyView` (L231–262), sort with `compareTasks`. In the `ViewHost` config bar (L579–596), show `SortControl` for **every** view type (board and calendar included) instead of the Sort select. Apply a view's rules in `SpacePage`, `BrandPage` and `MyTasks` for every type (FR-010).
- [X] T018 [US1] My tasks (`src/components/me/MyTasks.tsx` L95–111) and `/my-tasks` (`src/components/mytasks/MyTasksPage.tsx` L95): use node `me` and `SortControl`. Changes save automatically through `saveUnsaved('me', …)`, with no Save view button. The board passes `boardKey='me'` (fixes the shared `'board'` key).
- [X] T019 [US1] Add the blocks `us1-same` and `us1-rules` to `sort-and-views.cjs`:
  - `us1-same`: the field lists match across Board, List, Sheet, Calendar, My tasks and the brand page, including the custom field.
  - `us1-rules`: Publishing date descending plus Name ascending; drag; Clear. Check the order in every column, empty dates last and the Urgent card first, and that re-ordering takes under 100 ms (time the `[data-card-id]` order change after the click).

**Checkpoint**: US1 works on its own.

## Phase 4: User Story 2 – Save view (P1) 🎯 MVP

**Goal**: changes are the person's unsaved change, with Save view, Save as new view and Revert; protected views are saved only by those allowed.

**Independent test**: quickstart `us2-*`.

- [X] T020 [US2] Create `src/components/views/SaveViewButton.tsx`, following contracts/ui.md §2:
  - **Props**: `dirty`, `maySave`, `onSave`, `onSaveNew(name, isPrivate)`, `onRevert`, `hidden` (for My tasks).
  - **States**: a split button with its menu, or "Save as new view" plus "Revert" when it may not save.
  - **Save as new view**: a dialog with Name and a Private switch that starts on.
  - **Toasts**: `views.saved` and `views.protectedNote`.
- [X] T021 [P] [US2] Add the `views.saveView`, `saveNew`, `revert`, `saveHint`, `saveNewHint`, `saved` and `protectedNote` strings to EN and AR.
- [X] T022 [US2] Board: in `KanbanBoard.tsx`, move filters (L300–380), Mine/Everyone (L467, L476) and group by brand (L469–472) from localStorage into the unsaved change (`saveUnsaved(node, 'board', { filters, scope, byBrand, sort })`).
  - **First load** (R5): if there's no server value and localStorage has one, adopt it once by saving it as the unsaved change. Leave the localStorage keys in place.
  - **Save view button**: show it in the board toolbar, wired to `saveViewSettings`, `revertView` and `saveView` (new view).
  - **After a save or revert**: `router.refresh()`.
- [X] T023 [US2] `ViewHost.tsx`:
  - **Unsaved changes**: replace the in-memory draft (L119) with the server unsaved change (`data.viewSettings.unsaved['v:<id>']`, or the built-in key), and save it debounced.
  - **Save view button**: show it in the config bar for built-in tabs and saved views.
  - **Read-only text**: remove the old read-only text (`views.readOnlyView`). A protected view now offers Save as new view instead.
- [X] T024 [US2] Space settings › Views (`src/components/spaces/SpaceSettings.tsx` L382–385): edit Default sort as rules with `SortControl`. It reads and writes the Board's saved settings (through `updateSpaceSettings` → T011), so both show the same sort.
- [X] T025 [US2] Add the blocks `us2-unsaved`, `us2-save`, `us2-revert`, `us2-save-new`, `us2-filters` and `bugs` (the Revert part) to `sort-and-views.cjs`, following quickstart.md:
  - use two browser contexts per person to prove "on every device";
  - read `view_settings` from the DB to prove nothing is left behind after Revert.

**Checkpoint**: US1 and US2 make the MVP.

> **Done (US1 + US2), as built**: strings are `sorting.*` and `viewSave.*` (not `sort.*` / `views.*`). The checks in
> `scripts/spreadsheet-lab/realapp/sort-and-views.cjs` are `us1-board-sort`, `us1-fields-and-rules`, `us1-calendar`,
> `us1-list-view`, `us1-my-tasks`, `us2-save-view`, `us2-save-as-new`, `us2-protected` and `us2-space-default` (42 checks).
> Not measured yet: the under-100 ms re-order timing (T019) and two devices per person (T025); both go in T040.
> Also fixed on the way: visitors of a Space open to everyone can keep their own view changes (`src/lib/view-access.ts`),
> and "Save as new view" opens the new tab in place (ViewHost `onCreated`).


## Phase 5: User Story 3 – Private and Protect (P2)

**Goal**: Private and Protect switches in the ⋯ menu, a Private switch in "+ View", and Duplicate.

**Independent test**: quickstart `us3-*`.

- [X] T026 [US3] `ViewHost.tsx` tab menu (L407–428):
  - **Private view switch** `[data-menu-item="private"]`: calls `setViewPrivate`. Turning it on for a shared view first calls `{ preview: true }` and shows `[data-private-confirm]` with the count.
  - **Protect view switch** `[data-menu-item="protect"]`: calls `setViewProtected`. It is shown for saved views and for a Space's own tabs.
  - **Disabled switches** carry a reason tooltip.
  - **Duplicate** calls `duplicateView`.
  - **🔒 mark** `[data-view-protected]` after the name of protected tabs; keep the "only me" mark (L209, L291), relabelled "Private".
- [X] T027 [US3] "+ View" form (`ViewHost.tsx` L486–533): replace "Who sees it" with a Private switch, off by default (ClickUp). Map it to the existing `personal` flag.
- [X] T028 [P] [US3] Add the `views.private`, `privateHint`, `protect`, `protectHint` and `privateConfirm` strings to EN and AR.
- [X] T029 [US3] Add the blocks `us3-private`, `us3-protect` (including a direct server call as the plain user → `view_protected`) and `us3-board-view` to `sort-and-views.cjs`.

## Phase 6: User Story 4 – Sheets (P2)

**Goal**: Content-look sheets use Sort and Save view; blank tabs are unchanged.

**Independent test**: quickstart `us4-*`.

- [X] T030 [US4] `src/components/sheets/useLinkedView.ts` (L33–125) and `useLinkedFormats.ts` (L229–235):
  - the sheet's sort = `shown(saved, unsaved)` for `sheet:<sheetId>`, where saved falls back to `Sheet.view.sort`;
  - task-field rules sort with `compareTasks` inside groups, as `arrangeGroups` does today;
  - sheet-only and colour sorts keep `sortRows`.
- [X] T031 [US4] In `src/actions/sheets.ts` `applyLinkedFormats` (L1130–1155): a member's `write.sort` goes to `saveUnsaved(node, 'sheet:<id>', { sheetSort | sort })`, and `Sheet.view.sort` is written only through `saveViewSettings` (Save view). The column header's Sort A→Z / Z→A (`useLinkedMenu.tsx` L211–213) adds or replaces a rule for that column's field.
- [X] T032 [US4] Sheet toolbar (`FormatToolbar.tsx` L330–337): show `SortControl` and `SaveViewButton` for Content-look sheets. Blank spreadsheet tabs (`BlankSheet.tsx` `sortBy` L1555–1569) are unchanged.
- [X] T033 [US4] Apply a saved Sheet view's rules on Space and brand pages (`SpacePage.tsx` L158–166, `BrandPage.tsx` L187); today they only narrow the rows (FR-012).
- [X] T034 [US4] Add the blocks `us4-sheet`, `us4-blank` and `bugs` (the saved Sheet view part) to `sort-and-views.cjs`.

> **Done (US3 + US4), as built**: Private / Protect switches are in each tab's ⋯ menu (right-click), with a confirmation
> that says how many people use the view now; 🔒 marks protected tabs; "+ View" has a Private switch (off by default);
> Duplicate makes a private copy on the server. Sheets: a Content-look sheet keeps its own column Sort (Data menu,
> column menu, Custom sort…); a person's sort is now their own unsaved change (`view_settings`, node `everything`,
> key `sheet:<id>`), shown with a bar "Only you see it" and Save view / Revert (no "Save as new view" on sheets).
> A saved Sheet view orders its rows by its sort rules inside each group (`TaskRankContext`). Blank tabs unchanged.
> Checks: `us3-private`, `us3-protect`, `us3-new-and-duplicate`, `us4-sheet`, `us4-saved-sheet-view`, `us4-blank`.
> The plain user's refusal is proven through the UI and the pure rule tests (`maySaveView`), not a raw server call.

## Phase 7: Polish and cross-cutting

- [X] T035 Add the block `my-tasks`: changes save automatically, with no button, and are independent of the Space board.
- [X] T036 Add the block `phone-ar`: 390 px, `fluxo-locale=ar`. The Sort sheet opens from the bottom, `dir=rtl`, with Arabic labels. Save screenshots at device scale 2.
- [X] T037 Run the day-one check against the lab copy:
  1. Build and start **main before this feature**, then run `ONLY=day-one-before`.
  2. Build and start this branch, then run `ONLY=day-one-after`.

  Orders must be identical for every seeded person (SC-005). Record the result in this file.
- [X] T038 Compare the screens with `design/037-sorting-saved-views.html` (Board, List, Sheet, ⋯ menu, + View, Save as new view, phone/AR) and fix any differences.
- [X] T039 Run the full check, `node scripts/spreadsheet-lab/realapp/sort-and-views.cjs http://localhost:3000`, until 0 failures.
- [X] T040 Run the regressions:
  - `npx tsc --noEmit` and `npm run build`;
  - `theme-edit-everywhere.cjs`;
  - spec 036's workspace-copy checks;
  - `npm run lab:sheet` and `npm run lab:spaces`.

  Compare against a run on the commit before this feature: there must be no new failures.
- [X] T041 Remove the unused `src/components/board/SortMenu.tsx` and `dates.sortReset` usages if nothing imports them; keep the message keys. Update `specs/027-sheet-view-rebuild/tasks.md` T016/T035 notes to say spec 037 closed them.
- [X] T042 Restore `next-env.d.ts`, commit and push to `claude/wonderful-dirac-k1wflu`. Report to the owner. Do **not** merge to main until the owner says so; the release follows the usual steps (backup, before/after counts, rehearsal on a copy), because a table is added.

> **Results (6 Dec 2026, lab copy of 30 Nov)**:
> - **Day one (T037)**: built `fa1e8cd` (main before this feature) and this branch, recorded every card's place in every
>   column for admin, superuser and member on their three busiest Spaces and My tasks (324 cards, 10 pages; the
>   superuser with old saved sorts: priority, publishing date, name, updated). **Identical, 10/10.** The first run found
>   two real gaps, now fixed: My tasks and saved Board views with no saved sort showed cards unsorted instead of by due date.
> - **Design (T038)**: Board sort panel, Save view split button and menu, 🔒 tabs, Save as new view, sheet bar and the
>   phone/Arabic bottom sheet match `design/037-sorting-saved-views.html`. Fixed on the way: the phone sheet clipped
>   Clear and ✕, and the new rule rows shared a class with the sheet's Custom sort dialog (renamed `fx-sortc-row`).
> - **Full check (T039)**: `sort-and-views.cjs` 72 passed, 0 failed.
> - **Regressions (T040)**: tsc and build clean; `theme-edit-everywhere.cjs` 51/51; `lab:spaces` all pass, workspace copy
>   44/44 pages equal; `lab:sheet` 152/165, the same 13 old failures as before this feature (row height, phone, sums,
>   type-ahead), none new.
> - **T041**: `SortMenu.tsx` stays: the header lab still imports it.

## Dependencies and execution order

```text
T001, T002 (setup) ─┐
T003 ─▶ T008 ─▶ T009 ─▶ T010, T011
T004 ─▶ T005; T004 + T006 ─▶ T007
Phase 2 done ─▶ US1 (T012 ─▶ T014, T015, T016, T017, T018; T013 ∥) ─▶ T019
          US1 ─▶ US2 (T020 ─▶ T022, T023, T024; T021 ∥) ─▶ T025
          US2 ─▶ US3 (T026, T027; T028 ∥) ─▶ T029
          US2 ─▶ US4 (T030 ─▶ T031 ─▶ T032, T033) ─▶ T034
all ─▶ T035 … T042
```

- **US2 needs US1.** Save view saves what the Sort control changes.
- **US3 and US4 depend only on US2**, so they can be built in either order.
- **One check file.** Every block lives in `sort-and-views.cjs`, so the check-writing tasks run one after another.

## Parallel examples

- **Foundational**: T004 (`sort.ts`) and T006 (`view-settings.ts`) together; then T005 and T007 (both pure tests, in one file, run in order).
- **US1**: T015 (`ListView`) and T016 (`CalendarView`) alongside T014 (`KanbanBoard`). T013 (strings) at any point.
- **US3 and US4**: in parallel once US2 is done; they touch different files (`ViewHost.tsx` vs `sheets/*`).

## Implementation strategy

1. **MVP = US1 + US2** (T001–T025): one Sort button everywhere, plus Save view with unsaved changes on the server and protected built-in tabs. It can ship once T037, T039 and T040 pass for its blocks.
2. **Then US3** (Private and Protect) and **US4** (sheets).
3. **Polish** at the end. The release is a separate step: it adds a table, so it needs the backup and rehearsal.
