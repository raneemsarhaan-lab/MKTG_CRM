# UI Contract: task panel properties

## 1. Title row, `[data-tp-title]`

| Part | Hook | Content | Click |
|---|---|---|---|
| Brand | `[data-tp-brand]` (before the title) | `BrandMark` 26 px; tooltip and `aria-label` = brand name; a dashed placeholder when empty and editable | popover `[data-tp-brand-menu]`: search, brand list, ✓ on the current one |
| Title | the existing `<h1>` / rename input | unchanged | unchanged (rename) |
| Priority | `[data-tp-flag]` (after the title) | flag icon coloured by level, with no text; `data-priority`; tooltip "Priority: <level>" | today's priority options; hidden if priorities are switched off |

## 2. Quiet line, `[data-tp-quiet]`

| Part | Hook | Content | Click |
|---|---|---|---|
| Due | `[data-tp-due]` (keeps `data-due-date`, `data-due-manual`) | grey "📅 Due Mon 23 Nov"; overdue adds "· N days late" in the danger token; no border; no arrow after it | today's due picker, including "Reset to auto" |
| Stage | `[data-tp-stage]` | a plain dropdown: colour dot, current stage name, ▾ | today's stage menu (same handler and required-from check) |

The next-step arrow button is removed.

## 3. Details list, `[data-tp-list]`

- Rows are `[data-tp-row="<key>"]`, each with a label and a value. There are no icons, no group headings and no "Empty" rows.
- **People row, first** (`[data-tp-row="people"]`):
  - avatars `[data-tp-role="owner"]` (★ badge), a divider, then `[data-tp-role="lead"]` ("1" badge) and `[data-tp-role="assignee"]`, then "+";
  - clicking opens `[data-tp-people]`, which has:
    - an Owner section with "Change";
    - an Assignees section with "Lead", "Make lead", ✕ and "＋ Add someone".
- **Other rows**: clicking a value opens that property's existing editor. Read-only rows have no hover background.
- **＋ Add a field** (`[data-tp-add]`):
  - it is hidden when there is nothing to add;
  - the menu `[data-tp-add-menu]` has a search box and items `[data-tp-add-item="<key>"]`, with needed ones first, tagged "needed next".

## 4. Under the list

- **Shows in**, `[data-tp-shows]`: muted "Also in" and a dot plus name per extra Space. Clicking opens today's Spaces picker. It is hidden when there are no extra Spaces and the person can't edit.
- **Needed-next note**, `[data-tp-need]`:
  - amber, from warning tokens: "Before <stage>: add <field>[ and <field>]";
  - an Add button `[data-tp-need-add]` opens the first missing field;
  - it shows only for required fields (R4).
- **Facts line**, `[data-tp-facts]`: muted text with no controls.

## Removed

- The two-column `Prop` grid.
- The next-step button.
- The `data-panel-section="fields"` card, with its header, chevron and "Show N empty". The list is pinned under the quiet line instead. `fields` stays in saved section orders but is no longer rendered, and Space settings › Section order no longer lists it.
- Time estimate in the panel.

## Strings (EN and AR)

- `taskPanel.brand`, `brandSearch`, `brandNone`
- `taskPanel.priorityIs`
- `taskPanel.due`, `lateDays`
- `taskPanel.stage`
- `taskPanel.people`, `people.owner`, `people.assignees`, `people.lead`, `people.makeLead`, `people.change`, `people.add`, `people.ownerTip`, `people.leadTip`, `people.assigneeTip`
- `taskPanel.add`, `addSearch`, `neededTag`
- `taskPanel.alsoIn`
- `taskPanel.need`, `needAdd`
- `taskPanel.facts.since`, `facts.pipeline`, `facts.created`

Reuse the existing labels for list rows.
