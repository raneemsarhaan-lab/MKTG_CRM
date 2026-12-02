# Quickstart: Campaigns, stage owners, Caption and TOV for every type

## Prerequisites

Start the database:

```bash
service postgresql start
```

Apply the new columns:

```bash
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx prisma db push
```

Set "All types" on Caption and TOV:

```bash
psql postgresql://momentum:momentum@localhost:5432/momentum -f scripts/data/033-caption-tov-all-types.sql
```

Build:

```bash
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
```

Start the app:

```bash
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```

## US1: campaigns

1. In Content › Sheet, open a theme's details, switch on "Special campaign" and pick red. Save.
2. On the board, its tasks show a red "★ <theme>" strip at the top of the card.
3. Open one of those tasks: a red badge sits in the title row. The Theme cell on the sheet is tinted.
4. Log in as a user who doesn't own the theme: the switch isn't there.
5. Switch it off: everything is back to normal.

## US2: stage owners

1. Move a Post from C-In Progress to C-Review (from the panel, the board and the sheet; once each).
2. The Marketing Manager joins People, marked "stage". They get an "assigned" notification, and the task is in their My tasks.
3. Move it to Ready For Design: they are gone. Move it back to C-Review: they are back.
4. Add the Marketing Manager by hand before the move: after the task leaves C-Review, they stay.
5. In a Space whose Rules set a different approver for C-Review, that role is added instead.
6. Existing tasks don't change until their next move.

## US3: Caption and TOV

1. Open an Article: Caption is above the description and TOV below it, both optional, with no amber note.
2. Open a Post in C-In Progress with both fields empty: the note still asks for them before C-Review.
3. In Task types, Caption shows "All types" switched on.
4. Switch it off: Caption shows only on its listed types again. A Post still requires it before C-Review.
5. Add a new content type in Settings: Caption and TOV show on it (while "All types" is on).

## Automated

```bash
node scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs
```

```bash
npm run lab:sheet
```

`campaign-owner-fields.cjs` should pass every assertion. `npm run lab:sheet` includes the new pure checks (`stage-owner-sync`, `fields-all-types`) and should show no new failures.
