# Research: Edit a theme from anywhere it shows

The code survey was done on 3 Dec 2026 at main 6c44195 plus the spec commit 58ff8d8. Line numbers refer to that tree.

## R1. Where the editor lives: one provider, mounted where theme data already is

**Decision**: add a React context provider, `ThemeEditProvider` (`src/components/content/ThemeEditProvider.tsx`). Its props are `themes: ContentTheme[]`, `members: Member[]`, `me: { id; access }`, and optionally `api: { saveTheme; savePillar }`. It holds one `{ mode: 'menu' | 'edit' | 'pillar', themeId, anchor }` state and renders the existing `SheetMenu`, `SheetPopover`, `ThemeEditor` and `NamePrompt`. `useThemeEdit()` returns `null` outside a provider, so a view without one shows no entry points.

It is mounted in the places that already have themes, members and `currentUser` together:
- the KanbanBoard wrapper (L178–188), with the board's optimistic `saveTheme` and `savePillar` (L946–967) passed as `api`;
- `ViewFieldEditing` (List and Calendar on Space and brand pages);
- `TaskPanel` (a task opened from a link);
- `NodeWorkbook` (sheet tabs on Spaces, folders and brands);
- `ProjectsView` (the Themes list).

A nested mount simply wins over the one above. It has the same data or a narrower set, so this is harmless.

**Rationale**: the survey (§4) found the pattern twice already: `CardEditProvider` (state plus a mounted `SheetMenu`/`SheetPopover` next to the children) and `CardActionsProvider`. `AppShell` has neither themes nor members, so it can't host the editor without new loading, and §VI argues against a client store of themes.

**Alternatives rejected**:
- A Zustand slot like `useUIStore.handoff` plus a dialog in AppShell. AppShell has no themes or members, so the dialog would have to load them: a new server action, and stale data.
- Copying ContentSheet's menu into each view: five copies of the same rule, editor and error mapping, which breaks FR-002.

## R2. The rights rule on the client

**Decision**: add `src/lib/theme-rights.ts`:
- `isLead(access)` is true for `admin` or `superuser`;
- `mayEditTheme(theme, me)` is `isLead(me.access) || theme.owner_id === me.id`.

The provider and `ContentSheet` (L108, L172) use it. The entry points in other views ask the provider (`may`), never their own `admin` flags.

**Rationale**: the server (`content.ts` L32 and L49) treats superusers as admins. Some clients do not: `NodeWorkbook` L129, `BrandPage` L101 and `TaskModal` `isAdmin` check admin only. Asking one helper keeps the hidden-or-shown choice equal to what the server allows (SC-004, FR-007).

**Out of scope, reported separately**: `NodeWorkbook`'s `me.admin` also controls tab management (link, unlink, delete), and it leaves out superusers although spec 027 allows them. This feature doesn't change it; it's listed for the owner in the tasks' notes.

## R3. Sheet theme lines (BlankSheet)

**Findings**:
- `groupRows` (BlankSheet L2922) groups linked rows by `tk.meta.theme`, which is the theme **name** from `t.project?.name` (`sheet-links-server.ts` L102).
- `Band` has no id, and `rowBand` (L1030) renders plain spans.
- BlankSheet has no fold control on bands (only ContentGrid has one).
- Unlinked rows and group-by-column bands have no task, so they never get a theme menu. This matches spec 027: in an unlinked tab, themes are plain labels.

**Decision**:
- add `themeId: t.project_id ?? null` to `LinkedTask.meta`;
- carry it into `Band.themeId` (the group key stays the name, so the grouping doesn't change);
- in `rowBand`, when `b.theme && b.themeId` and `useThemeEdit()?.has(b.themeId)`:
  - render the theme name as a `<button class="fx-theme-btn" data-band-theme-menu={id}>`;
  - if `may(id)`, clicking opens `menu(id, el, { pillar: true })`;
  - otherwise the name stays plain text with no button, so there is nothing to click and nothing to refuse;
- add the campaign tint in both looks: `fx-campaign-cell fx-camp-<color>` when the theme is a campaign, as ContentGrid L387–388 does;
- the button must stop `pointerdown` and `mousedown` from reaching GridCore's selection handlers.

**Alternative rejected**: look themes up by name. Two projects may share a name (the List view already merges by name), and a rename changes the key while the editor is open.

## R3b. Found while building: the Space's Board tab (3 Dec 2026)

A Space's Sheet view opens on its **Board tab**, which is drawn by `ContentSheet`/`ContentGrid` (as on Content), not by BlankSheet. A theme placed on another Space's sheet (the usual case: themes live on Content) shows on that Board tab as a read-only group, `__none:<project id>` (`rows.ts`), and `ContentSheet.onOpen` returned early for every such group. **This is the owner's Digital Media report.**

**Decision**: for a `__none:<project id>` group, `onOpen` asks the provider: when `may(project id)`, it opens the provider's menu (Edit theme…, + Pillar). Insert/Remove theme stay only for the sheet's own themes. `ContentGrid` tints such a group in its campaign colour (FR-009). BlankSheet's band button (R3) still serves added linked tabs and folder tabs.

## R4. The task itself: panel, badge, cards, List and Calendar rows

**Findings**:
- The panel's Theme row (TaskModal L1330–1386) opens `ProjectPicker` to choose a theme.
- The campaign badge (L2020–2035) also opens the picker.
- Cards, List rows and Calendar items edit their theme through `CardEditTarget field="theme"`, which opens CardEditor's theme menu (L82–85).
- On a campaign card the theme chip is hidden, and the strip (TaskCard L201–210) is not an edit target.

**Decision**:
- **Panel Theme row**: an Edit theme button (pencil, `data-tp-theme-edit`) after the theme name, shown when `may(task.project_id)`. One click opens the editor (SC-001). Clicking the name still opens the picker, as today.
- **Campaign badge**: when `may(...)`, a click opens a two-item menu: "Change theme…" (the picker, as today) and "Edit theme…". For anyone else, a click opens the picker directly, as today. Built (3 Dec): the menu is the provider's theme menu with "Change theme…" put first (`menu(id, el, { before })`); a menu drawn inside the task panel itself didn't show.
- **CardEditor theme menu**: when the task's current theme is set and `may(id)`, add a divider and then "Edit theme…" at the end. This covers board cards, List rows and Calendar items in one place (FR-004).
- **Campaign strip**: wrap it in `CardEditTarget field="theme"`, so a campaign card reaches the same menu.

**Alternative rejected**: a separate "theme" option in every card's ⋯ menu. That is one more place to keep in sync, and the field menu is where people already change the theme.

## R5. Theme headings in List, My tasks and brand views

**Findings**:
- `ListView.byProject` (L80–91) groups by project **name** and renders `<span data-project-group>`.
- My tasks and the brand Sheet use `TaskSheet`, which has no group-by-theme option (L264, L714). Clicking its theme cell opens the task, and the task panel has Edit theme (R4).

**Decision**:
- `byProject` keeps grouping by name, but each group also records the theme id of its first task whose project is a known theme;
- the heading renders `<button class="fx-theme-btn" data-project-group-menu={id}>` when `may(id)`, otherwise the span as today;
- the "No project" group never gets a menu;
- a campaign heading gets the campaign colour (`campaignVars`);
- TaskSheet is unchanged: it has no theme headings to edit from, and its rows reach the editor through the panel.

## R6. Every theme in one list

**Findings**:
- `/projects` lists every project (`ProjectsView`).
- `ProjectView` has no `is_theme`, owner, frequency, audience or campaign fields (page L60–88).
- `canManage` is admin or superuser.

**Decision**:
- the projects page loads the theme fields for projects with `is_theme`, plus their pillars, and the task count it already has;
- `ProjectsView`'s Focus / Aspiring switch gets a third choice, **Themes** (`data-projects-filter="themes"`);
- with the filter on, each theme row shows owner, frequency, campaign colour and task count, with an **Edit** button for those allowed (`may`);
- the page mounts `ThemeEditProvider` with these themes;
- anyone who can open the page sees the list, and only allowed people see Edit (spec US4, scenario 2).

The design preview confirms where the chip sits (the spec's assumption allows Settings or the projects page).

**Alternative rejected**: a new Settings section. Settings is a single page with role-gated sections; theme owners who are members would see an almost empty Settings page only for this. The projects page is where themes (projects) already live.

## R7. Keeping every page up to date after a save

**Findings**:
- `saveTheme` revalidates `/board`, `/overview` and `/projects` only.
- KanbanBoard keeps a local `themes` copy (L263–266), refreshed from props.
- Prisma writes bump the change counter (SPD-05: `watchWrites` in `src/lib/prisma.ts`), so other open pages refresh through the pulse.

**Decision**:
- the provider's default save calls the action, then `router.refresh()`; this updates the current route (Space, brand, My tasks, projects) in under 1 s;
- inside KanbanBoard, the provider uses the board's optimistic save (`api`), so the board updates at once;
- no change to `revalidatePath`; the running-app check confirms that another page sees the change within 2 s.

## R8. Themes listed once per Space sheet

**Finding**: `board-data` L181 returns one `themes` entry per Space sheet that holds the theme, so the same project id can appear more than once.

**Decision**: the provider deduplicates by `id` (first wins). The fields it uses (name, owner, frequency, audience, campaign, pillars) belong to the project and are the same in every copy. CardEditor L83 already deduplicates the same way.
