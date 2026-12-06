# Server actions: sorting and saved views (ClickUp way)

Every action:
- checks the session (`not_authenticated`);
- checks the node with today's `mayUseNode` (Space members, admins and superusers for `space:` nodes);
- returns `{ success: true, ... } | { success: false, error }`.

## `src/actions/view-settings.ts` (NEW)

### `saveUnsaved(node, viewKey, settings)`
- Writes the caller's unsaved change (`who = caller`), cleaned by `cleanViewSettings`.
- `viewKey` must be one of:
  - `board`, `list`, `calendar`, `sheet`;
  - `v:<id>` for a view the caller can see;
  - `sheet:<id>` for a sheet the caller may use.
- On node `me`, this is the person's own saved settings (My tasks is personal).
- **Errors**: `not_found`, `bad_view`.

### `revertView(node, viewKey)`
- Deletes the caller's unsaved change. It always succeeds.

### `saveViewSettings(node, viewKey, settings)` (Save view)
- **Who**: see research R4.
  - a private view: its owner;
  - an unprotected shared view: anyone who can see it;
  - a protected view: the creator, admins and superusers;
  - a Space's or brand page's own tabs, which are protected by default: admins and superusers.
- **Writes**:
  - built-in tabs: the `who='all'` row. For a Space's `board`, it also writes Space settings `views.sort` with the first rule, if that rule is one of the six old keys.
  - `v:<id>`: `SavedView.config`.
  - `sheet:<id>`: `Sheet.view.sort` plus the `all` row.
- Then deletes the caller's own unsaved change.
- **Errors**: `view_protected`, `not_found`, `bad_view`.

### `setViewProtected(node, viewKey, on)`
- **Who**: the creator, admins and superusers; for built-in tabs, admins and superusers.
- **Writes**:
  - a saved view: `SavedView.config.protected`;
  - a built-in tab: `protected` in its `all` row.
- **Errors**: `may_not_protect`.

## `src/actions/views.ts` (changed)

### `saveView(input)` (existing; used by "+ View" and Save as new view)
- Keeps `sort` (as `SortRule[]`) for every type, and keeps `order`.
- `personal` sets `owner_id` at creation.

### `setViewPrivate(viewId, on, opts?: { preview?: boolean })` (NEW)
- **off** (share): the owner only. Sets `owner_id = null`.
- **on**: the creator, an admin or a superuser. Sets `owner_id = caller`.
- Returns `{ success: true, users }`: how many people have it as their default or have an unsaved change. `preview` returns the count without changing anything; the confirm uses it.
- **Errors**: `may_not_share_view`.

### `duplicateView(viewId)` (NEW)
- Copies the name ("… copy"), type and config into a private view for the caller.
- Returns `{ success: true, id }`.

### `setBoardSort` (existing)
- Kept for old callers until the board is switched over; it then calls `saveUnsaved(node, 'board', { sort })`.

## `src/actions/sheets.ts` (changed)

- **`applyLinkedFormats(sheetId, write)`**: a `write.sort` from a member goes to their unsaved change (`saveUnsaved(node, 'sheet:<id>', …)`). Save view calls `saveViewSettings`, which writes `Sheet.view.sort`.

## `src/actions/spaces.ts` (changed)

- **`updateSpaceSettings`**: `views.sort` (admins and superusers) also writes the Board's `all` row (FR-009).

## Loading

- **`loadViewSettings(member, node)`** (`src/lib/view-settings-server.ts`, used by `loadBoardData`):
  - Returns `{ saved: Record<viewKey, ViewSettingsJson>, unsaved: Record<viewKey, ViewSettingsJson> }`.
  - Applies the fallbacks in data-model.md.
  - Uses one query: `node = ? and who in ('all', me)`.
