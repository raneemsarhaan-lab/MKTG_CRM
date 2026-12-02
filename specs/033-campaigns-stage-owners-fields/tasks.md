# Tasks: Campaigns stand out, stage owners join the task, Caption and TOV for every type

**Input**: `specs/033-campaigns-stage-owners-fields/` (spec, plan, research R1–R9, data model, contracts/ui.md, quickstart)
**Design**: `design/033-campaigns-stage-owners-fields.html`, ✅ approved by the owner (2 Dec 2026)
**Tests**: requested by the quickstart:
- pure checks in `scripts/sheet-lab/pure.mjs`;
- a new running-app check, `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`;
- re-runs of the spaces-lab scenarios for moves, required fields and types.

Stories (spec.md), all P1 and independent of each other:
- US1: a special campaign stands out on its tasks
- US2: the stage owner is assigned while the task is in their stage
- US3: Caption and TOV on every type

Builds on spec 031 (the task panel's title row and People card), which is on this branch.

## Phase 1: Setup

- [X] T001 Add the new columns to `prisma/schema.prisma`, then run `DATABASE_URL=… npx prisma db push` and `npx prisma generate`:
  - `Project.campaign Boolean @default(false)`;
  - `Project.campaign_color String?`;
  - `TaskAssignee.via_stage String?`;
  - `TaskTypeField.via_all_types Boolean @default(false)`.

  Give each a `///` comment that names spec 033.
- [X] T002 [P] Add the strings from `contracts/ui.md` (Strings) to `messages/en.json` and `messages/ar.json`:
  - a new `campaign` namespace: `label`, `tip`, `switch`, `colour`, `colourName.campaign-1…6`;
  - `taskPanel.stageOwner` and `taskPanel.stageTag`;
  - `fields.allTypes` and `fields.allTypesHint`.

  Use real Arabic, and keep JSON order and formatting (round-trip with `json.dumps(…, ensure_ascii=False, indent=2)`).
- [X] T003 [P] In `src/app/globals.css`, add:
  - the tokens `--campaign-1: #C8102E`, `--campaign-2: #C2410C`, `--campaign-3: #7C3AED`, `--campaign-4: #1D4ED8`, `--campaign-5: #0F766E` and `--campaign-6: #15803D`, each with a `--campaign-N-tint` (≈ 12 % on white) for sheet cells;
  - `.fx-campaign-strip`: full width, white bold 12.5 px text, ellipsis, ★ at inline-start;
  - `.fx-campaign-badge`: a 26 px pill;
  - `.fx-campaign-cell`: tint plus bold text in the colour;
  - the swatch styles for the theme editor.

## Phase 2: Foundational

- [X] T004 Create the pure module `src/lib/stage-owner.ts`:
  - `ownerRoleFor(stage, spaceSettings)` returns `stageRoles(spaceSettings)?.[stage] ?? STAGE_META[stage]?.owner_role ?? null` (imports from `src/lib/space-settings.ts` and `src/lib/stage-meta.ts`);
  - `syncPlan({ assignees: { id: string; via_stage: string | null }[], from, to, ownerId })` returns `{ add: { id, via_stage } | null, remove: string[] }`, per data-model.md's state transitions;
  - `CAMPAIGN_COLORS = ['campaign-1', …, 'campaign-6'] as const` and `isCampaignColor(v)`.

  Keep it free of Prisma and React.
- [X] T005 [P] Export the module from `scripts/sheet-lab/pure-entry.ts` (as `so`). Add checks to `scripts/sheet-lab/pure.mjs`:
  - `stage-owner-sync`:
    - entering `c-final` adds the owner with `via_stage: 'c-final'`;
    - an owner already assigned is not added and not removed later;
    - leaving removes only the rows whose `via_stage` is that stage;
    - a stage with no owner changes nothing;
    - moving back re-adds;
    - `ownerRoleFor` prefers the Space rule;
  - `campaign-colors`: all 6 are valid and anything else is refused.
- [X] T006 (Built as `src/lib/stage-owner-server.ts`, `syncStageOwners(taskIds, actorId)`: stateless, it reads each task's current stage, so it needs no "from" and is safe from every path.) Create `src/actions/stage-owner.ts` (server-only), exporting `syncStageOwner(tx, task: { id, status before, home_space_id, assignee_ids }, from, to, actorId)`. It:
  1. loads the task's home Space settings (the same way `setTaskStage` reads them);
  2. calls `ownerRoleFor(to, settings)`;
  3. resolves the member with `defaultAssigneeFor` (`src/lib/spaces.ts` line 204), using the Space's members as `spaceDefaultAssignee` does in `src/actions/tasks.ts` line 1068;
  4. reads `task_assignees` (`member_id`, `via_stage`, `position`) and applies `syncPlan`: it deletes the removed rows and inserts the added row at the last position with `via_stage`;
  5. notifies the added member with `notify(tx, { kind: 'assigned', actorId, taskId, assigneeId })`, as `src/actions/assignees.ts` line 52 does.

  It never changes the lead or `tasks.assignee_id`. Errors are caught and logged, and never block the move.

## Phase 3: US1 — a special campaign stands out (P1)

**Goal**: a theme can be marked as a campaign with a colour. Its tasks show a strip on the card, a badge in the panel's title row, and a tinted theme band or cell on the sheets.
**Independent test**: quickstart "US1: campaigns".

- [X] T007 [US1] In `src/actions/content.ts`:
  - add `campaign?: boolean` and `campaign_color?: string | null` to `ThemePatch` (line 426);
  - make `saveTheme` (line 435) write them, after the existing `mayEditTheme` check, with the colour validated by `isCampaignColor` and anything else ignored.
- [X] T008 [US1] Carry the campaign to every reader:
  - add `campaign: boolean` and `campaign_color: string | null` to `ContentTheme` in `src/types/index.ts` and to `mapTheme` in `src/lib/mappers.ts` (line 253);
  - in `src/components/fields/CardFields.tsx` (line 36), widen the context `themes` type to include them, and pass them wherever that context is built (`KanbanBoard.tsx` line 200, `ContentSheet.tsx` line 169, and any other provider found by searching for `themes:` in the context value);
  - make sure the board and task loaders (`src/lib/board-data.ts` line 177) select the two new columns.
- [X] T009 [US1] In `src/components/content/ThemeEditor.tsx`, add a "Special campaign" switch (`[data-theme-campaign]`, a checkbox with role="switch"). When it is on, show 6 swatches (`[data-theme-campaign-color="campaign-N"]`, radio buttons labelled with `campaign.colourName.*`). Save them with the other theme details through `onSave({ …, campaign, campaign_color })`. Show the switch only when the editor is open, which already requires edit rights.
- [X] T010 [US1] In `src/components/kanban/TaskCard.tsx`, when the task's theme (line 191) has `campaign`, render `<div className="fx-campaign-strip" data-card-campaign={theme.name} style={{ background: `var(--${theme.campaign_color ?? 'campaign-1'})` }} title={t('campaign.tip', { name })}>★ {name}</div>` as the first child of the card (above the brand line, line 87 or 107), and drop the plain theme chip for that task, since the strip replaces it.
- [X] T011 [US1] In `src/components/kanban/TaskModal.tsx`, in the spec 031 title row (`[data-tp-title]`, after the priority flag), render `[data-tp-campaign]` (`.fx-campaign-badge`, ★ and the name, in the campaign colour) when the task's theme is a campaign. Find the theme from `themes` (the `themes` prop) by `task.project_id`.
- [X] T012 [US1] On the sheets:
  - in `src/components/content/ContentGrid.tsx`, add `.fx-campaign-cell` and the colour variable to a campaign theme's band row (`row.kind === 'theme'`, row props around line 386);
  - in `src/components/views/TaskSheet.tsx` (and any grid that draws the `theme` column, key `theme` in `src/lib/sheet-columns.ts` line 113), render a campaign theme's cell with `.fx-campaign-cell` and "★ name".

## Phase 4: US2 — the stage owner joins the task (P1)

**Goal**: entering a stage with an owner adds them as an assignee (marked "stage") and notifies them; leaving removes them unless they were added by hand.
**Independent test**: quickstart "US2: stage owners".

- [X] T013 [US2] (Done through `afterMove` and `syncContent` in `src/lib/media-server.ts`, which every move path already calls, so linked media and content moves are covered too.) In `src/actions/tasks.ts`, call `syncStageOwner` inside the same transaction, right after the status write:
  - in `moveTask` (status update at line 97), with `from = old status` and `to = nextStage`;
  - in `setTaskStage` (line 170), with `from = old status` and `to = stageId`.

  If either function doesn't use a transaction for the update, wrap the status update and the sync in one `prisma.$transaction`.
- [X] T014 [US2] In `src/actions/task-spaces.ts` (line 139, the hand-off's move to `r-design`), call `syncStageOwner` with `from` the old status and `to = 'r-design'`.
- [X] T015 [US2] In `src/actions/assignees.ts` `setAssignees`:
  - keep `via_stage` for members who stay (read the existing rows first, then write each with its old `via_stage`);
  - write `via_stage = null` for newly added members.

  So hand edits don't wipe the "stage" mark, and adding someone by hand clears it.
- [X] T016 [US2] Return `via_stage` with each assignee:
  - extend whatever produces `assignee_ids` for the panel (e.g. `withAssignees`) to also give `assignee_via: Record<memberId, stage>`, and add it to the `Task` type in `src/types/index.ts`;
  - in `src/components/kanban/TaskPeople.tsx`, give an auto-added avatar `data-tp-via-stage={stage}`, the tooltip `taskPanel.stageOwner`, and a small "S" badge (the lead badge wins for the lead);
  - in the card, show `taskPanel.stageTag` with the stage name beside the name.

## Phase 5: US3 — Caption and TOV on every type (P1)

**Goal**: an "All types" switch makes a field apply to every type through optional links. Caption and TOV are switched on, and existing requirements stay.
**Independent test**: quickstart "US3: Caption and TOV".

- [X] T017 [US3] (The link helpers live in `src/lib/all-types-server.ts`, not in the server-actions file.) In `src/actions/task-fields.ts`, add `setAllTypes(fieldId, on)` (admin only, like `updateField` at line 86):
  - **on**: set `options.all_types = true`, then for every `content_types.label` without a link insert `{ type_label, field_id, required_from: null, position: field.position, via_all_types: true }`;
  - **off**: set `options.all_types = false` and delete the links with `via_all_types = true`.

  In `attachField` (line 146), an existing link that is edited (for example `required_from`) gets `via_all_types = false`. `detachField` (line 173) is unchanged.
- [X] T018 [US3] When a content type is created, give it a link for every field whose `options.all_types` is true (`via_all_types = true`, `required_from = null`), in the same transaction:
  - `src/actions/settings.ts` (line 174);
  - `src/actions/sheet-columns.ts` `addContentType` (line 427, create at line 439).
- [X] T019 [US3] In `src/components/types/TaskTypesPage.tsx`, add an "All types" switch (`[data-field-all-types]`) with the hint `fields.allTypesHint` to each field row, calling `setAllTypes`. When it is on, the per-type chips (line 327) for `via_all_types` links show without a detach ✕, but keep the "Required from" select (line 331). Admins only, like the rest of the page.
- [X] T020 [US3] Add `scripts/data/033-caption-tov-all-types.sql`, an idempotent one-off for Caption and TOV (by `name_en`, not retired):
  - set `options = options || '{"all_types": true}'`;
  - insert the missing links with `via_all_types = true` (ON CONFLICT DO NOTHING).

  Run it on the lab database, and mention it in the PR as a deploy step (or call `setAllTypes` from an admin script).

## Phase 6: Polish

- [X] T021 Write `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`:
  - log in the lab admin from the DB;
  - **US1**: set a lab theme's campaign through the theme editor; the board card has `[data-card-campaign]` as its first child, the panel has `[data-tp-campaign]` and the sheet band has `.fx-campaign-cell`; a viewer has no switch; turn it off again.
  - **US2**: seed a Post in `c-prog` and move it to `c-final` through the stage dropdown. `task_assignees` gains the Marketing Manager with `via_stage='c-final'`, an `assigned` notification exists and People shows `[data-tp-via-stage]`. Move it to `r-design`: the row is gone. A manual assignee survives.
  - **US3**: an Article panel has `[data-field-section="Caption"]` and `[data-field-section="TOV"]` and no `[data-tp-need]`; a Post in `c-prog` still lists Caption and TOV in `[data-tp-need]`; Task types shows `[data-field-all-types]` checked; a new content type made through Settings gets the links.
  - put everything back afterwards.
- [X] T022 Type check (`npx tsc --noEmit`), then `npm run build`. Restart the server (kill `next-server` too). Then run:
  - `npm run lab:sheet`: no new failures; `stage-owner-sync` and `campaign-colors` pass;
  - `realapp/campaign-owner-fields.cjs` and `realapp/task-panel-fields.cjs`;
  - spaces-lab with `LAB_PASSWORDS=lab-pass-1`: `us6`, `023-required`, `023-panel`, `023-types`, `024-`, `dates`.

  Fix any regressions.
- [X] T023 Take screenshots at 1440 × 900 and 390 × 844, in English and Arabic:
  - a campaign card on the board;
  - the panel with the badge and a stage owner in People;
  - the theme editor's switch;
  - Task types with "All types";
  - an Article with Caption and TOV.

  Send them, then open or update the PR. Don't merge it until the owner says "merge".
- [X] T024 Add a HANDOVER §7.zi note to `HANDOVER.md` covering:
  - campaign columns and tokens;
  - `syncStageOwner` and `via_stage`;
  - `via_all_types` links;
  - the one-off SQL;
  - that existing tasks change from their next move.

## Dependencies

- T001 → everything.
- T002 and T003 run in parallel with T004.
- **US1** (T007–T012) needs T001–T004.
- **US2** (T013–T016) needs T004 and T006.
- **US3** (T017–T020) needs only T001.
- The stories are independent of each other.
- T021–T024 come last.

## Parallel examples

- After Phase 2:
  - US1 T007 (`content.ts`) and T009 (`ThemeEditor.tsx`);
  - US2 T013 and T014 (different files);
  - US3 T017 and T019.
- T010, T011 and T012 touch different files: card, panel and sheets.

## Implementation strategy

All three are P1 and small. Build Setup and Foundational first, then US2 (the behaviour change with the widest reach), US3 and US1. Ship them together in one PR, after spec 031's PR or stacked on it, as the owner prefers. Total: 24 tasks.

## Phase 7: Convergence

- [ ] T025 Make the "only admins, superusers or the theme's owner can set a campaign" step real in `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`, per US1/AC3 (partial). Today it passes because the lab's Graphic Designer has no Content sheet, so the switch is never reached. Change the check to seed (or reassign, then restore) a Content-sheet theme owned by someone other than the Content Creator. Log in as the Content Creator, who can open the Content sheet. Open that theme's row menu and assert there is no "Edit details" item and no `[data-theme-campaign]`. Also assert that `saveTheme` refuses a `campaign` patch from them: the value in `projects` is unchanged after an attempt through the UI path, if one is reachable.
- [ ] T026 Extend `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs` to cover the other move paths, per SC-002 / FR-005 (partial). Today only the panel's stage dropdown is exercised. Add:
  - a board drag, or the sheet's Status cell, moving a seeded Post into C-Review (expect a `via_stage='c-final'` row);
  - a content task with a linked media task, where moving the content task through D-Check makes the media task follow (`moveThroughMedia` → `syncContent`); assert the Brand Director gets `via_stage='d-check'` on the moved task and is removed after it leaves.

  Restore everything afterwards.
- [ ] T027 Make the panel's campaign badge (`[data-tp-campaign]` in `src/components/kanban/TaskModal.tsx`) a button that opens the task's theme, as the Theme row's value does, per contracts/ui.md (Campaign › Panel) (missing). Keep it a plain span with the tooltip when the theme can't be opened (no project). Add an assertion to `campaign-owner-fields.cjs`.
- [ ] T028 Grey the per-type chips of a field whose "All types" switch is on in `src/components/types/TaskTypesPage.tsx`: the `via_all_types` chips get a muted style and no ✕, while each type's "Required from" select stays editable, per contracts/ui.md (Task types) and US3/AC3 (partial). Use existing CSS variables (`var(--muted)`, `var(--line)`); no new colour literals (Constitution I).
