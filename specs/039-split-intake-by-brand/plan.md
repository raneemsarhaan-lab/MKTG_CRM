# Implementation Plan: Split the first column by brand

**Spec folder**: `specs/039-split-intake-by-brand` | **Date**: 21 Dec 2026 | **Spec**: [spec.md](spec.md)
**Branch**: `claude/wonderful-dirac-k1wflu` (merged to main only when the owner says so)

## Summary

A Space Board's first column (To Do, or Ready For Design in Design and Video) gets a **Split by brand** button that
turns it into one column per brand, every brand included. It is a Board view setting like Sort (spec 037): kept for
the person who pressed it until Save view shares it. Cards can be dragged into the split column from other stages
(landing in their own brand's column) but not between brand columns. No database change.

## Technical Context

**Language/Version**: TypeScript 5, Next.js 16 App Router, React 19
**Primary Dependencies**: @dnd-kit (board drag), next-intl
**Storage**: `view_settings.settings` JSON (spec 037) — new key `splitBrands`; no schema change
**Testing**: pure test for `cleanViewSettings`; Playwright on the lab copy (`split-brands.cjs`); regressions
**Target Platform**: web, desktop and phone, English and Arabic
**Project Type**: single Next.js app
**Performance Goals**: splitting is instant (client-side regrouping of tasks already loaded)
**Constraints**: no change to who may move a task; a refused drop changes nothing
**Scale/Scope**: ~5 brands, a few hundred tasks per Space

## Constitution Check

| Principle | Check | Status |
|---|---|---|
| I. Design System Fidelity | Brand columns reuse the column, pill and brand mark | Pass |
| II. Workflow Integrity | Stages and moves unchanged; a cross-brand drop is refused, never re-brands | Pass |
| III. Role-Based Feature Access | Saving for everyone follows spec 037 (protected Boards) | Pass |
| IV. Design-Driven Development | Button, brand column heading, refused-drop note need an approved preview first | Pass — preview approved 21 Dec 2026 |
| V. Cultural UX | EN/AR strings, RTL column order | Pass |
| VI. State Architecture & Persistence | Kept in `view_settings` (Postgres), not browser storage | Pass |

Re-checked after design: unchanged; gate IV passed (preview approved 21 Dec 2026, labels and name order confirmed).

## Project Structure

```text
specs/039-split-intake-by-brand/  spec.md · plan.md · research.md · data-model.md · quickstart.md · contracts/ui.md
src/lib/view-settings.ts                 # splitBrands in ViewSettingsJson + cleanViewSettings
src/components/kanban/KanbanBoard.tsx    # brand columns for the first stage; drop ids; refused drop; new task brand
src/components/kanban/KanbanColumn.tsx   # Split/Merge button; brand heading; no inner brand headings when split
messages/en.json, messages/ar.json
scripts/spaces-lab/pure.mjs              # cleanViewSettings case
scripts/spreadsheet-lab/realapp/split-brands.cjs
design/039-split-by-brand.html           # preview for approval
```

## Phases

- **Phase 0**: [research.md](research.md) — R1–R7, no open questions (owner's four decisions in the spec).
- **Phase 1**: [data-model.md](data-model.md), [contracts/ui.md](contracts/ui.md), [quickstart.md](quickstart.md).
- **Next**: `/speckit-tasks` (design approved 21 Dec 2026).

## Complexity Tracking

None.
