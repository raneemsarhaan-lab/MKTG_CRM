# Quickstart: check the simpler task panel

## Prerequisites

```bash
service postgresql start
```

```bash
DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build
```

```bash
NOTIFY_SCHEDULER=0 NEXTAUTH_SECRET=lab-secret DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npx next start -p 3000
```

Log in as the lab admin (`access='admin'`, the oldest), then open a Space board and click a task. Compare with `design/031-unified-task-fields-v6.html`.

## US1: header

1. Check the title row: the brand icon before the title, then the title, then a flag with no text after it. Hover each one: the brand name and "Priority: <level>" show.
2. Click the brand icon and pick another brand: the icon changes and the brand saves. Click the flag and set High: the flag turns orange.
3. Check the line under the title: a grey due date, then the stage dropdown, with no arrow and no "→ next stage" button. On an overdue task, "· N days late" is red. "Reset to auto" is still in the due picker for a manual date.
4. Use the stage dropdown to move the task to the next stage.
5. Switch priorities off for the brand: the flag is gone.

## US1: people

1. Check that the first list row is People: the owner with ★, a divider, then the assignees with the lead marked 1.
2. Hover the avatars: each shows the name and role.
3. Click the group:
   - change the owner;
   - make another assignee the lead (the "1" moves);
   - remove one;
   - add someone.
4. Reload: everything saved. Assignee hours are kept.

## US2: details list

1. Check that only filled properties show, with no "Empty", no headings and no icons. Time estimate never shows. "Shows in" is a grey "Also in …" line.
2. Click "＋ Add a field", search "pub" and pick Publishing date: the row appears with its picker open. Set a date.
3. Clear that date and close the panel. On reopen the row is gone and Publishing date is back in the menu.
4. As a viewer, check that there is no "＋ Add a field" and no hover affordances.

## US3: needed next

1. On a Post in Writing with an empty Caption and TOV (both required from Content Review in the lab data), the amber note says "Before Content Review: add a Caption and TOV".
2. Click Add: the Caption box above the description is focused. Fill Caption and TOV and the note disappears.
3. On a Carousel with no Cover image, check that no note shows.
4. Clear the Caption and pick Content Review from the stage dropdown: the move is refused, the sections are outlined as today, and the note lists the field.

## Section order

- In Space settings › Section order, check that "Fields" is no longer listed. Move Description to the top: the details list still sits right under the title, and the description moves below it.

## US4: facts

- Check for one grey line, "In <stage> since … · N-stage pipeline · Created … by …", with nothing clickable in it.

## Automated

```bash
npm run lab:sheet
```

```bash
node scripts/spreadsheet-lab/realapp/task-panel-fields.cjs
```

`npm run lab:sheet` includes the `task-props` registry checks and should show no new failures beyond the 17 already failing on main. `task-panel-fields.cjs` covers the hooks in [contracts/ui.md](./contracts/ui.md) and should pass every assertion. Then re-run the other `realapp/` checks.

## Arabic and phone

- In Arabic, everything mirrors and every string is translated.
- At 390 × 844, the title wraps, the icons stay beside it, there is no sideways scroll, and the menus fit on screen.
