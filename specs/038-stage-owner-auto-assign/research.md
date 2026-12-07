# Research: Stage owners assigned automatically (spec 038)

Findings from the code and the lab copy (30 Nov backup), 6 Dec 2026.

## R1 — Does the move rule already run everywhere?

- **Decision**: keep the existing hook. `afterMove` (`src/lib/media-server.ts` L168) calls `syncStageOwners`
  (`src/lib/stage-owner-server.ts`) after `moveTask`, `setTaskStage` (board drag, sheet Status via `sheet-links.ts`),
  `bulkUpdateTasks`, media hand-offs (`media-server.ts` L118) and adding a task to a Space (`task-spaces.ts` L149).
  `moveSubStage` (a Space's own sub-stages) does not change the board stage, so it needs no owner change.
- **Rationale**: one stateless, idempotent function on every path; a new check block proves each path (FR-003).
- **Alternatives**: a database trigger (rejected: notifications and Space rules live in the app); per-path code (rejected: drift).
- **Why it looked like it wasn't working**: on the lab copy no Space sets any stage owner, and the defaults only cover
  the four review stages. Working stages (where most hand-offs happen) never had an owner, and tasks already in a stage
  before spec 033 never got one (`task_assignees.via_stage` is set on 0 rows in the 30 Nov copy).

## R2 — Where a person owner is stored

- **Decision**: in the Space's settings JSON (`team_spaces.settings.rules.people`: stage → member id), next to the
  existing `rules.owners` / `rules.approvers` role maps. Cleaned by `resolveSettings` (unknown ids dropped).
- **Rationale**: Space rules already live there; saved through `updateSpaceSettings` (admins and superusers only,
  §III); no new table (§VI satisfied: Postgres); the schema guard sees no change.
- **Alternatives**: a `stage_owners` table (rejected: one more table for a handful of values per Space); reusing
  `rules.owners` with `member:<id>` values (rejected: the role map also decides who may act on a stage, FR-010).

## R3 — Resolving the owner

- **Decision**: `ownerFor(stage, settings, members, spaceMemberIds)`: the Space's person if active and still able to
  see the Space (a member, an admin/superuser, or a Space open to everyone) → `holderOf(ownerRoleFor(...))` (today's rule) → none.
- **Review stages**: the picker offers only people who may approve that stage (its approver role, admins, superusers),
  so the owner can always act on it. Who may move or approve a stage does not change (FR-010, constitution §II).

## R3b — Which Space's owner (found while testing)

- **Decision**: the Space that owns the task's current stage (`ownerSpaceFor`): its home Space when that Space's flow
  covers the stage, else another of the task's Spaces that does, else the home Space. Most Design-board tasks are
  Content tasks handed off to Design, so without this Design's owners would never apply.

## R4 — Notifications when applying to many tasks

- **Decision**: a move notifies the added owner as today ("assigned"). Applying an owner to existing tasks (settings or
  the release step) is quiet per task; the person gets **one** summary notification per apply ("You were added to 12
  tasks in Design › Ready For Design"), reusing the `assigned` kind with a count — no new notification kind if the
  inbox can show the count, otherwise one new kind `stage_owner_bulk` (decided in tasks after reading the inbox renderer).
- **Rationale**: dozens of identical notifications at once read as spam; the summary still tells the person.
- **Alternative**: silent (rejected: people would not know they were added).

## R5 — Changing a stage's owner

- **Decision**: `syncPlan` also removes an assignee whose `via_stage` equals the current stage but who is no longer
  that stage's owner (today it only removes other stages' additions). The lead and hand-added people are never removed.
- **Rationale**: otherwise "apply to tasks now" after changing Sara → Omar would leave both on the task.
- **Pure test**: added to `scripts/sheet-lab/pure.mjs` beside spec 033's `syncPlan` cases.

## R6 — Existing tasks at release (data rules)

- **Decision**: a one-time script `scripts/stage-owner-backfill.ts` with `--dry-run` (default) and `--apply`:
  - runs the same plan as a move for each open, non-simple task, in **add-only** mode (adds and re-marks; never removes,
    so nothing is deleted);
  - prints before/after counts (tasks, task_assignees, hand-added rows) and a report per Space › stage › person;
  - quiet per task; one summary notification per person (R4) only with `--apply --notify`.
- **Order**: backup → dry run on a copy of a fresh live backup → report to the owner → owner says go → run by hand
  once after the deploy (not from `scripts/backfill.sh`, so it never runs again by itself; add-only, so a repeat is harmless).
- **Alternative**: run on every deploy (rejected: it would re-add owners people removed by hand on purpose).

## R7 — Showing the owner (US3)

- **Decision**: column heading shows the owner's avatar with a tooltip "Stage owner: Sara" (`KanbanColumn.tsx`
  already reads stage roles); task panel People section marks the stage-added person "Stage owner" (`TaskPeople.tsx`
  already reads `via_stage`). Needs the approved design first (§IV).
