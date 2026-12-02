# Feature Specification: A task's fields, simple and in one place

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `031-unified-task-fields`)
**Created**: 2026-12-02 · **Revised**: 2026-12-02 (sixth preview)
**Status**: Ready for tasks
**Input**: Owner, 2 Dec 2026: "we need to unify the labels and fields section on the tasks", then "it still not easy to use. Simplify the UI/UX and show me a preview.", then six changes to the second preview (stage as a plain dropdown, due date and priority under the title, owner as an avatar right of the title, a subtle "Shows in", Time estimate hidden, assignees as avatars only), then "combine the assignee and owner together with icons showing who is who", then "make them next to titles", then "below title date in subtle way → stage; add next to title the priority", then priority as a flag icon only, then "move group of people above the type; move brand before the title", "remove arrow between stage and date", and "cover image isn't mandatory".
**Design**: `design/031-unified-task-fields-v6.html`, ✅ approved by the owner (2 Dec 2026). It replaces v1–v5, each changed at the owner's request.

## Context

A task's panel shows its properties in two places that look different: a two-column grid under the title (Status, Assignees, Tags, Publishing date, Start date, Due date, Repeat, Priority, Time estimate, Pipeline) and a "Fields" card below the description (Brand, Type, Owner, Shows in, Theme, In this stage since, Pillar, Plan step, Cover image).

The first preview merged them into one grouped list of about 19 rows. It was still a long form: four group headings, a label and icon on every row, and rows that said "Empty". The second preview keeps only what helps someone work on the task.

## User Scenarios & Testing

### User Story 1: Act on a task from its header (Priority: P1)

The brand is an icon (its logo or letter mark) before the title; hovering shows its name and clicking opens a searchable brand list. The priority is a flag icon only after the title; its colour gives the level (red Urgent, orange High, blue Normal, grey Low), hovering shows the name and clicking opens today's priority menu. Under the title, one quiet line holds the due date as grey text (red only for "N days late"), then the stage as a plain dropdown showing only the current stage. There are no labels; each control has a tooltip with the name(s) and a screen-reader name. Clicking one opens the same control as today.

The people are the first row of the details list, above Type: one group of avatars with the owner (★ badge), a thin divider, the assignees (the lead with a "1" badge) and "+". Clicking the group opens one card with an Owner section and an Assignees section.

**Independent test**: Open a task. Change the brand and the priority from the title row, the due date and the stage from the quiet line under it, and the owner and assignees from the People row.

**Acceptance**
1. **Given** any task, **Then** the brand icon sits before the title, the priority flag right after it (a long title wraps; they stay beside it), and under the title a quiet line shows the due date, then the stage dropdown (current stage only).
2. **Given** an overdue task, **Then** the due date says how late it is in red; a manual due date still offers "Reset to auto" in its picker.
3. **Given** the People row (first in the list, above Type), **Then** the owner shows first with a ★ badge, the assignees follow with the lead marked "1", every avatar shows its name and role on hover, and "+" adds someone. If the owner is also an assignee, they appear once in each part.
4. **Given** a feature a brand has switched off (for example priorities), **Then** its chip is not shown.

### User Story 2: See only what's filled in (Priority: P1)

Below the line, one short list shows the people, then the task's other properties that have a value: Type, Theme, Pillar, Publishing date, Start date, Repeat, Tags, Plan step, Cover image, and the Space's own fields. "Shows in" (the other Spaces) is a quiet grey line under the list ("Also in ● Design ● Digital Media"), clickable to edit. Time estimate is not shown in the panel (it stays on the sheets). The list has a label and a value per row, with no group headings, no icons and no "Empty" rows. A "＋ Add a field" button lists the empty ones; picking one adds its row, ready to fill in. A field cleared to empty leaves the list.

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
1. **Given** one or more empty fields required from the next stage, **Then** the note names them ("Before Content Review: add a Caption and TOV"). Only fields a task type or Space marks as required count; optional fields such as Cover image never trigger the note.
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
- A Space that reordered its panel sections keeps its order for the description, Caption/TOV and attachments. The details list is part of the header and always sits under the title.

## Requirements

### Functional Requirements
- **FR-001**: The brand MUST be an icon before the title and the priority a flag icon only (colour by level) after it. Under the title, the due date MUST be quiet grey text (red only when late), followed by the stage as a plain dropdown showing only the current stage. No labels. The owner and assignees MUST be one group of avatars in the first row of the details list, above Type, with a badge for the owner (★) and the lead assignee (1); clicking it MUST open one card to change the owner and the assignees. Each MUST have a tooltip and an accessible name.
- **FR-002**: Every other property MUST appear in one list under that line, only when it has a value, with one label per row, and no group headings, icons or "Empty" rows. "Shows in" MUST be a subtle grey line, not a row. Time estimate MUST NOT show in the panel.
- **FR-003**: A "＋ Add a field" button MUST list the empty properties the person may edit; picking one MUST add its row and open its control. Clearing a value MUST remove the row.
- **FR-004**: When fields that a task type or Space marks as required for the next stage are empty, an amber note MUST name them, with an Add button. Optional fields (such as Cover image) MUST never trigger it.
- **FR-005**: Read-only facts (in this stage since, pipeline, created) MUST be one grey line, not rows.
- **FR-006**: The separate "Fields" card MUST be removed; Caption/TOV sections MUST stay where the Space puts them.
- **FR-007**: Editing, permissions, stage rules, required fields, brand switch-offs and Space field order MUST behave exactly as today.
- **FR-008**: Every label, tooltip, menu item and note MUST exist in English and Arabic.

### Key Entities
- **Task property**: label, kind of control, whether it has a value, whether the person may edit it, whether a brand may switch it off, whether it is required from a stage, and and where it renders: the title row (brand, priority), the quiet line (due date, stage), the list (people first, then filled fields), the subtle line (Shows in), the facts line, or hidden (Time estimate).

## Success Criteria
- **SC-001**: For a typical task, the panel shows at most 6 property rows plus the title row and one quiet line, against about 19 rows today.
- **SC-002**: Opening the brand, priority, due date, stage or people control takes one click.
- **SC-003**: Adding a value to an empty field takes two clicks: "＋ Add a field", then the field.
- **SC-004**: 0 rows show the word "Empty".
- **SC-005**: Every edit path of today has a matching control in the new layout (checked one by one).

## Assumptions
- Brand, priority, due date, stage and people are what the team checks and changes most, so they sit in the header (as the owner chose across six previews).
- Moving to the next stage is done from the stage dropdown; there is no separate next-step button.
- Time estimate stays editable on the sheets; the panel just doesn't show it.
- "Hidden while empty" is acceptable for every property except those required from the next stage, which the amber note surfaces.
- Built from the approved `design/031-unified-task-fields-v6.html`.
