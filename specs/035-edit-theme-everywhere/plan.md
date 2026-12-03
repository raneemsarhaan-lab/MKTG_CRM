# Implementation Plan: Edit a theme from anywhere it shows

**Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `035-edit-theme-everywhere`) | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/035-edit-theme-everywhere/spec.md`
**Design**: `design/035-edit-theme-everywhere.html`, ✅ approved by the owner (3 Dec 2026), as shown: theme name on every sheet, ✎ in the task panel, Themes as a third choice beside Focus / Aspiring.

## Summary

Today **Edit theme…** (name, owner, frequency, audience, Special campaign and its colour) opens only from the Content sheet's theme line (`ContentSheet.onOpen`). On every other sheet the theme line is a plain label. The task panel, cards, List headings and the projects page can show a theme but cannot edit it.

The server side is already shared. `saveTheme` and `savePillar` (`src/actions/content.ts`) work on the theme's project row, so a change applies on every Space. The gap is only in the UI: the editor and its menu live inside `ContentSheet`.

The fix:
1. **One theme editor for the whole app** (R1). Add `ThemeEditProvider` with `useThemeEdit()`. It returns:
   - `may(themeId)`: whether this person may edit the theme;
   - `menu(themeId, anchor, { pillar })`: opens the theme menu (Edit theme…, + Pillar);
   - `edit(themeId, anchor)`: opens the editor directly.

   It renders the existing `ThemeEditor` and `NamePrompt` inside `SheetPopover` or `SheetMenu`. It is mounted wherever `CardFieldsProvider` is mounted, plus the workbook and the projects page.
2. **One rights rule on the client** (R2). `mayEditTheme(theme, me)` in `src/lib/theme-rights.ts`: admin, superuser or the theme's owner. It mirrors the server rule, which stays the source of truth (FR-007). Theme entry points use only this helper, never the views' own `admin` flags (some of which leave out superusers).
3. **Every sheet's theme line** (US1, R3). Linked tasks carry `meta.themeId`. BlankSheet bands keep that id, and the theme name becomes a button that opens the menu. Campaign themes are tinted (FR-009).
4. **The task itself** (US2, R4):
   - the task panel's Theme row gets an Edit theme button;
   - the campaign badge opens a small menu (Change theme / Edit theme);
   - the card's theme field menu (CardEditor) ends with "Edit theme…", which covers board cards, List rows and Calendar.
5. **Theme headings** (US3, R5). List view's "Group by project" headings carry the project id and open the menu for themes.
6. **Every theme in one list** (US4, R6). The projects page gets a **Themes** filter. It shows owner, frequency, campaign and the task count, with Edit for those allowed.

No table or column changes (FR-011). Remove theme and Insert theme stay on the Content sheet.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router; guides in `node_modules/next/dist/docs/`), Prisma 5.22, PostgreSQL 16.

**Primary Dependencies** (all existing):

| Change | Where |
|---|---|
| Rights rule | NEW `src/lib/theme-rights.ts`; readers: the provider, `ContentSheet.tsx` L108/L172 (same result as today) |
| App-wide editor | NEW `src/components/content/ThemeEditProvider.tsx`; reuses `ThemeEditor` and `NamePrompt` (`src/components/content/ThemeEditor.tsx`), `SheetMenu` and `SheetPopover` (`src/components/sheet/SheetMenu.tsx`), and the actions `saveTheme` and `savePillar` (`src/actions/content.ts`) |
| Mount points | `KanbanBoard.tsx` (wrapper L178–188, passing its optimistic `saveTheme`/`savePillar`, L946–967), `src/components/fields/ViewFieldEditing.tsx`, `src/components/views/TaskPanel.tsx`, `src/components/views/NodeWorkbook.tsx`, `src/components/projects/ProjectsView.tsx` |
| Sheet bands | `src/lib/sheet-links-server.ts` L102 (`meta.themeId`), `src/types/index.ts` L937 (`LinkedTask.meta`), `src/components/sheets/BlankSheet.tsx` (`Band.themeId`, `groupRows` L2922–2984, `rowBand` L1030–1043), `src/app/globals.css` (band button and tint) |
| Task panel | `src/components/kanban/TaskModal.tsx` (Theme row L1330–1386, campaign badge L2020–2035) |
| Cards, List and Calendar rows | `src/components/fields/CardEditor.tsx` (theme menu L82–85); `src/components/kanban/TaskCard.tsx` (campaign strip L201–210 becomes a theme edit target) |
| List headings | `src/components/views/ListView.tsx` (`byProject` L80–91) |
| Themes list | `src/app/(app)/projects/page.tsx` (theme fields on `ProjectView`), `src/components/projects/ProjectsView.tsx` |
| Strings | `messages/en.json`, `messages/ar.json` (`themeEdit.*`, `projects.themes.*`) |

**Storage**: no change. It reads `projects` (`is_theme`, `owner_id`, `frequency_*`, `audience`, `campaign`, `campaign_color`) and `content_pillars`, which are loaded today.

**Testing**:
- NEW running-app check `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`, one block per story (quickstart);
- regressions:
  - `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs` (spec 033);
  - `task-panel-fields.cjs`;
  - `npm run lab:sheet` (no new failures);
  - spaces-lab scenarios;
- `npx tsc --noEmit` and `npm run build` (the repo has no ESLint config, so `npm run lint` doesn't run).

**Target Platform**: web, on desktop and phone (390 px), in English and Arabic (RTL).

**Project Type**: a single Next.js web app.

**Performance Goals**:
- the menu opens within 100 ms of the click;
- a save shows on the editor's own page in under 1 s (FR-008);
- another open page shows it within 2 s (SC-003), through the change signal from spec SPD-05.

**Constraints**:
- §III: `saveTheme` and `savePillar` keep their checks, and the client only hides what the server would refuse;
- §IV: the design must be approved before any UI task;
- §VI: nothing new is stored on the client; the editor's open/closed state is component state;
- FR-011: no data changes.

**Scale/Scope**:
- about 14 files, 1 new provider and 1 new helper;
- about 12 strings in EN and AR;
- 0 schema changes.

## Constitution Check

*Gate before Phase 0; re-checked after Phase 1 (below).*

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | The menu, editor and popover are the existing `SheetMenu`, `SheetPopover` and `ThemeEditor`. Band buttons and tints use the existing tokens and `fx-campaign-cell` / `campaignVars`. No new colour literals. | ✅ planned |
| II. Workflow Integrity | No stage, move or field rule changes. A theme's fields are not part of the pipeline. | ✅ |
| III. Role-Based Access | The server rule is unchanged: `mayEditTheme` in `content.ts` L49 (admin, superuser or owner). The client hides the entry points with the same rule (`theme-rights.ts`). Every save still goes through the server action. | ✅ |
| IV. Design-Driven Development | New entry points (band button, panel button, badge menu, card menu item, List heading, Themes list) → `design/035-edit-theme-everywhere.html`, approved before the UI tasks. | ✅ approved 3 Dec 2026 |
| V. Cultural UX | Every new label is in EN and AR. Menus and the editor follow RTL. The phone layout is checked at 390 px. | ✅ planned |
| VI. State Architecture | Themes come from server-loaded `BoardData` and the projects page. Saves go through server actions, then `router.refresh()` and the change signal. Nothing goes into Zustand or localStorage. | ✅ |

No violations.

**Post-design re-check (Phase 1)**: data-model.md adds no tables or columns, only a field on an in-memory type (`LinkedTask.meta.themeId`) and theme fields on the projects page's view type. contracts/ui.md reuses existing components. All gates hold; §IV remains the only open gate.

## Project Structure

### Documentation (this feature)

```text
specs/035-edit-theme-everywhere/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/ui.md
└── tasks.md            # /speckit-tasks
```

### Source Code (repository root)

```text
design/035-edit-theme-everywhere.html            # NEW design preview (owner approval first)
src/lib/theme-rights.ts                          # NEW mayEditTheme(theme, me), isLead(access)
src/components/content/ThemeEditProvider.tsx     # NEW provider + useThemeEdit(): may / menu / edit
src/components/content/ThemeEditor.tsx           # unchanged (reused)
src/components/content/ContentSheet.tsx          # uses theme-rights (behaviour unchanged)
src/lib/sheet-links-server.ts                    # meta.themeId
src/types/index.ts                               # LinkedTask.meta.themeId
src/components/sheets/BlankSheet.tsx             # Band.themeId; band name button; campaign tint
src/components/views/NodeWorkbook.tsx            # mounts the provider
src/components/kanban/KanbanBoard.tsx            # mounts the provider with its optimistic save
src/components/fields/ViewFieldEditing.tsx       # mounts the provider
src/components/views/TaskPanel.tsx               # mounts the provider
src/components/kanban/TaskModal.tsx              # Theme row Edit button; campaign badge menu
src/components/fields/CardEditor.tsx             # "Edit theme…" at the end of the theme menu
src/components/kanban/TaskCard.tsx               # campaign strip is a theme edit target
src/components/views/ListView.tsx                # theme headings carry the id and open the menu
src/app/(app)/projects/page.tsx                  # theme fields on ProjectView
src/components/projects/ProjectsView.tsx         # Themes filter and list; mounts the provider
src/app/globals.css                              # .fx-theme-btn, band tint
messages/en.json, messages/ar.json               # themeEdit.*, projects.themes.*
scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs   # NEW running-app check
```

**Structure decision**: one provider instead of a copy of the menu in each view. Each view only says *where* the theme is (`id` and anchor element). The provider owns the rule, the menu, the editor, the save and the refresh, so the theme behaves the same everywhere (FR-002).

## Delivery order

1. **Design** (T001–T002): the preview, then the owner's approval.
2. **Foundation**: the rights helper, the provider, `meta.themeId`. These have no visible change until they are wired.
3. **US1** (sheets, the MVP: fixes the Digital Media gap), then **US2** (task panel and cards). Both are P1.
4. **US3** (List headings), then **US4** (Themes list).

Each story ships on its own and has its own block in the running-app check.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R8.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: [tasks.md](./tasks.md).

## Complexity Tracking

None.
