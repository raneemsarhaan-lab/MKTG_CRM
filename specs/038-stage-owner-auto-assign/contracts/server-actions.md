# Server contracts (spec 038)

## `updateSpaceSettings(id, { rules: { people } })` — existing action, new key

- Admins and superusers only (unchanged).
- `people[stage] = memberId | null` (null removes). Refused with `invalid_owner` when the person is inactive, cannot see
  the Space, or (review stage) may not approve it.

## `previewStageOwner(spaceId, stage)` — NEW

- Admins and superusers. Returns `{ owner: { id, name } | null, tasks: number, adds: number, removes: number }`: how many
  open tasks of the Space are in `stage` now, and what applying would change.

## `applyStageOwner(spaceId, stage)` — NEW

- Admins and superusers. Runs the owner rule on every open task of the Space in `stage` (removing a previous owner the
  same stage added, R5). Quiet per task; one summary notification to the added person (R4).
- Returns `{ success: true, added: number, removed: number }`.

## `syncStageOwners(taskIds, actorId, opts?)` — existing server helper

- New optional `opts: { addOnly?: boolean; quiet?: boolean }` for the release step and bulk apply.
- Resolves the owner with `ownerFor` (person → role → none).

## `scripts/stage-owner-backfill.ts` — NEW (one-time)

- `--dry-run` (default): prints counts and the per Space › stage › person report; writes nothing.
- `--apply`: add-only; prints before/after counts. `--notify`: one summary notification per person.
