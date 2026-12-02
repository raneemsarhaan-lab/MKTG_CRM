# Feature Specification: The Google Sheets look on every sheet

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `030-all-sheets-google-look`)
**Created**: 2026-12-02
**Status**: Draft
**Input**: Owner, 2 Dec 2026: "apply the same Google Sheets look to all sheets across the tool"

**Builds on**: spec 029 (`specs/029-sheet-excel-look/`, merged in PR #141): the Google look on the Content sheet, the one-row header and the right-click menus.
**Design**: `design/all-sheets-google.html` (approved by the owner, 2 Dec 2026).

## Context

Spec 029 gave the Space sheets (Content, Design, Video and Planning, which all draw with the Content sheet's grid) and the brand pages' board tabs the Google Sheets look. Two kinds of sheet still use the older look:

| Sheet | Where people meet it | Today |
|---|---|---|
| **Task sheet** | My tasks › Sheet; a brand page's saved view | 34 px rows, an icon before every column name, no column letters, large stage pills, grey group bands |
| **Blank tabs** | any ＋ tab in a Space, brand or My tasks workbook | letters only (no names row), 34 px rows, older selection and row-number look; in the "Content look" a names row without letters |

Brand pages also keep a second header row (Brand · Assets · Settings) under the one-row header.

The right-click menus are already the same everywhere (spec 029 US3).

## User Scenarios & Testing

### User Story 1: My tasks reads like Google Sheets (Priority: P1)

A designer opens My tasks › Sheet. It looks like the Content sheet: column letters above bold names with no icons, 25 px rows, thin grey lines, small chips for stage and people, the blue selection with its row number and letter highlighted. The groups ("Working on · 3", "Handed off · I own it · 19") are grey bands with a − / + box beside the row numbers, as themes have on the Content sheet.

**Independent test**: Open `/me?view=sheet` at 1440 × 900. Count rows (≥ 25 visible), select a cell, fold a group.

**Acceptance**
1. **Given** My tasks › Sheet, **Then** a letters row shows above the column names, and the names carry no kind icons.
2. **Given** a selected cell, **Then** its row number and letter turn blue.
3. **Given** a group, **When** its − box is clicked, **Then** the group's rows hide and the box shows +. As with the Content sheet's themes, folds last while the page is open.
4. **Given** the My notes column, **Then** it keeps its "yours alone" note and its own colour band.

### User Story 2: Blank tabs read like Google Sheets (Priority: P1)

A planner adds a ＋ tab in the Content Space. It looks like a new Google Sheet: letters A, B, C… in a light grey band, row numbers in a grey gutter, 25 px rows, thin lines, a blue selection, and a ＋ after the last column. A blank tab in the "Content look" (its first row used as names) shows the letters above those names, as the Content sheet does.

**Independent test**: Add a ＋ tab, type in a few cells, resize a row, then switch the tab to the Content look (⚙ Fields › Look).

**Acceptance**
1. **Given** a new blank tab, **Then** rows are 25 px unless a person resized them; a resized row keeps its height.
2. **Given** the Content look, **Then** letters sit above the names row.
3. **Given** a blank tab with grouped rows (Data › Group), **Then** the outline boxes keep working in the row-number gutter.
4. **Given** fills, borders, merges and conditional formats, **Then** they show exactly as before.

### User Story 3: Brand pages keep one header row (Priority: P2)

On a brand page, Brand · Assets · Settings join the one-row header (after the brand's name), so the sheet starts as high as on a Space page.

**Independent test**: Open a brand page at 1440 × 900; the header is one row (≤ 50 px); Assets and Settings still open.

**Acceptance**
1. **Given** a brand page at ≥ 1180 px, **Then** Brand · Assets · Settings sit in the header row and nothing wraps.
2. **Given** a phone, **Then** the header wraps to two rows as Space pages do, with no sideways scroll.

### Edge Cases
- Zoom (View › Zoom) keeps the new row heights in proportion, as on the Content sheet.
- Arabic: letters stay A, B, C (Google keeps Latin letters in Arabic); the grid mirrors.
- Print view (File › Print) prints the cells, not the letters band, as today.
- A protected blank tab still greys its locked cells.
- Old sheets saved with a "grid" or "content" look keep that choice. Only the drawing changes.

## Requirements

### Functional Requirements
- **FR-001**: Every sheet drawn by the shared grid (Space sheets, brand board tabs, My tasks, brand views, blank tabs) MUST use the Google look: letters row, 25 px default rows, 26 px names row, grey row-number gutter, blue selection with highlighted row number and letter, small chips.
- **FR-002**: Column names MUST be text only in the grid. Kind icons stay in ⚙ Fields and the ＋ Column menu.
- **FR-003**: Group rows on the task sheet MUST be grey bands with a − / + fold box in the row-number gutter.
- **FR-004**: Blank tabs MUST keep every saved row height, column width, format, merge, outline group, filter and protection. Only rows with no saved height change (to 25 px).
- **FR-005**: The frozen first column MUST line up with each grid's row-number width. It must not assume the Content sheet's 62 px.
- **FR-006**: No behaviour changes: editing, paste, undo, menus, filters and saving work as today.
- **FR-007**: Brand pages MUST show their Brand · Assets · Settings switch in the one-row header (US3).
- **FR-008**: Colours come from the existing Google-look variables. No new literals outside `globals.css`.

### Key Entities
None new. A blank tab's saved `view.look` ("grid" | "content") keeps its meaning (letters only, or a names row); both are drawn in the Google look.

## Success Criteria
- **SC-001**: At 1440 × 900, My tasks and a blank tab show ≥ 25 rows (today about 17).
- **SC-002**: On every sheet, the first column, the row numbers and the letters line up at 100 % and 125 % zoom (no overlap, no gap).
- **SC-003**: `npm run lab:sheet` shows no new failures beyond those already on main; the spec 028 and 029 running-app checks still pass.
- **SC-004**: A brand page's header is one row (≤ 50 px) at 1440 px.

## Assumptions
- "All sheets" means every grid drawn by the shared sheet grid. Board, List, Calendar and Assets tables are not sheets and are out of scope.
- The Google look is the only look. There is no switch back to the old look (the owner asked for one look everywhere).
