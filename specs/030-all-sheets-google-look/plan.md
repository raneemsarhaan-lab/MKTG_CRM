# Implementation Plan: The Google Sheets look on every sheet

**Branch**: `claude/nice-noether-x4rgei` (spec folder `030-all-sheets-google-look`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/030-all-sheets-google-look/spec.md`
**Design**: `design/all-sheets-google.html` ✅ approved 2 Dec 2026

## Summary

Spec 029 put the Google Sheets look on the grid that draws the Space sheets and brand board tabs (`ContentGrid`). Two other grids still draw in the old look: the task sheet (`TaskSheet`, used by My tasks and brand views) and blank tabs (`BlankSheet`). The plan turns on the existing `look: 'google'` switch in both. It makes the Google CSS follow each grid's row-number width (`--gs-no`), gives the task sheet's groups the Content sheet's band and − / + fold, and moves the brand page's Brand · Assets · Settings switch into the one-row header. No data changes.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16
**Primary Dependencies**: `GridCore` (shared grid, `look`, `letters`, `rowNoWidth`), `TaskSheet`, `BlankSheet`, `ViewHost` (one-row header), `BrandPage`
**Storage**: none new; saved row heights, formats and the blank tab's `view.look` are untouched
**Testing**: `npm run lab:sheet`; new running-app check `scripts/spreadsheet-lab/realapp/all-sheets-look.cjs`; spec 028 and 029 running-app checks
**Target Platform**: web, desktop and phone, English and Arabic
**Project Type**: single Next.js web app
**Performance Goals**: no change to render cost (CSS and one model flag per grid); 25 px rows show more rows per screen, which is within the grid's existing virtualisation
**Constraints**: FR-004 (saved blank data untouched), FR-006 (no behaviour change), tokens only for colours
**Scale/Scope**: ~6 files (`GridCore.tsx`, `TaskSheet.tsx`, `BlankSheet.tsx`, `globals.css`, `ViewHost.tsx`, `BrandPage.tsx`), a few strings for the fold box (reusing `theme.collapse` / `theme.expand` wording)
**Builds on**: spec 032 (merged): wrap and rotation are already generic in `GridCore`. The task sheet's auto-height base moves to 25 px, and blank tabs' auto height follows the board sheets' rule under the Google look (research R9).

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Colours from the existing `.is-google` variables in `globals.css`; no literals in components | ✅ planned |
| II. Workflow Integrity | No stage or move logic touched | ✅ |
| III. Role-Based Access | Nothing about who may edit changes; protected blank tabs still grey locked cells | ✅ |
| IV. Design-Driven Development | Nothing is built until `design/all-sheets-google.html` is approved | ✅ approved 2 Dec 2026 |
| V. Cultural UX | Arabic mirrors; letters stay A, B, C as in Google Sheets; fold labels in EN/AR | ✅ planned |
| VI. State Architecture | Folds as page state like the Content sheet; no new persisted state | ✅ |

No violations. Re-checked after Phase 1 and again after spec 032 merged: unchanged. The build is still gated on the design.

## Project Structure

### Documentation (this feature)
```text
specs/030-all-sheets-google-look/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R8
├── data-model.md      # no schema change; what must not change
├── quickstart.md      # manual and automated checks
└── contracts/ui.md    # the look per sheet
```

### Source Code
```text
src/components/sheet/GridCore.tsx      # write rowNoWidth as --gs-no on the grid
src/app/globals.css                    # .is-google frozen column uses var(--gs-no); group band; blank-tab gutter with outline
src/components/views/TaskSheet.tsx     # look 'google', letters, text-only headings, group band + fold box, collapsed state; autoHeight base G_ROW_H (R9)
src/components/sheets/BlankSheet.tsx   # look 'google'; letters above names in the Content look; autoH under the Google look: wrap/turn/size only, above 25 px (R9)
src/components/views/ViewHost.tsx      # an optional switch slot after the crumbs (brand pages)
src/components/views/BrandPage.tsx     # Brand · Assets · Settings into that slot
scripts/spreadsheet-lab/realapp/all-sheets-look.cjs   # new check
scripts/sheet-lab/scenarios/*.mjs      # expectations that assumed 34 px rows / icons on these grids
```

**Structure Decision**: Single web app; changes stay in the existing sheet components and the shared CSS.

## Phases (for /speckit-tasks)
1. **Foundation**: `--gs-no` in `GridCore`; `.is-google` CSS reads it (no visual change to the Content sheet).
2. **US1 (P1)**: task sheet in the Google look, with the group band and fold.
3. **US2 (P1)**: blank tabs in the Google look (both looks), outline gutter, saved heights kept.
4. **US3 (P2)**: brand page switch in the one-row header.
5. **Polish**: labs, new running-app check, screenshots, HANDOVER §7.zf.

## Complexity Tracking

None.
