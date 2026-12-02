# Research: Sheet formatting fixes

## R1. B2: why board sheets share the Content sheet's formatting
- **Finding**: `ContentGrid` (`src/components/content/ContentGrid.tsx`) passes the literal `'linked_content'` as the sheet key to `useLinkedView` (view: sort, filter, rules), `useLinkedFormats` (formats), `useLinkedEdits` and `withCommentPaste` (comments). Every Space and brand board sheet draws with `ContentGrid`, so all of them use the Content sheet's row (`sheets.linked_key = 'linked_content'`). Each board sheet already has its own row: `tasks:space:<spaceId>` for Design and Planning, `tasks:brand:<brandId>` for brands, `linked_video` for Video (2 Dec 2026, database). The server already resolves those keys (`linkedWhere` in `src/actions/sheets.ts`, `sheetWhere` in `src/actions/sheet-comments.ts`). `TaskSheet` (My tasks) already passes its own key.
- **Also found**: The workbook's comments panel already uses the right key. `SheetComments` gets `sheetRef` = `open.linkedKey` for `linked_tasks` sheets (`Workbook.tsx`). So today a comment added from the panel on the Design sheet lands on the Design sheet, and one added in the grid lands on the Content sheet.
- **Decision**: The workbook passes that same key to the grid. `LinkedFormatsContext` (`src/components/sheets/format/context.ts`) gains `sheetKey`, set by `Workbook` with the expression `SheetComments` uses. `ContentGrid` uses `context.sheetKey ?? 'linked_content'` for view, formats, edits and comment paste.
- **Mapping in practice** (database, 2 Dec 2026):
  - Content → `linked_content`
  - Design, Planning → `tasks:space:<id>`
  - Video → `linked_video` (the Video Space has no `tasks:space:` row)
  - brand → `tasks:brand:<id>`
- **Rationale**: One source of truth (the sheet the workbook opened), the same one the comments panel uses. No new data, and no guessing from Space ids (which would get Video wrong).
- **Alternatives**: Deriving the key from `ContentSheet`'s `sheet` id. Rejected: Video maps to `linked_video`, not `tasks:space:`, so a mapping table would have to special-case it.
- **Alternatives**: Migrating old formats to the sheet they "belong" to. Rejected: nothing records which sheet a format was made on (spec Assumptions).
- **Check**: The key always names a sheet row that exists, because it is the row the workbook opened.

## R2. B1: why wrap doesn't show on board sheets
- **Finding**: `useLinkedFormats.cellStyle` puts `white-space: pre-wrap` on the cell, but the text inside is a `.fx-sheet-ellipsis` span with its own `white-space: nowrap`. Row height comes only from heights saved by hand (`useLinkedMenu.rowHeight`). Without an auto height, Google-look rows stay at 25 px.
- **Decision**:
  - (a) A wrapped cell gets the class `is-wrap`. CSS lets its `.fx-sheet-ellipsis` (and the title's text) wrap: `white-space: pre-wrap; overflow-wrap: anywhere; text-overflow: clip`, aligned to the cell's vertical alignment.
  - (b) `rowHeight` for linked rows becomes: the hand-set height if any; otherwise the tallest of `fitHeight(shownText, style, width)` over the row's shown columns with `wrap` or `rot`, when it is above the grid's row height; otherwise `null` (default).
  - `fitHeight` (`src/components/sheets/format/fit.ts`) is the same measure blank tabs use.
- **Rationale**: The same rule and the same measure as blank tabs (`BlankSheet` `autoH`).
- **Alternatives**: CSS `height: auto` rows. Rejected: `GridCore` virtualises with known heights.

## R3. B4: rotated text spills or is cut
- **Finding**: `sheet-format.ts` (`toCss`) rotates the text span with `transform: rotate()` and `display: inline-block`. Linked cells don't clip, so the turned span draws over neighbours. `fitHeight` ignores rotation, so blank rows don't grow for it. Wrapped and rotated text is centred around its middle, so its start goes above the cell.
- **Decision**:
  - `fitHeight` adds rotation: height = text width × |sin θ| + line × |cos θ| (vertical: characters × line). Wrapped text uses its wrapped block.
  - A rotated cell clips (`overflow: hidden` on a wrapper) and rotates from its start corner (`transform-origin` by alignment), so the first word is visible.
- **Rationale**: Google grows the row for rotated text; clipping guarantees "never outside its cell".

## R4. B5: column moves aren't undoable on board sheets
- **Finding**: Blank tabs record moves as `ColOrderChange`. Board sheets move columns through `useSheetColumns.doMove` (the shared layout, or a person's own layout). That calls the server and nothing is recorded in the linked undo stack (`LinkedChange` in `src/lib/sheet-undo.ts`).
- **Decision**: A new `LinkedChange` kind, `colMove { key, before: string | null, after: string | null }` (the column it sat in front of, before and after). `useSheetColumns` gets an optional `onMoved(key, was, now)` callback. `ContentGrid` and `TaskSheet` record it with the linked edits (`record('moveCol', …)`). Replay calls `cl.move(key, before)`, so the undo goes through the same path (shared or personal layout) as the move.
- **Rationale**: One undo stack per sheet, as for formats and view. No new server action.
- **Alternatives**: Snapshotting the whole layout. Rejected: it would also undo other people's moves.

## R5. Testing
- **Decision**: Re-use the audit scripts as a running-app check, `scripts/spreadsheet-lab/realapp/format-audit.cjs`: 13 features × 4 sheets, reload, clean-up. Assert per-sheet isolation (fill on Design not on Content), wrap height, rotation bounds (the rotated box stays inside the cell's box) and Ctrl+Z after a column drag. Add `fitHeight` rotation cases to the pure checks.
