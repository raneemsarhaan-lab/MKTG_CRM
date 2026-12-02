# Tasks: The sheet looks and behaves like a spreadsheet

**Input**: `specs/029-sheet-excel-look/` (spec, plan, research, data model, contracts, quickstart)
**Designs**: `design/linked-sheet-google.html`, `design/one-row-header.html`, `design/sheet-context-menu.html`
**Tests**: `npm run lab:sheet` (no new failures beyond the 18 known on main) and the running-app check `scripts/spreadsheet-lab/realapp/context-menu.cjs` (requested by the quickstart).

## Phase 1: Foundation

- [X] T001 `GridModel.look?: 'google'` with per-grid row, heading and letter heights and the `is-google` class in `src/components/sheet/GridCore.tsx`
- [X] T002 [P] `ViewChrome.bar` (a slot for the workbook's sheet bar) in `src/components/views/view-chrome.tsx`

## Phase 2: US1 — the grid looks like Google Sheets (P1)

- [X] T003 [US1] Content grid: `look: 'google'`, letters, 62 px row numbers, text-only headings, theme fold box (`data-theme-fold`), link chips and the "+ link" hint in `src/components/content/ContentGrid.tsx`
- [X] T004 [P] [US1] `.fx-sheet-grid.is-google` look, frozen-title offsets, `--gs-muted` contrast in `src/app/globals.css`
- [X] T005 [US1] Lab checks follow the new look (`cus1-1`, `cus1-5`; Show published on by default) in `scripts/sheet-lab/scenarios/content.mjs` and `scripts/sheet-lab/scenarios.mjs`

## Phase 3: US2 — the header is one row (P1)

- [X] T006 [US2] One-row header (crumbs, tabs, Saved, tools, sheet-bar slot, settings) in `src/components/views/ViewHost.tsx`
- [X] T007 [US2] The workbook portals its sheet bar into `chrome.bar` (`is-in-head`) in `src/components/sheets/Workbook.tsx`
- [X] T008 [P] [US2] `.fx-sh1*` CSS, 1500 / 1300 px icon-only breakpoints, phone wrap in `src/app/globals.css`

## Phase 4: US3 — right-click menus like Google Sheets (P2)

- [X] T009 [US3] `PopItem.icon`; an icon column when any line has one; a greyed line's reason as a tooltip and description in `src/components/sheets/PopMenu.tsx`
- [X] T010 [P] [US3] Inline 18 px menu icons in `src/components/sheet/menuIcons.tsx`
- [X] T011 [P] [US3] Menu CSS (`.fx-sh-menu.is-iconed`, `.fx-sh-mi-ic`, `.fx-sh-why.is-tip`) in `src/app/globals.css`
- [X] T012 [P] [US3] Strings (paste special, insert 1 row, clear row/column, create/remove filter, filter by cell value, open task, edit history, insert link, more cell actions, sort, rename, edit field) in `messages/en.json` and `messages/ar.json`
- [X] T013 [US3] Linked cell / row / column menus in Google's order with the new lines (Paste special, Insert 1 row above/below, Filter by cell value, Open task, Show edit history, Insert link, View more cell actions, Sort A→Z / Z→A) in `src/components/sheet/useLinkedMenu.tsx`
- [X] T014 [US3] Hand `useLinkedMenu` insert above/below, open task (with history), shown text, link columns and the cell editor from `src/components/content/ContentGrid.tsx` and `src/components/content/ContentSheet.tsx`
- [X] T015 [US3] Blank tab menus in the same look and order (spec 028 task lines on top; Paste special, Create a filter, Filter by cell value, Sort, View more cell actions) in `src/components/sheets/BlankSheet.tsx`
- [X] T016 [US3] Running-app check of the menus in `scripts/spreadsheet-lab/realapp/context-menu.cjs`

## Phase 5: Polish

- [X] T017 Build, `npm run lab:sheet`, spec 028 `blank-fields.cjs`, screenshots of the menus, HANDOVER note

## Dependencies

T001 → T003–T005. T002 → T006–T007. T009–T012 → T013–T015 → T016 → T017. US1, US2 and US3 are independent of each other.
