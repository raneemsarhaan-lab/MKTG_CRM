# Tasks: A copy of the workspace kept in the browser

**Input**: `specs/036-workspace-copy/` (spec.md, plan.md, research.md)
**Tests**: the spec asks for proof that pages built from the copy match the server's (SC-005), so the equality check comes before the pages switch.

## Phase 1: Setup

- [X] T001 Read this Next version's guides on cookies in pages and route handlers (`node_modules/next/dist/docs/`) and note anything that differs from what the plan assumes, in research.md

## Phase 2: Foundational (blocks every story)

- [X] T002 Move the scope rule out of `src/lib/board-data.ts` into a pure `scopeTaskIds(scope, memberId, rows)` in `src/lib/workspace/scope.ts`; `scopedTaskIds` in board-data.ts reads its rows from Postgres and calls it — *Done differently*: the server keeps its SQL rule (fast, no full read); `scope.ts` is a pure copy of it, and `copy-equal.ts` proves the two agree on every page.
- [X] T003 [P] Split board data into pieces and back, with fingerprints, in `src/lib/workspace/pieces.ts` (R1, R2)
- [X] T004 `assembleBoard(copy, scope, memberId, at)` in `src/lib/workspace/assemble.ts`: the same keys, order, narrowed lists, packed Space rows and task index as `loadBoardData` (R4)
- [X] T005 Equality check `scripts/spaces-lab/copy-equal.ts`: for every Space, Space × brand, brand, "No brand" and My tasks, for an admin and a user, `assembleBoard(split(loadBoardData(all)))` equals `loadBoardData(scope)`; wired into `npm run lab:spaces`

**Checkpoint**: the copy can rebuild every page's data exactly.

## Phase 3: US1 + US2 — pages from the copy, opening without a download (P1) 🎯 MVP

- [X] T006 [US1] Server side in `src/lib/workspace/server.ts`: release id (R5), the copy key (R3), the member's workspace build kept per key, the last 10 fingerprint lists per member, `pageData(member, scope)` (R4)
- [X] T007 [US1] `POST /api/workspace/sync` in `src/app/api/workspace/sync/route.ts`: from a change key or a fingerprint list, the changed pieces, the gone ids, the new key; a full copy when the browser has none; signed-in members only
- [X] T008 [US1] Browser copy in `src/lib/workspace/client.ts`: memory, IndexedDB (R6), sync with the pulse and with page keys (R3), the cookie, wipe on member or release change; any failure means "no copy"
- [X] T009 [US1] `useBoardFromCopy` in `src/components/views/useBoardFromCopy.ts`: server data as is (and a copy made in the background, once the page is idle); copy mode builds the page from the copy, re-builds when the copy changes, shows the outline while reading, and falls back to a server load when the copy can't be used
- [X] T010 [US1] `SpacePage`, `BrandPage`, `MyTasksPage`, `MyTasks` become wrappers over their `…View`; the four page routes call `pageData`

**Checkpoint**: with a copy, clicks and full loads carry no task data; without one, everything is as before.

## Phase 4: US3 — changes still show at once (P1)

- [X] T011 [US3] Realapp checks `scripts/spaces-lab/realapp/scenarios-036.cjs`: copy mode carries no tasks; a colleague's move, rename, sheet value, new task and deleted task show within 6 s; the member's own move shows at once and stays; a refresh shows the same page

## Phase 5: US4 — the copy goes away with the person (P1)

- [X] T012 [US4] `logout()` deletes the database and cookie; `/api/logout` clears the cookie and sends `Clear-Site-Data: "storage"` (R7)
- [X] T013 [US4] Realapp checks: after sign-out the database is gone; another member signing in never sees the first member's copy; a hidden Space is still "not found" in copy mode

## Phase 6: Polish

- [X] T014 Measure with `scripts/perf/nav-speed.cjs` (SC-001, SC-002, SC-003); if the frame misses, draw the cards one frame after the page frame (R8) — frame deferred as R8 says; SC-001 partly met (research "Results")
- [X] T015 Full checks: `lab:sheet` (no new failures), `lab:spaces`, fast-nav, task-panel-fields, context-menu, spaces realapp suites; record results and measurements in research.md and HANDOVER

## Phase 7: Follow-up — the frame for pages first loaded with their tasks (6 Dec 2026)

- [X] T016 Time the frame in the page in `scripts/perf/nav-speed.cjs` (click event to the first animation frame with the outline or the new address), and keep the driver's own time beside it
- [X] T017 Once the copy is saved, fetch again the page that came with its tasks, held while the member is busy (`startCopy` resolves when saved; `whenIdle` in `src/components/views/useBoardFromCopy.ts`); a view already showing a board is not sent back to its outline (research R8, follow-up)
- [X] T018 Realapp check `036-first-page-leaves-the-router` in `scripts/spaces-lab/realapp/scenarios-036.cjs`; re-measure SC-001 and re-run the suites (research "Results")

## Dependencies

- T002–T004 before T005; T005 before T010.
- T006 before T007; T007 before T008; T008 before T009; T009 before T010.
- T011–T013 after T010. T014–T015 last.
