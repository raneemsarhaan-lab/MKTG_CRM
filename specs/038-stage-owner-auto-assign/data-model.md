# Data model: Stage owners assigned automatically (spec 038)

No new table, no new column. The schema guard sees no change.

## Space settings (`team_spaces.settings`, JSON)

```ts
rules: {
  owners:    Partial<Record<StageId, string>>   // existing: role that holds a working stage
  approvers: Partial<Record<StageId, string>>   // existing: role that approves a review stage
  people:    Partial<Record<StageId, string>>   // NEW: member id who owns the stage (any stage the Space owns)
  sla, notify                                   // existing
}
```

- Cleaned by `resolveSettings` (`src/lib/space-settings.ts`): keeps only stages the Space owns and ids that look like
  member ids; a missing map = `{}`. Old settings without `people` read as `{}` (no change on day one).
- Written only through `updateSpaceSettings` (admins and superusers).

## Task assignees (`task_assignees`, existing)

| Column | Meaning here |
|---|---|
| `member_id` | the person |
| `via_stage` | the stage whose owner rule added them; `null` = added by hand |
| `position` | order; position 0 / `tasks.assignee_id` is the lead, never removed by the rule |

## Rules (pure, `src/lib/stage-owner.ts`)

- `ownerFor(stage, settings, members, spaceAccess)` → member id or null:
  person (active, can see the Space) → role holder (today's `holderOf(ownerRoleFor(...))`) → null.
- `syncPlan({ assignees, to, ownerId, addOnly? })` → `{ add, remove, retag }`:
  - remove: rule-added people from other stages (today) **and** rule-added people of `to` who are no longer its owner (R5);
  - never the lead, never hand-added people; `addOnly` (release step) returns `remove: []`.

## One-time release step

No stored state: `scripts/stage-owner-backfill.ts` is run by hand once after the deploy (not from `backfill.sh`), so it
can never run again by itself. It is add-only, so a second run would only add owners still missing.
