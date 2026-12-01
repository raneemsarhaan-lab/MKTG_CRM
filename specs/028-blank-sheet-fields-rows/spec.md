# Feature Specification: Blank sheets — fields without linking, and Create task per row

**Feature Branch**: `claude/nice-noether-x4rgei`
**Created**: 2026-12-01
**Status**: Draft
**Input**: Owner, 1 Dec 2026, after reviewing the sheet rules: "3. Blank sheets should be allowed to use the space fields and custom fields and regular fields without linking. 4. When user click create task, it links the row only and it shows the task in the board, and these tasks get labeled that they are from blank sheet."

## Context

A blank sheet is an extra tab (＋) in a Space's, brand's or My tasks' workbook. Today it can use task fields only after the whole sheet is linked (Data › Board: a task column and a mapping), its field list holds only the board's built-in fields, and a row can be made a task only once the whole sheet is linked. The Space sheet (first tab) already lets a plain row hold field values and be linked on its own with Make task. This feature brings blank sheets to the same rules.

## User Scenarios & Testing

### User Story 1 — Fields on an unlinked blank sheet (Priority: P1)

A planner adds a blank tab in the Content Space and adds the columns Stage, Assignee, Type, Caption, Channels and a custom "Hook" field, plus a regular "Notes" column, without linking the sheet. Each field column uses that field's control (stage list, people picker, choice chips, date picker), and the row keeps its own value.

**Independent test**: On a new blank tab, + Column offers Space fields, library fields and a regular column with no "Link to board first" step; picking a value in a Channels cell keeps it after reload.

**Acceptance scenarios**
1. **Given** an unlinked blank sheet, **When** the user opens + Column or ⚙ Fields, **Then** they see three groups: Board fields (Stage, Assignee, Due, Priority, Type, Owner, Pillar, link columns), Library fields (Caption, TOV, Channels, custom fields), and Regular column, all addable.
2. **Given** a field column on an unlinked row, **When** the user edits a cell, **Then** the field's control and validation apply (a choice field offers its options; a date field reads dates) and the value is stored on the row.
3. **Given** a field column, **When** the user types a value the field can't hold, **Then** the cell says why and keeps the old value.
4. Regular columns behave as today on linked and unlinked sheets.

### User Story 2 — Create task on one row (Priority: P1)

The planner chooses Create task on one row. Only that row becomes a task; the rest of the sheet stays as it is. The task appears on the Space's board, carries the row's field values, and shows a "From sheet" label naming the sheet.

**Independent test**: On an unlinked blank sheet with 5 rows, Create task on row 3 makes one task on the board with the row's values and a "From sheet" label; rows 1, 2, 4, 5 stay plain; the sheet does not gain a task column mapping.

**Acceptance scenarios**
1. **Given** a plain row with a title, **When** the user chooses Create task (row menu, or the row's Task cell), **Then** a task is created in the sheet's home Space at its start stage with the Space's defaults, the row's field values are applied where the task type has that field, and only that row is linked.
2. **Given** the new task, **When** anyone opens the board, list or task panel, **Then** the card and panel show a "From sheet · <sheet name>" label that opens the sheet at that row.
3. **Given** a linked row, **When** a field cell changes in the sheet, the board or the task panel, **Then** both sides show the same value (as on linked sheets today).
4. **Given** a row with no title, **When** Create task is chosen, **Then** it is refused with "Give the row a title first".
5. **Given** a user who may not create tasks in that Space, **When** they choose Create task, **Then** it is refused with the Space's reason.
6. Unlink keeps the row with its last values as plain cells; the task keeps its label and stays on the board.
7. Whole-sheet linking (Data › Board with a task column) keeps working as the bulk option.

### Edge cases
- A field column whose field doesn't apply to the row's task type after linking: the cell is hatched and its value stays on the row.
- A field retired from the library: its column turns into a regular column with the last values.
- A row deleted after linking: the task stays, its label says the sheet row is gone.
- The sheet deleted: tasks keep a label "From sheet (deleted)".
- Undo of Create task: removes the link and deletes the task only if nothing else changed it (else keeps the task and says so).

## Requirements

- **FR-001** Blank sheets offer Space/board fields, library fields (incl. custom fields) and regular columns in + Column and ⚙ Fields without linking the sheet.
- **FR-002** A field column on an unlinked row stores the row's own value, edited with the field's control and checked by the field's rules.
- **FR-003** Create task is available on any plain row of a blank sheet (row menu and Task cell), with no sheet-level link.
- **FR-004** Create task creates the task in the sheet's home Space (Space workbook) or the brand's default Space (brand workbook) or asks for a Space (My tasks), using that Space's start stage and defaults.
- **FR-005** The row's field values go to the task where the type has the field; the rest stay on the row.
- **FR-006** Only that row is linked; once linked, its field cells show and save the task's values.
- **FR-007** Tasks made this way carry their origin (sheet and row) and show a "From sheet · <name>" label on cards, list rows and the panel, which opens the sheet at the row.
- **FR-008** The label is filterable (Filters › Source › From a sheet).
- **FR-009** Existing linked sheets (task column + mapping) keep working unchanged.
- **FR-010** Permissions: field cells of a linked row follow the task's edit rules; plain rows follow the sheet's rules; Create task follows the Space's create rules.

## Success Criteria
- **SC-001** A planner can build a sheet with 5 field columns and 1 regular column and fill 20 rows without being asked to link the sheet.
- **SC-002** Create task on one row shows the task on the board within 2 seconds, with the label, and changes no other row.
- **SC-003** No existing linked sheet changes behaviour (sheet lab and spreadsheet lab pass).

## Assumptions
- "Space fields" = the board's task fields shown by the Space; "custom fields" = the field library (spec 023), including fields admins add.
- The label is the task's origin, not a workspace tag, so it can't be removed by tag edits; a filter makes it findable.
