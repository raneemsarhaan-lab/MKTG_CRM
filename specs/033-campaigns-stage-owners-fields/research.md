# Research: Campaigns, stage owners, Caption and TOV for every type

## R1. What a "special campaign" is

**Decision**: a theme with `campaign = true` and a `campaign_color`. No new object.

**Rationale**:
- The owner guessed it is already themes.
- Tasks already link to a theme (`task.project_id`, shown as "Theme").
- Campaign work (Ramadan, Retreat 26) is already set up as themes.

**Alternatives considered**:
- **A special tag.** Tags are many per task and have no owner, so a campaign would be easy to add by mistake and hard to keep consistent.
- **A new Campaign entity.** It would duplicate themes and need its own sheet grouping.

## R2. "As the latest label": how prominent

**Decision**:
- **Card**: a full-width strip at the top, "★ <name>" in white on the campaign colour, ending in "…" when too long. Every other label stays as it is, below it.
- **Panel**: a badge in the title row after the priority flag, in the same colour.
- **Sheets**: the Theme cell gets the colour as a tint and bold text.

**Rationale**: "very highlighted" means it has to win over type, priority and tags. A strip reads first when scanning a column of cards. The preview asks the owner to confirm this reading.

**Alternative considered**: a coloured card border. It looks too much like the overdue and stuck states.

## R3. Campaign colours

**Decision**: 6 tokens `--campaign-1…6` (red, orange, purple, blue, teal, green), each with white-text contrast of at least 4.5:1. `campaign_color` stores the token name (`campaign-1`), never a hex value.

**Rationale**: Constitution I. The colours also stay readable on phones and in dark strips.

## R4. Who is a stage's owner

**Decision**:
1. Use the task's Space rule first: `stageRoles(settings)[stage]`, which is the approver, else the owner (spec 024).
2. Otherwise use `STAGE_META[stage].owner_role` (C-Review: Marketing Manager; C-Check: Managing Director; D-Check: Brand Director; F-Check: Marketing Manager).
3. The role resolves to one member with `defaultAssigneeFor`, the rule that already picks a Space's default assignee: a Space member of that role first, else the only holder.
4. If no one holds the role, no one is added.

**Rationale**: it reuses the two existing sources of "who owns this stage".

## R5. Add and remove

**Decision**:
- **On entering a stage**: if the owner isn't an assignee, append them (`position` = last) with `via_stage = <stage>`, and notify them with kind `assigned`, as `setAssignees` does.
- **On leaving**: delete assignees whose `via_stage` is the stage being left. The lead is never auto-added, so it is never auto-removed.
- **Added by hand**: someone added through the People card has `via_stage = null` and is never removed by this rule. Adding an auto-added person by hand clears their `via_stage`.
- **Where it runs**: inside the move's transaction, after the status update, on all three paths (`moveTask`, `setTaskStage`, the hand-off move). Sheets and bulk moves go through `setTaskStage`, so they need no extra wiring; the tasks step re-checks this.

**Rationale**: owners see the task while it waits for them, and assignee lists don't fill up with past reviewers.

**Alternative considered**: never removing them. The owner can say so on the preview.

## R6. Caption and TOV for every type

**Facts checked**:
- `applies()` has 7 call sites.
- Type–field links are read in 5 places: `board-data.ts`, `media-server.ts` (the server's required check), `task-fields.ts`, `sheet-links-server.ts` and `content-rows.ts`.
- A field linked to no type already counts as a Space field that applies everywhere. A field linked to some types applies only to those types.

**Decision**: make "All types" real links, kept in step by the actions that change types or fields.
- **Data**: `task_fields.options.all_types` is the switch. Every link it creates is marked `task_type_fields.via_all_types = true` with `required_from = null`.
- **Switching on**: add the missing links, one per content type.
- **Switching off**: delete links with `via_all_types = true`. Links that existed before (with their requirements) stay.
- **New types**: creating a content type (`settings.ts` line 174, `sheet-columns.ts` line 439) adds a link for each `all_types` field.
- **Hand edits**: editing a link by hand (setting "Required from") sets `via_all_types = false`, so switching off never removes a requirement someone set.
- A one-off script switches it on for Caption and TOV.

**Rationale**:
- The 5 readers and 7 `applies()` call sites stay as they are, so no path can miss the rule.
- Requirements stay per type.
- Space switch-offs still apply.

**Alternatives considered**:
- **An `all_types` check inside `applies()`.** Field definitions would have to reach all 7 call sites and 5 loaders. The server's required check is easy to miss, and it would quietly disagree with the panel.
- **Detaching the fields (making them Space fields).** That loses the per-type requirements.

## R7. Where the sync runs

**Decision**: a single exported `syncStageOwner(tx, task, from, to, spaceSettings)` in `src/actions/stage-owner.ts`. The pure decision is `syncPlan` in `src/lib/stage-owner.ts`.

**Rationale**: a single implementation, tested in the lab.

## R8. Existing tasks

**Decision**: nothing is back-filled. The rule applies from the first move after release.

**Rationale**: auto-assigning everyone on hundreds of in-review tasks at deploy would send a burst of notifications. The quickstart notes it, and the owner can ask for a one-off back-fill.

## R9. Every path that moves a task (checked in the code)

**Facts**:
- `setTaskStage` (`src/actions/tasks.ts`, status write at line 170) serves the panel's stage dropdown, the board (`KanbanBoard`), the sheets (`TaskSheet`, and `sheet-links.ts` line 133), My tasks and the Inbox (Moves and Send back).
- `moveTask` (line 97) remains for older callers.
- The Space hand-off writes `r-design` in `task-spaces.ts` (line 139).
- `content-rows.ts` (line 412) sets the stage when it makes a media task. That is a creation, not a move.

**Decision**:
- Call `syncStageOwner` at the three move writes: `setTaskStage`, `moveTask` and the hand-off. That covers every UI path.
- Creation paths don't run the rule. They start at To Do or Ready For Design, which have no owner.

**Rationale**: three call sites cover every move, and the pure `syncPlan` keeps them consistent.

**Confirmed by the owner (design approval, 2 Dec 2026)**:
- R2: the strip and badge.
- R5: auto-added owners are removed when the task moves on.
