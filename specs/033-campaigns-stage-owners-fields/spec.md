# Feature Specification: Campaigns stand out, stage owners join the task, Caption and TOV for every type

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `033-campaigns-stage-owners-fields`)
**Created**: 2026-12-02
**Status**: Ready for tasks
**Input**: Owner, 2 Dec 2026:
1. "add a label/something to highlight special campaigns (I guess its already themes) but to be very highlighted in the task as the latest label"
2. "when a task in stage, owner of stage automatically get assigned to the task"
3. "caption and tov is allowed to certain types of tasks and it should be allowed to all types"

**Design**: `design/033-campaigns-stage-owners-fields.html`, ✅ approved by the owner (2 Dec 2026), with both defaults shown on it.

## Context

- **Themes.** Themes (Strategy, Post-Retreat 26…) already group tasks. A task shows its theme as a small green chip, the same for an everyday stream as for a one-off campaign such as Ramadan or a retreat.
- **Stage owners.** Each review stage has an owner. C-Review belongs to the Marketing Manager, C-Check to the Managing Director, D-Check to the Brand Director and F-Check to the Marketing Manager. A Space can set its own owner per stage. Today the owner isn't added to the task, so the task doesn't appear in their My tasks, My Day or bell as assigned to them.
- **Caption and TOV.** Both fields are attached only to some task types: Caption to Post, Reel, Story and Video; TOV to Post, Reel and Story. An Article, Deck or Design task has neither.

## User Scenarios & Testing

### User Story 1: A special campaign is unmistakable on its tasks (Priority: P1)

An admin, or the theme's owner, marks a theme as a **special campaign** and picks its colour. Every task in that theme then shows the campaign as its most prominent label:
- a coloured strip at the top of the board card;
- a coloured badge in the task panel's title row;
- a tinted Theme cell on the sheets.

Everyday themes look as they do today.

**Independent test**: Mark "Post-Retreat 26" as a campaign in red. Its cards show a red "★ Post-Retreat 26" strip, its panel shows the badge, and the Content sheet's Theme cell is tinted. Unmark it and everything returns to normal.

**Acceptance**
1. **Given** a theme marked as a campaign, **Then** each of its tasks shows the campaign name in the campaign colour: as a strip at the top of the card and a badge in the panel's title row. It is the first thing that reads on the card, ahead of type, priority and tags.
2. **Given** a task whose theme isn't a campaign, **Then** nothing changes.
3. **Given** a member who isn't an admin, superuser or the theme's owner, **Then** they can't mark or unmark a campaign.
4. **Given** the campaign colour, **Then** it comes from a fixed palette of 6 colours that read well with white text, so the strip is never unreadable.

### User Story 2: The stage owner is assigned when a task reaches their stage (Priority: P1)

When a task moves into a stage that has an owner, that person is added to the task's assignees, behind the lead and without replacing them. They are told, like any new assignee. When the task leaves the stage, they are removed, unless they were already an assignee before. The People row shows them with a small "stage" mark.

The owner is the Space's own stage owner (Space settings › Rules, its approver and then its owner), or else the pipeline's default owner role.

**Independent test**: Move a Post from C-In Progress to C-Review. The Marketing Manager joins the assignees, marked "stage", is notified, and sees the task in My tasks. Move it to Ready For Design: they are removed. Moving it back to C-Review adds them again.

**Acceptance**
1. **Given** a move into a stage with an owner role, **Then** the member who holds that role is appended to the assignees and notified. If several members hold the role, the one in the task's Space is chosen, as for new tasks today.
2. **Given** that person was already an assignee, **Then** nothing changes and they are not removed later.
3. **Given** the task leaves the stage, **Then** an assignee who was added automatically is removed, and one added by hand stays.
4. **Given** a stage with no owner (C-In Progress, D-In Progress…), **Then** assignees don't change.
5. Moves from every path apply the same rule: the panel, the board, the sheets, the hand-off box and bulk moves.

### User Story 3: Caption and TOV on every type (Priority: P1)

Caption and TOV show on tasks of every type: Article, Deck, Design, Email, Report and the rest, not only Post, Reel, Story and Video. Where a type already requires them (Caption and TOV before C-Review for a Post), that rule stays. Other types have them as optional. A type added later gets them too.

**Independent test**: Open an Article. Caption sits above the description and TOV below it, both optional. On a Post they are still required before C-Review.

**Acceptance**
1. **Given** any task type, **Then** the panel shows Caption above and TOV below the description, and the Content sheet can show their columns.
2. **Given** a type that already required one of them, **Then** that requirement is unchanged. **Given** any other type, **Then** they are optional, so no amber note and no refused move.
3. **Given** Task types › a field, **Then** an "All types" switch makes the field apply to every type, present and future. Caption and TOV are switched on.
4. **Given** a Space that hides a field (Space settings › Panel fields), **Then** it stays hidden there.

### Edge Cases
- A campaign theme that is also archived or dropped: its badge stays on its tasks. Nothing is hidden.
- A task with no theme: no badge.
- On a phone, the card's strip shortens the name with "…".
- A stage owner who is also the task's owner: they are still added as an assignee, because ownership and assignment are separate today.
- A role with no member: no one is added and the move is not blocked.
- A task moved back to a stage it already passed gets that stage's owner added again.
- Turning off "All types" for Caption restores the type list it had before.

## Requirements

### Functional Requirements
- **FR-001**: A theme MUST be markable as a special campaign, with a colour from a fixed palette, by an admin, a superuser or the theme's owner.
- **FR-002**: Tasks in a campaign theme MUST show the campaign as the most prominent label: a strip on the card, a badge in the panel's title row and a tinted Theme cell on the sheets.
- **FR-003**: On entering a stage with an owner (the Space's rule, else the pipeline's owner role), that member MUST be appended to the assignees (not as lead) and notified. Members already assigned are left alone.
- **FR-004**: On leaving that stage, an assignee added by FR-003 MUST be removed. Assignees added by hand MUST stay.
- **FR-005**: FR-003 and FR-004 MUST apply to every stage-move path.
- **FR-006**: A task field MUST be able to apply to all types. Caption and TOV MUST be set to all types, keeping every existing per-type requirement.
- **FR-007**: Everything new MUST read in English and Arabic.

### Key Entities
- **Theme (project)**: adds `campaign` (yes/no) and `campaign_color`.
- **Task assignee**: adds `via_stage` (the stage that added them, or none).
- **Task field**: adds the option `all_types`.

## Success Criteria
- **SC-001**: A campaign task can be told apart from others on the board at a glance: the strip is the first and largest label on the card.
- **SC-002**: 100 % of moves into an owned stage add its owner, and 100 % of moves out remove auto-added owners. Checked on every move path.
- **SC-003**: Caption and TOV appear on tasks of all 11 types. No existing requirement changes.

## Assumptions
- "Special campaign" is a kind of theme, not a new object, as the owner guessed ("I guess it's already themes").
- "As the latest label" means the most prominent label on the task: the strip at the top of the card and the badge beside the title. Confirmed when the owner approved the preview.
- An auto-added stage owner is removed when the task moves on. Confirmed when the owner approved the preview.
- Built from the approved `design/033-campaigns-stage-owners-fields.html`.
- Tasks created directly into a stage (e.g. a media task made at Ready For Design) don't run the owner rule until their first move. Ready For Design has no owner, so nothing is missed today.
