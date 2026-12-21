# Research: Split the first column by brand (spec 039)

## R1 — Where the choice is kept

- **Decision**: a new Board view setting `splitBrands?: boolean` in `ViewSettingsJson` (`src/lib/view-settings.ts`),
  cleaned like `byBrand`, saved through `useViewState` (spec 037): the person's unsaved change until Save view.
- **Rationale**: the owner chose "like Sort"; spec 037 already carries `byBrand`, `scope`, `sort` this way, with
  Save view / Revert and protected Boards. No schema change (`view_settings.settings` is JSON).
- **Alternative**: a Space setting (rejected: changes everyone's Board at once).

## R2 — Which column

- **Decision**: the Space's first column on its Board: `rangeOf(space.settings.flow)[0]` (the flow's "Starts at"),
  or with the Space's own stages (spec 022) the first entry. Not on the Board page, My tasks, brand pages, or a
  Space › Brand folder (`sheetBrandId` / folder brand set).

## R3 — The columns

- **Decision**: one column per brand from `brands` (name order, as the sidebar), plus "No brand" when tasks without a
  brand are in that stage. A column's tasks are `tasksByStage[first].filter(brand)`; the sort and filters already
  applied there (spec 037), so each brand column is the same list cut by brand. Header: the stage pill + the brand's
  mark and short name; the count is that brand's.
- **Group by brand** (headings inside columns) is skipped for the split column (each column is one brand).

## R4 — Drag and drop

- **Decision**: droppable ids for brand columns are `stage::brand:<id>` (`stage::brand:none`).
  `stageOfDropTarget` reads the stage before `::`. In `handleDragEnd`: same stage and the card's brand differs from
  the target column's brand → refuse with a note (`board.splitWrongBrand`), no server call. Another stage → the usual
  move (`setTaskStage`); the card shows in its own brand's column.
- **Rationale**: a brand is never changed by a drop (owner's decision 3).

## R5 — New task in a brand column

- **Decision**: the column's "+ New task" opens the task form with `defaultBrandId` = that brand (the form already
  takes a default brand on Space › Brand folders).

## R6 — Phone

- **Decision**: stacked layout lists each brand column as its own section after the stage heading, empty ones hidden
  (as empty stages are hidden on phones today).

## R7 — Design

- A preview (`design/039-split-by-brand.html`) for the owner's approval comes before the screens (constitution §IV).
