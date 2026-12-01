# Quickstart: validating spec 028

Prerequisites: Postgres running, `DATABASE_URL` set, `npx prisma db push`, the app built and started, lab password `lab-pass-1`.

1. **Fields without linking**
   - Open the Content Space › Sheet, add a ＋ tab "Q1 ideas".
   - + Column shows Board fields, Library fields and Regular column. Add Stage, Assignee, Channels, a custom field and a regular Notes column.
   - Fill 3 rows. Expect: each cell uses its field's control; values survive a reload; no "link the sheet" prompt.
2. **Create task on one row**
   - Row 2 › ＋ Create task. Expect: a task on the Content board at the Space's start stage (or row 2's Stage if allowed), with row 2's Assignee and Channels; rows 1 and 3 unchanged; `sheets.task_map.taskCol` still null.
   - Expect the card and panel to show "From sheet · Q1 ideas"; the panel label opens the sheet at row 2.
   - Filters › Source › From a sheet shows only that task.
3. **Both directions**: change Channels on the board; row 2's cell updates. Change Assignee in row 2; the card updates.
4. **Refusals**: Create task on an empty-title row → "Give the row a title first". As a member without create rights in a Space → that Space's reason.
5. **Unlink**: row 2 › Unlink. Expect the row keeps its values as plain cells; the task stays with its label.
6. **Regressions**: `npm run lab:spreadsheet`, `npm run lab:sheet`, `node scripts/spreadsheet-lab/realapp/links.cjs` and `fields.cjs` pass; a sheet linked by Data › Board behaves as before.
7. **New check**: `node scripts/spreadsheet-lab/realapp/blank-fields.cjs` (steps 1–5).
