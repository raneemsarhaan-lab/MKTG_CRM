# Release of 30 Nov 2026: rehearsal on the live backup

Counts only. Task names are in the local detail file, not in this public repository.

## 1. What was run

1. The live backup of 30 Nov 2026, 16:54 UTC, was restored into a separate local database. It held 455 tasks (452 not archived), 9 members, 98 comments and 1,158 attachments.
2. On a fresh copy of it, the branch ran exactly what a deploy runs: the schema guard, the schema push, the seed with its one-time steps, then the after-start backfill.
3. It ran a second time on the same copy. The second start changed nothing (0 lines of difference).

The branch includes main's latest commits (Home without badges, icons-only phone tab bar).

## 2. What a deploy changes in live data

The schema guard passed: the change only adds tables and columns, so nothing is dropped, renamed or retyped.

Five one-time steps run. Four were already on the branch and have not run on live yet. One is new for this release.

| Step | What it does | Rows |
|---|---|---|
| platform-to-channels-v1 | Copies Platform into the empty Channels field | 80 tasks |
| subtasks-to-tasks-v1 | Subtasks and clips become tasks of their own; the old parents are kept in `subtasks-parents.csv` | 43 tasks (42 clips) |
| parent-columns-off-v1 | Takes the old parent columns off the sheets | 0 |
| space-members-v2 | Gives a member with no Space the Spaces of their title | 1 member |
| **after-rollback-catch-up-v1** (new) | Catches up what the old version added or changed since the rollback of 25 Nov, 11:59 UTC | see below |

### The catch-up step

The live app ran the old version from the rollback (25 Nov, 11:59 UTC) until now. The one-time steps of the 25 Nov release had already run, so they would not see what was added or changed in that time: 6 tasks added and 16 changed. The catch-up applies the same rules, and only adds or renames:

- **Board Spaces:** every task added or changed since the rollback is placed as every other task is: Content, plus Design (or Video for Video and Reel) once it is at Ready For Design or later. Links are only added, never removed. **6 tasks, 9 links:** 3 tasks had no Space at all (so no board would have shown them), and 3 Reels were in Content only.
- **Priority:** the rollback had renamed Normal back to Medium. It is called Normal again: **409 tasks**. High stays High (46).
- **Due dates:** a due date with no publishing date stays as it is and is marked "set by hand", as decided on 24 Nov: **3 tasks**.
- Every task it touches is listed in `after-rollback-catch-up.csv` (Settings › Diagnostics).
- It does not add a task to its assignee's Spaces. No task from before the rollback took those, and Digital Media has no tasks.

## 3. Before and after

- **Tasks:** 455 before, 455 after. Nothing is deleted anywhere.
- **Unchanged fingerprints** (a hash of the content, not just a count): task ids and names, briefs, owners and assignees, comments, attachments, projects, sheet cells, sheet comments, sheet formats, hours, users, custom columns and custom values.
- **Changed, as expected:**
  - custom field values: 0 → 80 (Channels);
  - Space links: 904 → 916;
  - Space memberships: 21 → 22;
  - tasks with a theme: 28 → 70;
  - tasks under a parent: 43 → 0;
  - kept exports: 8 → 10 (`after-rollback-catch-up.csv`, `subtasks-parents.csv`);
  - one-time step records: 125 → 130.

## 4. Spot-check in the app (rehearsed copy)

- The 3 tasks that had no Space show on the Content and Design boards.
- The Reels show in Content and Video. They are past the Video Space's last stage (Edit Review), so they sit on the Content board, like every older Reel at Ready To Publish.
- A task panel shows Priority "Normal" and "Shows in: Content, Video".
- Home, My tasks and the Content sheet open with no errors.

## 5. Notes

- Anything people add or change between the backup (16:54 UTC) and the deploy is caught up by the same rules, because the step looks at what changed since the rollback, not at a fixed list.
- **If the app were ever rolled back to the old version again,** priorities would read "Normal", which the old version doesn't know. That would need a new one-time step on the old version.
- **The next backup:** take one right before the deploy. It is the rollback point.
