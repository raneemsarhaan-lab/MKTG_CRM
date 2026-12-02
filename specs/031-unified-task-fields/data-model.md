# Data Model: A task's fields, simple and in one place

There are no database or API changes. The panel derives this from data it already loads.

## TaskProp (registry entry, `src/components/kanban/taskProps.ts`)

| Field | Type | Meaning |
|---|---|---|
| `key` | string | `brand`, `priority`, `due`, `stage`, `people`, `type`, `theme`, `pillar`, `publish`, `start`, `repeat`, `tags`, `planstep`, `cover`, `spaces`, `hours`, `cf:<fieldId>` (Space top fields) |
| `place` | `'title' \| 'quiet' \| 'list' \| 'subtle' \| 'fact' \| 'hidden'` | Where it renders (research R1) |
| `order` | number | Position within its place. In the list: `people` 0, then where it belongs (10s), dates and the rest (20s), Space fields (100 + the Space's order) |
| `label` | message key | `taskPanel.prop.<key>`, or the Space field's own name |
| `filled(task)` | boolean | Research R2. `people` is always filled. |
| `editable(task, me)` | boolean | Today's `canEdit` and per-field rules |
| `enabled(ctx)` | boolean | Brand switch-offs (`on(...)`, `FIELD_FEATURE`), and Platform hidden (QF-07) |

Placement:
- **title**: `brand` (before), `priority` (after).
- **quiet**: `due`, then `stage`.
- **list**: `people` first, then the rest.
- **subtle**: `spaces`.
- **fact**: `stageSince`, `pipeline`, `created`.
- **hidden**: `hours`.

## Derived per render (pure, tested)

- `rows` = `list` entries that are `enabled` and (`filled` or in `justAdded`), sorted by `order`.
- `addable` = `list` entries that are `enabled` and `editable`, not `filled` and not in `justAdded`. Needed ones come first.
- `needed` = from `neededFor(...)` (research R4): Space and type fields with `required_from` at or before the next stage, still empty.

## Page state

- `justAdded: Set<string>`, `addOpen`, `addQuery`, `peopleOpen`, `brandOpen`. All are cleared when the panel closes or the task changes.
- Removed: `fieldsOpen`, `showEmpty`.

## Validation rules

- Each key appears in exactly one place.
- `addable ∩ rows = ∅`.
- When the task can't be edited, `addable` is empty, so the button is hidden, and no control shows a hover affordance.
- `hours` never renders in the panel.
- `needed` never contains a field without `required_from`.
