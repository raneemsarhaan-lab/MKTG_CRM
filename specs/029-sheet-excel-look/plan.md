# Implementation Plan: The sheet looks and behaves like a spreadsheet

**Branch**: `claude/nice-noether-x4rgei` (spec folder `029-sheet-excel-look`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/029-sheet-excel-look/spec.md`
**Designs**: `design/linked-sheet-google.html` ✅, `design/one-row-header.html` ✅, `design/sheet-context-menu.html` ⏳ awaiting approval

## Summary

Three parts. US1 (the grid) and US2 (the one-row header) are built in PR #141 and only need the owner's merge. US3 (the right-click menu) is planned here: one shared menu look (icons, grey shortcuts, Google's order and words, reasons as tooltips), applied to the linked sheet's menus (`useLinkedMenu`) and the blank tabs' menus (`BlankSheet`), with a few new lines that reuse paths the sheet already has (paste special, filter, sort, task panel, link editor).

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16
**Primary Dependencies**: the shared grid (`GridCore`), `PopMenu` (menus), `useLinkedMenu` / `useLinkedView` / `useLinkedFormats` (linked sheets), `BlankSheet` (blank tabs), next-intl
**Storage**: none new. Filter and sort use the sheet's saved view (`sheet_views` via `useLinkedView`); nothing is added to the schema.
**Testing**: `npm run lab:sheet` (linked grid harness: menu scenarios), running-app check `scripts/spreadsheet-lab/realapp/context-menu.cjs` (new), axe on the open menu
**Target Platform**: web (desktop and phone), English and Arabic
**Project Type**: single Next.js web app
**Performance Goals**: the menu opens in under 50 ms (it is built from state already on screen)
**Constraints**: no action changes behaviour, undo or permissions (FR-006); icons drawn inline (no icon font); tokens only for colours
**Scale/Scope**: ~6 files; ~30 menu strings in EN/AR

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Menu colours from tokens; icons 18 px, stroke, `currentColor` | ✅ planned |
| II. Workflow Integrity | No stage logic touched; Archive and Delete keep their confirmations | ✅ |
| III. Role-Based Access | Lines respect the same checks as today (protected sheets, who may delete/archive); greyed with the reason | ✅ |
| IV. Design-Driven Development | US1, US2 designs approved; **US3 must not be built until `design/sheet-context-menu.html` is approved** | ⏳ gate on US3 |
| V. Cultural UX | Strings EN/AR; menus mirror in Arabic; shortcuts stay LTR | ✅ planned |
| VI. State Architecture | Filter/sort through the saved sheet view, not local state | ✅ |

No violations. Re-checked after Phase 1: unchanged (US3 still gated on design approval).

## Project Structure

### Documentation (this feature)

```text
specs/029-sheet-excel-look/
├── spec.md
├── plan.md          # this file
├── research.md      # Phase 0
├── data-model.md    # Phase 1 (no schema change; menu model)
├── quickstart.md    # Phase 1
└── contracts/
    └── ui.md        # menus: lines, order, conditions, actions
```

### Source Code

```text
src/components/sheets/PopMenu.tsx          # PopItem.icon; disabled reason as tooltip (aria-describedby kept); Google look
src/components/sheet/menuIcons.tsx         # new: the menu's inline icons (cut, copy, paste, plus, bin, archive, filter, sort, link, comment, history, open, eye-off, resize, more)
src/components/sheet/useLinkedMenu.tsx     # cell / row / column menus in Google's order; new lines
src/components/content/ContentGrid.tsx     # hands useLinkedMenu: open task, filter by value, sort, link editor, insert row above/below
src/components/sheets/BlankSheet.tsx       # blank tab menus in the same order and look
src/app/globals.css                        # .fx-sh-menu Google look (32 px lines, icons, grey shortcuts)
messages/en.json, messages/ar.json         # new menu words
scripts/sheet-lab/scenarios/content.mjs    # menu scenarios
scripts/spreadsheet-lab/realapp/context-menu.cjs   # running-app check
```

**Structure Decision**: Single Next.js project, as today.

## Phases (for /speckit-tasks)

1. **Done (PR #141)**: US1 grid look; US2 one-row header. Remaining: owner's merge.
2. **Foundation (after design approval)**: `PopItem.icon`, tooltip reasons, menu CSS, icon set.
3. **US3 linked sheet**: cell, row-number and column menus in the design's order; new lines wired to existing paths.
4. **US3 blank tabs**: same look and order; keep blank-only lines (Hide row, Resize, Create task / Link / Unlink from spec 028).
5. **Polish**: Arabic, phone long-press, axe, labs, HANDOVER.

## Complexity Tracking

None.
