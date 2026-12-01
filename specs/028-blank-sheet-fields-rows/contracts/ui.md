# Contracts: screens and states

Design: `design/028-blank-sheet-fields-rows.html`.

## + Column (after the last heading) and ⚙ Fields
- Groups: **Board fields**, **Library fields** (custom ones marked "custom"), **Regular column…**. No "Link to board first" on any blank sheet.
- Each heading shows a kind mark: board field ◐, library field ☰, regular ≡.

## Field cells
| Row | Cell shows | Edit |
|---|---|---|
| plain | the row's own value | the field's control (stage list, people, choice chips, date picker); refusals keep the old value with the reason |
| linked | the task's value | the same control; saved to the task; the task's edit rules apply ("read only" otherwise) |
| linked, field not on the task's type | hatched, the row's value | edits the row's value |

## Task (row) actions
- Row menu (row number, or right-click): **＋ Create task** (with "in <Space>"), **Link to an existing task…**, **Unlink** (linked rows).
- A **Task** field column, if shown: plain row → "＋ Create task"; linked row → "↗ <task name> · <Space> · <stage>".
- After Create task: a note "Task created in <Space> · Open task ↗", and a second line listing values kept on the row.
- My tasks tab: Create task first asks "Which Space?" (the member's working Spaces).

## From sheet label
- Card: a chip "From sheet · <name>" under the title.
- Panel: the same chip above the title, with "· row N ↗", opening the workbook at the sheet and row.
- Gone sheet or row: "From sheet (deleted)", not a link.
- Filters › Source: Any / From a sheet.
