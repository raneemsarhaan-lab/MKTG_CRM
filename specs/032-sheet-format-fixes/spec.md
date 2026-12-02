# Feature Specification: Sheet formatting fixes (wrap, per-sheet formatting, rotation, column-move undo)

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `032-sheet-format-fixes`)
**Created**: 2026-12-02
**Status**: Draft
**Input**: Owner, 2 Dec 2026: "the fix for B1, 2, 4, 5", from the formatting audit of the same day (spec 015 checked on the running app).

**Restores**: spec 015 (`specs/015-sheet-formatting-comments/`) FR-012 (wrap, rotation), FR-048 (one undo step), FR-070 (formatting on board sheets as on blank sheets), FR-071 (formatting belongs to the task's cell *in that sheet*).

## Context

The audit found four places where the sheets fall short of spec 015:

| Bug | Where | What happens today |
|---|---|---|
| **B1** Wrap text | Space sheets (Content, Design, Video, Planning), brand sheets, My tasks | The wrap is saved, but the row stays 25 px and the text stays on one cut-off line. Blank tabs are fine. |
| **B2** Formatting per sheet | Design, Planning and brand board sheets | Their formatting, sort/filter/rules and comments are read and written on the Content sheet. A task in two Spaces carries the same fill on both. |
| **B4** Rotation | Space sheets, My tasks (spill); blank tabs (cut off) | Rotated text draws over the rows above and below. On blank tabs, rotated text that also wraps is cut at the top. |
| **B5** Undo a column move | Space sheets, brand sheets, My tasks | Ctrl+Z does not put a dragged column back. Blank tabs are fine. |

## User Scenarios & Testing

### User Story 1: Wrapped text shows on every sheet (Priority: P1)

A planner selects a long Title on the Design sheet and chooses Format › Wrapping › Wrap. The row grows to show every line, as on a blank tab. Clip puts it back to one line.

**Independent test**: On the Content, Design and My tasks sheets, wrap a long title; the row grows; reload; it is still wrapped and tall; choose Clip; the row is 25 px again.

**Acceptance**
1. **Given** a wrapped cell, **Then** its text breaks into lines inside the cell, and the row is as tall as its tallest wrapped or rotated cell (up to 400 px).
2. **Given** a row a person resized by hand, **Then** that height wins, as on blank tabs.
3. **Given** chips (stage, type, people), **Then** they stay on one line; only text wraps.

### User Story 2: Each sheet keeps its own formatting (Priority: P1)

A designer fills a task's Title yellow on the Design sheet. On the Content sheet the same task is not yellow. Sort, filter, conditional rules and comments made on the Design sheet also stay on the Design sheet.

**Independent test**: Fill a task that shows in Content and Design on the Design sheet; the Content sheet shows no fill. Add a filter on Design; the Content sheet is unfiltered.

**Acceptance**
1. **Given** any board sheet (Content, Design, Video, Planning, a brand's board tab, a brand tab), **Then** its formatting, view (sort, filter, rules, hidden and frozen) and comments are its own.
2. **Given** formatting made on the Content sheet before this fix, **Then** it stays on the Content sheet.
3. **Given** a comment @mention made on the Design sheet, **Then** its notification opens the Design sheet at that cell.

### User Story 3: Rotated text stays in its cell (Priority: P2)

A person rotates a header 45°. The text stays inside its cell, the row grows to fit it, and nothing draws over the neighbouring rows. Rotated text that also wraps shows from its first word.

**Independent test**: Rotate a title 45° on the Content sheet and on a blank tab; neighbouring rows are untouched and the whole text is readable.

**Acceptance**
1. **Given** a rotated cell, **Then** it never draws outside its own cell.
2. **Given** rotation of 45° or more, **Then** the row grows to fit the rotated text (up to 400 px), unless resized by hand.

### User Story 4: Undo puts a moved column back (Priority: P2)

A person drags the Type column next to Title, then presses Ctrl+Z: Type goes back where it was. Ctrl+Y moves it again.

**Independent test**: On the Content sheet and My tasks, drag a column, Ctrl+Z, Ctrl+Y.

**Acceptance**
1. **Given** a column moved by drag, by the heading menu or in ⚙ Fields, **Then** it is one undo step, as on blank tabs.
2. **Given** a person's own layout (their personal view), **Then** undo changes only their layout.

### Edge Cases
- A wrapped cell in a folded theme: the row's height applies when unfolded.
- Zoom (View › Zoom): heights scale with the zoom.
- A row with a wrapped cell in a hidden column: the hidden column doesn't count.
- Phone (cards): unchanged.
- Undoing a column move after someone else moved columns: the column goes back next to the column it was beside, if it still exists; otherwise to the end, with a note.

## Requirements

### Functional Requirements
- **FR-001**: Wrap MUST show on every sheet: text breaks into lines and the row grows to its tallest wrapped or rotated cell (max 400 px), unless the row has a height set by hand.
- **FR-002**: Every board sheet MUST keep its own formatting, view and comments, under its own sheet; nothing written on one board sheet may show on another.
- **FR-003**: Formatting already saved stays where it was saved (no data is moved).
- **FR-004**: A rotated cell MUST NOT draw outside its own cell; the row MUST grow to fit it (max 400 px) unless set by hand.
- **FR-005**: Moving a column (drag, heading menu, Fields) MUST be one undo step on every sheet; Ctrl+Y MUST redo it.
- **FR-006**: Nothing else changes: saving, permissions, what each control does, and blank tabs' behaviour.

## Success Criteria
- **SC-001**: The formatting audit (all 13 features × blank, Content, Design, My tasks) passes, including wrap ⟳ and rotation, with 0 cells drawing outside their row.
- **SC-002**: A fill made on the Design sheet appears on 0 other sheets.
- **SC-003**: Ctrl+Z after a column drag restores the order on 100 % of tries on the Content sheet and My tasks.
- **SC-004**: No new failures in `npm run lab:sheet`; spec 028 and 029 running-app checks still pass.

## Assumptions
- The owner chose these four fixes; B3 (the bin) is done in PR #142; B6 (row drag on Design/Video/Planning) is not part of this.
- These fixes restore behaviour spec 015 already approved, so they need a screenshot preview before merging, not a new design.
- Existing formatting and comments written by the Design or Planning sheets onto the Content sheet stay there; there is no record of which sheet they were made on.
