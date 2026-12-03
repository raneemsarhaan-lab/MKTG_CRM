# UI contract: Edit a theme from anywhere it shows

This contract covers the provider's interface, every entry point with its `data-*` hooks (used by the running-app check), and the strings. The look of each entry point follows `design/035-edit-theme-everywhere.html` once approved.

## 1. `useThemeEdit()` (src/components/content/ThemeEditProvider.tsx)

```ts
interface ThemeEditApi {
  /** A known theme (in this provider's themes, after de-duplication by id). */
  has(themeId: string | null | undefined): boolean
  /** The theme, for names and the campaign tint. */
  theme(themeId: string | null | undefined): ContentTheme | undefined
  /** admin, superuser or the theme's owner (src/lib/theme-rights.ts) and has(themeId). */
  may(themeId: string | null | undefined): boolean
  /** Opens the theme menu at the anchor: "Edit theme…", plus "+ Pillar" when opts.pillar. */
  menu(themeId: string, anchor: HTMLElement, opts?: { pillar?: boolean }): void
  /** Opens the editor at the anchor. */
  edit(themeId: string, anchor: HTMLElement): void
}
export function useThemeEdit(): ThemeEditApi | null   // null outside a provider: callers show no entry point

export function ThemeEditProvider(p: {
  themes: ContentTheme[]
  members: Member[]
  me: { id: string; access: string }
  /** Optional: the board's optimistic saves. Default: the server actions, then router.refresh(). */
  api?: { saveTheme(id: string, patch: ThemePatch): Promise<{ success: boolean; error?: string }>
          savePillar(themeId: string, p: { id?: string; name: string }): Promise<{ success: boolean; error?: string; id?: string }> }
  children: React.ReactNode
}): JSX.Element
```

Rules:
- `menu`, `edit` and the pillar prompt do nothing when `may(id)` is false.
- **Save**:
  - success closes the popover, shows the toast `content.theme.saved` and refreshes;
  - an error keeps the editor open and shows `content.err.<code>`, falling back to `content.err.generic`; the mapping is the same as ContentSheet's `why()`.
- **Esc** closes. Focus goes back to the anchor.
- Menus and popovers use `SheetMenu` and `SheetPopover`. They fit a 390 px screen and mirror in RTL.

## 2. Entry points

| # | Where | Hook | Shown when | Click |
|---|---|---|---|---|
| E1 | Sheet theme line, BlankSheet (Space Sheet tabs, folder and brand tabs, added linked tabs), in both the Content look and the plain look | `button[data-band-theme-menu="<themeId>"]` wrapping the theme name; the band keeps `data-band-theme="<name>"` | `b.theme && b.themeId && may(id)`; otherwise the plain label as today | `menu(id, el, { pillar: true })` |
| E1b | A Space's Board tab (ContentSheet/ContentGrid): a theme placed on another Space's sheet, shown as a read-only group | the row `[data-row="t:__none:<themeId>"]`; a click on its title (or Enter) | `may(id)` | `menu(id, row, { pillar: true })` |
| E1t | Campaign tint on the same band | `.fx-campaign-cell.fx-camp-<color>` on the band's theme part | the theme is a campaign (shown to everyone) | — |
| E2 | Task panel Theme row (TaskModal) | `button[data-tp-theme-edit]` after the theme name, inside `[data-tp-row="project"]` | `may(task.project_id)` | `edit(id, el)` |
| E3 | Task panel campaign badge | `[data-tp-campaign]` (existing); its menu (the provider's) has `[data-tp-campaign-change]` then `[data-menu-item="edit"]` | always shown for campaign tasks; the menu only when `may(id)` | `may` → menu (Change theme… → picker as today; Edit theme… → `edit`); otherwise the picker as today |
| E4 | Card, List row and Calendar item theme menu (CardEditor `key === 'theme'`) | `[data-card-edit-theme-edit]`, the last item after a divider | the task has a theme and `may(id)` | closes the field menu, then `edit(id, anchor)` |
| E4c | Campaign strip on a board card | `[data-card-campaign]` (existing) becomes a `CardEditTarget field="theme"` | always (opens the theme field menu, which ends with E4 when allowed) | the field menu |
| E5 | List view theme group heading ("Group by project") | `button[data-project-group-menu="<themeId>"]` inside the heading; the heading keeps `[data-project-group="<name>"]` | the group's project is a known theme and `may(id)`; never for "No project" | `menu(id, el, { pillar: true })` |
| E5t | Campaign colour on that heading | inline `campaignVars(color)` and class `fx-campaign-head` | the theme is a campaign | — |
| E6 | Projects page Themes filter | chip `[data-projects-filter="themes"]`; rows `[data-theme-row="<themeId>"]`; Edit `[data-theme-row-edit]` | the chip: always; Edit: `may(id)` | `edit(id, el)` |

**Unchanged**:
- the Content sheet's theme menu (ContentGrid and ContentSheet), including Insert theme above/below and Remove theme;
- ProjectPicker;
- TaskSheet theme cells, which open the task.

**Never**:
- a menu on "No theme", "No project", Board-tab pseudo themes (`TAB_ROWS_ID`), unlinked rows or group-by-column bands;
- Remove theme outside the Content sheet.

## 3. The menu and the editor

- **Menu** (`SheetMenu`), labelled `content.theme.menu` ("Theme menu for {name}"):
  - `content.theme.edit` ("Edit theme…");
  - with `pillar`, also `content.theme.addPillar` ("+ Pillar").
- **Editor**: the existing `ThemeEditor`, which keeps the `[data-theme-campaign]` and `[data-theme-campaign-color]` hooks, inside `SheetPopover` labelled `content.editor.title`.
- **Pillar prompt**: the existing `NamePrompt` (`content.pillar.newName`). It saves with `savePillar(themeId, { name })` at the project level, not with the sheet's `addPillarAt`.

## 4. Strings (EN | AR), new keys only

| Key | EN | AR |
|---|---|---|
| `themeEdit.button` | Edit theme {name} | تعديل المحور {name} |
| `themeEdit.badgeMenu` | Campaign menu for {name} | قائمة الحملة {name} |
| `themeEdit.change` | Change theme… | تغيير المحور… |
| `themeEdit.list.filter` | Themes | المحاور |
| `themeEdit.list.owner` | Owner | المالك |
| `themeEdit.list.frequency` | Frequency | الوتيرة |
| `themeEdit.list.campaign` | Campaign | حملة |
| `themeEdit.list.tasks` | Tasks | المهام |
| `themeEdit.list.edit` | Edit | تعديل |
| `themeEdit.list.empty` | No themes yet | لا توجد محاور بعد |
| `themeEdit.list.subtitle` | Every theme, in every Space. | كل المحاور، في كل المساحات. |

Existing keys are reused (the frequency reads `content.theme.perWeek` / `perMonth` / `noFrequency`): `content.theme.*`, `content.editor.*`, `content.err.*`, `content.pillar.*` and `campaign.*`.

**Arabic note**: theme is «المحور» and owner «المالك», as `content.theme.*` and `content.editor.*` already say in `messages/ar.json`.
