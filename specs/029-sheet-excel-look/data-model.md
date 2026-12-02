# Data Model: The sheet looks and behaves like a spreadsheet

No schema change. Nothing new is stored.

## Menu line (client only)
`PopItem` (src/components/sheets/PopMenu.tsx), extended:

| Field | Type | Meaning |
|---|---|---|
| `key` | string | stable id (`data-menu-item`) for tests |
| `label` | string | the line's words (EN/AR strings) |
| `icon` | ReactNode? | **new**: an 18 px inline icon from `menuIcons.tsx` |
| `kbd` | string? | the shortcut, shown right-aligned in grey (⌘ on Mac, Ctrl elsewhere) |
| `disabled` / `why` | boolean / string? | greyed; `why` is now a tooltip (and screen-reader description), not a visible line |
| `sub` | boolean? | opens a submenu (▸) |
| `danger` | boolean? | kept for Delete lines that confirm |

## Saved sheet view (existing, `useLinkedView`)
Filter by cell value and Sort A→Z / Z→A write the same `filter` / `sort` the Data menu writes today; undo and sharing are unchanged.

## Grid look (built)
`GridModel.look?: 'google'` — G_ROW_H 25, G_HEAD_H 26, G_LETTERS_H 20 (src/components/sheet/GridCore.tsx).
