# Feature Specification: One place for a task's fields

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `031-unified-task-fields`)
**Created**: 2026-12-02
**Status**: Draft
**Design**: `design/031-unified-task-fields.html` (awaiting approval)
**Input**: Owner, 2 Dec 2026: "we need to unify the labels and fields section on the tasks." Two screenshots of the task panel: the properties under the title (Status, Assignees, Tags, Publishing date, Start date, Due date, Repeat, Priority, Time estimate, Pipeline) and the "Fields" card further down (Brand, Type, Owner, Shows in, Theme, In this stage since, Pillar, Plan step, Cover image, "Hide 3 empty fields").

## Context

A task's panel shows its properties in two places that look and behave differently:

| | Under the title | "Fields" card (below the description) |
|---|---|---|
| Layout | two columns of label · value, no boxes | one column of white rounded boxes on a blue-grey card |
| Empty value | "Empty" | "–" |
| Empty fields | always shown | hidden behind "Show / Hide N empty fields" |
| Adding | dashed "+ Tag", "+ Add" | dashed "+ Add to a Space ▾" |
| Chips | stage button, plain text dates | grey Type chip, coloured Space pills, green Theme chip |
| Dates | "Mon 23 Nov" | "2 Dec 2026" |
| Icons | Brand and Tags share the tag icon; Shows in, Theme and Pillar share one folder icon | |

People have to look in two places to read a task, the same idea looks different in each place, and Brand, Theme and Pillar (where the task belongs) sit far from Status and Assignees (where it is).

## User Scenarios & Testing

### User Story 1: Read a task in one place (Priority: P1)

A content lead opens a task and sees every property in one list under the title, in one look: label with its icon on the left, value on the right. The most-used come first: where the task is (Status, Assignees, Due date, Priority), then where it belongs (Brand, Type, Theme, Pillar, Shows in), then when (Publishing date, Start date, In this stage since, Repeat, Time estimate), then the rest (Tags, Owner, Pipeline, Plan step, Cover image, the Space's own fields). Empty ones are tucked under "Show N empty fields".

**Independent test**: Open a task with some empty fields. Every filled property is in one list under the title. There is no second "Fields" card. "Show N empty fields" reveals the rest in the same list.

**Acceptance**
1. **Given** any task, **Then** its properties appear in one section under the title, and the separate Fields card is gone.
2. **Given** empty properties, **Then** they are hidden under "Show N empty fields"; once shown, each reads "Empty" in the same grey, and the choice is remembered for the person.
3. **Given** a wide panel, **Then** the list shows in two columns; **given** a narrow panel or a phone, one column. The order reads the same way (row by row).
4. **Given** a property that must be filled before a stage (spec 023 "required from"), **Then** it is never hidden while empty and shows the same "Required" mark wherever it is.

### User Story 2: One look for every property (Priority: P1)

Every property follows the same rules, so the eye learns one pattern:
- Each label has its own icon (Brand ≠ Tags; Theme, Pillar and Shows in each have their own).
- Each value is one of four kinds, drawn the same everywhere: plain text, a chip (stage, type, theme, pillar, Space, tag, priority), a person (avatar and name), or a date.
- Dates use one format: "Mon 23 Nov", with the year added when it is not this year.
- Each "add" control looks the same: a dashed "+ Add" chip ("+ Tag", "+ Space", "+ Assignee").
- Read-only properties (In this stage since, Pipeline) look like the rest but do not react to hover.

**Independent test**: Open three tasks of different types and compare: the same property always has the same icon, empty text, date format and add control.

**Acceptance**
1. **Given** Brand and Tags, **Then** they have different icons; so do Theme, Pillar and Shows in.
2. **Given** any date property, **Then** it reads in the one format.
3. **Given** any empty property, **Then** it reads "Empty", never "–".
4. **Given** a read-only property, **When** hovered, **Then** nothing suggests it can be edited.

### User Story 3: Edit in place, as today (Priority: P1)

Every property is edited where it is shown, with the same control it has today (stage menu, people picker, date picker, Space picker…). Nothing that a property does changes: moving a stage still follows the stage rules and shows the next step, Assignees still marks the lead, a manual due date still shows "Reset to auto", Shows in still adds and removes Spaces.

**Independent test**: Change Status, add an assignee, set a due date, add a Space and pick a Theme from the unified list; each saves and shows in the Activity feed as today.

**Acceptance**
1. **Given** a person who may edit the task, **Then** every property they could edit before is editable from the unified list, and nothing else.
2. **Given** a person who may not edit, **Then** values show without edit affordances, as today.
3. **Given** the overdue and "Reset to auto" notes under Due date, **Then** they stay under it.

### User Story 4: Spaces still choose what shows (Priority: P2)

Spaces and brands keep control over what a task shows: a Space's section order (spec 024), fields a brand has switched off (spec 021), and the Space's own fields (spec 023) all still apply. The unified list replaces the old "Fields" section in a Space's section order; Caption and TOV (fields placed above or below the description) stay where the Space put them.

**Independent test**: In a Space that hides Platform and a brand with Cover image off, open a task: neither appears in the list; the Space's custom field does.

**Acceptance**
1. **Given** a property a brand has switched off, **Then** it does not appear, even under "Show empty".
2. **Given** a Space's own field, **Then** it appears in the list in the "rest" group, after the built-in properties, in the Space's field order.
3. **Given** a Space's panel section order that placed "Fields" somewhere, **Then** the unified list takes the place of the properties under the title and the old "Fields" slot is dropped from the order, without breaking saved orders.

### Edge Cases
- A task with every property filled: the list shows everything, and the empty toggle is not shown.
- A media task (Design, Video) linked to a content task: its link to the content task stays in the list as "Plan step" / "Link task", as today.
- Long values (many Spaces, many tags, long brand names) wrap inside their row and do not push the label column.
- Arabic: the list mirrors; labels on the right; dates in the Arabic date format of the app.
- The task panel opened from the sheet, board, calendar, My tasks and notifications all show the same list.

## Requirements

### Functional Requirements
- **FR-001**: The task panel MUST show all of a task's properties in one section under the title. The separate "Fields" card MUST be removed.
- **FR-002**: Properties MUST be ordered in four groups: status (Status, Assignees, Due date, Priority), placement (Brand, Type, Theme, Pillar, Shows in), timing (Publishing date, Start date, In this stage since, Repeat, Time estimate), other (Tags, Owner, Pipeline, Plan step, Cover image, then the Space's own fields).
- **FR-003**: Empty properties MUST be hidden behind one "Show N empty fields" toggle, except properties required from the task's next stage. The toggle's state is remembered per person.
- **FR-004**: Every property MUST use the same row: icon, label, value. Each property MUST have its own icon.
- **FR-005**: Values MUST be drawn as one of: text, chip, person, date. Dates MUST use one format ("Mon 23 Nov", plus the year when it isn't the current year). Empty MUST read "Empty".
- **FR-006**: Every add control MUST be a dashed "+ <thing>" chip.
- **FR-007**: Editing, permissions, stage rules, required fields, brand off-switches and Space field order MUST behave exactly as today.
- **FR-008**: The list MUST be two columns when the panel is wide enough, one column otherwise, and MUST NOT scroll sideways.
- **FR-009**: Every label, empty text and add control MUST exist in English and Arabic.

### Key Entities
- **Task property**: a label, its icon, its group, its kind (text, chip, person, date), whether it is read-only, whether a brand can switch it off, and whether it may be required from a stage. Built-in properties and a Space's own fields are both task properties.

## Success Criteria
- **SC-001**: A person finds any property of a task without scrolling past the description: all filled properties are visible within the first screen of the panel at 1440 × 900 for a typical task (≤ 14 filled properties).
- **SC-002**: The same property looks the same on every task: across 10 tasks of different types, 0 differences in icon, empty text, date format or add control.
- **SC-003**: No property that could be edited before is lost: every edit path of today has a matching control in the unified list (checked one by one).
- **SC-004**: The panel shows at least 4 more lines of the description at 1440 × 900 for a typical task than it does today, because the two areas collapse into one.

## Assumptions
- "Labels and fields" means the properties under the title and the "Fields" card. Caption, TOV and other fields a Space places above or below the description are content, not properties, and stay where they are.
- Two columns on desktop, as the area under the title works today (the owner's first screenshot).
- The order in FR-002 is a sensible default; a Space can't reorder single properties (it couldn't before either). Reordering single properties is out of scope.
- The design (`design/031-unified-task-fields.html`) is approved before building, as for every UI change.
