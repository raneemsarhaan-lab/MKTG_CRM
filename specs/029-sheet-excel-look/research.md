# Research: The sheet looks and behaves like a spreadsheet

## R1. Which spreadsheet to follow
- **Decision**: Google Sheets' conventions (order, wording, icons, shortcut placement).
- **Rationale**: The owner's reference is a Google Sheets screenshot; the team works in Google Workspace. Excel's menu shares the same groups (clipboard, insert, delete, filter/sort, comment), so either reads as familiar.
- **Alternatives**: Excel's exact wording ("Insert…", "Delete…" with dialogs). Rejected: the owner showed Google's.

## R2. How the grid look is applied (US1, built)
- **Decision**: `GridCore` takes `look: 'google'`; it sets the grid's row heights for the scrolling maths (25 px rows, 26 px headings, 20 px letters) and adds `.is-google`; all visual changes are CSS scoped to `.fx-sheet-grid.is-google`.
- **Rationale**: One switch, no effect on other grids (blank tabs, task sheets) until chosen.
- **Alternatives**: Changing `ROW_H` globally. Rejected: would change every grid at once.

## R3. The one-row header (US2, built)
- **Decision**: `ViewHost` draws crumbs, tabs, Saved, tools and settings in one row; the workbook's sheet bar is portalled into a slot in that row (`ViewChrome.bar`).
- **Rationale**: The sheet bar's state (comments, Aa, search) stays in the workbook; only its place moves. Narrow screens drop labels progressively (CSS breakpoints at 1500 / 1400 px; Saved always stays visible); phones wrap to two rows.
- **Alternatives**: Moving the sheet bar's controls into `ViewHost`. Rejected: duplicates state and wiring.

## R4. Menu look
- **Decision**: Extend `PopItem` with `icon?: ReactNode`; draw icons inline (18 px stroke SVGs in `menuIcons.tsx`); shortcuts right-aligned in grey; a disabled line's reason becomes a tooltip (`title` + `aria-describedby` on a visually hidden span), not a second visible line.
- **Rationale**: Matches Google; keeps screen-reader access to the reason.
- **Alternatives**: An icon font. Rejected: a new dependency, and tokens/`currentColor` are simpler.

## R5. New lines and the paths they reuse
| Line | Reuses |
|---|---|
| Paste special ▸ Values only / Format only | the format bus `pasteSpecial` (already handled by `useLinkedFormats` and `BlankSheet`) |
| Insert 1 row above / below | linked: `insertRow(here)` (a new post in the same pillar); blank: insert rows |
| Filter by cell value | linked: `useLinkedView` filter for the column, set to the cell's shown value; blank: the sheet's own filter |
| Create a filter | the existing Data › Create a filter |
| Sort sheet A→Z / Z→A (column menu) | `useLinkedView` sort (inside each group, as Data › Sort) |
| Open task / Show edit history | the task panel (`onOpenTask`); history scrolls to Activity |
| Insert link | link columns only: opens the cell's link editor (`onOpen`) |
| Clear row / Clear column | the existing clear path |
| Hide column / Resize | existing column hide (Fields) and resize dialogs |
| Hide row | blank tabs only (linked rows are tasks; hiding them is a filter) |
- **Rationale**: FR-006 — no behaviour changes, so every line calls code that exists.

## R6. What is left out
- **Decision**: Gemini lines, Convert to table, Insert cells / Delete cells (shift cells), Show edit history for plain rows (no task).
- **Rationale**: No such features; shifting cells breaks row = task.
