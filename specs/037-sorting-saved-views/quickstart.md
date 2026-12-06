# Quickstart: check sorting and views for everyone or just me

Only the **test app** and a lab copy of the data are used; never production.

## Prerequisites

- **A lab database restored from the latest backup copy.** It needs:
  - an admin;
  - a superuser;
  - a plain user who is a member of the Digital Media Space.

  The check seeds tasks with different due and publish dates, priorities (one Urgent) and a number custom field, and removes them afterwards.
- **The app** built and started on the lab database.
- **Schema**: `bash scripts/schema-guard.sh`, then `prisma db push` adds `view_settings`. The guard must report "only adds".

## Run

```bash
node scripts/spreadsheet-lab/realapp/sort-and-views.cjs http://localhost:3000
```

It ends with `N passed, M failed` and exits with 1 on any failure. Run a single block with `ONLY=<block>`.

```bash
npm run lab:spaces
```

This covers the pure tests `pure-sort-*` and `pure-view-settings-*`: the comparer, missing values last, ties, merge and fallbacks.

## What the check proves

| Block | Steps | Expected |
|---|---|---|
| day-one | Before starting the new build, record each seeded member's card order per board, list and sheet. After, record it again. | Identical (SC-005). |
| us1-same | Open Sort on Board, List, Sheet, Calendar, My tasks and a brand page. | The same key list everywhere, including the custom field (SC-001). |
| us1-sort | Board: Publishing date ↓, then Name ↑. Flip a direction. Turn Urgent first off. | Columns re-order at once, in under 100 ms (SC-004). Missing dates go last. The Urgent card leads only while the switch is on. |
| us2-mine | Member A sorts by Name. Reload; open in a second browser context as A, then as member B. | A keeps Name on both; B still sees the shared sort (SC-002). The bar shows "Your changes". |
| us2-reset | A presses Reset. | Shared sort; the bar is gone; no Mine row in the DB. |
| us2-everyone | Admin sorts by Publishing date and presses Save for everyone. | B sees Publishing date after a reload; A (with Mine) keeps Name until Reset (SC-003). Space settings › Default sort shows Publishing date. |
| us2-filters | A filters the board to one brand and switches Mine; reloads in a new context. | The filters and scope come back (they are no longer kept on the device). |
| us3-share | A makes a personal List view sorted by Priority, then Share with everyone. | B sees the tab. Make it only mine (as A): B no longer sees it; the confirm counted B if B had used it. |
| us3-dup | Duplicate a shared view as Only me. | A personal copy, with the same sort. |
| us3-board-view | Save a Board view with a sort. | It keeps and applies the sort (it couldn't before). |
| us4-sheet | Member sorts the Content sheet A→Z on Title. | Only that member's sheet changes. Admin: Custom sort… with "For everyone" changes it for others without Mine. |
| us4-blank | Sort a blank spreadsheet tab. | Rows reorder for everyone, and Undo restores them (unchanged). |
| rights | A plain user calls Save for everyone on a built-in view, a sheet, and someone else's shared view; tries Make it only mine on a shared view they didn't create. | Each is refused (`may_not_share_view`), and the UI never offers them (SC-006). |
| bugs | A Space whose default is Publishing date: pick Due date, reload; Reset, reload. My tasks board sort vs a Space board sort. A saved Sheet view sorted by Priority on a Space page. | Due date stays after the reload. Reset shows Publishing date. The My tasks and Space sorts are independent. The Sheet view applies Priority. |
| phone-ar | 390 px, Arabic: open Sort. | A bottom sheet, the RTL arrows mirror, and the labels are in Arabic. |

## Regressions

```bash
npx tsc --noEmit && npm run build
```

```bash
node scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs http://localhost:3000
```

```bash
npm run lab:sheet
```

Also run spec 036's workspace-copy checks. They must show no new failures against the run before this feature.

## Data safety

- **Schema**: `view_settings` is the only schema change, and it is additive.
- **Counts**: before and after the check, the counts of `saved_views` and `members` are equal, and `board_sorts` is unchanged (read only).
- **Production**: nothing runs against it. Shipping it follows the usual release steps: backup, before/after counts, rehearsal on a copy.
