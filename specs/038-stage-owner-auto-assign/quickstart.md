# Quickstart: checking spec 038

Lab database only (a copy of the live backup). Nothing here runs on production.

## Pure rules

`npm run lab:spaces` (pure tests in `scripts/spaces-lab/pure.mjs`): `ownerFor` (person → role → none; inactive or
outside the Space falls back), `syncPlan` with a changed owner (R5) and `addOnly`.

## In the app

`node scripts/spreadsheet-lab/realapp/stage-owners.cjs` (new). Blocks:

| Block | Proves |
|---|---|
| `paths` | Sara is added on each path into Ready For Design: drag, move forward, bulk move, sheet Status, hand-off; removed on moving on |
| `fallback` | no person set → the role rule; person made inactive → the role rule |
| `review` | a review stage's picker lists only people who may approve it |
| `apply` | changing the owner offers "Add to 12 tasks now"; Yes adds the new owner and takes off the old one; one summary notification |
| `kept` | the lead and hand-added people are never removed |
| `show` | column heading avatar and the task panel "Stage owner" tag; EN, AR, phone |

Every block puts back what it changed; the counts of tasks, task_assignees with `via_stage is null`, and members are
compared before and after.

## Release step (existing tasks)

1. Restore a fresh live backup into a copy.
2. `DATABASE_URL=<copy> npx tsx scripts/stage-owner-backfill.ts` → report (tasks per Space › stage › person).
3. `--apply` on the copy → before/after counts: only `task_assignees` rows with `via_stage` set grow; nothing removed.
4. Owner reads the report and says go; then it runs once on production after the deploy.
