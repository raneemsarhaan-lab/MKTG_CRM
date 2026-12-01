# Contracts: server actions (src/actions/sheet-links.ts)

All return `{ success: false, error }` on refusal. Errors: `not_authenticated`, `not_found`, `not_authorized`, `no_title`, `already_linked`, `not_linked`, `no_space`, `generic`.

## fieldChoices(sheetId)
→ `{ success: true, board: TaskField[], library: { key: 'f:<id>', name, kind, options, onTypes: string[] }[] }`
The + Column and ⚙ Fields lists. Library fields exclude retired ones.

## createRowTask(sheetId, rowId, opts?: { spaceId?: string })
1. Checks the row is on the sheet and plain; reads the row's title and field cells.
2. Resolves the Space (R4); refuses `no_space` on a My tasks tab without `opts.spaceId`.
3. `createTask(...)` with the Space's defaults, the brand, theme/pillar if set, and `from_sheet_id`, `from_row_id`, `from_sheet_name`.
4. Applies Stage via `moveTask` if set and allowed; library values via `setFieldValues` when the type carries the field.
5. Sets `sheet_rows.task_id`.
→ `{ success: true, taskId, task: LinkedTask, applied: string[], kept: { colId, reason }[] }`

## linkRowTask(sheetId, rowId, taskId)
Links one plain row to an existing task (the task's values win, the row fills gaps). Refuses `already_linked`.
→ `{ success: true, task: LinkedTask }`

## unlinkRowTask(sheetId, rowId)
Clears `task_id`; writes the task's current field values into the row's cells.
→ `{ success: true, cells: { colId, value }[] }`

## Existing, changed
- `applySheetChanges`: accepts `taskMap` with `taskCol: null`.
- Sheet load (`sheets.ts`): `rowTasks` and `tasks` come from `sheet_rows.task_id`, with or without a task column.
- `writeTaskFields`: accepts `f:<fieldId>` and routes it to `setFieldValues`.
- `createTasksForRows` (bulk): also sets the three origin columns.
- Sheet rename: updates `from_sheet_name` on its tasks.
