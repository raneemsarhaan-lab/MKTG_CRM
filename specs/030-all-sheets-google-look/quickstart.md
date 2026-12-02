# Quickstart: validating the Google look on every sheet

## Setup
```bash
service postgresql start
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```
Sign in as the lab admin (`lab-pass-1`). Screen 1440 × 900.

## US1: My tasks
1. Open `/me?view=sheet`. Expect letters above bold names with no icons, 25 px rows, ≥ 25 rows visible (SC-001).
2. Click a task's cell: blue border; its row number and letter turn blue.
3. Click the − beside "Working on": its rows hide; the box shows +; click again to show them.
4. Scroll sideways: the Task column stays frozen, flush with the row numbers (SC-002). Repeat at View › Zoom 125 %.
5. Format › Wrapping › Wrap on a long task name: the row grows from 25 px to fit (R9).

## US2: blank tabs
1. In the Content Space Sheet, add a ＋ tab. Expect letters, grey row numbers, 25 px rows.
2. Type in A1:C3, drag row 2 taller, and reload: row 2 keeps its height; the others are 25 px.
3. Select rows 4–6 › Data › Group: the outline box shows in the gutter; the first column still lines up.
4. ⚙ Fields › Look › Content look: letters sit above row 1's names.
5. Fill, borders, a merge and a conditional format made before the change look the same.
6. A cell that is only bold leaves its row at 25 px. A wrapped cell grows its row (spec 032 behaviour).

## US3: brand header
1. Open a brand page: Brand · Assets · Settings sit in the header row; the header is ≤ 50 px (SC-004).
2. Open Assets, then Settings: each opens as today.
3. Phone (390 × 844): two header rows, no sideways scroll.

## Automated
```bash
npm run lab:sheet                                          # no new failures beyond those on main
node scripts/spreadsheet-lab/realapp/all-sheets-look.cjs   # new: every sheet in the Google look
node scripts/spreadsheet-lab/realapp/context-menu.cjs      # spec 029 menus still pass
node scripts/spreadsheet-lab/realapp/format-audit.cjs      # spec 032 formatting still passes on blank tabs and My tasks
node scripts/spreadsheet-lab/realapp/blank-fields.cjs      # spec 028 still passes
```
