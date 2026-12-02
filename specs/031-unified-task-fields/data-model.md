# Data Model: A task's fields, simple and in one place

There are no database or API changes. The panel builds this model on the page from data it already loads.

## TaskProp (registry entry, `src/components/kanban/taskProps.ts`)

| Field | Type | Meaning |
|---|---|---|
| `key` | string | Stable id, e.g. `brand`, `type`, `publish`, `start`, `repeat`, `hours`, `tags`, `planstep`, `cover`, or `cf:<fieldId>` for a Space field |
| `place` | `'chip' \| 'row' \| 'subtle' \| 'fact' \| 'hidden'` | Where it renders (research R1) |
| `order` | number | Position in the list: where it belongs (10s), dates and the rest (20s), Space fields (100 + the Space's order) |
| `label` | message key | `taskPanel.prop.<key>`, or the Space field's own name |
| `filled(task)` | boolean | Research R2 |
| `editable(task, me)` | boolean | Today's `canEdit` and per-field rules |
| `enabled(settings)` | boolean | Brand and Space switch-offs (for example priorities and repeat) |
| `requiredFrom` | stage id \| null | From spec 023 `required_from` |

**Title row**: `brand` (icon before the title), then `priority` (flag after it).
**List, first row**: `people` (owner + assignees in one group), above `type`.
**Quiet line** (always in this order): `due`, then `stage` (no arrow).
**Subtle line**: `spaces` ("Also in …").
**Hidden in the panel**: `hours` (Time estimate).
**Facts**: `stageSince`, `pipeline`, `created`.

## Derived per render

- `rows` = entries with `place='row'`, `enabled`, and (`filled` or in `justAdded`), sorted by `order`.
- `addable` = entries with `place='row'`, `enabled`, `editable`, not `filled` and not in `justAdded`. Those required by the next stage sort first and are marked "needed next".
- `needed` = entries with `enabled`, not `filled`, and `requiredFrom` = the task's next stage.

## Page state

- `justAdded: Set<string>`: cleared when the panel closes or the task changes.
- `addOpen: boolean`, `addQuery: string`: the menu.

Removed state: `fieldsOpen`, `showEmpty`.

## Validation

- Every row key is unique.
- A property is never both a chip and a row.
- `addable ∩ rows = ∅`.
- When the task can't be edited, `addable` is empty and the button is hidden.
