# Contracts: the sheet's right-click menus (US3)

Design: `design/sheet-context-menu.html`. Every line: icon · words · shortcut (grey, right). `—` is a divider. A line shown greyed gives its reason on hover.

## Cell (linked sheet)
| Line | Shortcut | Shown when | Greyed when (reason) | Does |
|---|---|---|---|---|
| Cut | ⌘X | always | several areas ("one area") | cut |
| Copy | ⌘C | always | — | copy |
| Paste | ⌘V | always | protected | paste |
| Paste special ▸ Values only / Format only | ⌘⇧V / ⌘⌥V | always | protected | format bus `pasteSpecial` |
| — | | | | |
| Insert 1 row above | | piece / line rows | several areas | new post in the same pillar, above |
| Insert 1 column to the left | | always | on Title ("Title stays the first column") | insert column |
| Insert 1 column to the right | | always | several areas | insert column |
| — | | | | |
| Delete row | | plain rows (lines) | not allowed ("can't delete") | delete line (asks) |
| Delete column | | always | Title / pipeline column (reason) | delete column |
| Archive row | | task rows | not allowed | archive (asks) |
| — | | | | |
| Create a filter | | always | — | Data › Create a filter |
| Filter by cell value | | the cell has a value | — | column filter = this value |
| — | | | | |
| Open task | | task rows | — | task panel |
| Show edit history | | task rows | — | task panel at Activity |
| — | | | | |
| Insert link | ⌘K | link columns | dropped / not allowed | the cell's link editor |
| Comment | ⌘⌥M | in a workbook | — | new comment |
| — | | | | |
| View more cell actions ▸ Clear (Delete) · Resize row · Resize column · Data validation | | always | as today | as today |

## Row number (linked)
Cut, Copy, Paste, Paste special ▸ — Insert 1 row above, Insert 1 row below — Delete row, Clear row, Archive row, Resize row — Open task.
(Hide row: blank tabs only.)

## Column heading or letter (linked)
Cut, Copy, Paste — Insert 1 column to the left / right — Delete column, Clear column, Hide column, Resize column — Create a filter, Sort sheet A to Z, Sort sheet Z to A — Rename column, Edit field…

## Blank tabs
Same look and order. Blank-only lines stay in their groups: Hide row (row menu), Create task in <Space> / Link to an existing task… / Unlink from task (spec 028, top group of the row menu), Insert row/column above/below/left/right as today.

## Keyboard and accessibility
- Arrow keys move, Enter chooses, Esc closes, → opens a submenu; the reason of a greyed line is read as its description.
- Arabic: the menu and submenus open to the left; shortcuts stay LTR.
- Phone: long-press opens the same lines without shortcuts.
