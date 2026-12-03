# Implementation Plan: Fast moves between Spaces, folders and brands

**Branch**: `claude/nice-noether-x4rgei` (spec folder `034-fast-navigation`) | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/034-fast-navigation/spec.md`
**Design**: `design/034-fast-navigation.html` (loading frames, the panel while its detail loads), ✅ approved by the owner (2 Dec 2026). The data changes need no design.

## Summary

Every click between Spaces, folders and brands downloads the whole workspace: 2.1 MB at 420 tasks. That covers every task's comments, description, attachments and repeated brand and people records. The page shows nothing until all of it has arrived and rendered. With a realistic connection that takes 1–4 s, and the brand Board takes 2.5 s to draw its 315 cards.

The fix keeps the app's architecture (server-loaded data, constitution §VI). It makes each click do far less, and answer at once:

1. **Send cards, not tasks** (R3). Boards carry a slim task: no comments (a count), no description, attachments as a count plus links, brand and people by id. About −70 % of the bytes.
2. **Load only the page's tasks** (R4). `loadBoardData` takes a scope (Space, Space × brand, brand, me) and loads those tasks plus their linked tasks.
3. **Task detail on open** (R5). `loadTaskDetail` brings the description, comments and files when the panel opens. Hovering a card starts it early.
4. **Answer every click at once** (R6). A `loading.tsx` frame on each Space, folder, brand, My tasks and Home route. Next prefetches it, so the header and an outline show within 0.1 s.
5. **Reuse the last minute's pages** (R7). `staleTimes.dynamic: 60`. The SPD-05 pulse keeps them fresh.
6. **Draw long columns in chunks** (R9). 30 cards a column, more on scroll.
7. **Less server work** (R10):
   - shared lists cached by change number;
   - the theme sync only after a change;
   - three indexes.

**Expected result** on the 420-task copy, throttled:

| Measure | Today | Target |
|---|---|---|
| Space click: frame | – | 0.1 s |
| Space click: cards | 1–4 s | ≤ 0.6 s |
| Revisit within 60 s | 1–4 s | ≤ 0.15 s |
| Data per click | 2.1 MB | ≤ 400 KB |
| Brand Board | 2.5 s | ≤ 1 s |

The ClickUp-style browser copy of the workspace (R8) is held back as the next step, if these targets aren't met.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router; this version's guides in `node_modules/next/dist/docs/`), Prisma 5.22, PostgreSQL

**Primary Dependencies** (all existing):

| Change | Where |
|---|---|
| Slim card task | `src/lib/board-data.ts` (task `include`), `src/lib/mappers.ts` (`mapTask` slim mode), `src/types/index.ts` (`Task` splits into `CardTask` and `TaskDetail`), readers: `TaskCard.tsx`, `KanbanBoard.tsx` (`commentFor`), `TaskModal.tsx`, `src/lib/home-metrics.ts`, `FilesCell.tsx`, `ContentGrid.tsx`, every `task.brand` / `task.task_owner` / `task.assignee` reader |
| Scoped loading | `loadBoardData(member, { scope })`; routes `src/app/(app)/spaces/[key]/page.tsx`, `spaces/[key]/[brandId]/page.tsx`, `brands/[brandId]/[[...folder]]/page.tsx`, `me/page.tsx`; `SpacePage`, `BrandPage` and `MyTasks` keep filtering as today (they get fewer tasks) |
| Task detail | NEW `src/actions/task-detail.ts` (`loadTaskDetail`); `TaskModal.tsx` (placeholder, merge); `KanbanBoard.tsx` and `TaskCard.tsx` (hover prefetch, like SPD-04's `preloadPanel`) |
| Loading frames | NEW `loading.tsx` in the 5 routes; NEW `src/components/views/PageFrame.tsx` (header, tabs and outline, shared with `ViewHost`'s header classes); `globals.css` (`.fx-skel-*`) |
| Client cache | `next.config.ts` (`experimental.staleTimes.dynamic: 60`); `NotifyProvider` / `KanbanBoard` change-number refresh (unchanged, SPD-05) |
| Chunked columns | `src/components/kanban/KanbanColumn.tsx` (30 + sentinel), drag hover loads the rest |
| Server | `src/lib/board-data.ts` (shared-lists memo by `changeVersion()`), `src/lib/content-rows-server.ts` (`syncContentSheet` once per change number), `prisma/schema.prisma` (3 `@@index`) |

**Storage**: no new tables or columns. Three indexes: `task_comments(task_id)`, `task_attachments(task_id)`, `tasks(brand_id)`.

**Testing**:
- NEW `scripts/perf/nav-speed.cjs`: timing and bytes per click, throttled, against the targets;
- NEW `scripts/perf/scale-copy.sh`: builds the 420-task copy (`momentum_scale`) and runs a second server on it;
- NEW running-app check `scripts/spreadsheet-lab/realapp/fast-nav.cjs`:
  - the frame shows within 0.1 s;
  - pages carry only their tasks, with no comments or descriptions in the payload;
  - the panel loads its detail;
  - comment links, the Inbox and the cover still work;
- regressions:
  - `npm run lab:sheet` (no new failures);
  - spaces-lab scenarios (including `scenarios-speed.cjs`);
  - `task-panel-fields.cjs`, `campaign-owner-fields.cjs`, `format-audit.cjs`, `all-sheets-look.cjs`.

**Target Platform**: web, desktop and phone, in English and Arabic.
**Project Type**: a single Next.js web app, one Node process on Cranl with its own Postgres.
**Performance Goals**: SC-001 to SC-005 in the spec.
**Constraints**:
- constitution §VI: data stays server-loaded, and nothing goes into Zustand or localStorage;
- §III: access is checked before any scoped load and in `loadTaskDetail`;
- §IV: the loading frames are built only after the design is approved;
- FR-009: no behaviour changes.

**Scale/Scope**:
- about 25 files;
- no schema columns, 3 indexes;
- about 4 strings.

## Constitution Check

| Principle | Gate | Status |
|---|---|---|
| I. Design System Fidelity | Loading outlines use existing tokens (`--line`, `--surface-2`, …) and the one-row header classes. No new colour literals. | ✅ planned |
| II. Workflow Integrity | No stage, move or required-field rule changes. Moves still run their server checks. Only what is *sent* to the page changes. | ✅ |
| III. Role-Based Access | A Space or brand is checked before its tasks load (today's checks run first). `loadTaskDetail` uses the panel's read check. A scoped page never includes tasks of a Space the member can't open. | ✅ planned |
| IV. Design-Driven Development | The loading frames and the panel placeholder are new UI → `design/034-fast-navigation.html`, approved before T-UI tasks. | ✅ approved 2 Dec 2026 |
| V. Cultural UX | The frames mirror in Arabic. Screen-reader "Loading …" strings in EN and AR. | ✅ planned |
| VI. State Architecture | Data is still read in server components (`loadBoardData`) and server actions (`loadTaskDetail`). The client cache is Next's own router cache. The in-process memo is server-side. No Zustand or localStorage data. | ✅ |

No violations. The deferred browser-side workspace copy (R8) would need a §VI amendment, which is why it isn't in this plan.

## Project Structure

### Documentation (this feature)

```text
specs/034-fast-navigation/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/routes.md · contracts/ui.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
next.config.ts                                   # experimental.staleTimes.dynamic: 60
prisma/schema.prisma                             # @@index task_comments(task_id), task_attachments(task_id), tasks(brand_id)
src/types/index.ts                               # CardTask (slim) + TaskDetail; Task = CardTask & Partial<TaskDetail> while readers move
src/lib/board-data.ts                            # scope; slim include; shared-lists memo by changeVersion()
src/lib/mappers.ts                               # mapTask slim mode: counts, ids, link attachments
src/lib/content-rows-server.ts                   # syncContentSheet at most once per change number
src/lib/home-metrics.ts                          # mentions from a server count, not comments[]
src/actions/task-detail.ts                       # NEW loadTaskDetail(taskId)
src/app/(app)/spaces/[key]/page.tsx              # scope { space }
src/app/(app)/spaces/[key]/[brandId]/page.tsx    # scope { space, brand }
src/app/(app)/brands/[brandId]/[[...folder]]/page.tsx  # scope { brand }
src/app/(app)/me/page.tsx                        # scope { me }
src/app/(app)/{spaces/[key],spaces/[key]/[brandId],brands/[brandId]/[[...folder]],me,home}/loading.tsx   # NEW frames
src/components/views/PageFrame.tsx               # NEW header, tabs and outline (from the design)
src/components/kanban/TaskModal.tsx              # detail placeholder and merge
src/components/kanban/TaskCard.tsx, KanbanBoard.tsx, KanbanColumn.tsx   # counts, hover prefetch, chunked columns
src/components/sheet/FilesCell.tsx, src/components/content/ContentGrid.tsx   # link attachments
src/app/globals.css                              # .fx-skel-*
messages/en.json, messages/ar.json               # loading.* (screen readers)
scripts/perf/nav-speed.cjs, scripts/perf/scale-copy.sh   # NEW measuring tools
scripts/spreadsheet-lab/realapp/fast-nav.cjs     # NEW running-app check
```

**Structure decision**: keep one loader (`loadBoardData`) with a scope argument. Don't add a loader per page. Every page then keeps the same `BoardData` shape and its components don't change, except the readers of the dropped fields.

## Delivery order

Each step is measured with `nav-speed.cjs` and can ship alone:

1. **Server and data**: R10, R3, R4, R5. These are the biggest win, with no UI change.
2. **Client cache**: R7. A config change.
3. **Chunked columns**: R9. Brand Board.
4. **Loading frames**: R6, after design approval.

## Phases

- **Phase 0, Research** ([research.md](./research.md)): R1–R10, with measurements.
- **Phase 1, Design** ([data-model.md](./data-model.md), [contracts/routes.md](./contracts/routes.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)).
- **Phase 2, Tasks**: `/speckit-tasks`.

## Complexity Tracking

None. The type split (`CardTask` and `TaskDetail`) touches many readers, but the compiler finds every one, so none is missed.
