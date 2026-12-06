# Data model: Sorting and saved views, the ClickUp way

## New table: `view_settings` (Prisma `ViewSettings`)

It holds a built-in tab's saved settings and each person's unsaved changes, for any view.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `node` | text | The page, as `SavedView.node`: `space:<id>`, `space:<id>:brand:<id>`, `brand:<id>`, `me` |
| `view_key` | text | `board` · `list` · `calendar` · `sheet` (built-in tabs) · `v:<savedViewId>` · `sheet:<sheetId>` |
| `who` | text | `all` (a built-in tab's saved settings) or a member id (that person's unsaved change, or their own My tasks settings) |
| `member_id` | uuid, nullable | The member for a person's row, null for `all`. FK `members`, ON DELETE CASCADE. |
| `settings` | jsonb | `ViewSettingsJson` below |
| `updated_by` | uuid, nullable | FK `members`, SET NULL |
| `updated_at` | timestamptz | |

- **Unique**: `(node, view_key, who)`.
- **Index**: `(node, who)`.
- **Additive only**: the schema guard passes.
- **Clean-up**: rows for a deleted saved view or sheet are removed by the action that deletes it.

## `ViewSettingsJson`

```ts
interface ViewSettingsJson {
  sort?: SortRule[]                     // 0–5 rules
  sheetSort?: SortKey[]                 // sheets: sheet-only columns / colour sorts (types/index.ts L871)
  filters?: ViewConfig['filters']; fieldFilters?: Record<string, string[]>
  group?: ViewGroup | null
  fields?: string[] | null
  scope?: 'mine' | 'everyone'           // the board's Mine / Everyone (was localStorage)
  byBrand?: boolean                     // the board's group by brand (was localStorage)
  protected?: boolean                   // only on a built-in tab's `all` row; default true
}
type SortRule = { by: 'due' | 'publish' | 'start' | 'priority' | 'stage' | 'name' | 'brand' | 'assignee' | 'type' | 'theme' | 'created' | 'updated' | `f:${string}`; dir: 'asc' | 'desc' }
```

- **Old values**: an old single-key string is read as one rule (research R1).
- **Cleaning**: unknown keys and `f:` fields that are retired or switched off are dropped.

## Existing models (no column change)

| Model | Use |
|---|---|
| `SavedView.owner_id` | Private (set) or shared (null). Changed by `setViewPrivate`. |
| `SavedView.config` | A saved view's saved settings. It now also holds `protected?: boolean` and `sort: SortRule[]`. `order` is kept. |
| `Member.board_sorts` | Read only: a fallback for a person's unsaved Board change (R5). No longer written. |
| `Member.view_prefs` | Unchanged (default view, pinned, hidden, last). |
| `Sheet.view.sort` | A Content-look sheet's saved column sort, written by Save view. |
| Space settings `views.sort` | The Board's saved sort until a `view_settings` row exists. Space settings › Default sort then edits that row (FR-009). |

## What a person sees

```text
shown(view) = unsaved(view, me) ?? saved(view)
saved     = view_settings[all] ?? (board: space.views.sort) ?? (sheet: Sheet.view.sort) ?? (v:id: SavedView.config) ?? default (Due date ↑)
unsaved   = view_settings[me]  ?? (board: board_sorts[key]) ?? (board filters: device storage, adopted once)
```

## States (per person, per view)

```text
saved ──change──▶ unsaved (kept on the server; Save view shown)
unsaved ──Save view (allowed)──▶ saved (new saved settings for everyone)
unsaved ──Save as new view──▶ saved (new view opened; original untouched)
unsaved ──Revert──▶ saved
```
