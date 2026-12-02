# Tasks: A task's fields, simple and in one place

**Input**: `specs/031-unified-task-fields/` (spec, plan, research R1–R10, data model, contracts/ui.md, quickstart)
**Design**: `design/031-unified-task-fields-v6.html`, ✅ approved by the owner (2 Dec 2026).
**Tests**: requested by the quickstart:
- pure checks for the registry in `scripts/sheet-lab/pure.mjs`;
- a new running-app check, `scripts/spreadsheet-lab/realapp/task-panel-fields.cjs`;
- updates to the spaces-lab running-app checks that read the old panel.

Stories (spec.md):
- US1 Act on a task from its header: the brand icon, the priority flag, the quiet due date and stage, the People row (P1)
- US2 See only what's filled in: the list, "＋ Add a field", Shows in, Time estimate hidden (P1)
- US3 Know what's needed next: the amber note (P1)
- US4 Facts in one quiet line (P2)

All panel code is in `src/components/kanban/TaskModal.tsx` unless a task says otherwise. Line numbers are as of commit `5816dff` and will move as the file changes.

## Phase 1: Setup

- [X] T001 Add the `taskPanel` strings to `messages/en.json` and `messages/ar.json`, using the keys listed in `contracts/ui.md` (Strings):
  - `brand`, `brandSearch`, `brandNone`
  - `priorityIs` ("Priority: {level}")
  - `due` ("Due {date}"), `lateDays` ("· {n} days late", with ICU plural)
  - `stage`, `people`
  - `people.owner`, `people.assignees`, `people.lead`, `people.makeLead`, `people.change`, `people.add`
  - `people.ownerTip`, `people.leadTip`, `people.assigneeTip`
  - `add`, `addSearch`, `neededTag`, `alsoIn`
  - `need` ("Before {stage}: add {fields}"), `needAdd`
  - `facts.since`, `facts.pipeline`, `facts.created`

  Keep JSON key order consistent with the surrounding keys. The Arabic must be real Arabic: "أولوية: {level}", "مطلوب قبل …", etc.
- [X] T002 [P] Add the `.fx-tp-*` CSS in `src/app/globals.css`, with tokens only (Constitution I):
  - `.fx-tp-title`: flex, `align-items: flex-start`, `gap: 10px`.
  - `.fx-tp-brand` and `.fx-tp-flag`: 32–34 px hit area, `border-radius: 8px`, and the hover tint.
  - `.fx-tp-quiet`: wrap, `gap: 10px`. Its due text uses `--muted`; `.is-late` uses the danger token.
  - `.fx-tp-stage`: a white dropdown with a 1 px line border, a colour dot and a caret.
  - `.fx-tp-list`: rows are a grid of label (`minmax(96px, 38%)` up to 140 px) and value, `min-height: 36px`, with the hover tint only when `.is-editable`.
  - `.fx-tp-people`: a pill; avatars 26 px with a white ring; `.fx-tp-badge.is-owner` (amber) and `.is-lead` (primary) at 13 px, bottom-end; a divider.
  - `.fx-tp-add`: a dashed button.
  - `.fx-tp-menu`: a popover with a search box. Full width at ≤ 600 px.
  - `.fx-tp-shows`: muted, 12.5 px, with dot items.
  - `.fx-tp-need`: amber from the warning tokens, with an Add button.
  - `.fx-tp-facts`: muted, 12.5 px.
  - Phone (≤ 600 px): the title wraps and the icons stay beside it.

## Phase 2: Foundational (blocks every story)

- [X] T003 Create the pure registry `src/components/kanban/taskProps.ts`. It exports:
  - `type TaskPropKey` and `TaskProp { key, place: 'title'|'quiet'|'list'|'subtle'|'fact'|'hidden', order, filled(task, ctx), enabled(ctx), editable(task, ctx) }`;
  - `TASK_PROPS`, the built-ins from data-model.md, with `hours` set to `place:'hidden'` and `people` to `place:'list', order 0`;
  - `spaceFieldProps(entries)`, which maps `PanelTopFields` entries to `cf:<id>` list props at order 100+;
  - `listRows(props, task, ctx, justAdded)`, `addable(props, task, ctx, justAdded)` (needed keys first) and `placeOf(key)`.

  It has no React and no `next-intl`, so it stays testable. The filled rules copy `allFields` (TaskModal around line 1327): Brand is `brand?.name`, Shows in is more than the home Space, and so on (research R2).
- [X] T004 [P] Export `taskProps` from `scripts/sheet-lab/pure-entry.ts`. Add checks to `scripts/sheet-lab/pure.mjs` under a `task-props` group:
  - every key has exactly one place;
  - `hours` is never in `listRows` or `addable`;
  - `people` is first in `listRows`;
  - a filled field is in `listRows` and not in `addable`;
  - an empty one is in `addable` and not in `listRows`, unless it is in `justAdded`;
  - `canEdit:false` gives an empty `addable`;
  - a switched-off feature (priorities, tags, start) is absent everywhere;
  - Platform is never present (QF-07).
- [X] T005 Export `neededFor(entries, task, nextStage)` from `src/components/fields/PanelFields.tsx` (research R4). It returns the entries whose `link.required_from` is at or before `nextStage` in the task's pipeline (`nextStageId` / `EIGHT_STAGE` / `NINE_STAGE` order from `src/lib/stage-meta.ts`) and whose value is empty (the same empty check `PanelFieldSections` uses). Also export a small hook, `useNeededNext(task)`, that wraps `usePanelFields(task).entries` plus `neededFor`. Add a pure check in `pure.mjs` ("Cover image never needed; Caption needed before c-final when empty").
- [X] T006 (Written with all story assertions in one file, after the UI.) Write the running-app check skeleton `scripts/spreadsheet-lab/realapp/task-panel-fields.cjs`:
  - log in the lab admin from the DB (`select email from members where access='admin' and password_hash is not null order by created_at limit 1`, with password `lab-pass-1`);
  - open a Space board and click a task;
  - add a helper that opens a named task by search;
  - assert there is no horizontal overflow at 1440 and 390 px;
  - each story's tasks add their own assertions (T013, T020, T024, T026);
  - clean up any value it sets.

## Phase 3: US1 — Act on a task from its header (P1) 🎯 MVP

**Goal**: The brand icon is before the title and the priority flag after it. Under the title, a quiet line shows the due date, then the stage dropdown. People is the first row of the list. The old grid rows for these, and the next-step button, are gone.
**Independent test**: quickstart "US1: header" and "US1: people".

- [X] T007 [US1] In `TaskModal.tsx`, wrap the title (`<h1>` or the rename `<input>`, around line 1969) in `<div className="fx-tp-title" data-tp-title>`:
  - Before the title, a brand button `[data-tp-brand]`: `<BrandMark brand={task.brand} size={26}/>`, with `title` and `aria-label` = the brand name, or a dashed placeholder labelled `taskPanel.brandNone` when the brand is empty and `canEdit`.
  - It opens a `.fx-tp-menu [data-tp-brand-menu]` with a search input (`taskPanel.brandSearch`) filtering `brands`, a ✓ on the current brand, and a save through the same `saveField(tPanel('brand'), { brand_id })` call that `allFields`' brand `InlineValue` uses.
  - When the task can't be edited, it is a plain span with the tooltip.
  - The menu closes on Escape and on outside click, and focus returns to the button.
- [X] T008 [US1] In `TaskModal.tsx`, add the priority flag after the title, `[data-tp-flag]` with `data-priority`:
  - `<Icon name="flag" color={priorityColor(task.priority)}/>`, with no text;
  - `title` and `aria-label` from `taskPanel.priorityIs` with the translated level (`tPri`);
  - clicking opens the same options as today's priority `InlineValue` (line 2204), saving `{ priority }`;
  - rendered only when `on('priorities')`.

  Remove the priority `Prop` from the grid.
- [X] T009 [US1] In `TaskModal.tsx`, add the quiet line `<div className="fx-tp-quiet" data-tp-quiet>` right under the title:
  - **Due**, `[data-tp-due]`: keep `data-due-date` and `data-due-manual`, and move today's due `InlineValue` (line 2167) into it with `display` set to the grey "📅 {taskPanel.due}" text. When overdue (`daysLeft < 0`), add `<span className="is-late">{lateDays}</span>`. Keep the manual mark and the "Reset to auto" control (line 2190) beside it.
  - **Stage**, `[data-tp-stage]`: move the existing stage button and listbox (lines 2027–2097: `stageBtnRef`, `stageOpen`, `stageMenuRef` and its handlers) into the line, restyled as `.fx-tp-stage` (dot in `stageMeta.color`, the name, a caret) instead of the solid uppercase pill.
  - Delete the next-step arrow button (the `canAdvance && nextMeta &&` block at around line 2098). Keep `canAdvance` and `advance` only if other code still uses them, otherwise remove them, and keep the required-from refusal path (line 994) intact.
  - Remove the Due and Status `Prop` rows from the grid.
- [X] T010 [P] [US1] Create `src/components/kanban/TaskPeople.tsx`, the people group and its card (research R5):
  - **Props**: `task`, `members`, `canEdit`, and `onOwner(id)`, which calls TaskModal's `saveField(tPanel('owner'), { task_owner_id })`.
  - **Group**, `.fx-tp-people` (a button when `canEdit`):
    - the owner avatar with a `.fx-tp-badge.is-owner` ★ (`[data-tp-role="owner"]`);
    - a divider;
    - the assignee avatars in `assignee_ids` order, the first with a `.is-lead` "1" (`[data-tp-role="lead"]`) and the rest `[data-tp-role="assignee"]`;
    - "+";
    - tooltips from `people.ownerTip`, `people.leadTip` and `people.assigneeTip`.
  - **Card**, `[data-tp-people]`:
    - an Owner section: the avatar, the name and "Change", which opens a member list;
    - an Assignees section: rows with "Lead", "Make lead" and ✕, and "＋ Add someone".
  - **Saving assignees**: reuse the server action `AssigneesPicker` (`src/components/people/AssigneesPicker.tsx`) calls, with the same args. The lead is the first id, and `assignee_hours` are preserved. Read that file and call its exported action. If the action isn't exported, export it there without changing its behaviour.
  - **Behaviour**: it closes on Escape and outside click. A person who is both owner and assignee appears in both parts.
- [X] T011 [US1] In `TaskModal.tsx`:
  - remove the Assignees `Prop` (line 2131) and the Owner entry from `allFields`;
  - render `<TaskPeople>` as the first row of the new list container `[data-tp-list]` (created here and filled in US2), labelled `taskPanel.people`, with `[data-tp-row="people"]`;
  - remove the Brand entry from `allFields`, since it now lives in the title row.
- [X] T012 [US1] Mirror for Arabic: use `inset-inline-*` and `margin-inline-*` in `.fx-tp-*`, and check that the badge sits bottom-end in RTL.
- [X] T013 [US1] Add US1 assertions to `task-panel-fields.cjs`:
  - `[data-tp-brand]` comes before the `h1`, and `[data-tp-flag]` after it with no text content;
  - `[data-tp-quiet]` holds the due date, then `[data-tp-stage]`, with no "→" and no next-step button;
  - changing the stage from the dropdown moves the task;
  - the flag's colour changes after setting High;
  - an overdue fixture shows `.is-late`;
  - `[data-tp-row="people"]` is the first list row, has an owner badge and a lead badge, and the card changes the lead;
  - reload keeps the changes;
  - restore the original values at the end.

## Phase 4: US2 — See only what's filled in (P1)

**Goal**: One list with only filled properties, "＋ Add a field" for the empty ones, a quiet "Also in" line, no Time estimate, no Fields card and no grid.
**Independent test**: quickstart "US2: details list" and "Section order".

- [X] T014 [US2] In `TaskModal.tsx`, build the list from the registry, `listRows(TASK_PROPS ∪ spaceFieldProps(...), task, ctx, justAdded)`. Render each row as `[data-tp-row=key]`, with a label and value, and `.is-editable` when `canEdit`.
  - **Row content**: reuse the value node of the matching `allFields` entry (Type, Theme, Pillar, Plan step / `linksSection`, Cover image) and of the grid rows (Publishing date line 2146, Start date 2157, Repeat 2200, Tags 2141), without their `Field` or `Prop` wrappers, icons or "Empty" placeholders.
  - **Space top fields**: render through `PanelTopFields`' `Row` prop as list rows, skipping empty ones (extend `PanelTopFields` with an `onlyFilled` / `include` filter in `src/components/fields/PanelFields.tsx`).
- [X] T015 [US2] (Done without an `InlineValue` change: a picked row's first control is clicked or focused once drawn, which opens every kind of editor.) In `TaskModal.tsx`, add `justAdded` state, reset when `task.id` changes or the panel closes. Add the "＋ Add a field" button `[data-tp-add]` (hidden when `addable` is empty) and its menu `[data-tp-add-menu]`:
  - a search box (`taskPanel.addSearch`);
  - items `[data-tp-add-item=key]`, with needed ones first and tagged `taskPanel.neededTag`, using `useNeededNext` from T005.

  Picking an item adds the key to `justAdded`, closes the menu, and opens that row's editor (set `data-tp-open=key` and have the row's `InlineValue` start editing: add an `autoOpen?: boolean` prop to `InlineValue` in `src/components/kanban/EditableCell.tsx` if it lacks one).
- [X] T016 [US2] In `TaskModal.tsx`, replace the `ShowsIn` row with `[data-tp-shows]` under the list: "Also in" plus a dot and name per extra Space, from `taskSpaces` and `spaces`. Clicking opens the existing `ShowsIn` editor in a `.fx-tp-menu` popover. Hide the line when there are no extra Spaces and the task can't be edited.
- [X] T017 [US2] In `TaskModal.tsx`:
  - delete the Time estimate `Prop` (line 2219), keeping the `hours_estimate` value passed to `AssigneesPicker` and `TaskPeople` as it is;
  - delete the rest of the `Prop` grid (line 2022 onward), the `Prop` component if it is now unused, the Fields card (`data-panel-section="fields"`, line 2356), and the `fieldsOpen`, `showEmpty` and `emptyCount` state;
  - remove the `allFields` entries now rendered elsewhere;
  - keep `{linksSection}` inside the list.
- [X] T018 [US2] Pin the list under the title (research R10):
  - render the list, Shows in, note slot and facts slot directly after `[data-tp-quiet]`, outside `data-panel-sections`;
  - in `src/components/spaces/SpaceSettings.tsx` (around line 359), filter `'fields'` out of the Section order list, keeping the saved array intact (`set` only rewrites the visible order with `fields` appended back);
  - leave `PANEL_SECTIONS` in `src/lib/space-settings.ts` unchanged.
- [X] T019 [US2] Check the read-only path. When `canEdit` is false:
  - there is no `[data-tp-add]`;
  - rows have no `.is-editable`;
  - the brand, flag, stage and people are not interactive;
  - the tooltips still work.
- [X] T020 [US2] Add US2 assertions to `task-panel-fields.cjs`:
  - no row contains "Empty";
  - there is no `[data-panel-section="fields"]` and no Time estimate text;
  - Add a field › "pub" › Publishing date shows the row with its picker open; set a date, then clear it, reopen the panel, and the row is gone and back in the menu;
  - `[data-tp-shows]` text starts with "Also in";
  - as a viewer (log in as a non-editing lab member from the DB), there is no `[data-tp-add]`;
  - Space settings › Section order has no Fields item, and moving Description first keeps `[data-tp-list]` above the description.

## Phase 5: US3 — Know what's needed next (P1)

**Goal**: An amber note names the required fields that are still empty before the next stage. It never shows for optional fields.
**Independent test**: quickstart "US3: needed next".

- [X] T021 [US3] In `TaskModal.tsx`, render `[data-tp-need]` under Shows in when `useNeededNext(task)` is not empty:
  - the text is `taskPanel.need` with the next stage's name and the field names joined with "and" (Arabic "و");
  - one Add button `[data-tp-need-add]` opens the first missing field;
  - for a field placed above or below the description, Add scrolls to and focuses its `PanelFieldSections` input, reusing the outline and scroll behaviour of the `REQUIRED_EVENT` listener in `PanelFields.tsx`; otherwise it adds the field to `justAdded` and opens it (T015).
- [X] T022 [US3] (No change needed: the list never drew Required chips; Caption and TOV keep theirs in their sections, and a refused move still outlines them.) Delete the old `RequiredBadge` "Required" chip only where it would duplicate the note in the list rows. Keep it in `PanelFieldSections`, where it labels Caption and TOV today. Confirm that a refused move (`REQUIRED_EVENT`, line 994) still outlines the sections and that the note lists the same fields.
- [X] T023 [P] [US3] Update the spaces-lab running-app checks that read the old panel, so they target the new hooks:
  - `scripts/spaces-lab/realapp/scenarios-023-a.cjs`, `scenarios-023-b.cjs` and `scenarios-023-d.cjs` (required fields, fields card, assignees);
  - `scenarios-024.cjs` (section order: Fields is no longer listed);
  - `scenarios-dates.cjs` (due date: `[data-tp-due]`, which keeps `data-due-date` and `data-due-manual`).

  Change selectors only. Keep each check's intent.
- [X] T024 [US3] Add US3 assertions to `task-panel-fields.cjs`:
  - on a Post in Writing with Caption and TOV empty, `[data-tp-need]` names both and "Content Review";
  - Add focuses the Caption box;
  - after filling both, the note is gone;
  - a Carousel with no Cover image has no `[data-tp-need]`;
  - restore the values.

## Phase 6: US4 — Facts in one quiet line (P2)

**Goal**: In-stage-since, pipeline and created show as one grey line.
**Independent test**: quickstart "US4: facts".

- [X] T025 [US4] In `TaskModal.tsx`, replace the stage-since `Field` (around line 1544) and the Pipeline `Prop` (line 2229) with `<p className="fx-tp-facts" data-tp-facts>`. It holds `facts.since` (stage name and `fmtDate(task.stage_date)`), `facts.pipeline` (`stageCount`) and `facts.created` (created date and creator name, from the data the activity rail already uses), joined with " · ", with no buttons.
- [X] T026 [US4] Add US4 assertions to `task-panel-fields.cjs`: `[data-tp-facts]` contains "since" and "pipeline", and has no `button` or `a` children.

## Phase 7: Polish

- [X] T027 Type check (`npx tsc --noEmit`), then `npm run build` with the lab `DATABASE_URL`. Fix every error and every unused import or state left in `TaskModal.tsx` (`Prop`, `KIND_ICON` if unused, `fieldsOpen`, `showEmpty`).
- [X] T028 Run the checks:
  - `npm run lab:sheet`: no new failures beyond the 17 on main, and the `task-props` checks pass;
  - `realapp/task-panel-fields.cjs`, plus the updated spaces-lab scenarios (T023);
  - `realapp/all-sheets-look.cjs`, `format-audit.cjs`, `context-menu.cjs` and `blank-fields.cjs` (the panel opens from the sheets).
- [X] T029 Take screenshots at 1440 × 900 and 390 × 844, in English and Arabic, of:
  - a Carousel, with no note;
  - a Post in Writing, with the note;
  - the people card open;
  - the Add a field menu open.

  Compare them with `design/031-unified-task-fields-v6.html`. Send them to the owner and open the PR. Don't merge it until the owner says "merge".
- [X] T030 Add a HANDOVER §7.zh note to `HANDOVER.md` covering:
  - the `taskProps.ts` registry and its places;
  - `TaskPeople`;
  - `neededFor`;
  - the list pinned under the title and `fields` hidden from Section order;
  - the next-step button removed;
  - Time estimate hidden in the panel.

## Dependencies

- Setup (T001, T002) → Foundational (T003–T006) → stories.
- **US1** (T007–T013) comes first. It creates the `[data-tp-list]` container (T011) that US2 fills.
- **US2** (T014–T020) depends on T011. T017 (deleting the grid) waits until T007–T011 and T014–T016 have moved every row out.
- **US3** (T021–T024) depends on T005 and T015 (`justAdded`, open-on-add).
- **US4** (T025–T026) is independent once T011 exists.
- Polish comes last.

## Parallel examples

- T002 (CSS) alongside T001 (strings).
- T004 (pure checks) as soon as T003 exists, alongside T005.
- T010 (`TaskPeople.tsx`, its own file) alongside T007–T009 (TaskModal).
- T023 (spaces-lab selectors) at any point after T018.

## Implementation strategy

1. **MVP**: Setup, Foundational and US1. The header matches the design, but the old Fields card still lists the remaining fields.
2. **Add US2**: the list, Add a field, Shows in, and the grid and card removed. The design is complete apart from the note.
3. **Add US3**, the needed-next note, then **US4**, the facts line.
4. **Polish**, then one PR.

All of TaskModal is one file, so the US1 to US4 edits run in sequence. Total: 30 tasks.

## Phase 8: Convergence

- [X] T031 When a stage move is refused for an empty required field that sits in the task's field list (placed "top"), make the panel show and open it: in `src/components/kanban/TaskModal.tsx`, listen for `REQUIRED_EVENT` (from `src/components/fields/PanelFields.tsx`) for this task, add each missing list field (`cf:<id>`) to `justAdded`, scroll to and open the first, and keep the amber `[data-tp-need]` note; add a `task-panel-fields.cjs` assertion that sets a list field required from the next stage, refuses the move, and finds `[data-tp-row="cf:<id>"]` shown with its editor open, then restores the field, per 031 US3/AC2 (partial)
