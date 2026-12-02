# Quickstart: validating the formatting fixes

## Setup
```bash
service postgresql start
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```
Sign in as the lab admin (`lab-pass-1`). Screen 1440 × 900.

## B1: wrap
1. Content sheet › a long Title › Format › Wrapping › Wrap: the row grows; all text shows.
2. Reload: still wrapped and tall. Clip: the row is 25 px again.
3. Repeat on the Design sheet and My tasks.
4. Resize that row by hand, then wrap: the hand-set height stays.

## B2: per-sheet formatting
1. Find a task that shows in Content and Design. On the Design sheet, fill its Title yellow.
2. Open the Content sheet: no fill on that task.
3. Add a filter on Design; the Content sheet is unfiltered. Add a comment on Design; it isn't on the Content sheet.

## B4: rotation
1. Content sheet › a Title › Rotation › Tilt up (45°): the text stays inside its cell, the row grows, and rows above and below are untouched.
2. Blank tab › wrap and rotate a long cell: the first word is visible.

## B5: undo a column move
1. Content sheet: drag Type next to Title › Ctrl+Z: Type is back › Ctrl+Y: moved again.
2. Same on My tasks, and with "my own view" on.

## Automated
```bash
node scripts/spreadsheet-lab/realapp/format-audit.cjs   # new: 13 features × 4 sheets, isolation, rotation bounds, column undo
npm run lab:sheet                                       # no new failures
node scripts/spreadsheet-lab/realapp/context-menu.cjs   # spec 029
node scripts/spreadsheet-lab/realapp/blank-fields.cjs   # spec 028
```
