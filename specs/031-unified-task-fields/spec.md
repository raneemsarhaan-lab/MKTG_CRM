# Feature Specification: A task's fields, simple and in one place

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `031-unified-task-fields`)
**Created**: 2026-12-02 · **Revised**: 2026-12-02 (second preview)
**Status**: Draft
**Input**: Owner, 2 Dec 2026: "we need to unify the labels and fields section on the tasks", then "it still not easy to use. Simplify the UI/UX and show me a preview."
**Design**: `design/031-unified-task-fields-v2.html` (awaiting approval). This replaces `design/031-unified-task-fields.html`, which the owner found still hard to use.

## Context

A task's panel shows its properties in two places that look different: a two-column grid under the title (Status, Assignees, Tags, Publishing date, Start date, Due date, Repeat, Priority, Time estimate, Pipeline) and a "Fields" card below the description (Brand, Type, Owner, Shows in, Theme, In this stage since, Pillar, Plan step, Cover image).

The first preview merged them into one grouped list of about 19 rows. It was still a long form: four group headings, a label and icon on every row, and rows that said "Empty". The second preview keeps only what helps someone work on the task.

## User Scenarios & Testing

### User Story 1: Act on a task from one line (Priority: P1)

Under the title, one line of chips shows what people change most: the stage (with its next-step button), the assignees, the due date and the priority. There are no labels; each chip says what it is by its look and has a tooltip and a screen-reader name. Clicking a chip opens the same control as today.

**Independent test**: Open a task. Move it to the next stage, add an assignee, change the due date and the priority, all from the line under the title.

**Acceptance**
1. **Given** any task, **Then** the stage, next step, assignees, due date and priority are chips on one line under the title (wrapping on a narrow panel).
2. **Given** an overdue task, **Then** the due-date chip says how late it is in red; a manual due date still offers "Reset to auto" in its picker.
3. **Given** an assignee chip, **Then** the lead is first, more people show as stacked avatars, and "+" adds someone.
4. **Given** a feature a brand has switched off (for example priorities), **Then** its chip is not shown.

### User Story 2: See only what's filled in (Priority: P1)

Below the line, one short list shows the task's other properties that have a value: Brand, Type, Theme, Pillar, Shows in, Owner, Publishing date, Start date, Repeat, Time estimate, Tags, Plan step, Cover image, and the Space's own fields. The list has a label and a value per row, with no group headings, no icons and no "Empty" rows. A "＋ Add a field" button lists the empty ones; picking one adds its row, ready to fill in. A field cleared to empty leaves the list.

**Independent test**: Open a task with some empty fields: only filled ones show. Use "＋ Add a field" to set a publishing date; it joins the list. Clear it; it leaves.

**Acceptance**
1. **Given** a task, **Then** only properties with a value show in the list, in a fixed order (where it belongs, then dates and the rest, then the Space's fields).
2. **Given** "＋ Add a field", **Then** a short searchable menu lists the empty properties the person may edit; picking one shows its row and opens its control.
3. **Given** a person who can't edit the task, **Then** "＋ Add a field" is not shown and values have no edit affordance.
4. **Given** a property a brand has switched off, **Then** it shows neither in the list nor in the menu.

### User Story 3: Know what's needed next (Priority: P1)

When the task's next stage needs a field that is empty (spec 023, "required from"), an amber note under the list names it, with an "Add" button that opens that field. The note disappears once the field is filled.

**Independent test**: On a task whose next stage needs an empty field, the note names it; Add opens it; filling it removes the note.

**Acceptance**
1. **Given** one or more empty fields required from the next stage, **Then** the note names them ("Before Ready to Publish: add a Cover image").
2. **Given** a refused stage move because of a missing field, **Then** the note is shown and the field opens, as today's "required" prompt does.

### User Story 4: Facts in one quiet line (Priority: P2)

Read-only facts ("In F-Check since Wed 2 Dec · 10-stage pipeline · Created 18 Nov by Raneem") sit in one small grey line under the list, not as editable-looking rows.

**Independent test**: The facts show as one grey line; nothing in it looks clickable.

### Edge Cases
- A task with every field filled: the list is long but has no "Add a field" entries left; the button hides.
- Caption, TOV and other fields a Space places above or below the description stay there (they are content, not properties).
- A media task (Design, Video) keeps its link to its content task in the list ("Plan step" / "Link task").
- Arabic: the line and the list mirror; dates in the app's Arabic format.
- The panel opened from the sheet, board, calendar, My tasks and notifications all show the same layout.

## Requirements

### Functional Requirements
- **FR-001**: Stage (with next step), assignees, due date and priority MUST be chips on one line under the title, with no labels. Each MUST have a tooltip and an accessible name.
- **FR-002**: Every other property MUST appear in one list under that line, only when it has a value, with one label per row, and no group headings, icons or "Empty" rows.
- **FR-003**: A "＋ Add a field" button MUST list the empty properties the person may edit; picking one MUST add its row and open its control. Clearing a value MUST remove the row.
- **FR-004**: When the next stage requires empty fields, an amber note MUST name them, with an Add button.
- **FR-005**: Read-only facts (in this stage since, pipeline, created) MUST be one grey line, not rows.
- **FR-006**: The separate "Fields" card MUST be removed; Caption/TOV sections MUST stay where the Space puts them.
- **FR-007**: Editing, permissions, stage rules, required fields, brand switch-offs and Space field order MUST behave exactly as today.
- **FR-008**: Every label, tooltip, menu item and note MUST exist in English and Arabic.

### Key Entities
- **Task property**: label, kind of control, whether it has a value, whether the person may edit it, whether a brand may switch it off, whether it is required from a stage, and whether it is a chip (the four on the line), a list row or a fact.

## Success Criteria
- **SC-001**: For a typical task, the panel shows at most 6 property rows plus one line of chips, against about 19 rows today.
- **SC-002**: Changing stage, assignee, due date or priority takes one click on the line under the title.
- **SC-003**: Adding a value to an empty field takes two clicks: "＋ Add a field", then the field.
- **SC-004**: 0 rows show the word "Empty".
- **SC-005**: Every edit path of today has a matching control in the new layout (checked one by one).

## Assumptions
- The four chips are the four things the team changes most (the owner's screenshot shows them at the top today).
- "Hidden while empty" is acceptable for every property except those required from the next stage, which the amber note surfaces.
- Not built until the owner approves `design/031-unified-task-fields-v2.html`.
