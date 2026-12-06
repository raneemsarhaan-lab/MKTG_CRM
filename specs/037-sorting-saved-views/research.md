# Research: One way to sort, and views saved for everyone or just for me

Code survey of 6 Dec 2026 (main fa1e8cd). Line numbers refer to that tree.

## R1. One sort model

**Finding**: there are three key sets today:
- the board's: due, publish, priority, name, created, updated (`SortMenu.tsx` L20–23);
- saved views': due, publish, name, priority, stage, fields (`view-config.ts` L24);
- sheets': column + direction + value/colour, up to 5 levels (`types/index.ts` L871–877).

Directions are fixed per key on the board and in views.

**Decision**: `SortSpec` (data-model.md):
- `keys`: 1–2 entries of `{ by, dir }`;
- `by`: `due | publish | start | priority | stage | name | brand | assignee | type | theme | created | updated | f:<fieldId>`;
- `urgentFirst`: boolean, default true.

Old values are read as one key with their old direction:
- `'due'` → `[{by:'due',dir:'asc'}]`;
- `'created'` → `[{by:'created',dir:'desc'}]`;
- and so on for the rest.

Sheets keep `SortKey[]` (columns, colours), because their columns can be sheet-only columns and colour sorts, which task fields can't express.

**Alternatives rejected**:
- Unlimited "then by" levels for task views: two cover every case the owner has asked for. Sheets keep five.
- One sheet model for everything: task views have no colours or sheet-only columns.

## R2. One comparer

**Finding**:
- `sortTasks` (SortMenu) and `applyView` sort differently. `applyView` doesn't put Urgent first.
- The client `compareByDue` breaks ties by publish date, then created ascending; the server orders by created descending (survey §11).

**Decision**: `src/lib/sort.ts` exports `compareTasks(spec, ctx)`, which sorts:
1. Urgent first, if on;
2. key 1 in its direction, missing values last;
3. key 2 in its direction, missing values last;
4. then Name;
5. then created ascending;
6. then id.

`ctx` gives the stage order (the Space's stages), names (brand, assignee, theme) and custom field values with their kind:
- number and date compare as values;
- a choice compares by its option order;
- text compares by `localeCompare`;
- checkbox puts ticked first.

Board, List, Calendar, My tasks and saved views all call it. Sheets keep `sortRows`, which already works within groups.

**Rationale**: one comparer means one behaviour (FR-001, FR-004) and one place to test.

## R3. The Sort control

**Decision**: `SortControl`, a toolbar button that shows the current sort. It opens a `SheetPopover`, a bottom sheet on phones, containing:
- **Sort by**, a select grouped Standard / Custom fields, with ↑/↓;
- **+ Then by**, the same;
- **Urgent first**, a switch;
- **Reset to the view's sort**.

On sheets the button opens the existing multi-level SortDialog (`StyleTools.tsx` L139–188). The column header's Sort A→Z / Z→A stays.

**Alternatives rejected**: a menu per view type, which is today's problem.

## R4. Two layers: Everyone and Mine

**Finding**:
- **Who a view's settings are for today**:
  - per person: the board sort (`Member.board_sorts`) and "home" (`view_prefs`);
  - per device: filters, scope and byBrand (localStorage);
  - shared: the sheet sort (`Sheet.view`), the Space default (Space settings) and saved views (`SavedView.config`).
- **Changing a saved view**: someone who may not change it gets an unsaved draft (`ViewHost` L119), which is lost on reload.

**Decision**: each view has an **Everyone** layer and, per person, an optional **Mine** layer.
- What you see is Mine if it exists, otherwise Everyone.
- Every change by a member writes Mine (debounced 500 ms).
- **Reset** deletes Mine.
- **Save for everyone** writes Everyone and deletes the saver's own Mine.
- Other people's Mine is kept: they asked for their own.

**Where each layer lives**:

| View | Everyone | Mine |
|---|---|---|
| Built-in tab of a Space (board, list, calendar) | `view_settings` row with `who='all'`. For the Board's sort, it falls back to Space settings `views.sort` until a row exists. | `view_settings`, `who=<member>` |
| Built-in tab of a brand page | `view_settings` row with `who='all'` | same |
| My tasks | — (Everyone isn't offered) | `view_settings`, `who=<member>` |
| Shared saved view `v:<id>` | `SavedView.config` (as today) | `view_settings`, `who=<member>`, `view_key='v:<id>'` |
| Personal saved view | `SavedView.config` (owner only) | — (changes write the view itself) |
| Content-look sheet / linked tab | `Sheet.view.sort` (as today) | `view_settings`, `view_key='sheet:<sheetId>'` |

**Rationale**:
- One mechanism for every view.
- The existing shared stores stay where they are, so nothing moves.
- Mine for sheets closes spec 027 FR-040.

**Alternatives rejected**:
- An explicit "Save for me" button, which would make changes lost on reload until saved. People expect today's board sort to stick.
- A copy job into `view_settings`: fallbacks give the same day-one result with no data written (R7).

## R5. Who may save for everyone

**Decision**:
- **Built-in views** (Space, brand, folder): admins and superusers. This matches the Space default sort, which is admin-only today (`updateSpaceSettings` `requireLead`).
- **Shared saved views**: creator, admin or superuser, as today's `mayChange` (`actions/views.ts` L25–26).
- **Sheets**: admins and superusers. Today anyone who may use the sheet changes its shared sort. Under this feature their change becomes their own, which is the spec's intent (US4).
- **My tasks**: not offered.

The server checks every save.

## R6. Sharing a saved view later; Duplicate

**Finding**:
- `saveView` ignores `personal` on update (L63–82), so sharing is fixed at creation.
- Duplicate always makes a personal copy (`ViewHost` L256–260).
- `renameView` and `duplicateView` from the spec 027 contract were never added.

**Decision**:
- `setViewSharing(viewId, 'everyone' | 'me')`:
  - **To everyone**: the owner only. It sets `owner_id = null` and keeps `created_by`.
  - **To me**: the creator, an admin or a superuser. It sets `owner_id = caller`. Other members' Mine rows for `v:<id>` are kept, but unused while they can't see the view; they come back if it is shared again.
  - The confirm counts how many members have the view as their home or have their own Mine for it.
- `duplicateView(viewId, who)` copies `config`, with `who` defaulting to the original's sharing.

## R7. Day one unchanged (FR-014)

**Decision**: the loader resolves, in this order.

| Layer | Resolved from, in order |
|---|---|
| **Mine** | 1. a `view_settings` row; 2. for a board: `Member.board_sorts[boardKey]` as the sort (read only); 3. for a board's filters, scope and byBrand: the browser's localStorage, read once. If present, it is written to Mine on first load and left in place. |
| **Everyone** | 1. a `view_settings` row; 2. a built-in Board's sort: Space settings `views.sort`; 3. a sheet: `Sheet.view.sort`; 4. a saved view: its `config`. |

Nothing is copied by a job and nothing is deleted. The `day-one` check compares each seeded member's order before and after.

## R8. Bugs folded in (FR-012)

| Bug | Fix |
|---|---|
| Reset and "Due date" save `null` and lose the Space default (`KanbanBoard.tsx` L489–497) | Reset deletes Mine. The view then shows Everyone, which is the Space default. |
| My tasks shares the `'board'` key (`MyTasks.tsx` L108) | Node `me` has its own Mine. |
| A saved Sheet view's sort is ignored on Space/brand pages | The merged settings pass the sort to `useLinkedView`. |
| Saved Board/Calendar views can't hold a sort (`ViewHost` L579–596) | The Sort control is offered for every type. `saveView` keeps the sort for every type. |
| `cleanConfig` drops `order` | It is kept. `campaign` stays out: no reader uses it. |
| `MyTasks` doesn't pass `lead` | It passes it. |
| Tab positions collide after a member's reorder | Out of scope. Logged as a follow-up. |

## R9. Speed and the workspace copy (specs 034, 036)

**Decision**:
- `viewSettings` for the page's node joins `BoardData`. The spec 036 copy carries it as an `l:` piece, so a page built from the copy has it without a request.
- Sorting runs in the page; no server wait before cards move (SC-004).
- Mine saves are debounced and don't block. They bump the change counter only for the saver's own copy: `view_settings` isn't in the watched set for others.
