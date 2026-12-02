# Data Model: The Google Sheets look on every sheet

No schema change. Nothing new is stored.

## Grid model (client only)
`GridModel` (`src/components/sheet/GridCore.tsx`), as used:

| Field | Meaning | Change |
|---|---|---|
| `look?: 'google'` | Google heights (25 / 26 / 20 px) and `.is-google` | now set by `TaskSheet` and `BlankSheet` too |
| `letters?: boolean` | the letters band above the names | `TaskSheet` and blank tabs in the Content look turn it on |
| `rowNoWidth` | row-number gutter width | also written to the grid as `--gs-no` (research R2) |

## Saved data that must not change
| Data | Where | Rule |
|---|---|---|
| Blank row heights | `sheet_rows.height` | kept; only `null` rows draw at 25 px |
| Blank column widths, formats, merges, outline groups, filters, protection | `sheet_cols`, `sheets.view`, `sheet_cells` | kept as is |
| Blank tab look | `sheets.view.look` (`grid` / `content`) | kept; both drawn in the Google look |
| Task sheet folds | `TaskSheet` state (not saved) | as the Content sheet's themes (`ContentSheet` `collapsed`) |
