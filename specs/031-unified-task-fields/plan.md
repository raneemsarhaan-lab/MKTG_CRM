# Implementation Plan: A task's fields, simple and in one place

**Branch**: `claude/nice-noether-x4rgei` (spec folder `031-unified-task-fields`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/031-unified-task-fields/spec.md`
**Design**: `design/031-unified-task-fields-v6.html`, ✅ approved by the owner (2 Dec 2026), after six previews.

## Summary

The task panel draws its properties in two places today: a two-column `Prop` grid under the title and a "Fields" card under the description. The plan replaces both with the approved layout, drawn by `TaskModal`:

1. **Title row**: the brand icon (click to change), the title, then the priority flag (icon only, coloured by level).
2. **Quiet line** under the title: the due date as grey text (red "· N days late" only when late), then the stage as a plain dropdown showing only the current stage. The next-step arrow button is removed.
3. **Details list**: People first (owner ★ and assignees with the lead marked "1", one group, one card to edit both), then only the filled fields (Type, Theme, Pillar, dates, Repeat, Tags, Plan step, Cover image, the Space's top fields), then "＋ Add a field".
4. **Quiet extras**: the "Also in ● Design ● Digital Media" line; an amber note only when fields marked required for the next stage are empty; one grey facts line.

Every editor inside is one the panel uses today: `InlineValue`, `AssigneesPicker`, `ShowsIn`, the stage menu, the due picker with "Reset to auto", and `PanelTopFields` rows. Time estimate leaves the panel. There are no database, API or stage-rule changes.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16
**Primary Dependencies** (all existing):
- `src/components/kanban/TaskModal.tsx`:
  - the title (`<h1>`, about line 1994);
  - the `Prop` grid (from about line 2022) with the stage button and menu (`stageOpen`), the next-step button (`canAdvance`, `nextStage`), `AssigneesPicker`, `PanelTopFields`, tags, dates, the due picker with `due_manual`, priority and pipeline;
  - `allFields` (line 1327) with `filled` flags and `InlineValue` editors;
  - the Fields card (line 2356) with `fieldsOpen`, `showEmpty` and `emptyCount`;
  - the `REQUIRED_EVENT` dispatch on a refused move (line 994).
- `src/components/fields/PanelFields.tsx`:
  - `PanelTopFields`;
  - `PanelFieldSections` (Caption and TOV above or below the description);
  - `usePanelFields` entries with `required_from` (each Space's rule wins);
  - `REQUIRED_EVENT`.
- `src/components/kanban/EditableCell.tsx` (`InlineValue`), `src/components/people/AssigneesPicker.tsx`, `BrandMark`, `ShowsIn`.
- `src/lib/stage-meta.ts` (`nextStageId`, `STAGE_META`), and `priorityColor` for the flag colours.

**Storage**: none new. `fields` stays in the saved section order for compatibility, but the list is now pinned under the title (research R10).
**Testing**:
- a pure check in `scripts/sheet-lab/pure.mjs` for the new registry (`taskProps.ts`);
- a running-app check, `scripts/spreadsheet-lab/realapp/task-panel-fields.cjs`;
- type check and build;
- `npm run lab:sheet` (no new failures beyond the 17 already failing on main);
- the existing running-app checks.

**Target Platform**: web, desktop and phone, in English and Arabic.
**Project Type**: a single Next.js web app.
**Performance Goals**: no extra requests or renders. The same data renders in fewer rows.
**Constraints**:
- FR-007: behaviour is unchanged.
- Constitution I: colours come from tokens. Flag colours come from `priorityColor`, and the note uses the warning tokens.
- Constitution III: permissions are unchanged.

**Scale/Scope**:
- `TaskModal.tsx`: a large edit in place, mostly removals.
- New `taskProps.ts` and `TaskPeople.tsx` (the people group and card).
- `PanelFields.tsx`: a small export for "required for the next stage".
- `SpaceSettings.tsx`: one filter.
- `globals.css`: `.fx-tp-*` classes.
- `messages/en.json` and `messages/ar.json`: about 15 strings.
- Two checks.

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Header, list, note and menus use the existing tokens and `priorityColor`; there are no literal colours in new components. Existing literals in moved code are replaced as they move. | ✅ planned |
| II. Workflow Integrity | Stage changes go through the same menu handler, including the required-from refusal and `REQUIRED_EVENT`. Auto due dates and "Reset to auto" are unchanged. Removing the next-step button removes no rule. | ✅ |
| III. Role-Based Access | `canEdit` and the brand switch-offs (`on('priorities')`, `FIELD_FEATURE`) gate the flag, the brand icon, People, rows and "Add a field", as they gate today's rows. Read-only people see values with no affordance. | ✅ planned |
| IV. Design-Driven Development | `design/031-unified-task-fields-v6.html` is approved. | ✅ approved 2 Dec 2026 |
| V. Cultural UX | The title row, the quiet line and the list mirror in Arabic. Every new string is in EN and AR, with Arabic dates. | ✅ planned |
| VI. State Architecture | `justAdded`, the menus and the people card are page state, cleared when the panel closes. Nothing new is persisted. | ✅ |

No violations. Re-checked after Phase 1: unchanged.

## Project Structure

### Documentation (this feature)
```text
specs/031-unified-task-fields/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/ui.md
└── checklists/requirements.md
```

### Source Code (repository root)
```text
src/components/kanban/taskProps.ts        # NEW pure registry: place, order, filled, addable, needed
src/components/kanban/TaskPeople.tsx      # NEW people group (owner ★ | assignees, lead 1) + edit card
src/components/kanban/TaskModal.tsx       # title row, quiet line, details list, Add menu, note, facts; grid + Fields card + next-step button removed
src/components/fields/PanelFields.tsx     # export neededFor(task, stage): required fields still empty
src/components/spaces/SpaceSettings.tsx   # section-order list leaves out `fields` (it is part of the header now)
src/app/globals.css                       # .fx-tp-title, .fx-tp-flag, .fx-tp-brand, .fx-tp-quiet, .fx-tp-list, .fx-tp-add, .fx-tp-need, .fx-tp-shows, .fx-tp-facts, .fx-tp-people
messages/en.json, messages/ar.json        # taskPanel.*
scripts/sheet-lab/pure.mjs (+ pure-entry.ts)               # registry checks
scripts/spreadsheet-lab/realapp/task-panel-fields.cjs      # NEW running-app check
HANDOVER.md                               # §7.zh note
```

**Structure decision**: keep the panel in `TaskModal`. Put the logic for which property shows where, and when, in a pure module that can be tested without a browser. Give the people group its own component, because it combines two existing pickers.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R10 cover where each of today's rows goes; the filled rule; Add-a-field behaviour; the needed-next rule and the refused move; the people card; the brand icon editor; the priority flag; the facts line; phone layout; and section order (the list is pinned under the title, and `fields` leaves the Space reorder list).
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks`.

## Complexity Tracking

None. The change mostly removes UI (a grid, a card, a button, group headings and "Empty" rows) and reuses every existing editor.
