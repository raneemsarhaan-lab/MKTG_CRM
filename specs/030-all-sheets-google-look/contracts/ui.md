# Contracts: the Google look on every sheet

Design: `design/all-sheets-google.html`. Reference: the Content sheet as built in spec 029 (`design/linked-sheet-google.html`).

## Every sheet (Space sheets, brand tabs and views, My tasks, blank tabs)
| Part | Look |
|---|---|
| Letters band | 20 px, `#F8F9FA`, 11 px grey letters; the selected column's letter turns blue on `#D3E3FD` |
| Names row | 26 px, 13 px bold names, **no kind icons**; 2 px bottom line |
| Rows | 25 px unless a person resized them; 1 px `#E2E3E3` lines; 13 px text |
| Row numbers | grey gutter (`#F8F9FA`), 11 px; the selected rows' numbers turn blue |
| Selection | 2 px `#1A73E8` border, fill square bottom-right |
| Chips | stage / type: 18 px rounded chips with ▾; people: 18 px grey chip with a 14 px avatar |
| Frozen first column | starts exactly at the row-number gutter's width (`--gs-no`) |

## Task sheet (My tasks, brand views)
| Part | Look / behaviour |
|---|---|
| Group row ("Working on · 3") | grey band, bold label, grey count; a − / + box in its row-number gutter folds it; its rows carry a thin line in the gutter |
| My notes column | keeps its note above the grid and its own tint |
| Empty sheet | unchanged message |

## Blank tabs
| Look setting (`view.look`) | Header |
|---|---|
| `grid` (default) | letters only (row 1 is data), as a new Google Sheet |
| `content` | letters above the names row's text |

Outline boxes (Data › Group) stay in the row-number gutter, which widens by 12 px per level, as today.

## Brand page header (US3)
`Brand · Assets · Settings` is a segmented switch in the one-row header, after the brand's name. ≥ 1180 px: one row, nothing wraps. Phone: wraps with the view tabs.

## Accessibility
- Letters are presentational (`aria-hidden`), and the column header's `aria-label` is the name.
- The fold box is a button with "Collapse <group>" / "Expand <group>", and is out of the tab order like the Content sheet's.
- Contrast: grey text on the bands ≥ 4.5:1 (`--gs-muted` `#5F6368`).
