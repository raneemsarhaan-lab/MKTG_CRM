# Implementation Plan: Stage owners are assigned automatically

**Spec folder**: `specs/038-stage-owner-auto-assign` | **Date**: 6 Dec 2026 | **Spec**: [spec.md](spec.md)
**Branch**: `claude/wonderful-dirac-k1wflu` (merged to main only when the owner says so)

## Summary

Spec 033 already adds a stage's owner when a task enters the stage, on every move path. It looks broken because owners
are **roles**, only the four review stages have one by default, and tasks already in a stage never got theirs. This
spec lets each Space name **a person** as the owner of any stage (falling back to the role rule), keeps the owner
**joining** next to the current assignee, offers to apply a new owner to the tasks already in that stage, and adds a
one-time, add-only release step for existing tasks. Who may move or approve a stage does not change.

## Technical Context

**Language/Version**: TypeScript 5, Next.js 16 App Router (Turbopack), React 19
**Primary Dependencies**: Prisma 5.22, next-intl
**Storage**: Postgres 16 — Space settings JSON (`team_spaces.settings.rules.people`); existing `task_assignees.via_stage`. No schema change.
**Testing**: pure tests (`scripts/spaces-lab/pure.mjs`), Playwright on the running app against the lab copy
(`scripts/spreadsheet-lab/realapp/stage-owners.cjs`), the spec 033 checks, `lab:spaces`, `lab:sheet`
**Target Platform**: web (desktop and phone), English and Arabic
**Project Type**: web application (single Next.js app)
**Performance Goals**: no visible delay on a move (the rule already runs after the move's write); applying to a stage's
tasks finishes within a few seconds for 200 tasks
**Constraints**: nothing deleted at release (add-only step); backup, before/after counts, dry run on a copy, report first
**Scale/Scope**: 5 Spaces, ~10 people, a few hundred open tasks

## Constitution Check

| Principle | Check | Status |
|---|---|---|
| I. Design System Fidelity | New UI uses existing tokens and components (Rules table, avatars, tags) | Pass |
| II. Workflow Integrity | Stages and who may move/approve them are unchanged; the owner only joins as an assignee (FR-010) | Pass |
| III. Role-Based Feature Access | Only admins and superusers set owners and apply them; enforced in server actions | Pass |
| IV. Design-Driven Development | Rules column, apply confirmation, column avatar and panel tag need an approved preview **before** UI tasks | Gate — preview to be approved |
| V. Cultural UX | English and Arabic strings; RTL in the settings table | Pass |
| VI. State Architecture & Persistence | Stored in Postgres (Space settings JSON); no browser storage | Pass |

Re-checked after Phase 1 design: unchanged. The only open gate is IV (the design preview), which comes before the UI tasks.

## Project Structure

### Documentation (this feature)

```text
specs/038-stage-owner-auto-assign/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R7
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── server-actions.md
│   └── ui.md
└── tasks.md             # next: /speckit-tasks
```

### Source code (files this touches)

```text
src/lib/stage-owner.ts                 # ownerFor; syncPlan (owner changed, addOnly)
src/lib/stage-owner-server.ts          # syncStageOwners uses ownerFor; opts { addOnly, quiet }
src/lib/space-settings.ts              # rules.people cleaned in resolveSettings
src/actions/spaces.ts                  # updateSpaceSettings checks people; previewStageOwner, applyStageOwner
src/components/spaces/SpaceSettings.tsx  # Rules › Stage owner column + apply confirmation
src/components/kanban/KanbanColumn.tsx   # owner avatar in the heading
src/components/kanban/TaskPeople.tsx     # "Stage owner" tag
src/lib/notify/*                         # one summary notification per bulk apply (R4)
messages/en.json, messages/ar.json
scripts/stage-owner-backfill.ts          # one-time, add-only, dry run by default
scripts/spaces-lab/pure.mjs              # pure cases
scripts/spreadsheet-lab/realapp/stage-owners.cjs  # app checks
design/038-stage-owners.html             # preview for approval (§IV)
```

**Structure Decision**: single Next.js app, as every earlier spec; no new package or table.

## Phases

- **Phase 0 (research)**: done — [research.md](research.md). No open questions: the owner's three decisions are in the spec.
- **Phase 1 (design)**: done — [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md).
- **Before UI work**: a design preview of the Rules column, the apply confirmation, the column avatar and the panel tag,
  for the owner's approval.
- **Release**: no schema change. The existing-tasks step runs by hand after the deploy, only after its dry-run report on
  a copy of a fresh backup is approved.

## Complexity Tracking

None. No constitution violations.
