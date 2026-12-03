# Tasks: Fast moves between Spaces, folders and brands

**Input**: `specs/034-fast-navigation/`:
- spec, plan, research R1–R10, data model;
- `contracts/routes.md`, `contracts/ui.md`;
- quickstart.

**Design**: `design/034-fast-navigation.html`, ✅ approved by the owner (2 Dec 2026).

**Tests**: requested by the quickstart:
- the speed tool `scripts/perf/nav-speed.cjs`, which already exists, run with `TARGETS=1` on the 420-task copy;
- a new running-app check, `scripts/spreadsheet-lab/realapp/fast-nav.cjs`;
- the regression checks listed in T040.

Stories (spec.md):
- US1: switching Spaces feels instant (P1);
- US2: folders and brands open as fast as a Space (P1);
- US3: the task panel stays complete (P1);
- US4: a click always answers (P2).

**Rule for every task**: FR-009 applies. Nothing a person can do today may change. Run `npx tsc --noEmit` after each task that changes types.

## Phase 1: Setup

- [X] T001 Write the running-app check skeleton `scripts/spreadsheet-lab/realapp/fast-nav.cjs`.
  - Follow `task-panel-fields.cjs`:
    - log in the lab admin from the database (`access='admin'`, oldest with a password);
    - use the lab password;
    - take the base URL from argv;
    - use `executablePath: '/opt/pw-browsers/chromium'`.
  - Helper `pageData(page, url)`: navigate there with a client click from the sidebar. Return the RSC response body (`waitForResponse` on a URL containing `_rsc=`) as text.
  - Helper `taskIdsIn(text)`: extract the task ids, i.e. the UUIDs that follow `"id":"` inside `initialTasks`.
  - Each story's tasks add their own assertions (T013, T021, T031, T037).
  - End with `N passed, M failed`, and exit 1 on failure.
- [X] T002 [P] In `prisma/schema.prisma`, add the indexes `@@index([task_id])` on the `TaskComment` model (`task_comments`) and the `TaskAttachment` model (`task_attachments`), and `@@index([brand_id])` on `Task`.
  - Apply them to the lab DB: `DATABASE_URL=… npx prisma db push`.
  - Check with `\di` that `task_comments_task_id_idx`, `task_attachments_task_id_idx` and `tasks_brand_id_idx` exist (research R10).
- [X] T003 [P] Record the baseline. Build the copy with `bash scripts/perf/scale-copy.sh serve`, then run `THROTTLE=1 … node scripts/perf/nav-speed.cjs` (see quickstart §2). Paste the output under a "Baseline" heading at the end of `specs/034-fast-navigation/research.md`.

## Phase 2: Foundational (blocks every story)

- [X] T004 Add the scope type to `src/lib/board-data.ts`:
  - `export type BoardScope = 'all' | { space: string; brand?: string } | { brand: string | null } | { me: true }`;
  - `loadBoardData(member, opts: { withTasks?: boolean; scope?: BoardScope } = {})`, defaulting to `'all'`.
  - In this task, only thread the option through and return `scope` on the result (`data.scope`). Behaviour is unchanged.
- [X] T005 In `src/lib/board-data.ts`, add the task filter for a scope, `scopeWhere(scope, memberId)`, and its linked-task expansion (data-model "BoardData scope"):
  1. Query the scope's task ids:
     - Space: `task_spaces.space_id`;
     - Space plus brand: also `brand_id`;
     - brand: `brand_id`, where `null` stands for `/brands/none`;
     - me: `task_owner_id`, `assignee_id`, `task_assignees.member_id` and `task_followers.member_id`.
  2. Add the linked ids:
     - `content_task_id` of those tasks;
     - tasks whose `content_task_id` is in the set;
     - `parent_task_id` of those tasks.
  3. Load the tasks with `where: { id: { in: ids } }`.
  4. Narrow to the loaded ids: `taskSpaces`, `fieldValues`, `sheetValues`, `taskSpaceStages`, `rowHeights` and `snoozes`.
  - `'all'` keeps today's queries exactly.
- [X] T006 In `src/lib/board-data.ts`, move the shared lists into `sharedLists()`:
  - the lists: members, brands, content types, SLA, Spaces, Space members, workspace settings, Space stages, task fields, type fields, milestones, tags and templates;
  - memoise them in a module-level `{ version, value, at }` keyed by `await changeVersion()` (`src/lib/change-version.ts`);
  - reuse the value while the version string is unchanged and not null, and re-read it when the version is null or older than 60 s;
  - the queries stay the same; `loadBoardData` reads from it (research R10).
- [X] T007 In `src/lib/content-rows-server.ts`, make `syncContentSheet` skip when it already ran for the current `changeVersion()`:
  - keep a module-level `lastSyncedVersion`;
  - if the version is null, run as today.
  - `loadBoardData` keeps calling it, so the call becomes free when nothing changed (research R10).
- [X] T008 Create `src/lib/board-hydrate.ts` (pure, client-safe): `hydrateBoard<T extends BoardData>(data: T): T`.
  - For every task in `data.initialTasks`, set `brand` (from `data.brands` by `brand_id`) and `task_owner` / `assignee` (from `data.members` by id), but only when the field is missing.
  - Return the same object shape, memoised per `data` object with a `WeakMap`.
  - Readers that use `task.brand.*`, `task.task_owner.*` or `task.assignee.*` keep working once T023 stops sending those objects (research R3).
- [X] T009 Call `hydrateBoard` once where board data enters the browser, using `const data = useMemo(() => hydrateBoard(props.data), [props.data])` (or the same applied to the spread props):
  - `SpacePage` (`src/components/views/SpacePage.tsx`);
  - `BrandPage` (`src/components/views/BrandPage.tsx`);
  - `MyTasks` (`src/components/me/MyTasks.tsx`);
  - `MyTasksPage` (`src/components/mytasks/MyTasksPage.tsx`);
  - the `KanbanBoard` prop entry (`src/components/kanban/KanbanBoard.tsx`, on `initialTasks`).
  - Add a pure check `board-hydrate` to `scripts/sheet-lab/pure.mjs` (via `scripts/sheet-lab/pure-entry.ts`). It checks that a task without `brand` gets its brand object by id, and that an existing `brand` is left alone.

**Checkpoint**: type check and build pass, and every page looks and works as before (`scope` is still `'all'` everywhere).

## Phase 3: US1 — switching Spaces feels instant (P1) 🎯 MVP

**Goal**: A Space page carries only its Space's tasks. Going back to a Space within 60 s is instant. A click on a Space shows its frame at once.
**Independent test**: On the 420-task copy, throttled: Content → Design → Content. Check the page data size and times with `nav-speed.cjs`; a revisit triggers no `_rsc` request (quickstart).

- [X] T010 [US1] In `src/app/(app)/spaces/[key]/page.tsx`, run the access check first, then load with the Space's scope:
  1. call `loadBoardData(member, { scope: { space: space.id } })` *after* the Space and access check;
  2. read the Space list for the check from `sharedLists()` (T006), so a refused member never triggers a task load.
  - Keep `notFound()` exactly as today.
- [X] T011 [US1] (Done with three additions: a workspace task index (`taskIndex`, ~150 bytes a task) for link pickers, media links and linked names; `useWithOpenTask`, which fetches a task opened from another Space (`loadBoardTasks`) and merges it into the page; and the board's "task is gone" check reading the index.) Check that `SpacePage` (`src/components/views/SpacePage.tsx`) still shows exactly what it showed:
  - its `scope` filter and `shown` set work on the smaller data;
  - the media link chips (`link={{ spaceId, media: viewTasks(data) }}`) find linked media tasks, because T005 loads them;
  - the Content sheet's themes and rows still list every piece (rows of tasks outside the Space aren't drawn today either).
  - Fix any place that assumed every task is present, for example a count of all tasks in a header.
- [X] T012 [US1] (Done, plus `useFreshOnShow`: a page shown from the browser's memory refreshes once if the change number moved since it was built; `changeVersion` travels with the page data.) In `next.config.ts`, add `experimental.staleTimes = { dynamic: 60 }` with a comment citing spec 034 R7.
  - Check that the SPD-05 change-number refresh (`KanbanBoard.tsx`, around line 1028) still calls `router.refresh()` when the number moves. That refresh updates the open page even when it came from the client cache.
- [X] T013 [US1] Add US1 assertions to `fast-nav.cjs`:
  - the Design page's data has only tasks whose ids are in `task_spaces` for Design, or are linked to one (the SQL check is inside the script);
  - a task in Content but not in Design is absent from the Design data;
  - Content → Design → Content within 60 s makes no `_rsc` request for the second Content visit;
  - a task renamed in SQL while Design is open shows its new name within 8 s (the SPD-05 path still works).
- [X] T014 [US1] (Done: numbers in research.md, "After spec 034".) Measure with `nav-speed.cjs` (throttled, on the 420-task copy).
  - Note the Space → Space numbers in `research.md` under "After US1".
  - The frame targets wait for US4. The cards target (≤ 0.6 s) may need US3; note what's left.

## Phase 4: US2 — folders and brands open as fast as a Space (P1)

**Goal**: A Space › Brand folder, a brand page and My tasks carry only their tasks. The brand Board draws 30 cards a column, and the rest as you scroll.
**Independent test**:
- open a Space › Brand folder and a brand page (Board, List, Calendar);
- check the data holds only their tasks;
- check the brand Board's first screen arrives within 1 s on the throttled copy.

- [X] T015 [P] [US2] In `src/app/(app)/spaces/[key]/[brandId]/page.tsx`, use `scope: { space: space.id, brand: brandId }` after the Space and brand checks (from `sharedLists()`).
- [X] T016 [P] [US2] In `src/app/(app)/brands/[brandId]/[[...folder]]/page.tsx`, use `scope: { brand: brandId === 'none' ? null : brandId }`.
  - Settings keeps `withTasks: false`.
  - The brand check reads `sharedLists()` first.
- [X] T017 [P] [US2] In `src/app/(app)/me/page.tsx` and `src/app/(app)/my-tasks/page.tsx`, use `scope: { me: true }`.
  - Check that `MyTasks` and `MyTasksPage` group the same tasks as before: owner, lead, assignee and follower.
- [X] T018 [US2] In `src/components/views/BrandPage.tsx`, check the views still cover every brand task (Board, Sheet, Calendar, List, Workload, Assets) and the "all Spaces" grouping.
  - Fix any reader that needs tasks outside the brand.
- [X] T019 [US2] (Done. View pages have no board search box, so "search for the 40th card" is covered by the data-side filters; the chunk resets when the column's first card changes.) Chunked columns in `src/components/kanban/KanbanColumn.tsx` (research R9, design §2):
  - **First render**: draw the first `CHUNK = 30` sorted cards.
  - **Sentinel**: a `<li className="fx-col-more" data-col-more aria-hidden>` with "Loading more…" (`loading.more`) sits at the end. An `IntersectionObserver` (rootMargin `400px`) adds 30 more each time it shows.
  - **Kept as is**:
    - the head count (it uses all of `sortedTasks`);
    - the SPD-09 fold of done columns (apply it first, then chunk what's shown);
    - multi-select across the column: a Shift-range that reaches past the drawn cards draws the whole column first.
  - **Drag**: when a dragged card hovers within 80 px of a column's end, draw the whole column (dnd-kit `onDragOver` in `KanbanBoard.tsx`, or a `useDroppable` `isOver` in the column).
  - **Reset**: back to 30 when the board's filters or sort change.
- [X] T020 [P] [US2] In `src/app/globals.css`, add `.fx-col-more` (quiet, centred, `var(--faint)`, 12 px).
  - In `messages/en.json` and `messages/ar.json`, add `loading.more` = "Loading more…" / "جارٍ تحميل المزيد…".
- [X] T021 [US2] Add US2 assertions to `fast-nav.cjs`:
  - the folder's data has only Content tasks of that brand, plus linked ones;
  - the brand page's data has only that brand's tasks (or `brand_id is null` for `/brands/none`);
  - My tasks' data has only the member's own, assigned or followed tasks, plus linked ones.
  - On the brand Board, seed 45 cards in one column (cleaned up after) and check:
    - 30 are drawn and the head says 45;
    - scrolling to the end draws 45;
    - search for the 40th card's name finds it;
    - dragging the 40th card to another column works.
- [X] T022 [US2] (Done: numbers in research.md; brand Board still ~2.1 s on a full load.) Measure with `nav-speed.cjs` and note "After US2" in `research.md`.
  - Target: the brand Board's full load ≤ 1.0 s (SC-003).

## Phase 5: US3 — the task panel stays complete, with slim cards (P1)

**Goal**: Board data carries slim cards (no comments, descriptions or attachment bodies, and no repeated brand or people). The panel loads its detail on open.
**Independent test**:
- the page data has no comment bodies or descriptions;
- the panel shows its header at once and the description, comments and files within 0.3 s;
- comment counts, covers, the Inbox and `?task=…&comment=…` links work (quickstart).

- [X] T023 [US3] In `src/types/index.ts`:
  - add `TaskDetail` (data model): `id`, `description`, `description_mentions`, `comments` (with authors and reactions, as today), `attachments`, `subtasks`, `updated_at`;
  - add the card fields to `Task`: `comment_count: number`, `mentions_me_unread: number`, `attachment_count: number`, and `links: { id, url, filename, link_role, content_type }[]`.
- [X] T024 [US3] (Done with two changes: attachments stay on cards, unchanged — 4 % of the bytes, and the card's cover video, file count and link de-duplication read them; `mentions_me_unread` is not needed — no card or view reads mentions.) In `src/lib/board-data.ts`, slim the task query (research R3):
  - **Drop** from the `include`: `brand`, `task_owner`, `assignee` and `comments`.
  - **Attachments**: select only rows with a `link_role` (`where: { link_role: { not: null } }`).
  - **Counts**: add `_count: { select: { comments: true, attachments: true } }`.
  - **Description**: omit it with `omit` (Prisma 5.22 `omitApi`, or an explicit `select` of every other column).
  - **Unread mentions**: one grouped query of the member's unread mentions per task: `task_comments` whose `mentions` contain the member, minus `mentionRead`.
  - **`mapTask`**: in `src/lib/mappers.ts`, add a slim mode that sets `comment_count`, `attachment_count`, `links` and `mentions_me_unread`, and leaves `description`, `comments` and `attachments` undefined.
  - `scope: 'all'` (the `/board` route) gets the slim cards too.
- [X] T025 [US3] Create `src/actions/task-detail.ts` with `'use server'` and `loadTaskDetail(taskId)` (`contracts/routes.md`).
  - **Access**: the same read check the panel's other reads use. Sign-in is required, and the task must be in a Space or brand the member can see. Reuse the helper `src/actions/tasks.ts` uses for opening a task, or `mayEditTask`'s read part.
  - **Reads**: one task row, plus comments with author and reactions in today's order, attachments selected as today without `data`, and subtasks. All are mapped with the existing `mapComment` and `mapAttachment`.
  - **Returns** `{ success: true; detail }`, or `{ success: false; error: 'not_found' | 'not_authorized' }`.
- [X] T026 [US3] Create `src/components/kanban/useTaskDetail.ts`:
  - **Cache**: a module-level `Map<taskId, { at, detail }>`.
  - **API**: `prefetchTaskDetail(id)`, which starts the request and dedupes; `useTaskDetail(task)` returns `{ detail, loading }`, preferring a cached detail whose `updated_at` ≥ the card's.
  - **Updates**: `setTaskDetail(id, patch)` updates the cache after the panel's own edits (comment added, description saved, file added or removed).
  - **Invalidation**: drop the cache entry when the card's `updated_at` moves (from a refresh).
- [X] T027 [US3] In `src/components/kanban/TaskModal.tsx`, read the description, comments and attachments from `useTaskDetail(task)` instead of `task.description`, `task.comments` and `task.attachments`.
  - **While loading** (design §3):
    - the description area shows two `.fx-skel` lines with `[data-tp-detail-loading]`;
    - Activity shows "Loading comments…" (`loading.comments`);
    - the attachments show one grey row;
    - the Activity tab's count uses `task.comment_count` until the detail arrives.
  - **After an edit**: every place that today updates `task.comments`, `task.description` or `task.attachments` locally (optimistic adds, deletes, reactions, description save, uploads, pending deletes) also calls `setTaskDetail`.
  - **Deep links**: `?comment=` scrolling waits for the detail.
- [X] T028 [US3] (Done: only the card's comment count and the board's comment-link check read board comments; attachments are unchanged.) Update the remaining readers of the dropped fields:
  - `TaskCard.tsx`: the comment count reads `task.comment_count`; the attachment and cover indicators read `attachment_count` and the cover fields;
  - `KanbanBoard.tsx`, the `commentFor` check around line 1122: fetch the detail with `prefetchTaskDetail` and check there;
  - `src/components/sheet/FilesCell.tsx` and `src/components/content/ContentGrid.tsx`: working doc and design links read `task.links`;
  - `src/lib/home-metrics.ts`: `activityItems` has no callers, so mark its `comments` and `attachments` optional and leave it;
  - `src/lib/inbox.ts` type only (`InboxTask`).
  - Use `npx tsc --noEmit` to list every reader of `.comments`, `.description` or `.attachments` on a board task, and fix each one.
- [X] T029 [US3] Start detail requests early:
  - in `src/components/kanban/TaskCard.tsx`, a pointer-enter or focus held 150 ms calls `prefetchTaskDetail(task.id)`, the same pattern as `warmTaskPanel`;
  - in `KanbanBoard.tsx`, a `?task=` deep link calls it on mount, next to `warmTaskPanel`;
  - in `src/components/views/TaskPanel.tsx`, call it when a task is selected.
- [X] T030 [P] [US3] Add the strings and styles:
  - `loading.comments` = "Loading comments…" / "جارٍ تحميل التعليقات…" in `messages/en.json` and `messages/ar.json`;
  - in `src/app/globals.css`, the `.fx-skel` shimmer (tokens only, with a `prefers-reduced-motion` stop), shared with US4.
- [X] T031 [US3] Add US3 assertions to `fast-nav.cjs`:
  - the Content page's data contains no comment `body` text from the seeded comment and no task `description` text;
  - a card with 2 comments shows "2";
  - opening it shows `[data-tp-title]` at once, and the comment text within 1 s;
  - posting a comment shows it at once and raises the card's count;
  - `/spaces/content?task=<id>&comment=<cid>` scrolls to that comment;
  - the Inbox's mention count is unchanged;
  - a viewer without access gets `not_authorized` from `loadTaskDetail`, called through a hidden test hook or by checking the action's result in the page.
  - Then run `task-panel-fields.cjs` and `campaign-owner-fields.cjs`, which must still pass.
- [X] T032 [US3] (Done: Space page HTML 0.69–1.33 MB, from 2.6–2.9 MB; see research.md.) Measure with `nav-speed.cjs` and note "After US3" in `research.md`.
  - Targets: Space page HTML ≤ 600 KB (SC-002) and cards ≤ 0.6 s (SC-001).

## Phase 6: US4 — a click always answers (P2)

**Goal**: Every Space, folder, brand, My tasks and Home click shows its frame within 0.1 s (design §1, §4).
**Independent test**: Click between pages on the throttled copy. `[data-page-frame]` appears within 0.1 s, the sidebar stays, the frame mirrors in Arabic, and a second click during loading goes to the second page.

- [X] T033 [US4] In `src/components/shared/AppShell.tsx`, provide the nav tree (the `tree` prop) through a new `NavTreeContext`, exported from `src/components/shared/nav-tree-context.ts`, so loading frames can name the page without a request.
- [X] T034 [US4] Create `src/components/views/PageFrame.tsx`, a client component, from `design/034-fast-navigation.html` §1 and §4:
  - **Name**: `useParams()` plus `NavTreeContext` give the Space, Space › brand or brand name; My tasks and Home use their own titles.
  - **Header**: the one-row header with the name and the view tabs (Board · Sheet · Calendar · List), using `ViewHost`'s `fx-sh1` header classes.
  - **Outline by kind**:
    - `kind="board"`: 5 `.fx-skel` columns of 1–3 card blocks;
    - `kind="sheet"`: a letters band and 12 rows;
    - `kind="home"`: 3 blocks.
  - **Root**: `[data-page-frame]` with `aria-busy="true"`, and `role="status"` with a visually hidden `loading.page` "Loading {name}…".
  - Mirrors in RTL.
- [X] T035 [US4] Add a `loading.tsx` rendering `<PageFrame kind=… />` in each route:
  - `src/app/(app)/spaces/[key]/` (board);
  - `src/app/(app)/spaces/[key]/[brandId]/` (board);
  - `src/app/(app)/brands/[brandId]/[[...folder]]/` (board);
  - `src/app/(app)/me/` (sheet);
  - `src/app/(app)/my-tasks/` (sheet);
  - `src/app/(app)/home/` (home).
  - Check against `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md` that the sidebar layout stays mounted and that navigation can be interrupted.
- [X] T036 [P] [US4] Add the strings `loading.page` = "Loading {name}…" / "جارٍ تحميل {name}…" in `messages/en.json` and `messages/ar.json`.
  - Add the `.fx-page-frame` layout CSS in `src/app/globals.css` (tokens only; reuses `.fx-skel` from T030).
- [X] T037 [US4] Add US4 assertions to `fast-nav.cjs`:
  - **Frame timing**: a sidebar click on Design shows `[data-page-frame]` within 100 ms. Measure from the click with `performance.now()` in the page, under the throttled setup, so the frame is visible.
  - **Frame content**:
    - the sidebar item is highlighted;
    - the frame names "Design";
    - in Arabic (locale switched for the test, then restored) the frame has `dir=rtl` and the right label.
  - **Interruption**: clicking Video while Design loads ends on Video.
  - **Clean finish**: no frame remains once the page is drawn.
- [X] T038 [US4] (Done: SC-001 to SC-003 are not all met — see "After spec 034" in research.md; stopped and raised with the owner, no architecture change.) Measure with `nav-speed.cjs TARGETS=1` and note "After US4" in `research.md`.
  - All of SC-001 to SC-003 should pass. If a target is still missed, write down which one and by how much, and stop. Raise R8 (the browser-side workspace copy) with the owner. Don't change the architecture without asking.

## Phase 7: Polish

- [X] T039 (Done: 92–179 ms per Space page, from about 300 ms; the Content Space, 355 of 420 tasks, stays above 120 ms.) Server time: run `loadBoardData` with the query-log probe on the copy (the approach in research R1) for the Space, folder, brand and me scopes.
  - Confirm about 10 queries per click once `sharedLists()` is warm, and a Space build of 120 ms or less (SC-004).
  - Note the numbers in `research.md`.
- [X] T040 Type check, then build with `DATABASE_URL=… npm run build`, then run:
  - `npm run lab:sheet`: no new failures beyond the 17 on main;
  - spaces-lab `run.cjs`: all pass except `023b-assignees` (lab data);
  - the running-app checks `fast-nav.cjs`, `task-panel-fields.cjs`, `campaign-owner-fields.cjs`, `format-audit.cjs`, `all-sheets-look.cjs` and `context-menu.cjs`.
  - **Done 3 Dec 2026.** Type check and build pass. `lab:sheet` 148/165 (the same 17 as main). spaces-lab 190/195; the 5 failures are lab data (`tasklink` ×2, `023b-assignees`), the filter menu covered by the button row, and the spec 028 / QA F29 Make-task conflict, all also on main. fast-nav 51/51, task-panel-fields 33/33, context-menu 22/22, format-audit passes. campaign-owner-fields (board drag) and all-sheets-look (group fold) fail the same way on a main build against the same lab data.
- [X] T041 Take before and after screenshots at 1440 × 900 and 390 × 844, in English and Arabic:
  - the Design frame mid-click;
  - a brand Board with "Loading more…";
  - the panel while it loads.
  - Put the `nav-speed` before and after table in the PR. Open the PR, and don't merge it until the owner says "merge".
- [X] T042 Add a HANDOVER §7.zj note in `HANDOVER.md` covering:
  - scopes and linked tasks;
  - slim cards and `hydrateBoard`;
  - `loadTaskDetail` and `useTaskDetail`;
  - `staleTimes`;
  - chunked columns;
  - `PageFrame` and `loading.tsx`;
  - `sharedLists()` and the `syncContentSheet` skip;
  - the three indexes;
  - `scripts/perf`, and how to re-measure.

## Dependencies

- T001 to T003 (setup) come first. T002 and T003 can run in parallel.
- Foundational T004 to T009 block every story. T004 → T005; T006 and T007 can run alongside T005; T008 → T009.
- **US1** (T010 to T014) needs Phase 2.
- **US2** (T015 to T022) needs Phase 2 and is independent of US1. T019 and T020 (chunked columns) don't depend on scoping.
- **US3** (T023 to T032) needs Phase 2, and especially T008 and T009 (hydration), before T024 drops the brand and people objects. Within US3: T023 → T024 → T025 and T026 → T027 → T028 → T029.
- **US4** (T033 to T038) is independent of the data stories. It shares `.fx-skel` with T030: do T030 first, or move `.fx-skel` into T036.
- Polish comes last.

## Parallel examples

- After Phase 2:
  - US1's T010 to T012;
  - US2's T015 to T017 (three different route files);
  - US4's T033 and T034.
- Inside US2: T019 and T020 (column chunking and its CSS and strings) run while T015 to T018 work on scoping.
- Inside US3: T025 (the server action) runs while T026 (the client cache) is written.

## Implementation strategy

1. **MVP** is Phase 2 plus US1: scoped Space pages and the 60 s client cache. This is the most common move (Space to Space), and nothing changes visually. Ship it and measure.
2. **Next**, US2 (folders, brands, chunked columns) and US3 (slim cards with the panel's detail). Most of the remaining bytes and the brand Board's drawing time go here.
3. **Last**, US4 (frames). With data already small, the frame covers the remaining fraction of a second and makes every click answer at once.

Each step is measured with `nav-speed.cjs` and noted in `research.md`. If US4 ends with a target still missed, stop and raise R8 with the owner.

Total: 42 tasks, plus 3, 3, 3, 2 and 3 in the follow-up phases below.

## Phase 8: Follow-up — draw a screen's worth of cards first

Profiling after the merge (3 Dec 2026) showed that what remains of a Space click is React drawing the Board, even when nothing is downloaded: at 4× CPU, 1.4 s of a 1.8 s click is script, mostly building ~180 cards (about 42 elements each). Layout and paint take about 0.3 s. Nothing changes on screen, so no new design is needed: the cards below the fold arrive a moment later, and "Loading more…" is already in the approved design.

- [X] T043 [US2] In `src/components/kanban/KanbanColumn.tsx`, draw `FIRST` (8) cards before the first paint instead of 30. 250 ms later, the rest of the first chunk follows `STEP` (4) cards at a time, while the browser is idle (`requestIdleCallback`), so a click never waits behind more than one small step. After that, 30 more cards are drawn each time the end of the column scrolls into view.
  - Tried first: a `startTransition` update to 30. It runs at the same priority as Next's own navigation, so the next click waited behind it.
- [X] T044 Re-measure with `nav-speed.cjs` on the 420-task copy and record the numbers in `research.md`.
- [X] T045 Re-run `fast-nav.cjs`, `campaign-owner-fields.cjs`, `context-menu.cjs` and the spaces-lab Board scenarios, and add the rule to the HANDOVER §7.zj table.

## Phase 9: Follow-up — leave empty task fields out of page data

After Phase 8, the Content Space page still carried 680 KB of page data. 510 KB of it was its tasks, and 203 KB of that (40%) was fields holding nothing: `null`, `''`, `false`, `[]` or `{}`. Nothing changes on screen, so no new design is needed.

- [X] T046 [US3] In `src/lib/board-hydrate.ts`, list each task field's empty value (`TASK_BLANKS`). `stripBlanks` leaves out a field that holds exactly that value, and any field set to `undefined`; `toViewTasks` in `src/lib/board-data.ts` applies it to every task it sends, including tasks fetched for the panel (`loadTasksByIds`). `hydrateTask` puts each missing field back in the browser (a fresh `[]` or `{}` for each task), so every reader sees the same task as before. A value in another empty form (`brand_id: null`, `due_date: ''`) still travels as it is.
- [X] T047 Add round-trip checks to `board-hydrate` in `scripts/sheet-lab/pure.mjs`: an empty task travels with only its id, name, status and owner; hydrating restores every field as it was; restored arrays are fresh for each task; a brand comes from the list, and an empty brand stays empty.
- [X] T048 Re-run `fast-nav.cjs`, `task-panel-fields.cjs`, `context-menu.cjs` and the spaces-lab subset (`board speed dates 022 027`), compare page sizes and clicks with main on the same data, and record the numbers in `research.md`.

## Phase 10: Follow-up — slimmer attachments and packed Space rows

After Phase 9, attachments were 60% of a Space page's task data (314 of 521 KB), and `taskSpaces` was the next largest item (80 KB). Nothing changes on screen, so no new design is needed.

- [X] T049 [US3] In `src/lib/board-hydrate.ts`, each attachment leaves out its `task_id` (always its own task's id) and its `size_bytes`, `content_type` and `link_role` when they hold null (`ATTACHMENT_BLANKS`); `hydrateTask` puts them back.
- [X] T050 [US1] `taskSpaces` travels packed: the task ids in order, with indexes into short lists of Spaces and of how each row was added (`packTaskSpaces` in `loadBoardData`). `useWithOpenTask` and `hydrateBoard` unpack it before anything reads it (`unpackTaskSpaces`), giving back the same rows in the same order.
- [X] T051 Add round-trip checks for both to `board-hydrate` in `scripts/sheet-lab/pure.mjs`. Re-run `fast-nav.cjs`, `task-panel-fields.cjs`, `context-menu.cjs` and the spaces-lab scenarios `board speed dates 021 022 024 026 027`, check a task's files on its card and in its panel, and record the sizes in `research.md`.

## Phase 11: Follow-up — messages in a script the browser keeps

Every full page load carried the whole message catalogue for its language inside the page (186 KB in English, 256 KB in Arabic), although nearly every section of it is used in the browser somewhere. Nothing changes on screen, so no new design is needed.

- [X] T052 [US1] In `src/app/layout.tsx`, the server's `NextIntlClientProvider` passes `messages={null}`, and `MessagesEn` / `MessagesAr` (`src/components/i18n/`) supply the catalogue from a script the browser keeps until the next deploy. Locale, time zone and formats still come from the server's provider.
- [X] T053 Check both languages render with no raw keys, switching language live (cookie and refresh) and back, and the page sizes against main. Re-run `fast-nav.cjs`, `task-panel-fields.cjs`, `context-menu.cjs` and the spaces-lab scenarios `board speed dates 021 022 027`, and record the numbers in `research.md`.

## Phase 12: Follow-up — less work per card when a Space is revisited

A Space revisited within a minute downloads nothing, yet still took 300–800 ms at 4× CPU. A profile mapped to the source showed the cards' own work. Each card counted its working days in stage one day at a time (about 300 steps on imported tasks), twice per draw, and wrote its dates from scratch. Nothing changes on screen.

- [X] T054 [US1] `businessDaysBetween` (`src/lib/utils.ts`) counts whole weeks at once and walks only the days left over. A check in `scripts/spaces-lab/pure.mjs` compares it with counting day by day over 3,000 random spans and six weekends. The Cairo date formatter is kept once made (`utils.ts`, `cairoToday` in `due-dates.ts`).
- [X] T055 [US1] `cardFacts` in `TaskCard.tsx` keeps each task's alert and due label until the task, the SLA table, the day or Cairo's date changes. `formatDay` keeps each written day, and the card menu formats its label once.
- [X] T056 Time 24 revisits per run on this change and on the commit before it, alternating, and record the medians in `research.md`. Re-run `lab:sheet`, `lab:spaces`, `fast-nav.cjs`, `task-panel-fields.cjs`, `context-menu.cjs` and the spaces-lab scenarios `board speed dates 021 022 024 026 027`.
