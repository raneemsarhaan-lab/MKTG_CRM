# Quickstart: validating the spreadsheet look

## Setup
```bash
service postgresql start
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```
Sign in as the lab admin (`lab-pass-1`).

## US1 — grid (built)
1. Open `/spaces/content?view=sheet` at 1440 × 900.
2. Expect column letters above bold names, 25 px rows, ≥ 25 rows visible (SC-001).
3. Click a title cell: blue border with fill square; its row number and letter turn blue.
4. A piece with no working doc: its cell is empty; selected, it shows "+ link".
5. Click a theme's − box: the theme folds; the box shows +.

## US2 — one-row header (built)
1. Same page: the header is one row, ≤ 50 px high (SC-002); Theme, comments, search, Filters, Aa and + New post are in it.
2. Resize to 1180 px: no wrapping; other views, Theme, Filters and + View are icons.
3. Phone (390 × 844): two rows, no sideways scroll.

## US3 — right-click menus (after design approval)
1. Right-click a piece's Title cell: lines, icons and shortcuts match `contracts/ui.md`; "Delete column" is greyed and says "Title can't be deleted" on hover.
2. Right-click a Type cell "Post" → Filter by cell value: only Post rows remain; Data › Remove filter brings them back.
3. Show edit history on a piece: the task panel opens at Activity.
4. Insert 1 row above on a piece: a new post appears above, in the same pillar.
5. Right-click a row number and a column letter: menus as in the contract; Sort sheet A to Z sorts inside each theme.
6. A blank tab: same look and order; Create task / Link / Unlink still at the top of the row menu.
7. Arabic: menus mirror; shortcuts read left to right.

## Automated
```bash
npm run lab:sheet                                   # no new failures beyond the 18 known on main
node scripts/spreadsheet-lab/realapp/context-menu.cjs   # US3 on the running app (new)
node scripts/spreadsheet-lab/realapp/blank-fields.cjs   # spec 028 still passes
```
