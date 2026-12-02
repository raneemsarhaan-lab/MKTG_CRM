# UI Contract: task panel properties

## 1. Action line, `[data-tp-line]`

The action line sits directly under the title, as a wrapping flex row.

| Chip | Hook | Content | Click |
|---|---|---|---|
| Stage | `[data-tp-chip="stage"]` | a plain dropdown: colour dot, current stage name, ▾ | today's stage menu (with the same required-from check) |
| People (first row of the list, above Type) | `[data-tp-row="people"]` | owner avatar with ★ badge (`[data-tp-role="owner"]`), a divider, assignee avatars with the lead's "1" badge (`[data-tp-role="lead"]`, `[data-tp-role="assignee"]`), "+"; each avatar's tooltip gives name and role | a card `[data-tp-people]` with an Owner section (Change → today's owner picker) and an Assignees section (Lead, Make lead, ✕, ＋ Add someone → today's assignee picker) |
| Due (under the title, first) | `[data-tp-chip="due"]` | quiet grey text "Due Mon 23 Nov", no border; overdue adds "· N days late" in the danger token; no arrow before the stage | today's due picker, including "Reset to auto" |
| Brand (before the title) | `[data-tp-brand]` | the brand's logo or letter mark, 26 px; name in the tooltip | searchable brand list (today's brand picker) |
| Priority (after the title) | `[data-tp-chip="priority"]` | flag icon only, coloured by level (danger / warning / primary / muted tokens); name in the tooltip | today's priority menu; hidden if switched off |

- Every control has `title` and `aria-label` (`taskPanel.chip.<key>`, with the people's names for avatars), and is reachable by keyboard.
- No control shows a text label beside it.
- Time estimate is not rendered anywhere in the panel.

## 2b. Shows in, `[data-tp-shows]`

- One muted line under the list: "Also in" and a coloured dot plus name per extra Space. Click opens today's Spaces picker. Hidden when the task is only in its home Space and the person can't edit.

## 2. Details list, `[data-tp-list]`

- Rows are `[data-tp-row="<key>"]`, each with a label cell and a value cell. They have no icons, no group headings and no "Empty" text.
- Clicking the value opens that property's existing editor. Read-only rows have no hover background.
- The rows' order follows data-model `order`.

## 3. Add a field, `[data-tp-add]`

- The button reads "＋ Add a field" (`taskPanel.add`). It is hidden when `addable` is empty.
- The menu, `[data-tp-add-menu]`, has a search box (`taskPanel.addSearch`) and items `[data-tp-add-item="<key>"]`. Items needed by the next stage come first and carry a "needed next" tag (`taskPanel.neededTag`).
- Picking an item closes the menu, shows the row and opens its editor.

## 4. Needed-next note, `[data-tp-need]`

- Amber, from warning tokens: "Before <stage>: add <field>[, <field>]" (`taskPanel.need`), with one Add button per field (`[data-tp-need-add="<key>"]`).
- It is not shown when `needed` is empty.

## 5. Facts line, `[data-tp-facts]`

- Muted text with no buttons: `taskPanel.facts.since`, `taskPanel.facts.pipeline` and `taskPanel.facts.created`, joined by " · ".

## Removed

- The two-column grid under the title.
- The `data-panel-section="fields"` card with its header, chevron and "Show N empty".
- The group headings and icons from the first preview.

## Strings (EN and AR)

- `taskPanel.chip.stage`, `chip.people`, `people.owner`, `people.assignees`, `people.lead`, `people.makeLead`, `people.add`, `people.change`, `chip.due`, `chip.priority`
- `taskPanel.add`, `taskPanel.addSearch`, `taskPanel.neededTag`
- `taskPanel.need`, `taskPanel.needAdd`
- `taskPanel.facts.since`, `facts.pipeline`, `facts.created`
- `taskPanel.lateDays`, `taskPanel.alsoIn`
- `taskPanel.prop.<key>`: reuse the existing labels where they exist.
