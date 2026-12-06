# Research: Sorting and saved views, the ClickUp way

Based on the code survey of 6 Dec 2026 (main fa1e8cd). The owner chose the ClickUp model on 6 Dec 2026 ("just make it as ClickUp"), which replaced an earlier Everyone/Mine design.

## R1. Sort rules

**Finding**: there are three key sets today:
- the board's: due, publish, priority, name, created, updated (`SortMenu.tsx` L20–23);
- saved views': due, publish, name, priority, stage, plus fields (`view-config.ts` L24);
- sheets': a column plus direction, plus value or colour, up to 5 levels (`types/index.ts` L871–877).

**Decision**:
- **Sort rule**: `SortRule = { by, dir }`, where `by` is `due | publish | start | priority | stage | name | brand | assignee | type | theme | created | updated | f:<fieldId>`.
- **A view's sort**: `SortRule[]`, from 0 to 5 rules.
- **Old values**: an old one-key string is read as one rule with its old direction:
  - `due` and `publish`: ascending;
  - `created` and `updated`: descending.
- **Content-look sheets**: their columns are the same task fields, so a column's A→Z becomes a rule for that field. Sheet-only (regular) columns and colour sorts keep today's `SortKey` in the sheet's own dialog.

**Alternatives rejected**:
- An "Urgent first" switch: ClickUp has none, and Urgent-first stays the built-in rule (spec 023 FR-014).
- Unlimited rules: 5 matches the sheet dialog today.

## R2. One comparer

**Decision**: `src/lib/sort.ts`, `compareTasks(rules, ctx)`. It orders by:
1. Urgent first;
2. each rule in turn, with empty values last whatever the direction;
3. Name;
4. date created (ascending);
5. id.

`ctx` gives:
- the Space's stage order;
- brand, assignee and theme names;
- custom field values with their kind: number and date by value, choice by option order, text by `localeCompare`, checkbox ticked first.

It replaces `sortTasks` (SortMenu) and the sort in `applyView` (`view-config.ts` L231–262), which today disagree with each other and with the server (survey §11).

## R3. Saved settings, unsaved changes, and Save view

**Finding**:
- Today a member who changes a shared view they may not edit gets a draft that is lost on reload (`ViewHost` L119).
- The board sort is saved per person (`Member.board_sorts`).
- Filters are kept per device in localStorage.

**Decision (ClickUp)**: each view has:
- **saved settings**: what everyone who uses it sees;
- at most one **unsaved change** per person.

What a person sees is their unsaved change if they have one, otherwise the saved settings.

| Action | Result |
|---|---|
| Change sort, filter or grouping | Writes the person's unsaved change (debounced 500 ms), on the server so it follows them. Save view appears. |
| Save view | Writes the saved settings (if allowed, see R4) and deletes the saver's own unsaved change. Other people's unsaved changes stay. |
| Save as new view | Creates a `SavedView` from the current settings (Private switch), deletes the unsaved change on the original view and opens the new tab. |
| Revert changes | Deletes the unsaved change. |

**Where saved settings live** (existing stores stay where they are):

| View | Saved settings | Unsaved change |
|---|---|---|
| A Space or brand page's built-in tab | `view_settings` row with `who='all'`; for the Board's sort, Space settings `views.sort` until a row exists | `view_settings`, `who=<member>` |
| My tasks' built-in tabs | `view_settings`, `who=<member>` (personal; saved automatically, no button) | — |
| Saved view `v:<id>` | `SavedView.config` | `view_settings`, `who=<member>`, `view_key='v:<id>'` |
| Content-look sheet `sheet:<id>` | `Sheet.view.sort` (column sort) plus the `who='all'` row | `view_settings`, `who=<member>` |

## R4. Private and protected

**Finding**:
- Private exists today as `SavedView.owner_id`, but only at creation (`saveView` ignores it on update).
- There is no protection: anyone may change a shared view if they created it, or are an admin or superuser (`mayChange`).

**Decision**:
- **Private** is `SavedView.owner_id`, as today. `setViewPrivate(viewId, on)`:
  - off: the owner only;
  - on: the creator, an admin or a superuser.
- **Protected** is `protected: true` in `SavedView.config` (no schema change). For a built-in tab, it is the `protected` flag in its `who='all'` row. The default is true for a Space's or brand page's own tabs, and false for new views.
- **Who may Save view**:
  - a private view: its owner;
  - an unprotected shared view: anyone who can see it (ClickUp);
  - a protected view: the creator, admins and superusers;
  - a Space's own protected tabs: admins and superusers (they have no creator).
- **Who may switch Protect**: the creator, admins and superusers; for a Space's own tabs, admins and superusers.

**Rationale**:
- Protected built-ins keep today's rule that only admins set a Space's defaults.
- Unprotected new views behave as in ClickUp.

## R5. Day one unchanged (FR-014)

**Decision**: the loader falls back as follows; nothing is copied and nothing is deleted.

| Layer | Fallback |
|---|---|
| Unsaved change (Board) | `Member.board_sorts[key]`, read as one rule. If it differs from the saved sort, the person sees their own order, as today, with Save view shown. |
| Unsaved change (board filters, Mine/Everyone, group by brand) | The browser's localStorage, adopted once into the person's unsaved change and then left as is. |
| Saved settings (Board) | Space settings `views.sort` |
| Saved settings (sheets) | `Sheet.view.sort` |
| Saved settings (saved views) | Their `config` |

## R6. Bugs folded in (FR-012)

| Bug | Fix |
|---|---|
| Reset loses the Space default (`KanbanBoard.tsx` L489–497) | Revert deletes the unsaved change, so the view shows the saved sort, which is the Space default. |
| My tasks shares the `'board'` key | My tasks' tabs are node `me`, personal. |
| A saved Sheet view's sort is ignored on Space/brand pages | The merged settings feed `useLinkedView`. |
| Saved Board/Calendar views can't hold a sort | Sort is offered for every view type, and `saveView` keeps it. |
| `cleanConfig` drops `order` | It is kept. |

## R7. Speed and the workspace copy (specs 034, 036)

- `viewSettings` (the node's saved settings plus the person's unsaved changes) joins `BoardData`. The spec 036 copy carries it as an `l:` piece.
- Sorting runs in the page.
- Unsaved changes save in the background, debounced.
