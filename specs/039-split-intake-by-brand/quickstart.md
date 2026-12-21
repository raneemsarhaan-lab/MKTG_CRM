# Quickstart: checking spec 039

Lab database only. Nothing here runs on production.

`node scripts/spreadsheet-lab/realapp/split-brands.cjs` (new). Blocks:

| Block | Proves |
|---|---|
| `split` | Content Board: Split by brand on To Do → a column per brand (all brands, name order), counts add up to the old total; Merge → one column |
| `only-first` | no button on other columns; none on a Space › Brand folder, the Board page or My tasks |
| `kept` | reload keeps it for that person; another member doesn't see it; Save view → they do; Revert → one column |
| `drag` | a card from C-In Progress dropped on a brand column moves to To Do in its own brand's column; a card dropped on another brand's To Do column is refused with the note, brand and stage unchanged |
| `new-task` | "+ New task" in a brand column opens the form with that brand chosen |
| `phone-ar` | 390 px, Arabic: brand sections stacked, labels in Arabic |

Every block puts back what it changed; task counts, brands and view settings are compared before and after.
Regressions: `sort-and-views.cjs`, `stage-owners.cjs`, `lab:spaces`, `lab:sheet`.
