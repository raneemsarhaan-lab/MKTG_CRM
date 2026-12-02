# Tasks: The Google Sheets look on every sheet

**Input**: `specs/030-all-sheets-google-look/` (spec, plan, research R1–R9, data model, contracts/ui.md, quickstart)
**Design**: `design/all-sheets-google.html`, ✅ approved by the owner (2 Dec 2026).
**Tests**: requested by the quickstart. A new running-app check, `scripts/spreadsheet-lab/realapp/all-sheets-look.cjs`, and re-runs of the spec 028, 029 and 032 checks.

Stories (spec.md):
- US1 My tasks reads like Google Sheets (P1)
- US2 blank tabs read like Google Sheets (P1)
- US3 brand pages keep one header row (P2)

## Phase 1: Setup

- [X] T001 Write the running-app check `scripts/spreadsheet-lab/realapp/all-sheets-look.cjs`:
  - for each sheet (Content, Design, My tasks `/me?view=sheet`, a seeded blank tab in the grid look and in the Content look, a brand page), assert:
    - the grid has `.is-google`;
    - the letters band shows;
    - default rows are 25 px (±1);
    - the frozen first column's left edge equals the row-number gutter's right edge (±1), at 100 % and at View › Zoom 125 %;
    - no horizontal page overflow;
  - log in the lab admin from the database (`access='admin'`, oldest);
  - open board tabs with `&tab=<sheet id>`;
  - clean up the seeded tab;
  - each story's tasks add their own assertions (T010, T017, T022).

## Phase 2: Foundational (after design approval)

- [X] T002 In `src/components/sheet/GridCore.tsx`, write the model's `rowNoWidth` as the CSS variable `--gs-no` on the grid element (the `style` that sets `--sheet-cols`).
- [X] T003 In `src/app/globals.css`, replace the fixed offsets under `.fx-sheet-grid.is-google`:
  - frozen Title `inset-inline-start: 62px` → `var(--gs-no, 62px)`;
  - a spanning Title's text `68px` → `calc(var(--gs-no, 62px) + 6px)`;
  - the Content sheet must look unchanged (it still passes 62); confirm with `realapp/context-menu.cjs` and a screenshot.
- [X] T004 [P] (Done by reusing the Content sheet's theme band: group rows get `fx-content-theme-row is-group`, so no new CSS was needed.) In `src/app/globals.css`, give `.fx-sheet-grid.is-google` group-band rules for rows the task sheet marks as groups (`.fx-sheet-tr.is-group`): a `--gs-band` background, a bold label, a grey count. Reuse the `fx-gs-fold` and `fx-gs-line` gutter styles from spec 029.

## Phase 3: US1 — My tasks reads like Google Sheets (P1)

**Goal**: The task sheet (My tasks, brand saved views) shows letters, plain bold names, 25 px rows, small chips, and grey group bands with a − / + fold.
**Independent test**: `/me?view=sheet` at 1440 × 900: ≥ 25 rows visible; select a cell; fold "Working on" (quickstart US1).

- [X] T005 [US1] In `src/components/views/TaskSheet.tsx`, set `letters: true` and `look: 'google'` on the model. Keep `rowNoWidth: ROW_NO_WIDTH`; `--gs-no` lines the frozen column up.
- [X] T006 [US1] In `src/components/views/TaskSheet.tsx`, make `header` return the column's name only: drop the `FieldGlyph` from the heading text and keep `label` as the name. Keep `className` for My notes (`is-mine`) and task fields.
- [X] T007 [US1] In `src/components/views/TaskSheet.tsx`, add a `collapsed: Set<string>` state for group keys (`g:<label>`):
  - rows under a collapsed group are left out of `rows` (the group row stays);
  - `rowProps` adds `is-group` to group rows;
  - folds aren't saved (research R3).
- [X] T008 [US1] In `src/components/views/TaskSheet.tsx`, wrap `model.render` for `rowNo` as `ContentGrid` does:
  - a group row gets a `fx-gs-fold` button (`data-group-fold`, `aria-label` = "Collapse <group>" / "Expand <group>", `tabIndex={-1}`, `onPointerDown` stops propagation, click toggles `collapsed`);
  - task rows under a group get `fx-gs-line`;
  - the number goes in `fx-gs-no`.
  - Reuse the wording of `content.theme.collapse` / `content.theme.expand`, or add `taskSheet.group.collapse` / `expand` in `messages/en.json` and `messages/ar.json`.
- [X] T009 [US1] In `src/components/views/TaskSheet.tsx`, change the `autoHeight` base from `ROW_H` to `G_ROW_H`, so a wrapped task row grows from 25 px (research R9). Update the import from `GridCore`.
- [X] T010 [US1] Add to `all-sheets-look.cjs`:
  - My tasks headings have no `svg` or glyph;
  - ≥ 25 task rows are visible at 1440 × 900;
  - clicking "Working on"'s fold hides its rows and shows "+"; clicking again restores them;
  - the My notes note is still above the grid.

## Phase 4: US2 — blank tabs read like Google Sheets (P1)

**Goal**: Blank tabs (grid and Content looks) show the Google look. Every saved height, width, format, merge, outline, filter and protection is unchanged.
**Independent test**: Add a ＋ tab, type, resize a row, reload, group rows, switch to the Content look (quickstart US2).

- [X] T011 [US2] In `src/components/sheets/BlankSheet.tsx`, set `look: 'google'` on the model (both looks), and `letters: true` when `content` (the Content look). In the grid look the headings are already letters; keep them.
- [X] T012 [US2] In `autoH` in `src/components/sheets/BlankSheet.tsx`, under the Google look, measure only cells whose style has `wrap`, `rot`, or a `size` above the default; grow a row only above `G_ROW_H` (25). `heightOf`'s fallback becomes `G_ROW_H`. Saved `row.height` still wins (research R4, R9).
- [X] T013 [US2] In `src/components/sheets/BlankSheet.tsx`, check `rowNoWidth` (46 + outline depth × 12) with `--gs-no`: the outline boxes stay in the gutter and the frozen column lines up at outline depth 0, 1 and 2. Fix any outline CSS in `src/app/globals.css` that assumes the old 34 px row (`.fx-ol-*` rules).
- [X] T014 [US2] In the Content look, confirm the names row (row 1 as headings) sits under the letters band (`is-lettered` header) and its filter buttons still work. Adjust `header` in `src/components/sheets/BlankSheet.tsx` only if names and letters overlap.
- [X] T015 [P] [US2] (No change needed: print draws its own table, not the grid.) Check print view (File › Print, `src/components/sheets/print/PrintDialog.tsx`) still prints cells without the letters band. Change it only if the Google look leaks into print.
- [X] T016 [P] [US2] (No change needed: protected tabs have no cell tint for the Google look to override.) Check protected tabs still grey locked cells under `.is-google` in `src/app/globals.css`. Add a rule if the Google cell background overrides the locked tint.
- [X] T017 [US2] Add to `all-sheets-look.cjs` for a seeded blank tab:
  - rows are 25 px;
  - a row with a saved height of 60 stays 60 after reload;
  - a bold-only cell leaves its row at 25 px;
  - a wrapped cell grows its row;
  - grouping rows 4–6 shows the outline box and the frozen column lines up;
  - switching to the Content look shows letters above the names row;
  - then run `realapp/format-audit.cjs` (spec 032) and `realapp/blank-fields.cjs` (spec 028) and expect them to pass.

## Phase 5: US3 — brand pages keep one header row (P2)

**Goal**: Brand · Assets · Settings sit in the one-row header after the brand's name.
**Independent test**: A brand page at 1440 × 900 has a ≤ 50 px header; Assets and Settings open; on a phone the header wraps with no sideways scroll (quickstart US3).

- [X] T018 [US3] In `src/components/views/ViewHost.tsx`, add an optional `switcher?: ReactNode` to `SimpleHeader`. Render it right after the crumbs (`fx-sh1-crumbs`), before the `fx-sh1-div`. Give it the class `fx-sh1-switch` and its own wrapper.
- [X] T019 [US3] In `src/components/views/BrandPage.tsx`, render the Brand · Assets · Settings `<nav data-brand-sections>` as `simple.switcher` (a small segmented control: links with `aria-current` on the open one) instead of the row under the header, for the brand, assets and settings pages.
- [X] T020 [P] [US3] In `src/app/globals.css`, style `.fx-sh1-switch`:
  - a segmented pill on `#F1F3F4`; the open item dark with white text;
  - `flex: none`, kept at ≤ 1300 px (three short words);
  - at ≤ 767 px it wraps with the view tabs (`order` like `.fx-sh2`).
- [X] T021 [US3] (Covered in `all-sheets-look.cjs`: brand header ≤ 50 px at 1440 and 1180 px, and Assets opens.) Make the header-height check in `scripts/spreadsheet-lab/realapp/` (from spec 029) cover brand pages. Brand, Assets and Settings must still open from the switch.
- [X] T022 [US3] Add to `all-sheets-look.cjs`: on a brand page the header is ≤ 50 px at 1440 and 1180 px; there's no horizontal overflow at 390 px; clicking Assets opens `/brands/<id>/assets`.

## Phase 6: Polish

- [X] T023 Type check, then build, then run:
  - `npm run lab:sheet`: no new failures. Update `us1-1` and `sc-007-rows` if they now pass, and any check that expected 34 px rows or heading icons on the task sheet or blank tabs;
  - `realapp/all-sheets-look.cjs`, `realapp/format-audit.cjs`, `realapp/context-menu.cjs` and `realapp/blank-fields.cjs`.
- [X] T024 Take before/after screenshots at 1440 × 900 of My tasks › Sheet, a blank tab (both looks) and a brand page header. Send the preview and open the PR (not merged until the owner says "merge").
- [X] T025 Add a HANDOVER §7.zg note (`--gs-no`; task-sheet group fold; blank tabs in the Google look and the auto-height rule; brand switcher in the header) in `HANDOVER.md`.

## Dependencies

- **Design approval** comes before everything except T001.
- T002 → T003 → (US1, US2). T004 → T008.
- US1 and US2 are independent once T003 is done. US3 is independent of both.
- Polish comes last.

## Parallel examples

- After T003: US1 (T005–T009, all in `TaskSheet.tsx`, so in sequence), alongside US2 (T011–T014 in `BlankSheet.tsx`) and US3 (T018–T020).
- T015, T016 and T020 touch separate files and can run at any time in their phases.

## Implementation strategy

MVP is US1 + US2, the two P1 sheets still in the old look. US3, the brand header, is a separate small change and can ship in the same PR or later. Total: 25 tasks.
