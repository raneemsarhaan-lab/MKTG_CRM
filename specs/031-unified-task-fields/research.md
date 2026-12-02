# Research: A task's fields, simple and in one place

## R1. Where each of today's rows goes

**Decision**:

| Today | New place |
|---|---|
| Status (stage) | Action line: plain dropdown, current stage only (no next-step button) |
| Owner and assignees | First row of the details list, above Type: one people group; owner first with a ★ badge, divider, assignees with the lead's "1" badge, "+"; one card to change both |
| Due date (auto / manual, overdue) | Action line: date chip, red with "N days late" when overdue |
| Priority | Action line: flag chip |
| Brand | Icon before the title (click to change) |
| Priority | Flag icon only after the title |
| Type, Theme, Pillar, Plan step / linked task, Cover image | Details list, only when filled |
| Shows in (spaces) | A quiet grey line under the list |
| Publishing date, Start date, Repeat, Tags | Details list, only when filled |
| Time estimate | Not shown in the panel (owner's call); still on the sheets |
| The Space's own fields (`PanelTopFields`) | Details list, only when filled, in the Space's order, after the built-ins |
| In this stage since, Pipeline (N stages), Created by / at | Grey facts line |
| Caption, TOV and other fields above or below the description (`PanelFieldSections`) | Unchanged |

**Rationale**: the four chips are the things the team changes daily (the owner's screenshot shows them at the top today). Everything else is set once and read occasionally, so it only needs space when it has a value.

**Alternatives considered**:
- v1, one grouped list with "Show N empty". The owner found it still long and hard to use.
- Tabs ("Details / Dates / More"). These hide values behind clicks.

## R2. How "filled" is decided

**Decision**: one pure function per property in `taskProps.ts`, using the rules `allFields` already uses for its `filled` flags:
- a non-empty string, a non-empty array, a non-null date or number;
- for Brand, the task has a `brand_id`;
- for Shows in, more than the home Space;
- for Space fields, the value is not empty by the field type's own rule (the existing `isEmptyValue` in the fields library, or the logic `PanelTopFields` already applies).

**Rationale**: one source of truth. It also feeds the "Add a field" menu, which is the complement of the filled set.

## R3. "＋ Add a field" opens the right control

**Decision**:
- the panel keeps `justAdded: Set<propKey>` in page state;
- picking a property from the menu adds its key, so the row renders even though it is empty, and opens that row's existing editor (the same element a click on the value opens today, through a ref or `data-tp-open` on the row);
- when the panel closes, `justAdded` is cleared;
- if a just-added row is left empty it stays until close, so it doesn't vanish while someone is about to use it;
- a filled row cleared to empty leaves the list on the next render, unless it is in `justAdded`.

**Rationale**: no new editors and no flicker.

**Alternative**: an inline "type the value in the menu" control. That would duplicate every editor.

## R4. The "needed next" note and today's required prompt

**Decision**:
- the note lists the empty fields whose `required_from` stage is the task's next stage, the same set the stage move checks;
- "Add" behaves like picking the field in "＋ Add a field";
- when a move is refused, the existing `REQUIRED_EVENT` handler adds the missing keys to `justAdded` and opens the first one, instead of scrolling to the old Fields card.

**Rationale**: it is the same rule, shown before the refusal rather than after it.

## R5. Facts line

**Decision**: render `In <stage> since <date> · <N>-stage pipeline · Created <date> by <name>` as plain muted text. Pipeline stays a link only if it is a link today, and its text drops any control styling.

**Rationale**: these facts were drawn as rows with values that looked editable.

## R6. Permissions and switch-offs

**Decision**: each registry entry carries `editable(task, me)` and `enabled(brandSettings)`, using the same expressions today's JSX uses around each `Prop`.
- A disabled property never shows: no chip, no row, no menu item.
- A read-only property shows when filled, with no hover affordance.
- "＋ Add a field" is hidden when nothing is addable.

## R7. Phone and narrow panel

**Decision**:
- the action line wraps; chips keep at least a 32 px height for touch;
- the list keeps label and value on one row down to 360 px (label 38 %);
- the Add menu opens as a bottom sheet on phones, reusing the existing popover's mobile mode if present, otherwise a full-width popover.

## R8. Where the list sits

**Decision**:
- the details list, note and facts line render at the panel section key `fields`, so a Space's custom order (`PANEL_SECTIONS`) still places them;
- the action line always sits under the title;
- the default order puts `fields` right under the action line, above the description, as in the design.

**Rationale**: it keeps the saved Space settings valid. No migration is needed.
