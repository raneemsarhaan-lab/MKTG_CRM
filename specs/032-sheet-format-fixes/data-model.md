# Data Model: Sheet formatting fixes

No schema change.

## Board sheet key (client)
`LinkedFormatsContext` (`src/components/sheets/format/context.ts`) gains `sheetKey?: string`: the open sheet's key, set by `Workbook` exactly as it sets `SheetComments`' `sheetRef`.

| Open sheet (`sheets.kind`) | Key used for formats, view, comments |
|---|---|
| Content (`linked_content`) | `linked_content` |
| Video (`linked_video`) | `linked_video` |
| Design, Planning (`linked_tasks`) | its `linked_key`: `tasks:space:<spaceId>` |
| a brand board (`linked_tasks`) | `tasks:brand:<brandId>` |

Existing `sheet_formats`, `sheet_comments` and `sheets.view` rows are not moved (spec FR-003).

## Undo (client)
`LinkedChange` (`src/lib/sheet-undo.ts`) gains:

| Kind | Fields | Invert |
|---|---|---|
| `colMove` | `key: string`, `before: string \| null`, `after: string \| null` (the column it stood in front of, before and after the move; `null` = last) | swap `before` and `after` |

## Row height (client)
Linked row height = hand-set height (`setLinkedRowHeights`) ?? the tallest `fitHeight` of its shown wrapped or rotated cells (if above 25 px, max 400) ?? default. Nothing new is stored.
