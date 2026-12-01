# Contracts: server actions (src/actions/sheet-links.ts)

All return `{ success: false, error }` on refusal. Errors: `not_authenticated`, `not_found`, `not_authorized`, `no_title`, `already_linked`, `not_linked`, `no_space`, `generic`.

## fieldChoices(sheetId)
→ `{ success: true, board: TaskField[], library: { key: 'f:<id>', name, kind, options, onTypes: string[] }[] }`
The + Column and ⚙ Fields lists. Library fields exclude retired ones.

## createRowTask(sheetId, rowId, values, opts?: { spaceId?: string })
1. Checks the row is on the sheet and plain. `values` are the row's title and field cells as the screen has them (unsaved edits included), keyed by field.
2. Resolves the Space (R4); refuses `no_space` on a My tasks tab without `opts.spaceId`.
3. `createTask(...)` with the Space's defaults, the brand, theme/pillar if set, and `from_sheet_id`, `from_row_id`, `from_sheet_name`.
4. Applies Stage via `moveTask` if set and allowed; library values via `setFieldValues` when the type carries the field.
5. Sets `sheet_rows.task_id`.
→ `{ success: true, taskId, space, at, tasks, kept: { field, reason }[] }` (`at`: the task's updated_at, for undo)

## undoRowTask(sheetId, rowId, taskId, at)
Deletes the task only if it is unchanged since Create task (research R7). → `{ success: true, deleted }`

## rowTaskPlaces(sheetId) / sheetOrigin(sheetId, rowId)
Where Create task puts the task (and the Spaces to choose from); where a task's "From sheet" label leads, or `gone`.

## Link to an existing task / Unlink
Built as undo steps of the sheet (a `rowTasks` change, saved by `applySheetChanges`), so no separate actions: Link picks a task with Choose a task; Unlink writes the task's current field values into the row's cells and clears `task_id`.

## Existing, changed
- `applySheetChanges`: accepts `taskMap` with `taskCol: null`.
- Sheet load (`sheets.ts`): `rowTasks` and `tasks` come from `sheet_rows.task_id`, with or without a task column.
- `writeTaskFields`: accepts `f:<fieldId>` and routes it to `setFieldValues`.
- `createTasksForRows` (bulk): also sets the three origin columns.
- Sheet rename: updates `from_sheet_name` on its tasks.
