# Quickstart: check "Edit a theme from anywhere it shows"

Only the **test app** and its lab database (a copy) are used. Never production.

## Prerequisites

- The lab database (the same one the `scripts/spreadsheet-lab/realapp/*.cjs` checks use). It needs at least:
  - a theme used only on the Digital Media Space;
  - a campaign theme;
  - a member who is neither admin, superuser nor a theme's owner.

  The check seeds what is missing and removes it afterwards.
- The app built and started on the lab database (`npm run build && npm start`, or the realapp runner).
- Chromium at `/opt/pw-browsers/chromium`.

## Run

```bash
node scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs http://localhost:3000
```

It ends with `N passed, M failed` and exits with 1 on any failure. Each block can be run alone with `ONLY=us1|us2|us3|us4|rights`.

## What it proves

| Block | Steps | Expected |
|---|---|---|
| us1 | Admin opens the Digital Media Sheet view, grouped by theme, and clicks the theme name (`[data-band-theme-menu]`). Menu → Edit theme… → rename, tick Special campaign, pick `campaign-3`, Save. | The menu has Edit theme… and + Pillar. After saving: the toast; the band shows the new name with `.fx-camp-campaign-3`; the Content sheet's theme line shows the same name; a Digital Media card shows `[data-card-campaign]`. All without a reload. |
| us1-pillar | Same band → + Pillar → "Lab pillar" | The pillar exists for the theme (DB) and can be chosen in a card's pillar menu. |
| us1-fold | On the Content sheet, click the ▾ before a theme | It folds; no menu (regression). |
| us2 | Open a task in that theme from the Digital Media board. In the panel, `[data-tp-theme-edit]` → change the frequency → Save. | The editor opens in one click; after saving, the Content sheet's theme line shows the new frequency. |
| us2-badge | Open a campaign task and click `[data-tp-campaign]`. | Two items; Edit theme… opens the editor; Change theme… opens the picker. |
| us2-card | On a board card, open the theme menu (chip, or campaign strip). | The last item is `[data-card-edit-theme-edit]`, and it opens the editor. |
| us3 | List view, Group by project: click `[data-project-group-menu]` on a theme heading → Edit theme… → rename. | The heading and the board update. "No project" has no button. |
| us4 | `/projects` → `[data-projects-filter="themes"]`. | Every theme (DB count of `is_theme` projects) has a row; the Digital-Media-only theme is there; Edit opens the editor; saving updates the Digital Media sheet. |
| rights | Log in as the plain member. | No `[data-band-theme-menu]`, `[data-tp-theme-edit]`, `[data-card-edit-theme-edit]` or `[data-project-group-menu]` anywhere; on `/projects`, theme rows have no Edit. Calling `saveTheme` directly returns `may_not_edit_theme`. A theme **owner** sees Edit only on their own theme. Superusers are treated like admins. |
| live | Two browser contexts (admin, member) on the Digital Media sheet; the admin renames the theme. | The member's band shows the new name within 2 s (SC-003). |
| phone-ar | Repeat us1's menu and editor at 390 px, in Arabic. | The menu and editor fit the screen, read right to left, and show the Arabic labels. |

The check restores every theme field it changed, and deletes the pillars and themes it created, in a `finally` block.

## Regressions

```bash
npx tsc --noEmit && npm run lint && npm run build
```

```bash
node scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs http://localhost:3000
```

```bash
node scripts/spreadsheet-lab/realapp/task-panel-fields.cjs http://localhost:3000
```

```bash
npm run lab:sheet
```

The spaces-lab scenarios also run (no new failures compared with the run before this feature).

## Data safety

- No schema change. Before and after the run, `select count(*) from projects` and `select count(*) from content_pillars` are equal once the check has cleaned up.
- Nothing runs against production.
