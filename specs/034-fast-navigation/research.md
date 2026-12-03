# Research: Fast moves between Spaces, folders and brands

All measurements were taken on 2 Dec 2026 with a production build (`next start`), Postgres on the same machine, and Chromium through Playwright. The tool is `scripts/perf/nav-speed.cjs`, and the scaled copy comes from `scripts/perf/scale-copy.sh`.

## R1. Baseline

**Decision**: use the scaled copy as the yardstick. It has 420 tasks and 1,355 comments. Measure it three ways: no throttling, a 40 ms / 9 Mbps connection, and a CPU 4× slower than this machine.

| Measure | 84 tasks (lab) | 420 tasks | 420 tasks, throttled |
|---|---|---|---|
| Server: build a Space page | 65–110 ms | 280–355 ms | – |
| HTML of a full page load | 0.5–0.86 MB | 2.6–3.2 MB | – |
| Data per client click | 267 KB | 2.15 MB | 2.15 MB |
| Content → Design | 110–170 ms | 380–580 ms | 1.0–1.1 s |
| Design → Content | 180–355 ms | 760–875 ms | 3.1–4.0 s |
| Content → Content › Forefront | 110–200 ms | 400–500 ms | 0.9–1.2 s |
| Folder → Forefront brand | 150–250 ms | 290–335 ms | 1.1–1.7 s |
| Brand page, full load, by view (CPU 4× only) | – | Board 2.5 s · List 1.7 s · Calendar 1.4 s · Sheet 1.1 s · Workload 1.2 s | – |
| `loadBoardData` | 33–80 ms, 48 queries | 177–210 ms, 48 queries | – |

**Wire vs work**: on the wire a Space click's page data is about 106 KB, gzip-compressed by `next start`. The copied tasks repeat, so they compress about 20×; real data compresses less. The first visit also fetches about 575 KB of view code, once, which SPD-04 already made lazy. So the time is mostly the browser parsing 2.1 MB of page data and React drawing it. With the CPU 4× slower, Design → Content takes 1.2–2.2 s with almost nothing downloaded. The lever is how much data a page must process (R3, R4), then drawing less of it at once (R9).

**Rationale**: the lab data is too small to show the problem. Live has about 300–500 tasks: the ClickUp import alone was 300, per `scripts/migrate.sh`. Time and size grow with the task count, so live users see the throttled column.

**Alternatives considered**: a copy of live data. None is available in this environment, and the 1 Dec audit's copy is gone.

## R2. Where the bytes and the time go

**Findings**:
- Every page (`/spaces/[key]`, `/spaces/[key]/[brandId]`, `/brands/[brandId]`, `/me`) calls `loadBoardData(member)`. That returns **every** task with `comments` (with authors), `attachments`, the full `brand`, `task_owner` and `assignee` records, `subtasks`, `assignees`, `tags` and `clip`. The page then filters on the client.
- Shares of the 1.9 MB of tasks (420-task copy):

  | Part | Share |
  |---|---|
  | `comments` | 40 % |
  | `description` | 13 % |
  | `brand` | 6 % |
  | `task_owner` | 6 % |
  | `assignee` | 4 % |
  | `attachments` | 4 % |
  | everything else (80 small fields) | about 27 % |

- `brands` and `members` are already sent as their own lists, so the per-task `brand`, `task_owner` and `assignee` objects are duplicates.
- Pages per Space in the copy: Content 355 tasks, Design 160, Video 120, Planning 20. Brands: Forefront has 315 tasks. A page needs only its own share.
- No `loading.tsx` exists under `spaces`, `brands` or `me`. A click shows nothing new until the whole payload arrives and renders.
- Client navigations are not cached for dynamic pages: Next 16's `staleTimes.dynamic` defaults to 0. Going back to a Space downloads it again.
- `syncContentSheet()` runs before every page load. That is several reads, and sometimes writes.
- The brand Board renders every card of the brand (315) at once. SPD-09 only folds the done columns.
- There are no indexes on `task_comments.task_id`, `task_attachments.task_id` or `tasks.brand_id`.

## R3. A slim card task

**Decision**: `mapTask` gets a slim mode for board data. It keeps every field a card, list row, sheet cell or calendar chip reads, and drops or replaces the rest:

| Today | Slim |
|---|---|
| `comments[]` with authors | `comment_count`, plus `mentions_me_unread` for the current member |
| `description` | dropped. Only the task panel reads it (`TaskModal`) |
| `attachments[]` | `attachment_count`, plus the link entries with a `link_role` (the Content sheet's working doc and design links), plus the cover fields already on the task |
| `brand`, `task_owner`, `assignee` objects | dropped. Components look them up by id in `data.brands` and `data.members` |

**Readers to update**:
- `TaskCard` (comment count);
- `KanbanBoard` (`commentFor` check);
- `TaskModal` (comments, description, attachments: from the detail, R5);
- `home-metrics.ts` (mentions: a server-side count);
- the cover and file indicators (`FilesCell`, `ContentGrid`);
- components that read `task.brand.*` or `task.task_owner.*`, which change to look-ups by id.

A type change (`Task` becomes `CardTask` plus `TaskDetail`) makes the compiler list every reader.

**Rationale**: this cuts about 70 % of the bytes with no visible change on boards.

**Alternatives considered**:
- Gzip only: Next already compresses, and parse and render cost stays.
- Drop fields one by one without a type: misses readers.

## R4. Load only what the page shows

**Decision**: `loadBoardData(member, { scope })`, where `scope` is one of:

| Scope | Tasks loaded |
|---|---|
| `{ space }` | `task_spaces.space_id = space` |
| `{ space, brand }` | the Space's tasks for that brand |
| `{ brand }` | `brand_id = brand`; `none` means `brand_id is null` |
| `{ me }` | tasks the member owns, is assigned to or follows |
| `all` | Board, Home and reports: everything, as today |

Each scope also loads the **linked tasks** its tasks point to:
- a media task's content task;
- a content task's media tasks;
- a subtask's parent and its subtasks (names only, already selected).

Shared lists (members, brands, Spaces, types, fields, stages) are loaded whole, as today. They are small: under 30 KB together.

**Rationale**: in the copy this is 20–355 tasks a page instead of 420. Combined with R3, a Space click should be about 150–350 KB.

**Alternatives considered**:
- Paginate cards: breaks counts, filters and the sheet.
- Scope on the client only: saves nothing.

## R5. Task detail on open

**Decision**: a server action `loadTaskDetail(taskId)` returns the description, comments (with authors), attachments and subtasks. It uses the same access check as the panel's other actions.

- The panel shows the header, people and fields from the card at once. A quiet placeholder sits where the description and comments go.
- Hovering or focusing a card for more than 150 ms starts the request, as SPD-04 does for the panel's code.
- `?task=` links start it with the page.
- After an edit in the panel, the detail updates in place, as today.

**Rationale**: the panel is opened for one task at a time, so carrying every task's comments on every page is waste.

**Alternatives considered**: keep comments in board data for the visible Space only. That is still the largest share.

## R6. Answer every click at once

**Decision**: add a `loading.tsx` to:
- `spaces/[key]`;
- `spaces/[key]/[brandId]`;
- `brands/[brandId]/[[...folder]]`;
- `me`;
- `home`.

Each draws the destination's frame: the one-row header with the page name, the view tabs, and a grey outline of the board or sheet. The outline is defined in `design/034-fast-navigation.html`.

The bundled Next 16 guides cover this:
- `prefetching.md`: a dynamic route with `loading.js` prefetches "layout to first loading boundary", so the frame is ready before the click;
- `loading.md`: a navigation can be interrupted, and the sidebar layout stays interactive.

**Rationale**: this is how ClickUp and Trello feel instant even when data is still on its way.

**Alternatives considered**: a top progress bar only. It doesn't show the destination and still feels like waiting.

## R7. Reuse what was just loaded

**Decision**: set `experimental.staleTimes.dynamic: 60` in `next.config.ts`, so a page visited in the last 60 seconds is reused from the client cache (`staleTimes.md`).

Freshness:
- The existing SPD-05 pulse (every 5 s) compares the change number and calls `router.refresh()` when it moved. That refreshes the open page.
- Server actions that revalidate already clear the client cache.

**Rationale**: going back to the Space just left is the most common move. Today it costs a full download.

**Alternatives considered**: `staleTimes.dynamic` above 60 s. Revisits would show older data for longer before the pulse corrects it.

## R8. Bigger options, deferred

| Option | What it would give | Why not now |
|---|---|---|
| Cache Components plus Partial Prefetching (Next 16 "instant navigation", `instant-navigation.md`) | Static shells served instantly, per-link prefetch of data | A migration of every route. Every page reads the session cookie, which needs `use cache: private` and Suspense everywhere. Revisit after this spec, on its own. |
| A browser-side copy of the workspace (the ClickUp model): load once, sync changes | Space switches near zero after the first load | Constitution §VI says application data is read in server components and Zustand holds UI only. It needs an amendment and a sync layer. It is the next step if SC-001 to SC-003 aren't met. |
| A virtualization library for boards | Only visible cards in the DOM | Conflicts with dnd-kit's measuring. R9's chunked drawing gets most of the win with less risk. |

## R9. Draw long columns in chunks

**Decision**: each board column renders its first 30 cards, then 30 more when a sentinel near the bottom scrolls into view (`IntersectionObserver`).

- Drag and drop: hovering a column's end loads the rest of that column before dropping.
- Search, filters and counts work on the data, not the DOM, so they still cover every card. Column counts already come from data.
- Multi-select (Shift-click range) loads the column first.

**Rationale**: the brand Board drew 315 cards at once. A first screen needs about 30 a column.

**Alternatives considered**: CSS `content-visibility: auto`. It saves layout and paint but not React's work, which is most of the 1.8 s measured after the HTML arrived.

## R10. Less server work per click

**Decision**:
1. **Shared lists from memory.** Members, brands, Spaces, Space members, task types, fields, type links, stages, SLA, tags and templates are read once and kept in an in-process copy keyed by `changeVersion()`. They are read again only when the number moves. The app runs one Node process on Cranl. With more, each keeps its own copy, which is still correct.
2. **`syncContentSheet` only after a change.** It runs at most once per change number, not on every page load.
3. **Indexes.** Add `@@index` on `task_comments(task_id)`, `task_attachments(task_id)` and `tasks(brand_id)`. `db push` applies them on deploy.

**Rationale**: this takes 48 queries down to about 10 per click, and the scoped task query uses an index.

**Alternatives considered**: `unstable_cache` with tags. It is equivalent, but ties invalidation to every write path's `revalidateTag`. The change number already tracks every write.

## Baseline (3 Dec 2026, before any spec 034 change)

`THROTTLE=1 node scripts/perf/nav-speed.cjs` on the 420-task copy (`momentum_scale`). "Page ready" is the time from click to the new page drawn; "frame" is the same until the loading frames exist (US4); "KB" is the page data received for that click.

```text
Full loads (server time, HTML size)
┌─────────┬────────────────────────┬──────────┬────────┐
│ (index) │ page                   │ serverMs │ htmlKB │
├─────────┼────────────────────────┼──────────┼────────┤
│ 0       │ 'Space content'        │ 341      │ 2917   │
│ 1       │ 'Space design'         │ 305      │ 2590   │
│ 2       │ 'Space › brand folder' │ 319      │ 2591   │
│ 3       │ 'Brand'                │ 334      │ 2610   │
│ 4       │ 'My tasks'             │ 354      │ 3156   │
└─────────┴────────────────────────┴──────────┴────────┘
Clicks (40 ms / 9 Mbps, CPU 4x): page ready ms / frame ms / KB page data received
  Content → Design   844 / 822 / 414KB   1318 / 475 / 548KB   939 / 429 / 495KB
  Design → Content   2186 / 2106 / 325KB   991 / 882 / 383KB   712 / 647 / 633KB
  Content → folder   462 / 435 / 680KB   472 / 446 / 506KB   466 / 431 / 510KB
  Folder → brand     882 / 858 / 190KB   677 / 643 / 1725KB   698 / 667 / 616KB
  Brand → Content    849 / 729 / 428KB   738 / 608 / 521KB   988 / 880 / 592KB
Brand page views, full load (ms)
  board 2117 · list 2304 · sheet 1182 · calendar 1490 · workload 1188
```
