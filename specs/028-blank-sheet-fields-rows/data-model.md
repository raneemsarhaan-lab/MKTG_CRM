# Data Model: Blank sheets — fields without linking, and Create task per row

## Task (tasks): three new nullable columns (additive)
| Column | Type | Meaning |
|---|---|---|
| `from_sheet_id` | uuid, null | The blank sheet whose row created the task. No foreign key: the label must survive the sheet's deletion. |
| `from_row_id` | uuid, null | That row. |
| `from_sheet_name` | text, null | The sheet's name when the task was created; kept current when the sheet is renamed. |

Set once by `createRowTask` (and by bulk `createTasksForRows` for consistency). Never changed by task edits.

## Sheet (sheets.task_map JSON): compatible change
```ts
interface SheetTaskMap {
  taskCol: string | null           // was: string. null = no bulk matching; rows link one by one
  fields: Record<string, TaskField> // colId → field. TaskField gains `f:<fieldId>` (library fields)
  words?: …; show?: …                // unchanged
}
```
Old maps (taskCol set) read as before.

## Sheet row (sheet_rows): unchanged
`task_id` is now the source of truth for "this row is a task", whether it was matched by the task column, created by Create task, or linked by Link to an existing task.

## Sheet cell (sheet_cells): unchanged
On a **plain** row, a field column's cell holds the row's own value, normalised by the field's kind:
| Field kind | Stored as |
|---|---|
| Stage | the stage id |
| Assignee / Owner / person | the member id |
| Type | the type label |
| Priority | `urgent`/`high`/`normal`/`low` |
| Date / Due | `YYYY-MM-DD` |
| choice | the option id |
| multi | option ids joined by `\u001f` |
| checkbox | `1` / `` |
| text, link, number, money, rating | the text, URL or number |

On a **linked** row, a field cell shows the task's value (as today); the snapshot rule of spec 016 still applies.

## State transitions (row)
```
plain ──Create task / Link to an existing task──▶ linked
linked ──Unlink──▶ plain (cells keep the last task values as the row's own)
linked ──task deleted──▶ plain (task_id set null by the FK; cells keep the snapshot)
```

## Validation
- Create task needs a title (`no_title`) and create rights in the target Space (`not_authorized`).
- A row already linked can't be linked again (`already_linked`).
- A library field value is checked by `src/lib/task-fields.ts` (`parseFieldValue`); a refusal keeps the old cell value with the reason.
