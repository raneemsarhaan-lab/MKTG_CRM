# Quickstart: check sorting and saved views (ClickUp way)

Only the **test app** and a lab copy of the data are used; never production.

## Prerequisites

- **A lab database restored from the latest backup copy.** It needs an admin, a superuser and a plain user in the Digital Media Space.
- **Seeded data.** The check seeds tasks with different due and publishing dates, priorities (one Urgent) and a number custom field, then removes them.
- **Schema:** run `bash scripts/schema-guard.sh`. It must report "only adds". Then `prisma db push` creates `view_settings`.
- **App:** built and started on the lab database.

## Run

```bash
node scripts/spreadsheet-lab/realapp/sort-and-views.cjs http://localhost:3000
```

Use `ONLY=<block>` to run a single block. The pure tests (`pure-sort-*` and `pure-view-settings-*`) run with:

```bash
npm run lab:spaces
```

## What the check proves

| Block | Steps | Expected |
|---|---|---|
| day-one | Record each seeded person's order per board, list and sheet before and after the new build | Identical (SC-005) |
| us1-same | Open Sort on Board, List, Sheet, Calendar, My tasks and a brand page | The same fields everywhere, including the custom field (SC-001) |
| us1-rules | Board: Publishing date Descending, + Name Ascending; drag Name first; Clear | Columns re-order at once (under 100 ms, SC-004). Empty dates go last. The Urgent card stays first. Clear goes back to the saved order. |
| us2-unsaved | Member A sorts the protected Digital Media Board by Name, reloads, then opens it in a second context. Member B opens it too. | A keeps Name on both contexts and sees Save as new view / Revert only. B sees the saved sort (SC-002). |
| us2-save | Admin sorts by Publishing date and presses Save view | B sees it after a reload. A (with an unsaved change) keeps Name until Revert (SC-003). Space settings › Default sort shows Publishing date. |
| us2-revert | A presses Revert | The saved sort shows. No unsaved row for A in the DB. |
| us2-save-new | A: Save as new view, private, "My Names" | A new tab shows for A only. The Board is unchanged for everyone. |
| us2-filters | A filters the board to one brand and switches Mine, then reloads in a new context | The filters and Mine come back (not kept on one device). |
| us3-private | A switches Private off on "My Names", then switches it on again (as creator) | B sees the tab after the first switch and doesn't after the second. The confirm counts B if B used it. |
| us3-protect | Admin switches Protect on for a shared view; B changes its sort | B's menu offers only Save as new view and Revert. Server `saveViewSettings` as B → `view_protected`. |
| us3-board-view | Save a Board view and a Calendar view with a sort | Each keeps and applies it. |
| us4-sheet | A sorts the Content sheet by Title; admin presses Save view | Only A's sheet changes until the admin saves. Then everyone's changes, except people with their own unsaved change. |
| us4-blank | Sort a blank spreadsheet tab | Rows reorder for everyone; Undo restores them (unchanged). |
| my-tasks | Change the sort on My tasks | It is saved for you automatically, with no Save view button, and is independent of the Space board. |
| bugs | A Space whose default is Publishing date: change, Revert, reload. A saved Sheet view sorted by Priority on a Space page. | Revert shows Publishing date. The Sheet view applies Priority. |
| phone-ar | 390 px, Arabic: open Sort | Bottom sheet, right to left, Arabic labels. |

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

Also run spec 036's workspace-copy checks. None of these may show new failures.

## Data safety

- `view_settings` is the only schema change, and it is additive.
- `saved_views` and `members` counts are the same before and after. `board_sorts` is unchanged.
- Nothing runs against production. Release follows the usual backup, counts and rehearsal steps.
