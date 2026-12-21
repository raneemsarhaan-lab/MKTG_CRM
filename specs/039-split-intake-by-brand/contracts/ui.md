# UI contract (spec 039) — needs an approved design first (constitution §IV)

## First column heading (`src/components/kanban/KanbanColumn.tsx`)

- A small button `[data-split-brands]` at the end of the heading: "Split by brand" (icon + tooltip); when split, each
  brand column's heading shows "Merge" `[data-merge-brands]` on the first brand column only.
- Only on the Space Board's first column (R2); hidden on a Space › Brand folder.

## Brand columns

- `[data-brand-column="<brandId|none>"]` with `[data-column-count]`; heading = stage pill + brand mark + short name.
- "+ New task" opens the form with that brand chosen.
- Refused drop: a toast `[data-split-note]` "To change the brand, open the task."

## Save view

- Splitting makes the Board view dirty: the Save view button appears (spec 037) like any Sort or filter change.

## Strings (EN / AR)

`board.splitBrands` ("Split by brand" / "تقسيم حسب العلامة"), `board.mergeBrands` ("Merge" / "دمج"),
`board.splitBrandsTip`, `board.splitNoBrand` ("No brand" / "بدون علامة"), `board.splitWrongBrand`.
