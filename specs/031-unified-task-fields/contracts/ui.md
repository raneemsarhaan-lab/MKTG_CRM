# UI Contract: task panel properties

## 1. Action line, `[data-tp-line]`

The action line sits directly under the title, as a wrapping flex row.

| Chip | Hook | Content | Click |
|---|---|---|---|
| Stage | `[data-tp-chip="stage"]` | the stage name in its colour, then ▾ | today's stage menu |
| Next step | `[data-tp-chip="next"]` | "→ <next stage>" (hidden at the last stage or without edit rights) | today's next-step handler, with the same required-from check |
| Assignees | `[data-tp-chip="assignees"]` | stacked avatars, lead first; "+" | today's assignee picker |
| Due | `[data-tp-chip="due"]` | "Mon 23 Nov"; overdue adds "· N days late" in the danger token | today's due picker, including "Reset to auto" |
| Priority | `[data-tp-chip="priority"]` | flag and name | today's priority menu; hidden if switched off |

- Every chip has `title` and `aria-label` (`taskPanel.chip.<key>`), and is reachable by keyboard.
- No chip shows a text label beside it.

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

- `taskPanel.chip.stage`, `chip.next`, `chip.assignees`, `chip.due`, `chip.priority`
- `taskPanel.add`, `taskPanel.addSearch`, `taskPanel.neededTag`
- `taskPanel.need`, `taskPanel.needAdd`
- `taskPanel.facts.since`, `facts.pipeline`, `facts.created`
- `taskPanel.lateDays`
- `taskPanel.prop.<key>`: reuse the existing labels where they exist.
