# Research: A task's fields, simple and in one place

These decisions support the approved design `design/031-unified-task-fields-v6.html`.

## R1. Where each of today's rows goes

| Today | New place |
|---|---|
| Brand (Fields card) | Icon before the title (`BrandMark`); click to change |
| Priority (grid) | Flag icon only, after the title; colour from `priorityColor` |
| Due date (grid, with auto/manual and "Reset to auto") | Quiet line under the title: grey text; "· N days late" in red only when late |
| Status (grid pill and menu) | Quiet line, after the date: a plain dropdown showing only the current stage |
| Next-step arrow button (grid) | Removed. Moving on is done from the stage dropdown. |
| Assignees (grid) and Owner (Fields card) | One People group, the first row of the list (R5) |
| Type, Theme, Pillar, Plan step / linked task (`linksSection`), Cover image | List rows, only when filled |
| Publishing date, Start date, Repeat, Tags | List rows, only when filled |
| The Space's top fields (`PanelTopFields`, e.g. Channels) | List rows, only when filled, in the Space's order, after the built-ins |
| Shows in (Fields card) | A quiet line under the list: "Also in ● Design ● Digital Media" |
| In this stage since; Pipeline; Created | One grey facts line |
| Time estimate (grid) | Not in the panel. It stays on the sheets. |
| Caption, TOV and other sections above or below the description (`PanelFieldSections`) | Unchanged |

**Rationale**: the owner chose this layout over six previews.

**Alternatives considered**:
- v1, a grouped list with "Show N empty". It was too long.
- v2–v5. Each was changed at the owner's request.

## R2. What counts as "filled"

**Decision**: use one pure `filled(task)` per property in `taskProps.ts`.
- **Source**: the expressions `allFields` already uses (for example Brand: `task.brand?.name`).
- **General rule**: a non-empty string, a non-empty array, or a non-null date or number.
- **Space fields**: the empty rule `PanelTopFields` already applies.

**Rationale**: one source of truth for the list, the Add menu and the needed-next note.

## R3. "＋ Add a field"

**Decision**:
- Page state `justAdded: Set<key>`.
- Picking an item adds its key, so the row renders while empty, and opens that row's existing editor through a `data-tp-open` attribute the row's editor listens for. This is the same element a click on the value opens.
- A row someone just added stays until the panel closes, even if left empty.
- A filled row cleared to empty leaves the list on the next render.
- The menu filters as you type. Items needed for the next stage come first and are tagged "needed next".

**Alternative considered**: typing the value inside the menu. That would duplicate every editor.

## R4. Needed-next note, and a refused move

**Decision**:
- Add an export to `PanelFields.tsx`, `neededFor(entries, task, nextStage)`. It returns the required fields that are still empty and whose `required_from` (the Space rule wins, as in `usePanelFields`) is at or before `nextStageId(task.status, task.nine_stage)` in the task's pipeline.
- The note shows only when that list is not empty.
- Optional fields, such as Cover image, are never included. Built-in properties are never required, because only Space and type fields carry `required_from`.
- In the lab data, Caption and TOV are required from Content Review (`c-final`) for Post, Reel, Story and Video.
- **The Add button**: when the missing field lives in a section above or below the description, it scrolls to that section and focuses it. That is the path `REQUIRED_EVENT` already takes. Otherwise it behaves like Add a field.
- **A refused move**: it still dispatches `REQUIRED_EVENT`. The sections outline as today, and the note lists the same fields.

**Rationale**: the move uses the same rule, but the note shows it before the move is refused.

## R5. The People group and card

**Decision**: a new `TaskPeople.tsx`.
- **The group**:
  - the owner avatar with a ★ badge;
  - a divider;
  - the assignee avatars in `assignee_ids` order, the first with a "1" badge;
  - "+".
- **The card**, opened from the group:
  - **Owner**: the owner's row and "Change", which opens a member list and saves `task_owner_id` through the same `saveField` call as today's Owner `InlineValue`.
  - **Assignees**: rows marked "Lead", "Make lead" and ✕, plus "＋ Add someone". These reuse `AssigneesPicker`'s save path (lead = first id) and keep `assignee_hours`.
- **Both roles**: a person who is both owner and assignee shows once in each part.
- **Tooltips**: each avatar's tooltip is "Owner: Name", "Lead assignee: Name" or "Assignee: Name".

**Alternative considered**: two separate controls. The owner asked for one group.

## R6. Brand icon

**Decision**:
- `BrandMark` at 26 px, as a button before the title.
- Clicking it opens a popover with a search box and the brand list (`brands`), saving `brand_id` through the same `saveField(tPanel('brand'), …)` call.
- The tooltip is the brand name.
- With no brand, it shows a dashed placeholder (only when the task can be edited).
- Read-only users see the icon and its tooltip only.

## R7. Priority flag

**Decision**:
- The `flag` icon coloured by `priorityColor(task.priority)`, with no text.
- Clicking it opens today's priority options (the `InlineValue` select, `display` set to the icon).
- The tooltip and `aria-label` say "Priority: <level>".
- It is hidden when `on('priorities')` is false.

## R8. Facts line

**Decision**:
- Plain muted text: `In <stage> since <date> · <N>-stage pipeline · Created <date> by <name>`.
- The pipeline part keeps its current behaviour, if it has one, but loses any control styling.

## R9. Phone and narrow panel

**Decision**:
- The title wraps, and the brand icon and flag stay beside it.
- The quiet line wraps.
- The list's label column is 38 % (at least 96 px) down to 360 px.
- The Add menu and the people card open full-width, under the control, on narrow screens.

## R10. Section order

**Facts checked**:
- `PANEL_SECTIONS` is `above, description, below, fields, subtasks, attachments`, so by default the Fields card sits below the description.
- Space settings › "Section order" (`SpaceSettings.tsx`) lets an admin move `fields`.
- No Space in the lab data has a saved `section_order`.

**Decision**:
- The details list, the Shows in line, the note and the facts line are part of the header. They always render right under the quiet line and above every section, as in the approved design.
- `fields` stays in `PANEL_SECTIONS`, so saved settings still parse and no migration is needed. The panel no longer renders a `fields` section, and the Space settings reorder list leaves it out.
- The other sections (Caption/TOV above, description, below, attachments) keep their Space order.

**Rationale**: the owner approved the list above the description. A movable header would undo that design.

**Alternative considered**: keep `fields` movable and only change the default order. Spaces that saved an order would then show a different layout from the one approved.
