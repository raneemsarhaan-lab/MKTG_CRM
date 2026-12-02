# Quickstart: check the simpler task panel

## Prerequisites

```bash
service postgresql start
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```

Log in as the lab admin (`access='admin'`, the oldest), then open any Space board and click a task.

## US1: action line

1. Check the brand icon before the title and the priority flag (no text) after it. Under the title, check a quiet line: the due date in grey, then the stage dropdown (no arrow) (current stage only). The first list row is People (owner with ★, a divider, assignees with the lead marked 1), above Type.
2. Pick the next stage from the dropdown: the task moves (or the needed-next note opens a field if one is missing). Hover the avatars: name and role show. Click the group: the card lets you change the owner, make someone lead, remove and add assignees.
3. Add an assignee, change the due date and the priority. Each takes one click on a chip.
4. Take an overdue task: the due chip is red and says "N days late".
5. Switch priorities off for the brand: the priority chip is gone.

## US2: details list

1. Check that only filled properties show, with no "Empty", no headings and no icons; Time estimate never shows; "Shows in" is a grey "Also in …" line.
2. Click "＋ Add a field", search "pub" and pick Publishing date: the row appears and its picker opens. Set a date and the row stays.
3. Clear that date and close the panel. On reopen the row is gone and "Publishing date" is back in the menu.
4. As a viewer (no edit rights), "＋ Add a field" is hidden and the values show no hover effect.

## US3: needed next

1. On a Post in Writing with an empty Caption and TOV (both required from Content Review in the lab data), check that the amber note says "Before Content Review: add a Caption and TOV".
2. Click Add: the Caption box above the description opens. Fill Caption and TOV and the note disappears.
3. Open a Carousel with no Cover image: no note shows (Cover image is optional).
4. Clear the Caption again and pick the next stage: the move is refused, and the note and field open.

## US4: facts line

- Check for one grey line, "In <stage> since … · N-stage pipeline · Created … by …", with nothing clickable in it.

## Automated

```bash
node scripts/spreadsheet-lab/realapp/task-panel-fields.cjs
```

Expected result: all assertions pass. Then run `npm run lab:sheet` (no new failures beyond the 17 that fail on main) and `realapp/all-sheets-look.cjs` (the panel opened from the sheet).

## Arabic and phone

- Switch to Arabic: the line and the list mirror, and every string is translated.
- At 390 × 844: chips wrap, there is no sideways scroll, and the Add menu fits the screen.
