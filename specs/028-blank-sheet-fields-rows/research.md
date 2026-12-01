# Research: Blank sheets — fields without linking, and Create task per row

## R1. Where a row's link lives
- **Decision**: The row's own `sheet_rows.task_id` is the link. The sheet's task column (`task_map.taskCol`) becomes optional and is used only for the bulk option (match many rows by their task cell).
- **Rationale**: `sheet_rows.task_id` already exists and is set by `createTasksForRows` and the matcher. Reading linked rows from it lets one row be linked with no sheet-level setup, which is the owner's rule 4.
- **Alternatives**: Auto-adding a hidden task column on the first Create task. Rejected: it would change the sheet's columns behind the user's back.

## R2. Field columns on an unlinked sheet
- **Decision**: `task_map` may exist with `taskCol: null` and a `fields` map. A field column on a plain row stores the row's own value in `sheet_cells`, normalised with the field's parse and format.
- **Rationale**: Keeps one map for field columns whether or not anything is linked; the cell store is already there.
- **Alternatives**: A separate `field_cols` column. Rejected: two places to keep in step.

## R3. Which fields a blank sheet offers
- **Decision**: Two groups. (a) **Board fields**: the existing `TASK_FIELDS` (Stage, Due, Assignee, Owner, Priority, Type, Theme, Pillar, the four link columns, Task). (b) **Library fields**: every non-retired `task_fields` row, as `f:<fieldId>` (Caption, TOV, Channels, custom fields). Plus Regular column.
- **Rationale**: Matches "space fields, custom fields and regular fields". The Space sheet already offers the library; blank sheets get the same list.
- **Alternatives**: Only fields on the Space's types. Rejected: a planner may want a field before deciding the type.

## R4. Which Space Create task uses
- **Decision**: A Space workbook's tab: that Space (`tabHome`). A brand workbook's tab: the brand's Content Space, changeable in a small menu. A My tasks tab: ask once in a small menu (the member's working Spaces).
- **Rationale**: Most blank sheets live on a Space; asking only where it's ambiguous keeps it one click.

## R5. What goes to the task
- **Decision**: Title → name; Stage, if set and allowed, applied after creation by `moveTask` (else the Space's start); Assignee, Owner, Priority, Type, Due, Theme, Pillar, link columns; library fields through `setFieldValues` when the type carries the field. Values that don't apply stay on the row and are listed in the result note.
- **Rationale**: Mirrors the Space sheet's Make task (`rowValuesToTask`) and keeps all rules in the board's actions.

## R6. The "From sheet" label
- **Decision**: Three nullable task columns: `from_sheet_id`, `from_row_id` (uuid, no foreign keys) and `from_sheet_name` (a snapshot, updated on rename). The card and panel show "From sheet · <name>"; the panel's label links to the sheet at the row. If the sheet or row is gone, it reads "From sheet (deleted)" and isn't a link. Filters get Source › From a sheet.
- **Rationale**: An origin, not a tag: it can't be removed by tag edits, survives sheet deletion, and needs no join to draw.
- **Alternatives**: A workspace tag "From sheet". Rejected: anyone can remove or rename tags, and it can't name the sheet or link to the row.

## R7. Undo of Create task
- **Decision**: Undo unlinks the row and deletes the task only if the task is unchanged since creation (same `updated_at`); otherwise it unlinks only and says the task was kept.
- **Rationale**: Never destroys someone else's work on the task.
