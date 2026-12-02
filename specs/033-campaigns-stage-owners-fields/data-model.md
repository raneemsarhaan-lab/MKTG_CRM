# Data Model: Campaigns, stage owners, Caption and TOV for every type

## projects (theme)

| Column | Type | Notes |
|---|---|---|
| `campaign` | boolean, default false | Only meaningful when `is_theme` |
| `campaign_color` | text, null | A palette token name, `campaign-1` … `campaign-6`; null means `campaign-1` |

**Validation**:
- Only an admin, a superuser or the theme's owner may change these fields.
- `campaign_color` must be one of the 6 token names.

## task_assignees

| Column | Type | Notes |
|---|---|---|
| `via_stage` | text, null | The stage whose owner rule added this person; null means added by hand |

**State transitions** (per task, per move from `A` to `B`):
- Leaving `A`: delete rows with `via_stage = A`.
- Entering `B` with owner `m`: if `m` isn't an assignee, insert `(task, m, position = last, via_stage = B)` and notify `m`. If `m` is already an assignee, do nothing.
- Hand edit: saving the People card keeps `via_stage` for people it keeps, sets null for people it adds, and drops the rows it removes.

## task_fields.options

| Key | Type | Notes |
|---|---|---|
| `all_types` | boolean | The field applies to every task type, through one link per type (below) |

## task_type_fields

| Column | Type | Notes |
|---|---|---|
| `via_all_types` | boolean, default false | Made by the "All types" switch, with `required_from = null`. Switching off deletes only these. Editing the link by hand sets it to false |

**Keeping links in step** (research R6):
- When `all_types` is switched on, add the missing links.
- When it is switched off, delete the `via_all_types` links.
- Creating a content type adds a link for each `all_types` field.

## Pure functions (`src/lib/stage-owner.ts`)

- `ownerRoleFor(stage, spaceSettings) → string | null`
- `syncPlan({ assignees: {id, via_stage}[], from, to, ownerId }) → { add: {id, via_stage} | null; remove: id[] }`
