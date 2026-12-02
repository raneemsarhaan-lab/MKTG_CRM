# Research: The Google Sheets look on every sheet

## R1. Which sheets still use the old look
Inventory of every grid drawn by `GridCore` (2 Dec 2026, running app, 1440 × 900):

| Grid component | Used by | Google look today |
|---|---|---|
| `ContentGrid` (`src/components/content/ContentGrid.tsx`) | Content, Design, Video, Planning Space sheets; brand page board tabs (through `KanbanBoard` › `ContentSheet`) | ✅ (spec 029) |
| `TaskSheet` (`src/components/views/TaskSheet.tsx`) | My tasks › Sheet (`/me?view=sheet`); a brand page's saved view (`BrandPage.tsx`) | ❌ 34 px rows, icons in headings, no letters |
| `BlankSheet` (`src/components/sheets/BlankSheet.tsx`) | every ＋ tab (Space, brand, My tasks workbooks) | ❌ letters but 34 px rows, older look |

- **Decision**: Turn on `look: 'google'` in `TaskSheet` and `BlankSheet`. `ContentGrid` is unchanged.
- **Rationale**: These are the only two other `GridCore` hosts; the switch and its CSS already exist.
- **Alternatives**: Make `look: 'google'` the `GridCore` default. Rejected for now: the labs' harness grids also draw with `GridCore`, and the explicit switch keeps the change reviewable. Revisit once every host is on it.

## R2. Row-number width and the frozen first column
`globals.css` pins the frozen Title column at `inset-inline-start: 62px` under `.is-google` (the Content sheet's gutter). `TaskSheet` uses `ROW_NO_WIDTH` (46 px). `BlankSheet` uses `46 + outline depth × 12`.
- **Decision**: `GridCore` sets a CSS variable `--gs-no` (the grid's `rowNoWidth`) on the grid. The Google CSS uses `var(--gs-no)` for the frozen column offset and `calc(var(--gs-no) + 6px)` for a spanning title's text.
- **Rationale**: One rule for every grid, and outline depth changes are followed automatically.
- **Alternatives**: Give every host 62 px. Rejected: blank tabs need the extra outline width.

## R3. Task sheet groups as foldable bands
`TaskSheet` already has group rows (`kind: 'group'`, label · count) drawn as `.fx-content-pillar`.
- **Decision**: Draw them as the Content sheet's theme band (grey `--gs-band`, bold) and add the same gutter: a − / + `fx-gs-fold` box in the row-number cell of the group row, a thin `fx-gs-line` beside its rows. Folding is a `collapsed` set in `TaskSheet`'s state, as `ContentSheet` keeps its themes (`useState<Set<string>>`, not saved). Folds last while the page is open.
- **Rationale**: The same look and behaviour as themes, no new state.
- **Alternatives**: No folding, only the band. Rejected: the owner asked for the same look, and the box is part of it.

## R4. Blank tab row heights
`BlankSheet` saves a row's height only when someone resizes it (`sheet_rows.height`). Otherwise it falls back to `BLANK_ROW_H` (24) for its own maths, while `GridCore` draws `ROW_H` (34).
- **Decision**: With the Google look, `GridCore` draws unsaved rows at `G_ROW_H` (25). Nothing is written to the database. Auto-fit (wrapped text) still grows a row as today.
- **Rationale**: FR-004: saved heights are untouched; the look changes only what was never chosen.

## R5. Blank tab headings
- **Decision**: In the "grid" look, a blank tab's heading is just its letter, as in Google Sheets (row 1 is data). In the "content" look, `letters: true` puts the letters above the names row's text, as on the Content sheet.
- **Rationale**: Matches Google (grid look) and the Content sheet (content look).

## R6. Headings without icons on the task sheet
- **Decision**: `TaskSheet`'s `header` returns the column's name only. The `FieldGlyph` stays in ⚙ Fields and ＋ Column. The `aria-label` keeps the name.
- **Rationale**: FR-002, and the same choice spec 029 made for the Content sheet.

## R7. Brand page header (US3)
`BrandPage` renders Brand · Assets · Settings as pills in a row under the `ViewHost` header.
- **Decision**: Pass them to `ViewHost` as a small segmented control placed after the crumbs, in the one-row header (`fx-sh1`). At ≤ 1300 px they keep their words (three short words). On phones they wrap with the view tabs.
- **Rationale**: SC-004; the same pattern as the view tabs.
- **Alternatives**: Move them into the brand's ⋯ menu. Rejected: Assets is used daily and should stay one click away.

## R8. Testing
- **Decision**: Extend `scripts/sheet-lab` checks that assert 34 px rows or icons in headings on the task sheet and blank tabs, add a running-app check `scripts/spreadsheet-lab/realapp/all-sheets-look.cjs` (each sheet: `.is-google`, letters, row height, frozen column offset = row-number width, fold a group, a resized blank row keeps its height), and re-run spec 028 and 029 checks.

## R9. What spec 032 changed underneath (2 Dec 2026, merged in PR #143)
Spec 032 touched the same grids, so this plan builds on it:
- **Wrap and rotation are generic in `GridCore`.** A wrapped cell gets `is-wrap`; turned text sits in `.fx-rot-box`. The task sheet and blank tabs inherit both; nothing to add.
- **Task sheet auto row height.** `TaskSheet` passes `lf.autoHeight(row, …, ROW_H)`.
  - **Decision**: When `TaskSheet` turns on `look: 'google'`, the base becomes `G_ROW_H` (25), so a wrapped task row grows from 25 px, not 34.
- **Blank tab auto row height.** `BlankSheet.autoH` gives any styled cell `fitHeight(...)`, at least 29 px (one line + padding), whenever that is above `BLANK_ROW_H` (24). Under the Google look, a row with only a bold cell would grow from 25 to 29 px.
  - **Decision**: Under the Google look, `autoH` counts only cells that wrap, turn, or have a font size above the default (the rule board sheets follow), and grows a row only above `G_ROW_H`. Saved heights still win (FR-004).
- **Chips in grown rows** stay on one line (`globals.css`, spec 032). This applies to the task sheet's stage and people chips too.
- **The bin** sits at the far end of the Title cell (PR #142). The task sheet has none; blank tabs have none.
