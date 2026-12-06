# Data model: One way to sort, and views saved for everyone or just for me

## New table: `view_settings` (Prisma `ViewSettings`)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `node` | text | The page, as `SavedView.node`: `space:<id>`, `space:<id>:brand:<id>`, `brand:<id>`, `me`, `everything` |
| `view_key` | text | `board` · `list` · `calendar` · `sheet` (built-in tabs) · `v:<savedViewId>` · `sheet:<sheetId>` (a sheet tab) |
| `who` | text | `all` (Everyone) or a member id (Mine) |
| `member_id` | uuid, nullable | the member for a Mine row, null for `all` (FK `members`, ON DELETE CASCADE, so a removed member's rows go with them) |
| `settings` | jsonb | `ViewSettings` below, cleaned by `cleanViewSettings` |
| `updated_by` | uuid, nullable | who saved it last (FK `members`, SET NULL) |
| `updated_at` | timestamptz | |

- **Unique**: `(node, view_key, who)`.
- **Index**: `(node, who)`.
- **Deleting**: a member's rows are removed with the member (through `member_id`). Rows for a deleted saved view or sheet are cleaned by the action that deletes it.
- **Additive only**: no existing column is dropped, renamed or narrowed (the schema guard passes).

## `ViewSettings` (json)

```ts
interface ViewSettings {
  sort?: SortSpec                      // task views
  sheetSort?: SortKey[]                // sheets: column sort, as SheetView.sort (types/index.ts L871)
  filters?: ViewConfig['filters']; fieldFilters?: Record<string, string[]>
  group?: ViewGroup | null
  fields?: string[] | null
  scope?: 'mine' | 'everyone'          // the board's Mine / Everyone (was localStorage)
  byBrand?: boolean                    // the board's group by brand (was localStorage)
}
```

Any key may be missing; a missing key falls back to the next layer (R7).

## `SortSpec`

```ts
type SortBy = 'due' | 'publish' | 'start' | 'priority' | 'stage' | 'name' | 'brand' | 'assignee' | 'type' | 'theme' | 'created' | 'updated' | `f:${string}`
interface SortSpec { keys: { by: SortBy; dir: 'asc' | 'desc' }[] /* 1–2 */; urgentFirst: boolean }
```

- **Reading old values**: a plain string (`'due'`, `'created'` …) means one key with its old direction (R1). `cleanViewSettings` drops unknown keys, and drops `f:` keys whose field is retired or off.
- **Defaults**: `{ keys: [{ by: 'due', dir: 'asc' }], urgentFirst: true }`.

## Existing models (changed use, no column change)

| Model | Use after this feature |
|---|---|
| `SavedView.config` | The Everyone layer of a shared view; the whole view for a personal one. `sort` may be a `SortSpec` or an old string. `order` is kept by `cleanConfig`. |
| `SavedView.owner_id` | Changed by `setViewSharing` (null = everyone). |
| `Member.board_sorts` | Read only, as a fallback for Mine (R7). No longer written. |
| `Member.view_prefs` | Unchanged: home, pinned, hidden, last. |
| `Sheet.view.sort` | The Everyone layer of a linked sheet. It is written only by Save for everyone. |
| Space settings `views.sort` | The Board's Everyone sort until a `view_settings` row exists. After that, Space settings › Default sort reads and writes that row (FR-008). |

## Resolution (what a person sees)

```text
shown = merge( Everyone(node, view), Mine(node, view, me) )   // key by key: Mine wins where set
Everyone = view_settings[all] ?? (board: space.views.sort) ?? (sheet: Sheet.view.sort) ?? (v:id: SavedView.config) ?? defaults
Mine     = view_settings[me]  ?? (board: board_sorts[key] as sort) ?? (board filters: device storage, adopted once)
```

## State per view (client)

```text
clean ──change──▶ mine (saved after 500 ms; bar shows "Your changes")
mine ──Reset──▶ clean (Mine row deleted)
mine ──Save for everyone (allowed)──▶ clean (Everyone row written, own Mine deleted)
```
