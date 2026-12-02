# Feature Specification: The sheet looks and behaves like a spreadsheet

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `029-sheet-excel-look`)
**Created**: 2026-12-02
**Status**: Draft
**Input**: Owner, 2 Dec 2026: "the sheet UI/UX to be more of excel sheet, the sheet bar to be in one row and the right click on sheets to be like the excel sheet."

**Designs**: `design/linked-sheet-google.html` (approved, built in PR #141), `design/one-row-header.html` (approved, built in PR #141), `design/sheet-context-menu.html` (awaiting approval).

## Context

A Space's Sheet view is the team's main working surface. People compare it with Google Sheets and Excel every day. Three things made it feel unlike a spreadsheet: the grid (tall rows, no column letters, large pills, "+ link" everywhere), the stack of three header rows above the grid, and a right-click menu that differs in order, wording and look from the spreadsheet menus people know.

## User Scenarios & Testing

### User Story 1 — A grid that reads like a spreadsheet (Priority: P1) — built

A planner opens the Content Space's Sheet. Column letters A, B, C… sit above bold column names; rows are compact (25 px) with thin grey lines; the selected cell has the blue border and fill square, and its row number and column letter turn blue. Stage and Type are small dropdown chips, people are person chips, links are link chips, and empty cells are empty. Themes fold from a − / + box beside the row numbers.

**Independent test**: Open any Space's Sheet; count rows at 1440 × 900 (≥ 25 visible); select a cell and see its row number and letter highlighted; fold a theme from its box.

**Acceptance**
1. **Given** the Sheet view, **Then** a letters row shows above the column names, and the column names carry no kind icons.
2. **Given** a selected cell, **Then** its row number and column letter are highlighted, as in Google Sheets.
3. **Given** a piece with no working doc, **Then** its Working Doc cell is empty until selected, when "+ link" appears.
4. **Given** a theme, **When** its − box is clicked, **Then** the theme folds and the box shows +.

### User Story 2 — The header in one row (Priority: P1) — built

Where you are, the view tabs, Saved, the page's tools and the page settings share one row; on the Sheet view the sheet's own bar (Theme, comments, search, Filters, people, Aa, + New) joins that row.

**Independent test**: Open a Space's Sheet at 1440 × 900; the header is one row (≤ 50 px); the grid starts ~115 px higher than before.

**Acceptance**
1. **Given** a laptop width (≤ 1300 px), **Then** nothing wraps: "Spaces /" and Saved drop first, then other views, Theme, Filters and + View show icons only; the open view keeps its name.
2. **Given** a phone, **Then** the header keeps two rows and nothing scrolls sideways.

### User Story 3 — The right-click menu of a spreadsheet (Priority: P1)

Right-clicking a cell, a row number or a column heading opens a menu in Google Sheets' order and words, with an icon on every line and the shortcut in grey: Cut, Copy, Paste, Paste special ▸ | Insert 1 row above, Insert 1 column to the left / right | Delete row, Delete column, Archive row | Create a filter, Filter by cell value | Open task, Show edit history | Insert link, Comment | View more cell actions ▸.

**Independent test**: Right-click a piece's Title cell, a row number and a column heading; each menu matches `design/sheet-context-menu.html`; every action does what it did before.

**Acceptance**
1. **Given** a line that can't be used (Delete column on Title), **Then** it is greyed and says why on hover, with no second line of text in the menu.
2. **Given** Filter by cell value on a Type cell "Post", **Then** the column's filter shows only "Post".
3. **Given** Show edit history on a piece, **Then** the task panel opens at its activity.
4. **Given** Insert 1 row above on a piece, **Then** a new post is added in the same pillar above it, as "New piece in this theme" did.
5. **Given** a blank tab, **Then** its menus use the same look and order (its own actions kept).

### Edge cases
- A selection of several areas: lines that act on one area are greyed with the reason (as today).
- Read-only (protected) sheets: editing lines greyed with "This sheet is protected".
- Arabic: menus, gutter and header mirror; shortcuts stay left-to-right.
- Phones: the long-press menu shows the same lines without shortcuts.

## Requirements

- **FR-001** The linked sheet shows column letters, 25 px rows, Google-style selection, small chips, empty empty-cells and the group gutter (US1).
- **FR-002** The page header is one row on desktop for every Space, brand and My tasks page; the Sheet view's bar is part of it (US2).
- **FR-003** Right-click menus on cells, row numbers and column headings follow Google Sheets' order, wording, icons and shortcuts (US3).
- **FR-004** Unavailable menu lines are greyed with the reason as a tooltip, not as inline text.
- **FR-005** New menu actions: Paste special (values only, format only), Filter by cell value, Show edit history, Insert link, Insert 1 row below (row menu), Clear row/column, Sort sheet A→Z / Z→A (column menu); each uses the sheet's existing paths (paste, filter, sort, task panel, link editor).
- **FR-006** No action changes what it did; undo and permissions are unchanged.
- **FR-007** All new words exist in English and Arabic.

## Success criteria
- **SC-001** ≥ 25 rows visible in the Sheet view at 1440 × 900 (was ~15).
- **SC-002** The header plus sheet bar take ≤ 50 px on desktop (was ~175 px with three rows).
- **SC-003** Every right-click menu line matches the approved design; no menu line wraps or shows inline help text.
- **SC-004** No new failures in `npm run lab:sheet` beyond the 18 known on main; axe finds no serious issue in the menus.

## Assumptions
- "Excel sheet" means the Google Sheets look the owner showed (screenshot of Google Sheets' context menu, 2 Dec 2026); Excel and Google Sheets share these conventions.
- Gemini, Convert to table and Insert cells (shift cells) are left out: the app has no such features.
- The Board view keeps its own toolbar row under the one-row header.
