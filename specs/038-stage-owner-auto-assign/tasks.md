# Tasks: Stage owners are assigned automatically (spec 038)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), [quickstart.md](quickstart.md), design [design/038-stage-owners.html](../../design/038-stage-owners.html)
**Tests**: requested by the project's way of working (pure tests + app checks on the lab copy; quickstart.md).
**Assumed approved from the preview** (change these tasks if the owner says otherwise): one summary notification per
bulk apply (R4); review stages offer only people who may approve them; the owner's avatar in each column heading.
**Rules for every task**: lab database only; never production. English and Arabic for every new string. Restore
`next-env.d.ts` before commits. Push to `claude/wonderful-dirac-k1wflu`; merge to main only when the owner says so.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Start the lab: `service postgresql start`; confirm the lab copy (`momentum` DB) answers; build and start with `scratchpad/s035/rebuild.sh`.
- [X] T002 [P] Create the check file `scripts/spreadsheet-lab/realapp/stage-owners.cjs` from the skeleton of `scripts/spreadsheet-lab/realapp/sort-and-views.cjs` (logins admin/superuser/user, `ok`, `go`, `BLOCKS`, `ONLY`, cleanup in `finally`, counts compared before/after: tasks, `task_assignees` with `via_stage is null`, members, and `team_spaces.settings` md5). Seed: 4 "Lab O<rnd> …" Design tasks at C-In Progress led by the admin; a Space rule snapshot to restore.

## Phase 2: Foundational (blocks every story)

- [X] T003 In `src/lib/space-settings.ts`: add `people: Partial<Record<StageId, string>>` to `SpaceSettings.rules` (type, `base()` default `{}`), and clean it in `resolveSettings` with `stageMap(r.people, x => (typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x) ? x : null))`, keeping only stages the Space owns (`ownsStage`).
- [X] T004 In `src/lib/stage-owner.ts`: add pure `ownerFor(stage, settings, members, access)` where `members: {id,name,role,status}[]` and `access: { spaceMemberIds: string[]; everyone: boolean }` → the Space's person (`settings.rules.people[stage]`) if that member exists, `status` is active, and can see the Space (`everyone`, or in `spaceMemberIds`, or `access` admin/superuser) → else `holderOf(ownerRoleFor(stage, settings), members, spaceMemberIds)` → else null. Export `personOwnerOk(...)` for the settings screen's "no longer in this Space" note. Check the members `status` values in `prisma/schema.prisma` before writing the active test.
- [X] T005 In `src/lib/stage-owner.ts` `syncPlan`: add `addOnly?: boolean`; also remove a rule-added assignee whose `via_stage === to` but who is not `ownerId` (R5), never index 0 (the lead) and never `via_stage === null`; with `addOnly` return `remove: []`.
- [X] T006 Add pure cases to `scripts/spaces-lab/pure.mjs` (export the functions in `scripts/spaces-lab/pure-entry.ts`): `ownerFor` person / inactive person → role / person outside a members-only Space → role / no rule → null; `syncPlan` owner changed for the same stage (old removed, new added), lead kept, hand-added kept, `addOnly` never removes. Run `npm run lab:spaces` (pure part).
- [X] T007 In `src/lib/stage-owner-server.ts` `syncStageOwners(taskIds, actorId, opts?: { addOnly?: boolean; quiet?: boolean })`: load members with `status`, the home Space's `settings.visibility`, resolve with `ownerFor`, pass `addOnly` to `syncPlan`; when `quiet`, skip the per-task `assigned` notification and return `{ added: {memberId, taskId}[]; removed: number }` so callers can summarise. Keep it never throwing (log errors).

**Checkpoint**: moves now use a person owner when a Space sets one; nothing in the UI yet.

## Phase 3: User Story 1 – Pick a person as a stage's owner (P1) 🎯 MVP

**Goal**: admins and superusers choose a person per stage; every move into the stage adds that person.
**Independent test**: quickstart blocks `paths`, `fallback`, `review`, `kept`.

- [X] T008 [US1] In `src/actions/spaces.ts` `updateSpaceSettings`: accept `rules.people`; refuse with `invalid_owner` when the member is inactive, cannot see the Space, or — for a review stage (`REVIEW` stages / `STAGE_META[s].owner_role`) — may not approve it (role ≠ the stage's approver role from `stageRoles(next)` or the built-in `owner_role`, and not admin/superuser). Admins and superusers only (unchanged `requireLead`).
- [X] T009 [P] [US1] Strings in `messages/en.json` and `messages/ar.json` under `spaces.config`: `stageOwner` ("Stage owner" / "مالك المرحلة"), `stageOwnerNone` ("No one" / "لا أحد"), `stageOwnerNoneHint` ("keep today's rule"), `stageOwnerPeople` ("People in {space}"), `stageOwnerGone` ("No longer in this Space — {rule} applies"), `stageOwnerFor` ("Stage owner for {stage}"), `invalid_owner`. Arabic terms as `ar.json` uses them (المرحلة، المساحة).
- [X] T010 [US1] In `src/components/spaces/SpaceSettings.tsx` Rules tab (the table at `[data-space-rules]`): add a **Stage owner** column per design 1 — a `<select data-rule-owner={stage}>` (option "No one", then people who can see the Space from `data.members` + `data.spaceMembers` + visibility; for review stages only those who may approve it); saving writes `rules.people` with the same `save({ rules: { people: {...all stages null, ...map} } })` pattern as `owners`. Show `stageOwnerGone` under a picked person who no longer qualifies (`personOwnerOk`). Highlight the column as in the design; RTL-safe; on phones the table becomes stacked rows (design 7).
- [X] T011 [US1] Pass the Space's people map to the move rule's display: `src/lib/board-data.ts` already ships `spaces` with settings — confirm `rules.people` reaches the client; no new query.
- [X] T012 [US1] Check blocks in `stage-owners.cjs`: `paths` (set Design › Ready For Design = a superuser via DB settings; move seeded tasks into Ready For Design by board drag, the card's move-forward, bulk move, the sheet Status cell, and a content hand-off if the lab allows → the person is an assignee with `via_stage='r-design'` and has an `assigned` notification unless they moved it; move on to D-In Progress → removed), `fallback` (no person → role rule; person's `status` set inactive → role rule; restored after), `review` (the review-stage select lists only approvers; a direct `updateSpaceSettings` with a non-approver is refused), `kept` (lead and a hand-added person are never removed).

**Checkpoint**: US1 works on its own (MVP).

## Phase 4: User Story 2 – Existing tasks get their owners (P1)

**Goal**: apply an owner to tasks already in a stage (settings) and a one-time, add-only release step.
**Independent test**: quickstart block `apply` and the release-step section.

- [X] T013 [US2] In `src/actions/spaces.ts` add `previewStageOwner(spaceId, stage)` and `applyStageOwner(spaceId, stage)` per contracts/server-actions.md: open, non-simple tasks whose home Space (`homeSpaceOf`) is `spaceId` and `status = stage`; preview computes `syncPlan` per task without writing; apply calls `syncStageOwners(ids, actor, { quiet: true })`, then sends the summary notification (T015). Admins and superusers only.
- [X] T014 [US2] Notification kind `stage_owner_bulk` in `src/lib/notify/recipients.ts` (`{ kind; actorId; assigneeId; spaceId; stage; count }`, recipient = assignee, ignores mute like `assigned`), its row text in the inbox renderer (find where `assigned` is rendered: `grep -rn "'assigned'" src/components src/lib/notify`), and EN/AR strings ("You were added to {count} tasks in {space} › {stage} as stage owner." / "أُضفت إلى {count} مهمة في {space} › {stage} بصفتك مالك المرحلة."). Opening it goes to My tasks.
- [X] T015 [US2] Send one `stage_owner_bulk` per added person per apply (not per task) from `applyStageOwner`.
- [X] T016 [US2] In `SpaceSettings.tsx`: after a Stage owner change is saved, call `previewStageOwner`; when `tasks > 0` show the confirmation `[data-owner-apply]` from design 2 ("Add {name} to the {n} tasks in {stage} now?" with `[data-owner-apply-yes]` "Add to {n} tasks" and `[data-owner-apply-no]` "Only new moves"); on Yes call `applyStageOwner` and show the toast "{name} added to {n} tasks". On phones it's the bottom sheet (design 7). Strings `applyOwnerAsk`, `applyOwnerHint`, `applyOwnerYes`, `applyOwnerNo`, `applyOwnerDone` in EN/AR.
- [X] T017 [US2] Create `scripts/stage-owner-backfill.ts` (run with `npx tsx`): `--dry-run` default prints counts before (tasks, task_assignees total, `via_stage is null`, `via_stage not null`) and a report table Space › stage › owner › tasks › would add; `--apply` runs `syncStageOwners(ids, <system actor = the first admin>, { addOnly: true, quiet: true })` in batches of 50 and prints the after counts (only `via_stage not null` may grow; `via_stage is null` and totals of other tables unchanged); `--notify` sends one `stage_owner_bulk` per person. Never deletes. Refuses to run without `DATABASE_URL`.
- [X] T018 [US2] Rehearse T017 on a fresh copy of the 30 Nov backup (`createdb rehearse038` + `pg_restore` from `scratchpad/release30/live-1130.dump`, then `prisma db push --accept-data-loss --skip-generate` after `scripts/schema-guard.sh`): dry run → apply → compare counts; save the report to `scratchpad/release038/report.txt`; drop the copy. Record the numbers in this file.
- [X] T019 [US2] Check block `apply` in `stage-owners.cjs`: seeded tasks already in Ready For Design; set the owner in Settings › Rules → the confirmation shows the right count → Add → the person is on each task (`via_stage='r-design'`), one `stage_owner_bulk` notification, no per-task `assigned`; change the owner to another person → Add → the first person is removed from those tasks, the lead and hand-added people stay; "Only new moves" changes no task.

**Checkpoint**: US1 + US2.

## Phase 5: User Story 3 – See who owns a stage (P2)

**Goal**: the owner shows in each column heading and as a "Stage owner" tag in the task panel.
**Independent test**: quickstart block `show`.

- [X] T020 [US3] In `src/components/kanban/KanbanColumn.tsx` (L129 `stageOwner`): resolve the column's owner for the board's Space with `ownerFor` (person → role holder) and show their avatar `[data-column-owner]` at the end of the heading with tooltip "Stage owner: {name}" (design 4). Spaces with their own stages use the entry's board stage. Nothing when there's no owner.
- [X] T021 [US3] In `src/components/kanban/TaskPeople.tsx`: show a visible "Stage owner" tag `[data-stage-owner]` next to an assignee with `via_stage` (today only in the tooltip), tooltip "Added when the task entered {stage}. Leaves when it moves on." Strings `stageOwnerTag`, `stageOwnerTip` in EN/AR (namespace the file already uses).
- [X] T022 [US3] Check block `show` in `stage-owners.cjs`: column avatar and tooltip, panel tag, in English and in Arabic at 390 px (`fluxo-locale=ar`, screenshots at device scale 2 with `SHOTS=`).

## Phase 6: Polish

- [X] T023 Compare the screens with `design/038-stage-owners.html` (Rules column, picker, confirmation, toast, column avatar, panel tag, notifications, phone/AR) and fix differences.
- [X] T024 Run the full check `node scripts/spreadsheet-lab/realapp/stage-owners.cjs` until 0 failures.
- [X] T025 Regressions: `npx tsc --noEmit`, build, the spec 033 checks that still run on the lab copy, `sort-and-views.cjs`, `theme-edit-everywhere.cjs`, `npm run lab:spaces` (incl. workspace copy), `npm run lab:sheet`. No new failures.
- [X] T026 Restore `next-env.d.ts`; mark tasks [X]; commit and push to `claude/wonderful-dirac-k1wflu`. Report to the owner with the T018 rehearsal report. Do **not** merge to main until the owner says so. At release: deploy (no schema change), then — only after the owner approves the report from a fresh live backup copy — run `scripts/stage-owner-backfill.ts --apply` once.

## Results (7 Dec 2026, lab copy of 30 Nov)

**As built — differences from the task text**
- Members have no "inactive" state (only Available/Busy): a person stops qualifying when they leave the team or can no
  longer see the Space; review stages need the approver role or admin/superuser (`personOwnerOk`).
- **New rule found while testing**: most Design-board tasks are Content tasks handed off to Design (no `media_board`),
  so their home Space is Content. The owner now comes from the Space that **owns the task's current stage**
  (`ownerSpaceFor`: the home Space if it covers the stage, else the task's other Space that does — Design for
  D-In Progress after the hand-off). Used by moves, "add to tasks now", the release step and the column avatar.
- The summary notification reuses `assigned` with `meta.bulk_count` ("You were added to 7 tasks as stage owner: …"),
  no new notification kind.
- "Add {name} to the N tasks…" counts only tasks that would change (people already on a task stay as they are).
- The panel already had a stage tag (spec 033); it now reads "Stage owner" with the stage in its tooltip, and the
  name keeps its room.
- Pure tests live in `scripts/sheet-lab/pure.mjs` (`stage-owner-person`) next to spec 033's.
- The sheet's Status cell and the hand-off dialog run the same `afterMove` as the board (code-checked); the app check
  drives the task panel stage menu and a bulk move.

**Checks**: `stage-owners.cjs` 21/21 (paths, fallback, settings, show EN/AR/phone); pure 27/27; regressions:
`sort-and-views.cjs` 72/72, `theme-edit-everywhere.cjs` 51/51, `lab:spaces` all pass (workspace copy 44/44 equal),
`lab:sheet` 198/198. tsc and build clean.

**Release step rehearsal (T018)** on a fresh copy of the 30 Nov backup: schema guard OK (no schema change); dry run →
apply: 103 open tasks checked, **28 owners added** (Content › C-Review 3, D-Check 24, F-Check 1 — today's role
defaults), **0 removed**; 20 lead rows added (each task's existing lead, so they stay first); tasks checksum and
notifications (6,883) unchanged; a second run adds 0. Report kept outside the repo (it names people).

## Dependencies

```text
T001, T002 ─▶ T003 ─▶ T004 ─▶ T005 ─▶ T006 ─▶ T007
T007 ─▶ US1 (T008, T009 ∥, T010, T011) ─▶ T012
T007 ─▶ US2 (T013 ─▶ T014 ─▶ T015 ─▶ T016; T017 ─▶ T018) ─▶ T019   (T016 needs T010)
T007 ─▶ US3 (T020, T021 ∥) ─▶ T022
all ─▶ T023 … T026
```

- US2's settings confirmation (T016) sits on US1's Rules column (T010); the backfill script (T017–T018) depends only on T007.
- US3 depends only on Phase 2.
- One check file: its blocks are written one after another.

## Parallel examples

- Phase 1: T002 alongside T001.
- US1: T009 (strings) alongside T008.
- US2: T017–T018 (backfill + rehearsal) alongside T013–T016 (settings apply).
- US3: T020 and T021 (different files).

## Implementation strategy

1. **MVP = Phase 2 + US1**: a person per stage, applied on every move. Shippable alone.
2. **US2**: apply to existing tasks (settings) and the release step, with its rehearsal report.
3. **US3**: show the owner. 4. Polish, regressions, report. The release needs no schema change; the release step runs by hand only after the owner approves its report.
