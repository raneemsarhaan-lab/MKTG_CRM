# Tasks: Edit a theme from anywhere it shows

**Input**: `specs/035-edit-theme-everywhere/`: spec, plan, research R1–R8, data model, `contracts/ui.md` (entry points E1–E6), quickstart.

**Design**: `design/035-edit-theme-everywhere.html`, ✅ approved by the owner (3 Dec 2026). Tasks marked 🎨 follow it.

**Tests**: requested by the quickstart. A new running-app check, `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`, has one block per story, plus the regressions listed in T029.

Stories (spec.md):
- **US1**: edit a theme from any sheet's theme line (P1, the MVP);
- **US2**: edit a task's theme from the task itself (P1);
- **US3**: edit from theme group headings (P2);
- **US4**: every theme in one list (P3).

**Rules for every task**:
- No data changes (FR-011): no schema, migration or backfill.
- The server rule in `src/actions/content.ts` (`mayEditTheme`, `saveTheme`, `savePillar`) is **not** edited (FR-007).
- Run `npx tsc --noEmit` after each task that changes types.
- Every visible string comes from `messages/en.json` and `messages/ar.json`.
- Work and test only on the lab database, never production.
- Before each commit, restore `next-env.d.ts`.

## Phase 1: Setup

- [X] T001 Make the design preview, `design/035-edit-theme-everywhere.html`: one standalone HTML file using the tokens from constitution §I, and the existing sheet, menu and panel look (copy the classes from `design/` files already in use, e.g. the spec 033 campaign frames). It must show these frames:
  1. the Digital Media Sheet view grouped by theme, in the Content look and the plain look, with the theme name as a button (E1), the menu open (Edit theme…, + Pillar), and the editor open with Special campaign ticked and a colour chosen; the campaign tint on the band (E1t);
  2. the task panel's Theme row with the Edit theme button (E2), and the campaign badge's two-item menu (E3);
  3. a board card's theme menu ending with "Edit theme…", for a normal card and a campaign card (E4, E4c);
  4. the List view, grouped by project, with a theme heading button and a campaign heading colour (E5, E5t);
  5. the projects page with the **Themes** filter on: rows with owner, frequency, campaign, tasks and Edit (E6);
  6. the same sheet seen by a plain member: plain labels, no buttons;
  7. frames 1 and 2 at 390 px wide, in Arabic (RTL).

  Use the labels in `contracts/ui.md` §4 (EN and AR). Send the file to the owner.
- [X] T002 **Gate**: wait for the owner's approval of T001. Record "✅ approved by the owner (<date>)" in the **Design** line of `specs/035-edit-theme-everywhere/plan.md` and of this file. Feed any changes the owner asks for back into `contracts/ui.md`. No 🎨 task starts before this.
- [X] T003 [P] Write the check skeleton, `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`, following `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`:
  - **Logins**: base URL from argv; `executablePath: '/opt/pw-browsers/chromium'`; log in with the lab password as the lab admin (`access='admin'`, oldest with a password), a plain member (`access='member'`, owns no theme), and a superuser if the lab has one.
  - **Seed with psql** (the lab DB only):
    - a theme project used only on the Digital Media sheet, i.e. one `content_sheet_themes` row on that Space's sheet, named `Lab DM theme <ts>` and owned by the admin;
    - one task in it on the Digital Media board;
    - a second theme owned by the plain member, for the owner case.
  - **Cleanup**: snapshot every theme row it will change (name, owner, frequency, audience, campaign, campaign_color). In `finally`, restore the snapshots and delete the seeded tasks, pillars and themes.
  - **Counts**: compare `select count(*)` of `projects` and `content_pillars` before and after; they must be equal.
  - **Selection and output**: `ONLY=us1|us2|us3|us4|rights|live|phone-ar` picks blocks. End with `N passed, M failed`; exit 1 on failure; save a screenshot per failure as `fail-035-<name>.png`.

## Phase 2: Foundational (blocks every story)

- [X] T004 [P] Create `src/lib/theme-rights.ts`:
  - `export const isLead = (access?: string | null) => access === 'admin' || access === 'superuser'`;
  - `export const mayEditTheme = (theme: { owner_id: string | null } | null | undefined, me: { id: string; access?: string | null } | null | undefined) => !!theme && !!me && (isLead(me.access) || theme.owner_id === me.id)`.

  Add a header comment saying it mirrors `mayEditTheme` in `src/actions/content.ts` L49, which stays the source of truth.
- [X] T005 [P] Add the theme id to linked tasks:
  - in `src/types/index.ts`, `LinkedTask.meta` (L937): add `themeId: string | null`;
  - in `src/lib/sheet-links-server.ts` (L102): set `themeId: t.project_id ?? null`;
  - make sure the query selects `project_id`;
  - fix any other place that builds a `meta` object (`grep -rn "meta: { theme" src`), so `tsc` passes.
- [X] T006 [P] Add the strings in `contracts/ui.md` §4 to `messages/en.json` and `messages/ar.json`, under a new top-level `themeEdit` object, keeping both files in the same order. Before writing the Arabic, read the word `ar.json` uses in `content.theme.edit` and `content.editor.title`, and use that same word for "theme".
- [X] T007 Create `src/components/content/ThemeEditProvider.tsx` ('use client') to `contracts/ui.md` §1 and the data-model state machine:
  - **Context**: `ThemeEditProvider({ themes, members, me, api?, children })` and `useThemeEdit()` (`null` outside a provider).
  - **Theme list**: de-duplicate `themes` by `id`, first wins (R8). `has`, `theme` and `may` use that list and `mayEditTheme` from T004.
  - **State**: `menu` opens `SheetMenu` (`src/components/sheet/SheetMenu.tsx`) at the anchor, with items `content.theme.edit`, plus `content.theme.addPillar` when `pillar`, labelled `content.theme.menu`. `edit` opens `SheetPopover` with the existing `ThemeEditor` (`src/components/content/ThemeEditor.tsx`). The pillar mode opens `NamePrompt` from the same file.
  - **Save**:
    - with `api`, use `api.saveTheme` and `api.savePillar`;
    - otherwise import `saveTheme` and `savePillar` from `src/actions/content.ts` and call `router.refresh()` on success;
    - map the theme and pillar error codes to `content.err.<code>` (else `content.err.generic`), the same words ContentSheet's `why()` gives for them. ContentSheet's `why()` stays where it is: it also maps move and media refusals the provider never sees;
    - success closes the popover and shows the toast `content.theme.saved` (use the toast ContentSheet uses);
    - errors keep it open.
  - **Esc** closes and returns focus to the anchor.
  - `menu`, `edit` and the pillar prompt do nothing when `may(id)` is false.
- [X] T008 In `src/components/content/ContentSheet.tsx`, replace the inline rights checks (L108 `admin`, L172 `mayEditTheme`) with `isLead` and `mayEditTheme` from T004. No visible change. The Content sheet keeps its own menu (Insert theme and Remove theme stay there).
- [X] T009 Mount `ThemeEditProvider` (R1), each time with `themes={data.themes}`, `members={data.members}` and `me={{ id: data.currentUser.id, access: data.currentUser.access }}`:
  - `src/components/kanban/KanbanBoard.tsx`: in the wrapper at L178–188, use the board's local `themes` state, `currentUser`, and `api={{ saveTheme, savePillar }}`, the optimistic functions at L946–967;
  - `src/components/fields/ViewFieldEditing.tsx`: inside `CardFieldsProvider`, around `CardEditProvider`;
  - `src/components/views/TaskPanel.tsx`: inside `CardFieldsProvider` (L33);
  - `src/components/views/NodeWorkbook.tsx`: around `<Workbook>` (L124). This is the only place `BlankSheet` is rendered (`Workbook.tsx` L1061).

  **Checkpoint**: `npx tsc --noEmit` passes; the app looks and behaves the same, since nothing calls the provider yet.

## Phase 3: User Story 1 – Edit a theme from any sheet's theme line (P1) 🎯 MVP

**Goal**: on every Space's sheet (and folder, brand and added linked tabs), a left-click on a theme's name opens Edit theme… and + Pillar for those allowed, and campaign themes are tinted.

**Independent test**: quickstart blocks `us1`, `us1-pillar` and `us1-fold`.

- [X] T010 [US1] In `src/components/sheets/BlankSheet.tsx`:
  - add `themeId?: string | null` to `Band` (L2914);
  - in `groupRows` (L2922–2984), when `g.by === 'theme'`, record for each bucket the first `tk.meta?.themeId` found among its rows, and set `themeId` on the band that names the theme (`main !== null`);
  - keep the group key and the order unchanged (they stay by name).
- [X] T011 [US1] 🎨 In `src/components/sheets/BlankSheet.tsx` `rowBand` (L1030–1043), call `const te = useThemeEdit()` at the top of the component (hook rules). Then, for a band with `b.theme && b.themeId`:
  - **Name**: when `te?.may(b.themeId)`, render the theme name (the `<b>` in both looks: the `fx-cband-main` look and the plain `fx-band` look) as `<button type="button" className="fx-theme-btn" data-band-theme-menu={b.themeId} aria-haspopup="menu" aria-label={t('themeEdit.button', { name })}>`.
    - `onPointerDown` and `onMouseDown` call `e.stopPropagation()`, so GridCore doesn't start a selection;
    - `onClick` calls `te.menu(b.themeId, e.currentTarget, { pillar: true })`;
    - Enter and Space work, because it is a button.
  - **Tint**: when `te?.theme(b.themeId)?.campaign`, add `fx-campaign-cell fx-camp-${color ?? 'campaign-1'}` to the theme part, as `src/components/content/ContentGrid.tsx` L387–388 does.
  - **Otherwise**: everything else renders exactly as today.
- [X] T012 [P] [US1] 🎨 In `src/app/globals.css`, add `.fx-theme-btn`:
  - it inherits font and colour, has no background or border, `cursor: pointer`, an underline on hover, and the existing focus ring token;
  - check that `fx-campaign-cell` and `fx-camp-*` look right inside `.fx-cband-main` and `.fx-band`, and adjust only with existing tokens;
  - RTL comes from logical properties.
- [X] T013 [US1] In `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`, add the blocks `us1`, `us1-pillar` and `us1-fold` from quickstart.md:
  - open the Digital Media Space → Sheet, set Group rows by = Theme if needed, and click `[data-band-theme-menu]` for the seeded theme;
  - check the menu items, then Edit theme… → rename, tick `[data-theme-campaign]`, choose `[data-theme-campaign-color="campaign-3"]`, Save;
  - check without a reload: the toast; the band name; `.fx-camp-campaign-3`; the Content Space sheet's theme line; the Digital Media board card's `[data-card-campaign]`;
  - + Pillar adds a row in `content_pillars` for the theme (DB);
  - the Content sheet's ▾ still folds, with no menu.

**Checkpoint**: US1 works on its own. This fixes the owner's Digital Media report.

## Phase 4: User Story 2 – Edit a task's theme from the task itself (P1)

**Goal**: the task panel's Theme row, the campaign badge and the card's theme menu reach Edit theme… in one or two clicks.

**Independent test**: quickstart blocks `us2`, `us2-badge` and `us2-card`.

- [X] T014 [US2] 🎨 In `src/components/kanban/TaskModal.tsx`, Theme row (L1330–1386, `data-tp-row="project"`):
  - after the theme name, when `useThemeEdit()?.may(task.project_id)`, render a small pencil button `data-tp-theme-edit`, labelled `themeEdit.button` with the name;
  - clicking it calls `edit(task.project_id, el)`;
  - clicking the name still opens `ProjectPicker` as today;
  - don't use TaskModal's `isAdmin` for this.
- [X] T015 [US2] 🎨 In `src/components/kanban/TaskModal.tsx`, campaign badge (L2020–2035, `data-tp-campaign`):
  - when `may(id)`, a click opens a `SheetMenu` labelled `themeEdit.badgeMenu`, with:
    - `[data-tp-campaign-change]` "Change theme…", which opens the picker exactly as the badge does today;
    - `[data-tp-campaign-edit]` "Edit theme…", which calls `edit(id, badgeEl)`;
  - otherwise, the click behaves as today.
- [X] T016 [P] [US2] 🎨 In `src/components/fields/CardEditor.tsx`, theme menu (`key === 'theme'`, L82–85):
  - when the task has a `project_id`, and `useThemeEdit()?.may(task.project_id)` is true, add a divider and an item `data-card-edit-theme-edit` labelled `content.theme.edit` at the end;
  - selecting it closes the field menu, then calls `edit(task.project_id, anchor)` with the same anchor element;
  - this covers board cards, List rows and Calendar items.
- [X] T017 [P] [US2] 🎨 In `src/components/kanban/TaskCard.tsx`, wrap the campaign strip (L201–210, `data-card-campaign`) in `CardEditTarget field="theme"` (as the theme chip at L301–307 is), so a campaign card opens the same theme menu. Keep the strip's look; clicking it must not also open the task (stop propagation as the chip does).
- [X] T018 [US2] Add the blocks `us2`, `us2-badge` and `us2-card` from quickstart.md to `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`:
  - open the seeded task from the Digital Media board;
  - `[data-tp-theme-edit]` → change the frequency → Save → the Content sheet's theme line shows it;
  - on a campaign task, the badge menu has two items, and each does its job;
  - a card's theme menu ends with `[data-card-edit-theme-edit]`, which opens the editor.

**Checkpoint**: US1 and US2 both work alone.

## Phase 5: User Story 3 – Edit from theme group headings (P2)

**Goal**: List view theme headings open the theme menu for those allowed; campaign headings carry their colour.

**Independent test**: quickstart block `us3`.

- [X] T019 [US3] 🎨 In `src/components/views/ListView.tsx` `byProject` (L80–91):
  - keep grouping by name, and also remember, per name, the first `project_id` that `useThemeEdit()?.has(id)`;
  - the heading keeps `<span data-project-group={n}>`. Inside it, when `may(id)`, render the name as `<button className="fx-theme-btn" data-project-group-menu={id}>`; clicking it calls `menu(id, el, { pillar: true })`;
  - when `theme(id)?.campaign`, add `fx-campaign-head` and the `campaignVars(color)` style (`src/lib/stage-owner.ts` L45); add `.fx-campaign-head` to `src/app/globals.css` with existing tokens only;
  - the "No project" group stays a plain span.
- [X] T020 [US3] Add the block `us3` to `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`:
  - in the Digital Media Space, use the List view with Group by project;
  - `[data-project-group-menu]` → Edit theme… → rename → the heading and the board card show the new name;
  - the "No project" heading has no button.

## Phase 6: User Story 4 – Every theme in one list (P3)

**Goal**: the projects page lists every theme, with Edit for those allowed.

**Independent test**: quickstart block `us4`.

- [X] T021 [US4] In `src/app/(app)/projects/page.tsx` (`ProjectView`, L60–88):
  - select `is_theme`, `owner_id`, `frequency_count`, `frequency_period`, `audience`, `campaign`, `campaign_color` and the pillars (`id`, `name`, `sort_order`, ordered by `sort_order`) for each project;
  - add them to `ProjectView` (data-model.md);
  - also pass full members (`mapMember`, as `src/lib/board-data.ts` does) and `me = { id: member.id, access: member.access }` to `ProjectsView`, for the editor's owner list;
  - read only; no write path changes.
- [X] T022 [US4] 🎨 In `src/components/projects/ProjectsView.tsx`:
  - wrap the view in `ThemeEditProvider`. Its `themes` are the projects with `is_theme`, turned into `ContentTheme` (id, name, brand_id, owner_id, frequency, audience, campaign, campaign_color, pillars);
  - add a third choice, `[data-projects-filter="themes"]` (`themeEdit.list.filter`), to the Focus / Aspiring switch in the header (with its count), as a new `List` value `'themes'`;
  - with the filter on, list each theme as a row `[data-theme-row={id}]` showing:
    - the name, with the campaign colour dot when it is a campaign;
    - the owner;
    - the frequency (`themeEdit.list.perTimes`);
    - the task count it already has;
    - `[data-theme-row-edit]` Edit, only when `may(id)`, calling `edit(id, el)`;
  - with no themes, show `themeEdit.list.empty`;
  - follow the approved design for where the chip sits.
- [X] T023 [US4] Add the block `us4` to `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`:
  - `/projects` → Themes: the row count equals `select count(*) from projects where is_theme` (excluding archived, if the page hides them);
  - the Digital-Media-only theme is listed;
  - Edit → rename → the Digital Media sheet band shows the new name.

## Phase 7: Polish and cross-cutting

- [X] T024 Add the `rights` block to `scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs`.
  - **As the plain member**, check:
    - the Digital Media sheet, task panel, a card's theme menu and the List headings show none of `[data-band-theme-menu]`, `[data-tp-theme-edit]`, `[data-tp-campaign-edit]`, `[data-card-edit-theme-edit]` or `[data-project-group-menu]`;
    - on `/projects` → Themes, there is no `[data-theme-row-edit]` except on the theme this member owns;
    - on their own theme, `[data-band-theme-menu]` is shown and a save works.
  - **As a superuser** (if seeded), check they see the same as the admin.
  - **Server refusal**: confirm that `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs` already asserts `may_not_edit_theme` for a member calling `saveTheme`. If it doesn't, add that assertion there.
- [X] T025 Add the `live` block: two browser contexts, the admin and the member, on the Digital Media sheet. The admin renames the theme from the band, and the member's band shows the new name within 2 s (SC-003). Poll the DOM; don't use fixed sleeps.
- [X] T026 Add the `phone-ar` block: a 390 px viewport (Playwright `iPhone 13`), locale `ar`. Open the band menu and the editor; check they fit the viewport (bounding box inside it), read `dir=rtl`, and show the Arabic labels from T006. Save screenshots, at device scale 2, to the scratchpad for the owner.
- [X] T027 Compare the built screens with the approved `design/035-edit-theme-everywhere.html`: take a screenshot of every entry point in EN and AR, and fix any differences. If something can't match, note it for the owner (constitution §IV: deviations need sign-off).
- [X] T028 Run the whole check, `node scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs http://localhost:3000`, until it reports 0 failures.
- [X] T029 Run the regressions:
  - `npx tsc --noEmit` and `npm run build` (`npm run lint` is `next lint`, which this Next.js no longer has, and the repo has no ESLint config: not run);
  - `node scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`;
  - `node scripts/spreadsheet-lab/realapp/task-panel-fields.cjs`;
  - `npm run lab:sheet`;
  - the spaces-lab scenarios.

  Compare with a run on the commit before this feature; there must be no new failures.
- [X] T030 Restore `next-env.d.ts`, then commit with a message naming spec 035 and push to `claude/wonderful-dirac-k1wflu`. Don't merge to main until the owner says so. In the report to the owner, list:
  - the check results;
  - the screenshots;
  - the separate note from research R2: `NodeWorkbook`'s tab-management `admin` flag leaves out superusers.

## Results (3 Dec 2026, lab copy of the 30 Nov backup)

- `theme-edit-everywhere.cjs`: **40 passed, 0 failed** (us1, us2, us3, us4, rights, live, phone-ar).
- Another person's open sheet showed a rename after 9–14 s: the app's 5 s change check plus the sheet's reload (spec SC-003 note).
- `npm run lab:sheet`: 147/164, the **same 17 failures** as before this feature (needed a stub for the theme actions, `scripts/sheet-lab/content-stub.ts`).
- `npm run lab:spaces`: the **same 2 failures** as before this feature.
- `campaign-owner-fields.cjs` and `task-panel-fields.cjs`: **not run**. They need the earlier lab's people and tasks (e.g. a Graphic Designer user, a Post in C-In Progress), which the 30 Nov copy doesn't have.
- `npx tsc --noEmit` and `npm run build`: pass.
- Found while building: the Space's Board tab showed themes from other Spaces' sheets as read-only groups with no menu: the owner's Digital Media case (research R3b, contract E1b).

## Follow-up (owner, 3 Dec 2026: "it doesn't work on all themes")

- Fixed: themes placed only on an added tab weren't known to the app-wide editor (no ✎, card item or heading menu).
- Added (owner approved): **Make it a theme…** on a sheet's line for a project the tasks use like a theme but that isn't one. Admins and superusers; a confirm first; the same project is marked a theme and placed on that sheet (`makeProjectTheme` in `src/actions/content-rows.ts`). Nothing is deleted.
- Check: 46/46; sheet suite: the same 17 failures as before.

## Dependencies and execution order

```text
T001 ─▶ T002 (owner approval) ─────────────────────────────┐
T003 ─┐                                                     │ (🎨 tasks wait for T002)
T004 ─┼─▶ T007 ─▶ T008                                      │
T005 ─┤      └──▶ T009 ─┬─▶ US1: T010 ─▶ T011 (+T012) ─▶ T013
T006 ─┘                 ├─▶ US2: T014 ─▶ T015; T016, T017 ─▶ T018
                        ├─▶ US3: T019 ─▶ T020
                        └─▶ US4: T021 ─▶ T022 ─▶ T023
all stories ─▶ T024 … T030
```

- **Before approval**: Setup T003 and Foundational T004–T009 have no visible change, so they may run before T002.
- **Stories**: US1–US4 depend only on Phase 2 (and T002 for their 🎨 tasks), not on each other. Their check blocks share one file, so check tasks T013, T018, T020 and T023 run one after another.
- **Within US2**: T014 and T015 share `TaskModal.tsx`, so they run in order. T016 (`CardEditor.tsx`) and T017 (`TaskCard.tsx`) can run in parallel with them.

## Parallel examples

- **Foundational**: T004 (`theme-rights.ts`), T005 (`types` and `sheet-links-server`) and T006 (`messages`) together, then T007.
- **US1**: T012 (`globals.css`) alongside T011 (`BlankSheet.tsx`).
- **US2**: T016 (`CardEditor.tsx`) and T017 (`TaskCard.tsx`) alongside T014 → T015 (`TaskModal.tsx`).
- **Across stories**, after T009 and T002: US3's T019 (`ListView.tsx`) and US4's T021–T022 (`projects`) can be built at the same time as US1 and US2.

## Implementation strategy

1. **MVP = US1**: T001–T013. This fixes the owner's report: Digital Media's theme lines can be edited, with Special campaign. Ship it after its check block and the regressions pass.
2. **Then US2** (T014–T018): the most-used place, the board and the task panel.
3. **Then US3** (T019–T020) **and US4** (T021–T023).
4. **Polish** (T024–T030) once, at the end. A story can ship earlier by running T028–T030 just for its blocks.
