# Server actions: sorting and views for everyone or just me

Every action:
- checks the session (`not_authenticated`);
- checks the node with today's `mayUseNode` (Space members, admins and superusers for `space:` nodes);
- returns `{ success: true, ... } | { success: false, error }`.

## `src/actions/view-settings.ts` (NEW)

### `saveMyView(node, viewKey, settings: Partial<ViewSettings>)`
- Writes the caller's **Mine** row (`who = caller id`), merging into an existing one. The payload goes through `cleanViewSettings`.
- `viewKey` must be one of:
  - `board`, `list`, `calendar`, `sheet`;
  - `v:<id>` for a saved view the caller can see;
  - `sheet:<id>` for a sheet the caller may use (`mayUseSheet`).
- Refused on a personal saved view: its owner saves the view itself (`saveView`).
- **Errors**: `not_found`, `bad_view`.

### `resetMyView(node, viewKey)`
- Deletes the caller's Mine row. It always succeeds, even when no row existed.

### `saveViewForEveryone(node, viewKey, settings: Partial<ViewSettings>)`
- **Who**:
  - built-in keys and `sheet:<id>`: admin or superuser;
  - `v:<id>`: a shared view's creator, an admin or a superuser;
  - never on node `me` or a personal view.
- **Writes**:
  - for `board` / `list` / `calendar`: the `who='all'` row. For a Space's `board`, it also writes Space settings `views.sort` with the first key, if it is one of the six old keys, so that older readers agree (FR-008).
  - for `v:<id>`: `SavedView.config`;
  - for `sheet:<id>`: `Sheet.view.sort` (sheet sort), plus the `who='all'` row for the rest.
- Then deletes the caller's own Mine row for that view. Other people's Mine rows are kept.
- **Errors**: `may_not_share_view`, `not_found`, `bad_view`.

## `src/actions/views.ts` (changed)

### `saveView(input)` (existing)
- `config.sort` is now kept for **every** view type, as a `SortSpec` or an old string.
- `order` is kept.
- On update, `personal` is still ignored: sharing changes through `setViewSharing`.

### `setViewSharing(viewId, to: 'everyone' | 'me')` (NEW)
- **`everyone`**: only the owner of a personal view. Sets `owner_id = null` and keeps `created_by`.
- **`me`**: a shared view's creator, an admin or a superuser. Sets `owner_id = caller`.
- Returns `{ success: true, users: number }`: how many members had it as home or had a Mine row. This number also feeds the confirm, through a dry-run call with `preview: true`.
- **Errors**: `may_not_share_view`, `not_found`.

### `duplicateView(viewId, who: 'everyone' | 'me')` (NEW)
- Copies name (with "copy"), type and config.
- **Who**:
  - `me`: anyone who can see the view;
  - `everyone`: anyone, as creating a shared view is today.
- Returns `{ success: true, id }`.

### `setBoardSort(...)` (existing)
- Kept for old callers until the board is switched over. After that it calls `saveMyView(node, 'board', { sort })`.
- Its `null` (Reset) calls `resetMyView`.

## `src/actions/sheets.ts` (changed)

### `applyLinkedFormats(sheetId, write)`
- A `write.sort` goes to the caller's Mine (`saveMyView(node, 'sheet:<id>', { sheetSort })`) unless `write.forEveryone === true`.
- When `forEveryone` is set, it needs admin or superuser. It writes `Sheet.view.sort` as today; otherwise it fails with `may_not_share_view`.
- Other format writes (colours, widths…) are unchanged.

## `src/actions/spaces.ts` (changed)

### `updateSpaceSettings(spaceId, patch)`
- `views.sort` (admins and superusers, as today) also writes the Space's `board` `who='all'` row, as one key with its old direction. Space settings and the board then agree (FR-008).

## Loading (`src/lib/view-settings-server.ts`, used by `loadBoardData`)

### `loadViewSettings(member, node)`
- Returns `{ everyone: Record<viewKey, ViewSettings>, mine: Record<viewKey, ViewSettings> }` for one node.
- Fallbacks follow data-model.md "Resolution": `board_sorts`, Space settings, `Sheet.view.sort`, `SavedView.config`.
- One query: `where node = ? and who in ('all', me)`.
- Cached as spec 034's shared lists are, by change number.
