# Implementation Plan: A task's fields, simple and in one place

**Branch**: `claude/nice-noether-x4rgei` (spec folder `031-unified-task-fields`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/031-unified-task-fields/spec.md` (revised after the first preview)
**Design**: `design/031-unified-task-fields-v6.html` ⏳ awaiting the owner's approval

## Summary

The task panel shows properties in two places: a two-column grid under the title and a "Fields" card under the description. The plan replaces both with three simple parts, all drawn by `TaskModal`:

1. **An action line** under the title: stage pill with the next-step button, assignees, due date and priority, as chips with no labels.
2. **A details list** of filled properties only (one label and one value per row), followed by "＋ Add a field" for the empty ones.
3. **A "needed next" note** for empty fields the next stage requires, and **one grey facts line** (in stage since, pipeline, created).

Every control inside is the one used today (the stage menu, assignee picker, date pickers, priority menu, field editors). The plan moves where they are drawn and decides which rows show. Nothing in the database, the API or the stage rules changes.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16
**Primary Dependencies**:
- `src/components/kanban/TaskModal.tsx`: the panel. It holds the top grid (`Prop` rows at about line 2022), the `allFields` list (about 1327, with `filled` flags), the stage-since `Field` (about 1544) and the Fields card (about 2356, with `fieldsOpen`, `showEmpty` and `emptyCount`).
- `src/components/fields/PanelFields.tsx`: `PanelTopFields` (the Space's fields in the top grid), `PanelFieldSections` (Caption, TOV and the like above or below the description), and `REQUIRED_EVENT` and `required_from` (spec 023).
- `src/lib/space-settings.ts`: `PANEL_SECTIONS` (the `fields` section order).

**Storage**: none new. The Space's panel section order keeps the key `fields`, which now places the details list.
**Testing**: a new running-app check, `scripts/spreadsheet-lab/realapp/task-panel-fields.cjs`; type check and build; `npm run lab:sheet` must show no new failures.
**Target Platform**: web, desktop and phone, in English and Arabic.
**Project Type**: a single Next.js web app.
**Performance Goals**: no extra requests. The same data renders in fewer rows.
**Constraints**:
- FR-007: behaviour stays exactly as today.
- Constitution I: colours come from tokens.
- Constitution III: permissions are unchanged.
- The amber note uses the existing warning tokens.

**Scale/Scope**:
- `TaskModal.tsx` (a large edit, in place);
- `PanelFields.tsx` (a small export so the list can render Space fields as rows);
- `globals.css` (`.fx-tp-*` classes);
- `messages/en.json` and `messages/ar.json` (about 12 strings);
- one new check.

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Chips, list rows, menu and note use existing tokens (`--fx-*`, warning amber); no literal colours in components | ✅ planned |
| II. Workflow Integrity | Stage moves, next step, required-from refusals and auto due dates go through the same handlers | ✅ unchanged |
| III. Role-Based Access | `canEdit` and the brand switch-offs gate chips, rows and "Add a field" exactly as they gate today's rows | ✅ planned |
| IV. Design-Driven Development | Nothing is built until `design/031-unified-task-fields-v6.html` is approved | ⏳ **gate open: awaiting approval** |
| V. Cultural UX | The line and list mirror in Arabic; every new string is in EN and AR; Arabic dates | ✅ planned |
| VI. State Architecture | "Just added" rows are page state that is cleared on close; nothing new is persisted | ✅ |

No violations. The build waits on gate IV. Re-checked after Phase 1: unchanged.

## Project Structure

### Documentation (this feature)
```text
specs/031-unified-task-fields/
├── spec.md              # revised to the simpler design
├── plan.md              # this file
├── research.md          # R1–R8 decisions
├── data-model.md        # the property registry the panel derives
├── contracts/ui.md      # DOM hooks, strings, behaviour per part
├── quickstart.md        # how to check it in the running app
└── checklists/requirements.md
```

### Source Code (repository root)
```text
src/components/kanban/TaskModal.tsx      # action line, details list, Add menu, note, facts line; top grid and Fields card removed
src/components/kanban/taskProps.ts       # NEW: pure registry (which property is a chip, row or fact; filled; order)
src/components/fields/PanelFields.tsx    # export Space-field rows for the list (keeps PanelFieldSections)
src/app/globals.css                      # .fx-tp-line, .fx-tp-chip, .fx-tp-list, .fx-tp-add, .fx-tp-need, .fx-tp-facts
messages/en.json, messages/ar.json       # taskPanel.* strings
scripts/spreadsheet-lab/realapp/task-panel-fields.cjs   # NEW running-app check
scripts/sheet-lab/pure.mjs               # pure check of taskProps ordering / filled rules
```

**Structure decision**: keep the panel in `TaskModal`. Move the "which property goes where and does it show" logic into a small pure module, `taskProps.ts`, so it can be tested without a browser and the JSX stays a simple map.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): where each of today's rows goes; how "filled" is decided; how "＋ Add a field" opens a control; how the required-from prompt connects to the note; how Space fields join the list; phone layout.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks` after the design is approved.

## Complexity Tracking

None. The change only removes UI (one grid, one card, group headings, "Empty" rows) and reuses every existing control.
