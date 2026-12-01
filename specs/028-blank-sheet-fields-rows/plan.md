# Implementation Plan: Blank sheets — fields without linking, and Create task per row

**Branch**: `claude/nice-noether-x4rgei` (spec folder `028-blank-sheet-fields-rows`) | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/028-blank-sheet-fields-rows/spec.md`
**Design**: [`design/028-blank-sheet-fields-rows.html`](../../design/028-blank-sheet-fields-rows.html) (awaiting owner approval)

## Summary

A blank sheet (a ＋ tab in a Space, brand or My tasks workbook) gets the Space sheet's rules:

1. **Fields without linking.** Field columns (the board's fields, and every field of the field library, including custom fields) can be added to any blank sheet. On a plain row a field cell keeps the row's own value, edited with the field's control.
2. **Create task on one row.** Any plain row can become a task by itself. The task goes to the sheet's home Space, takes the row's field values, and shows a **From sheet** label on the board and in the panel.

Technically, a row's link moves from "the sheet's task column matched this row" to the row's own `sheet_rows.task_id` (which already exists). The sheet's field map no longer needs a task column (`task_map.taskCol` becomes optional). Tasks record where they came from in three new task columns.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router, server actions)
**Primary Dependencies**: Prisma 5, next-intl, the sheet engine (`GridCore`, `BlankSheet`, `useTaskLinks`)
**Storage**: PostgreSQL. Additive changes only: three nullable columns on `tasks`. `sheets.task_map` JSON changes shape compatibly (`taskCol` may be null).
**Testing**: `npm run lab:spreadsheet` (pure), `npm run lab:sheet` (linked grids), `scripts/spreadsheet-lab/smoke/run.ts` (actions on PostgreSQL), `scripts/spreadsheet-lab/realapp/*.cjs` (running app). New: `realapp/blank-fields.cjs`.
**Target Platform**: The Momentum web app on Cranl; desktop and phone, English and Arabic.
**Project Type**: Web application (single Next.js project).
**Performance Goals**: Create task returns in under 2 s. Opening a 5,000-row blank sheet with field columns stays as fast as today (one extra query for row-linked tasks).
**Constraints**: The schema guard allows no drops, renames or type changes. Every task change goes through the board's own actions (`createTask`, `writeTaskFields`, `setFieldValues`), so the rules, refusals and notifications stay the board's.
**Scale/Scope**: About 15 files touched; one new server action family; one migration (additive).

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Colours from tokens; the "From sheet" label uses an existing token pair | ✅ planned |
| II. Workflow Integrity | A row's task starts at its Space's start stage via `createTask`; no stage is skipped | ✅ |
| III. Role-Based Access | Create task is gated in the server action by the Space's create rule; field cells of a linked row by task edit rules (server) | ✅ |
| IV. Design-Driven Development | `design/028-blank-sheet-fields-rows.html` must be approved before build | ⏳ awaiting approval |
| V. Cultural UX | All strings in `messages/en.json` and `ar.json`; RTL in the grid already handled | ✅ planned |
| VI. State Architecture | Values in Postgres (`sheet_cells`, `task_field_values`, `tasks`); no localStorage for shared data | ✅ |

No violations. Re-checked after Phase 1: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/028-blank-sheet-fields-rows/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
└── contracts/
    ├── server.md        # server actions
    └── ui.md            # screens and states
```

### Source Code (repository root)

```text
prisma/schema.prisma                         # tasks.from_sheet_id / from_row_id / from_sheet_name
src/types/index.ts                           # SheetTaskMap.taskCol optional; TaskField adds `f:<fieldId>`
src/lib/sheet-links.ts                       # rowLinked(), field kinds for library fields
src/lib/sheet-links-server.ts                # linked tasks by row (not by task column)
src/actions/sheet-links.ts                   # createRowTask, linkRowTask, unlinkRowTask, fieldChoices
src/actions/sheets.ts                        # load rows' tasks without a task column
src/components/sheets/BlankSheet.tsx         # + Column groups, field cells on plain rows, row menu
src/components/sheets/links/useTaskLinks.tsx # per-row link state; addField without askLink
src/components/sheets/links/FieldsPanel.tsx  # library fields; no "link first"
src/components/sheets/links/FieldCells.tsx   # library field controls on plain and linked rows
src/components/kanban/TaskCard.tsx           # From sheet label
src/components/kanban/TaskModal.tsx          # From sheet label (opens the sheet at the row)
src/components/kanban/BoardFilters.tsx       # Filters › Source › From a sheet
src/lib/mappers.ts                           # map the three task columns
messages/en.json, messages/ar.json
```

**Structure Decision**: Single Next.js project, as today. No new packages.

## Phases (for /speckit-tasks)

1. **Foundation**: schema columns; type changes; pure helpers (`rowLinked`, library field parse and format reuse `src/lib/task-fields.ts`).
2. **US1 Fields without linking**: field list and + Column groups; field cells on plain rows (store on the row, using the field's parse and format); drawer without "link first".
3. **US2 Create task per row**: `createRowTask` (Space resolution, values, origin); row menu and Task cell; linked-row rendering by `sheet_rows.task_id`; Unlink; undo.
4. **Label and filter**: card and panel label, deep link to sheet and row, Filters › Source.
5. **Polish**: Arabic strings, phone, labs, HANDOVER, design check.

## Complexity Tracking

None.
