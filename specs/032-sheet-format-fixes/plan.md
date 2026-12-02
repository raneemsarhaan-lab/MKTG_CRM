# Implementation Plan: Sheet formatting fixes (B1, B2, B4, B5)

**Branch**: `claude/nice-noether-x4rgei` (spec folder `032-sheet-format-fixes`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/032-sheet-format-fixes/spec.md`

## Summary

The 2 Dec formatting audit found four places where the sheets fall short of spec 015. This plan fixes them without changing any data.

- **B2:** The Space and brand board sheets hard-code the Content sheet's key. The workbook will pass the open sheet's own key (the one its comments panel already uses).
- **B1:** Wrapped text is allowed to break inside board-sheet cells, and linked rows grow to fit wrapped and rotated cells, using the same measure blank tabs use.
- **B4:** Rotated text is clipped to its cell and turns from its first word.
- **B5:** Column moves on board sheets become one undo step.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16
**Primary Dependencies**:
- shared grid: `GridCore`
- linked sheets: `useLinkedFormats`, `useLinkedView`, `useLinkedEdits`, `useLinkedMenu`
- columns: `useSheetColumns`
- sheet hosts: `ContentGrid` (all board sheets), `TaskSheet` (My tasks), `BlankSheet`, `Workbook`
- formatting: `sheet-format.ts` (`toCss`), `format/fit.ts` (`fitHeight`)

**Storage**: none new. Existing `sheet_formats`, `sheet_comments` and `sheets.view` rows stay where they are.
**Testing**: `npm run lab:sheet`; pure checks for `fitHeight` with rotation; new running-app check `scripts/spreadsheet-lab/realapp/format-audit.cjs` (13 features × 4 sheets, isolation, rotation bounds, column undo); spec 028 and 029 running-app checks
**Target Platform**: web, desktop and phone, English and Arabic
**Project Type**: single Next.js web app
**Performance Goals**: auto row height adds one canvas measure per wrapped or rotated cell, memoised per row and style; there's no cost for rows without wrap or rotation
**Constraints**: hand-set row heights win; max auto height 400 px (same as blank tabs); no behaviour change beyond the four fixes
**Scale/Scope**: ~9 files

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | CSS only in `globals.css`; no colour literals in components | ✅ planned |
| II. Workflow Integrity | No stage logic touched | ✅ |
| III. Role-Based Access | Formats, view and comments go to the open sheet, whose access rules (`sheet-access.ts`) already apply; no widening | ✅ |
| IV. Design-Driven Development | These fixes restore spec 015's approved behaviour, so no new design. A screenshot preview (before/after) is shown before merging, per the owner's rule for directed fixes | ✅ preview before merge |
| V. Cultural UX | Rotation origin mirrors in Arabic; no new strings except the undo label and the "column put back at the end" note (EN/AR) | ✅ planned |
| VI. State Architecture | Undo goes through the sheet's existing linked undo stack; the view through `useLinkedView` | ✅ |

No violations. Re-checked after Phase 1: unchanged.

## Project Structure

### Documentation (this feature)
```text
specs/032-sheet-format-fixes/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R5
├── data-model.md      # no schema change; context key; colMove undo kind
├── quickstart.md      # manual and automated checks
└── contracts/ui.md    # what each fix looks like
```

### Source Code
```text
src/components/sheets/format/context.ts     # B2: LinkedFormatsApi gains sheetKey
src/components/sheets/Workbook.tsx          # B2: provide sheetKey (same as SheetComments' sheetRef)
src/components/content/ContentGrid.tsx      # B2: use context sheetKey for view, formats, edits, comment paste; B1/B4: auto row height; B5: record column moves
src/components/sheet/useLinkedFormats.ts    # B1: is-wrap / is-rot cell classes; heightFor(row) from styles + fitHeight
src/components/sheet/useLinkedMenu.tsx      # B1/B4: rowHeight = hand-set ?? auto
src/components/sheets/format/fit.ts         # B4: fitHeight with rotation
src/lib/sheet-format.ts                     # B4: rotation transform-origin by alignment; clipping wrapper class
src/lib/sheet-undo.ts                       # B5: LinkedChange 'colMove' + invert
src/components/sheet/useSheetColumns.tsx    # B5: onMoved callback
src/components/views/TaskSheet.tsx          # B1/B4 auto height, B5 record moves (My tasks)
src/app/globals.css                         # B1: .is-wrap text wraps; B4: .is-rot clips
scripts/spreadsheet-lab/realapp/format-audit.cjs   # new running-app check
scripts/sheet-lab/pure.mjs                  # fitHeight rotation cases
```

**Structure Decision**: Single web app; fixes stay in the existing sheet hooks and hosts.

## Phases (for /speckit-tasks)
1. **B2 (P1)**: context key, Workbook, ContentGrid. Check: a fill on Design is not on Content; a filter on Design is not on Content; comments from the panel and the grid land on the same sheet.
2. **B1 (P1)**: wrap CSS, auto row height on board sheets and My tasks.
3. **B4 (P2)**: `fitHeight` rotation, clip, transform origin; blank tabs too.
4. **B5 (P2)**: `colMove` undo kind, `onMoved`, recording in ContentGrid and TaskSheet.
5. **Polish**: format-audit check, lab, before/after screenshots, HANDOVER note.

## Complexity Tracking

None.
