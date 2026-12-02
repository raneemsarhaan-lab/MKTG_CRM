# Implementation Plan: Campaigns stand out, stage owners join the task, Caption and TOV for every type

**Branch**: `claude/nice-noether-x4rgei` (spec folder `033-campaigns-stage-owners-fields`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/033-campaigns-stage-owners-fields/spec.md`
**Design**: `design/033-campaigns-stage-owners-fields.html` ⏳ awaiting the owner's approval

## Summary

Three small, independent changes:

1. **Campaigns.** A theme (a `projects` row with `is_theme`) gets `campaign` and `campaign_color`. The theme editor gets a "Special campaign" switch and a colour palette. Tasks in a campaign theme show the campaign as:
   - a coloured strip at the top of the board card;
   - a badge in the task panel's title row (spec 031);
   - a tinted Theme cell on the sheets.
2. **Stage owners.** After every move into a stage, one shared server helper, `syncStageOwner`, adds the stage's owner to the assignees. It remembers that in `task_assignees.via_stage` and removes such assignees when the task leaves the stage. The owner is the Space's rule (`stageRoles`), else `STAGE_META[stage].owner_role`, resolved to one member with the existing `defaultAssigneeFor` rule.
3. **Caption and TOV.** Task fields get the option `all_types`. `applies()` returns true for such a field on any type. Requirements still come only from per-type links, so a Post's "required before C-Review" stays. Task types › field gets an "All types" switch. A one-off data change turns it on for Caption and TOV.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16, Prisma (`prisma db push` on deploy via `scripts/migrate.sh`), PostgreSQL

**Primary Dependencies** (all existing):

| Change | Where |
|---|---|
| Campaigns | `prisma/schema.prisma` (`Project`); `src/components/content/ThemeEditor.tsx` and its save action in `src/actions/content.ts` (theme owner or admin may edit, line 42); `TaskCard.tsx` (theme at line 191); `TaskModal.tsx` (title row); the sheet Theme cell (`ContentGrid.tsx`, `TaskSheet.tsx`) |
| Stage owners | `src/actions/tasks.ts` (`moveTask` at line 97, `setTaskStage` at line 170); `src/actions/task-spaces.ts` (hand-off at line 139); `src/lib/space-settings.ts` (`stageRoles`); `src/lib/stage-meta.ts` (`owner_role`); `defaultAssigneeFor`; `setAssignees`' notify path (`notifyAfter`) |
| Caption and TOV | `src/lib/task-fields.ts` (`applies` at line 159, `fieldsForType`, the required checks); `TaskFieldDef.options`; `src/components/types/TaskTypesPage.tsx`; `PanelFields.tsx` / `CardFields.tsx` (`fieldsHere`) |

**Storage**:
- `projects.campaign boolean default false`;
- `projects.campaign_color text null`;
- `task_assignees.via_stage text null`;
- `task_fields.options.all_types` (JSON; no column).

**Testing**:
- pure checks in `scripts/sheet-lab/pure.mjs`: `applies` with `all_types`, and the stage-owner sync rules as a pure function;
- a new running-app check, `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs`;
- type check and build;
- `npm run lab:sheet` (no new failures);
- the spaces-lab scenarios for moves and required fields.

**Target Platform**: web, desktop and phone, in English and Arabic.
**Project Type**: a single Next.js web app.
**Performance Goals**: a stage move does one extra read of the role holder and at most two assignee writes, in the same transaction.
**Constraints**:
- Constitution I: the campaign palette comes from tokens.
- Constitution II: move rules are unchanged; the sync runs after a move succeeds.
- Constitution III: only admins, superusers and the theme's owner may set a campaign.

**Scale/Scope**:
- 3 columns;
- 1 shared helper on 3 move paths;
- about 6 UI files;
- about 12 strings.

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Campaign colours are 6 tokens (`--campaign-1…6`) in `globals.css`, with white-text contrast of at least 4.5:1; the strip and badge use them | ✅ planned |
| II. Workflow Integrity | No move rule changes. The stage-owner sync runs inside the move's transaction, after the move is allowed; a failed sync never blocks a move (it logs) | ✅ planned |
| III. Role-Based Access | Campaign switch: admin, superuser or theme owner (the existing theme-edit check). "All types": admins (the existing Task types page rule). Auto-assigned owners get the same rights as any assignee | ✅ |
| IV. Design-Driven Development | Card strip, panel badge, theme editor switch, People "stage" mark and Task types "All types" are all in `design/033-campaigns-stage-owners-fields.html` | ⏳ **gate open: awaiting approval** |
| V. Cultural UX | Strip and badge mirror in Arabic; the ★ sits at the start; all strings in EN and AR | ✅ planned |
| VI. State Architecture | New state is persisted in columns that `db push` adds; no client-only state | ✅ |

No violations. The build waits on gate IV. Re-checked after Phase 1: unchanged.

## Project Structure

### Documentation (this feature)
```text
specs/033-campaigns-stage-owners-fields/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/ui.md
└── checklists/requirements.md
```

### Source Code (repository root)
```text
prisma/schema.prisma                       # Project.campaign, Project.campaign_color, TaskAssignee.via_stage
src/lib/stage-owner.ts                     # NEW pure: ownerRoleFor(stage, spaceSettings), syncPlan(assignees, from, to, ownerId)
src/actions/stage-owner.ts                 # NEW server: syncStageOwner(tx, task, from, to) — resolve, add/remove, notify
src/actions/tasks.ts, src/actions/task-spaces.ts   # call syncStageOwner after each status write
src/lib/task-fields.ts                     # applies(): a field with options.all_types applies to every type
src/components/types/TaskTypesPage.tsx     # "All types" switch per field
src/actions/task-fields.ts                 # save options.all_types (admin)
src/components/content/ThemeEditor.tsx, src/actions/content.ts   # campaign switch + colour
src/components/kanban/TaskCard.tsx         # campaign strip
src/components/kanban/TaskModal.tsx        # campaign badge in the title row
src/components/kanban/TaskPeople.tsx       # "stage" mark on auto-added assignees
src/components/content/ContentGrid.tsx, src/components/views/TaskSheet.tsx   # tinted Theme cell
src/app/globals.css                        # --campaign-1…6, .fx-campaign-strip, .fx-campaign-badge
messages/en.json, messages/ar.json         # campaign.*, people.stage, fields.allTypes
scripts/data/033-caption-tov-all-types.sql # one-off: set all_types on Caption and TOV
```

**Structure decision**: put the stage-owner rule in a pure module so the move paths can't drift and the lab can test it, plus one server helper that every move path calls.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R8.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks` after the design is approved.

## Complexity Tracking

None.
