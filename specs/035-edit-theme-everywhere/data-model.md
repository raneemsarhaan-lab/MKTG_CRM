# Data model: Edit a theme from anywhere it shows

**No database change** (FR-011): no table, column, index or migration is added, renamed or removed. Every write goes through the existing `saveTheme` and `savePillar` actions.

## Stored entities (unchanged, for reference)

### Theme = `projects` row with `is_theme = true`

| Field | Edited by the editor | Rule (server, `src/actions/content.ts` `saveTheme`) |
|---|---|---|
| `name` | yes | trimmed, 1–120 characters |
| `owner_id` | yes | must be an existing member (`not_found`) |
| `frequency_count`, `frequency_period` | yes | 1–50; `week` or `month` (`bad_frequency`) |
| `audience` | yes | values in `AUDIENCE_KEYS` (`bad_audience`) |
| `campaign`, `campaign_color` | yes | boolean; `campaign-1` … `campaign-6` (`isCampaignColor`) |

**Who may save**: admin, superuser or `owner_id` (`mayEditTheme`, L49). Anyone else gets `may_not_edit_theme`. If the project is not a theme, the error is `not_a_theme`.

### Pillar = `content_pillars` row

| Field | Rule (`savePillar`) |
|---|---|
| `name` | 1–80 characters; unique within the theme, ignoring case (`duplicate_pillar`) |
| `sort_order` | a new pillar goes last |

Same rights as the theme.

## In-memory types (changed)

### `LinkedTask.meta` (`src/types/index.ts` L937)

```ts
meta?: { theme: string; themeId?: string | null /* NEW: t.project_id when that project is a theme */; pillar: string; stage: string; assignee: string; assigneeId: string | null; type: string; ownerId?: string }
```

It is filled in `src/lib/sheet-links-server.ts` (L102).

### `Band` (`src/components/sheets/BlankSheet.tsx`)

```ts
interface Band { main: string | null; sub: string | null; n: number; themeN?: number; theme?: boolean; themeId?: string | null /* NEW */ }
```

- The group key stays the theme name.
- `themeId` comes from the group's first linked task that has one.

### `ProjectView` (`src/app/(app)/projects/page.tsx`)

Added, read only:
- `is_theme: boolean`;
- for themes:
  - `owner_id`, `frequency_count`, `frequency_period`, `audience`, `campaign`, `campaign_color`;
  - `pillars: { id, name, sort_order }[]`.

A theme row can be turned into a `ContentTheme` for the editor.

### `ThemeEditState` (component state inside `ThemeEditProvider`; not stored anywhere)

```ts
type ThemeEditState =
  | null
  | { mode: 'menu'; themeId: string; anchor: HTMLElement; pillar: boolean }
  | { mode: 'edit'; themeId: string; anchor: HTMLElement }
  | { mode: 'pillar'; themeId: string; anchor: HTMLElement }
```

### State transitions (provider)

```text
closed ──menu(id, el)──▶ menu ──"Edit theme…"──▶ edit ──Save ok──▶ closed (+ toast "Theme saved", refresh)
   │                       │                       ├──Save refused──▶ edit (message shown, stays open)
   │                       │                       └──Cancel/Esc──▶ closed
   │                       └──"+ Pillar"──▶ pillar ──Add ok──▶ closed (+ toast, refresh) / refused ──▶ pillar (message)
   └──edit(id, el)──────────────────────────▶ edit
```

`menu`, `edit` and `pillar` are ignored, with no state change, when `may(id)` is false or the id is not a known theme.
