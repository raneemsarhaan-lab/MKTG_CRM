# Tasks: Sheet formatting fixes (B1, B2, B4, B5)

**Input**: `specs/032-sheet-format-fixes/` (spec, plan, research, data model, contracts/ui.md, quickstart)
**Design**: none new. These restore spec 015's approved behaviour; a before/after screenshot preview is shown before merging (plan, Constitution IV).
**Tests**: requested by the quickstart. Pure `fitHeight` cases and a running-app check, `scripts/spreadsheet-lab/realapp/format-audit.cjs`.

Stories (spec.md):
- US1 wrap shows on every sheet (P1, B1)
- US2 each sheet keeps its own formatting (P1, B2)
- US3 rotated text stays in its cell (P2, B4)
- US4 undo puts a moved column back (P2, B5)

## Phase 1: Setup

- [X] T001 Turn the 2 Dec audit scripts into one running-app check in `scripts/spreadsheet-lab/realapp/format-audit.cjs`:
  - setup: seed a blank tab, and log in the lab admin from the database (`access='admin'`, oldest);
  - per sheet (blank, Content, Design, My tasks): apply the 13 toolbar features (bold, italic, underline, strike, fill, colour, borders, align, valign, font, size, wrap, rotate), reload, compare;
  - clicks go to the cell's left edge (`position {x: 6, y: 10}`);
  - clean-up deletes the formats it wrote (`sheet_formats` rows by `updated_at` and test style) and the seeded tab;
  - this task builds only the harness and its existing assertions; T009, T014, T018 and T025 add the new ones.

## Phase 2: Foundational

- [X] T002 [P] Add `colMove { key: string; before: string | null; after: string | null }` to `LinkedChange`, with `invert` swapping `before` and `after`, in `src/lib/sheet-undo.ts`.
- [X] T003 [P] Extend `fitHeight(text, st, colWidth)` with rotation in `src/components/sheets/format/fit.ts`:
  - numeric `rot`: height = text block width × |sin θ| + block height × |cos θ|; the block is wrapped when `st.wrap`, one line otherwise;
  - `rot === 'vertical'`: characters × line;
  - no rotation: unchanged, so blank tabs behave as today.
- [X] T004 [P] Add `fitHeight` cases to `scripts/sheet-lab/pure.mjs`:
  - 0° unchanged;
  - 45° with a 20-character word is taller than one line;
  - 90° equals the text width plus padding;
  - vertical equals characters × line;
  - wrapped plus 45° is at least the wrapped height × cos 45°.

## Phase 3: US1 — wrap shows on every sheet (P1, B1)

**Goal**: A wrapped cell on a board sheet or My tasks breaks into lines, and its row grows (max 400 px) unless resized by hand.
**Independent test**: Wrap a long Title on the Content, Design and My tasks sheets; the row grows; reload; Clip brings back 25 px (quickstart B1).

- [X] T005 [US1] In `src/components/sheet/useLinkedFormats.ts`, add `autoHeight(row, cols, widthOf, textOf)`:
  - the tallest `fitHeight(textOf(row, col), style, widthOf(col))` over shown columns whose resolved style has `wrap` or `rot`;
  - `null` when none, or when not taller than the grid's row height (25 px in the Google look);
  - capped at 400 px;
  - memoised per task and style index;
  - also expose `cellFlags(row, col)` → `{ wrap, rot }` for the cell classes.
- [X] T006 [US1] In `src/components/sheet/useLinkedMenu.tsx`, make `rowHeight` = the hand-set height (`heights[taskId]`) ?? an optional `autoHeight(row)` input ?? `null`.
- [X] T007 [US1] Wire `autoHeight` (from `lf`, with `shownText` and `model.widths`) into `useLinkedMenu` in `src/components/content/ContentGrid.tsx`.
- [X] T008 [US1] Do the same in `src/components/views/TaskSheet.tsx` (My tasks and brand views); add `is-wrap` to a cell's class when `cellFlags(...).wrap` (both hosts' `cellClass`).
- [X] T009 [US1] Add the wrap CSS and the US1 assertion:
  - CSS in `src/app/globals.css`: `.fx-sheet-td.is-wrap .fx-sheet-ellipsis` (and `.fx-sheet-title` text) gets `white-space: pre-wrap; overflow-wrap: anywhere; text-overflow: clip`;
  - the title flex row aligns per the cell's vertical alignment, so the text block fills the cell;
  - chips are untouched;
  - in `format-audit.cjs`: wrap on Content, Design and My tasks makes the row taller and keeps it tall after reload; Clip brings back 25 px.

## Phase 4: US2 — each sheet keeps its own formatting (P1, B2)

**Goal**: Formats, view (sort, filter, rules, hide, freeze) and comments on a board sheet belong to that sheet.
**Independent test**: Fill a task on Design; the Content sheet has no fill; a filter on Design doesn't filter Content (quickstart B2).

- [X] T010 [P] [US2] Add `sheetKey?: string` to `LinkedFormatsApi` in `src/components/sheets/format/context.ts`.
- [X] T011 [US2] In `src/components/sheets/Workbook.tsx`, compute the open sheet's key once (`open.kind === 'linked_tasks' ? open.linkedKey ?? open.id : open.kind === 'linked_video' ? 'linked_video' : 'linked_content'`). Use it for both `SheetComments.sheetRef` and the `LinkedFormatsContext.Provider` value (`{ ...api, sheetKey }`, memoised).
- [X] T012 [US2] In `src/components/content/ContentGrid.tsx`, read `useContext(LinkedFormatsContext)?.sheetKey ?? 'linked_content'`. Use it for the 4 `'linked_content'` literals: `useLinkedView`, `useLinkedFormats`, `useLinkedEditing`/menu `sheetKey`, and `withCommentPaste` `sheet`.
- [X] T013 [US2] (No change needed: `linkedWhere` and `sheetWhere` already accept these keys, with the same access check.) Check the server side:
  - `applyLinkedFormats`, `loadLinkedSheetExtras` and the view/rules savers in `src/actions/sheets.ts` accept `tasks:space:*`, `tasks:brand:*` and `linked_video` keys through `linkedWhere`, with the same access check (`src/lib/sheet-access.ts`);
  - comment markers load by the same key in `src/actions/sheet-comments.ts`;
  - fix any path that only accepts `linked_content`.
- [X] T014 [US2] Add to `format-audit.cjs`:
  - a fill on the Design sheet doesn't appear on the Content sheet, and vice versa;
  - a filter on Design leaves Content unfiltered;
  - a comment added in the Design grid shows in the Design comments panel.

## Phase 5: US3 — rotated text stays in its cell (P2, B4)

**Goal**: Rotated text never draws outside its cell, starts from its first word, and its row grows to fit.
**Independent test**: Rotate a Title 45° on the Content sheet and a wrapped cell on a blank tab; neighbouring rows are untouched (quickstart B4).

- [X] T015 [US3] In `toCss` in `src/lib/sheet-format.ts`, for numeric `rot`: set `transform-origin` by horizontal alignment (start corner for left or general, centre for centre, end corner for right; mirrored in RTL), so the first word stays in view. Keep `rotate(...)`.
- [X] T016 [US3] Add `is-rot` to a rotated cell in the `ContentGrid`, `TaskSheet` and `BlankSheet` cell classes, and the CSS `.fx-sheet-td.is-rot { overflow: hidden }` in `src/app/globals.css`. Use a wrapper if the cell must stay unclipped for its fill handle.
- [X] T017 [US3] Make the blank tabs' `autoH` (`src/components/sheets/BlankSheet.tsx`) count rotated cells. It already calls `fitHeight`; T003 adds rotation. Include cells with `rot` even when they aren't wrapped.
- [X] T018 [US3] Add to `format-audit.cjs`: after rotating, the rotated text's box lies inside its cell's box (±1 px) on blank, Content and My tasks, and the row grew.

## Phase 6: US4 — undo puts a moved column back (P2, B5)

**Goal**: Moving a column is one undo step on board sheets and My tasks.
**Independent test**: Drag Type next to Title on the Content sheet; Ctrl+Z puts it back; Ctrl+Y moves it again; same on My tasks (quickstart B5).

- [X] T019 [US4] In `src/components/sheet/useSheetColumns.tsx`, add an optional `onMoved(key, was, now)` input, where `was`/`now` are the column it stood in front of before and after (`null` = last).
  - Call it after a successful move from `grid.onReorder`, the heading menu's Move, and the Fields drawer `move`.
  - Add `move(key, before, { record: false })` for replay, so undo isn't recorded again.
- [X] T020 [US4] In `src/components/sheet/useLinkedEditing.ts`:
  - accept `moveCol?(key, before): Promise<boolean>` in its input ref;
  - in `apply`, replay `colMove` by calling it with the step's `after` (forward) or `before` (backward);
  - if the "before" column no longer exists, move to the end and add `skipped.moved` for the note;
  - expose `recordColMove(key, was, now)` (label `moveCol`).
- [X] T021 [US4] Wire it in `src/components/content/ContentGrid.tsx`: `onMoved` → `le.recordColMove`, and `moveCol` → `cl.move(key, before, { record: false })`.
- [X] T022 [US4] Do the same in `src/components/views/TaskSheet.tsx`.
- [X] T023 [P] [US4] Add strings in `messages/en.json` and `messages/ar.json`: the undo label "Move column", and the skip note "{n} column(s) went back to the end: the one beside it is gone".
- [X] T024 [US4] (No change needed: linked undo steps aren't named anywhere in the interface.) Make the Edit menu's undo entry name the step in `src/components/sheets/format/FormatToolbar.tsx`, if undo labels are shown there.
- [X] T025 [US4] Add to `format-audit.cjs`: drag a column on Content and on My tasks, Ctrl+Z restores the order, Ctrl+Y moves it again, then put the order back.

## Phase 7: Polish

- [X] T026 Type check, then build (`DATABASE_URL=… npm run build`), then run:
  - `npm run lab:sheet`: no new failures beyond those already on main;
  - `realapp/format-audit.cjs`, `realapp/context-menu.cjs` and `realapp/blank-fields.cjs`.
- [X] T027 Take before/after screenshots:
  - wrap on Design;
  - a fill on Design, and the same task on the Content sheet;
  - rotation on Content and on a blank tab;
  - Ctrl+Z after a column drag.
  Then send the preview and open the PR (not merged until the owner says "merge").
- [X] T028 Add a HANDOVER §7.zf note (board sheet key from the workbook; auto row height; rotation clip; `colMove` undo) in `HANDOVER.md`.

## Dependencies

- T001 first (the harness).
- T002 → T020. T003 → T005, T017.
- US1 (T005–T009) and US2 (T010–T014) are independent; both are P1.
- US3 needs T003 and T005 (auto height counts rotation).
- US4 needs T002.
- Polish last.

## Parallel examples

- After T001: T002, T003, T004 and T010 together (different files).
- US2's T010 and T013, alongside US1's T005.
- T023 (strings) at any time.

## Implementation strategy

MVP is US1 + US2, the two P1 bugs: wrap shows everywhere, and each sheet keeps its own formatting. US3 and US4 follow in the same PR, since they share the audit check and the auto-height code. Total: 28 tasks.

## Phase 8: Convergence

- [ ] T029 Save hand-set row heights on every board sheet under its own key (Design, Planning, a brand's board tab, My tasks), not only Content and Video. Make `setLinkedRowHeights` and `board-data.ts` accept the sheet's `tasks:…` key (`linked_row_heights.sheet_kind` is text, so there's no schema change), with the same access check (`src/lib/sheet-access.ts`). Pass `heights`/`saveHeights` for the open sheet's key in `src/components/content/ContentSheet.tsx` (today `sheetId === 'content'` only), `src/components/kanban/KanbanBoard.tsx` and `src/components/views/TaskSheet.tsx`. Add a `format-audit.cjs` assertion: a row resized on Design keeps its height after reload, and the same task's row on Content is unchanged. Per 032 FR-002, US1/AC2 (partial)
