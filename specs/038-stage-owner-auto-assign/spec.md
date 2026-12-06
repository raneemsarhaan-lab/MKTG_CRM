# Feature Specification: Stage owners are assigned automatically

**Feature Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `038-stage-owner-auto-assign`)
**Created**: 6 Dec 2026
**Status**: Draft (plan written; the Space settings screen needs an approved design before it is built)
**Input**: "When a task moves to a new stage, the stage owner gets assigned automatically."

## What exists today (spec 033)

- A stage's owner is a **role** (Space settings › Rules, or the pipeline's default). The app picks the first person who
  holds that role, preferring members of the task's Space.
- Only the four review stages have an owner by default (C-Review, F-Check → Marketing Manager; C-Check → Managing
  Director; D-Check → Brand Director). Working stages (To Do, In Progress, Ready For Design, D-In Progress, Ready to
  Publish, Scheduled) have none unless a Space sets a role.
- When a task enters a stage, its owner is **added** next to the current assignee, and taken off again when the task
  moves on. This already runs on every move: board drag, "move forward", bulk moves, the sheet's Status cell.
- Tasks that were already in a stage before spec 033 shipped never got their owner.

## Owner's decisions (6 Dec 2026)

1. **A stage owner is a person, chosen per Space for each stage**, including working stages. Where no person is set,
   today's role rule still applies.
2. **The owner joins** the task, alongside whoever is assigned (as today). The owner of the stage the task left is taken
   off; the lead assignee and people added by hand always stay.
3. **Existing tasks are included**: tasks already sitting in a stage get that stage's owner too.

## User Scenarios & Testing

### User Story 1 – Pick a person as a stage's owner (Priority: P1)

An admin or superuser opens a Space's settings › Rules and, for each stage, picks the person who owns it (for example
Design › Ready For Design → Sara). From then on, every task of that Space that enters the stage has Sara added as an
assignee, and Sara is told.

**Independent test**: set Sara as Ready For Design's owner in Design; move a Design task into Ready For Design → Sara is
an assignee and gets an "assigned" notification; move it on to D-In Progress → Sara is taken off (unless D-In Progress
is also hers or she was added by hand).

**Acceptance scenarios**
1. Given Ready For Design's owner is Sara, when a task enters Ready For Design by any path (drag, move forward, bulk
   move, sheet Status, a linked content task's hand-off), then Sara is added as an assignee and notified (not when she
   moved it herself).
2. Given a stage has no person set but a role (Space rule or the review default), then today's role rule applies.
3. Given a stage has neither, nothing is added.
4. Given Sara is no longer active or no longer in the Space, then the stage falls back to the role rule, and the
   settings screen shows that her choice no longer applies.
5. For a review stage, only people who may approve that stage can be picked (its approver role, admins and superusers),
   so the owner can always act on it.

### User Story 2 – Existing tasks get their owners (Priority: P1)

Tasks already sitting in a stage get that stage's owner, both at release (for owners that already exist: the review
defaults and Space roles) and whenever an admin later sets or changes a stage's owner.

**Independent test**: on a copy of the live data, the release step adds owners to tasks already in owned stages and
changes nothing else; in Space settings, setting a new owner for a stage asks "Add Sara to the 12 tasks in Ready For
Design now?" and does it on Yes.

**Acceptance scenarios**
1. At release, a one-time step adds each open task's current-stage owner where missing. It only adds: nothing is
   removed. It is rehearsed on a copy first, with a report (tasks per Space and stage, people added) before it runs.
2. When an admin sets or changes a stage's owner, they are asked whether to apply it to the tasks in that stage now,
   with the number of tasks. On Yes, the new owner is added; an owner the same stage had added before is taken off.
3. Applying to many tasks at once does not send one notification per task (see research R4).

### User Story 3 – See who owns a stage (Priority: P2)

On the Space's board, each column heading shows its owner (name or avatar), and the task panel shows "Stage owner"
next to the person the stage added.

### Edge cases

- A task with no Space, a simple task (simple statuses), or an archived task: no owner is added.
- A linked media task follows its media board's Space rules (as today).
- The owner is already an assignee (added by hand or the lead): nothing is added and they stay when the task moves on.
- A task moved back to an earlier stage: that stage's owner is added again; the later stage's owner leaves.
- A Space's own stages (sub-stages inside one board stage) share their board stage's owner; per-sub-stage owners are not
  in this spec.

## Requirements

- **FR-001**: Each Space can name one person as owner for any stage it owns (Space settings › Rules), editable by
  admins and superusers only.
- **FR-002**: The owner of a task's current stage is resolved as: the Space's person (if active and still able to see
  the Space) → the Space's role → the pipeline's default role → none.
- **FR-003**: Every path that changes a task's stage applies the owner (already true for all known paths; a check proves it).
- **FR-004**: The owner joins as an extra assignee marked as added by the stage; the lead and hand-added people are never removed.
- **FR-005**: When a task leaves a stage, the person that stage added is taken off, unless the new stage adds them again.
- **FR-006**: Changing a stage's owner offers to apply it to the tasks in that stage now, showing the count first.
- **FR-007**: A one-time release step adds owners to existing tasks; add-only; dry run on a copy with a report first.
- **FR-008**: The column heading and the task panel show the stage owner (US3).
- **FR-009**: English and Arabic for everything new.
- **FR-010**: Who may move or approve a stage is unchanged.

## Success Criteria

- **SC-001**: 100% of moves into an owned stage end with the owner assigned (checked on every move path).
- **SC-002**: After the release step, every open task in an owned stage has its owner; task, assignee-by-hand and
  member counts are otherwise unchanged (before/after report).
- **SC-003**: An admin can set a stage's owner and apply it to existing tasks in under 30 seconds.
