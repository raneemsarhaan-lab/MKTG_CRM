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

## After spec 034 (3 Dec 2026)

Same tool and setup as the baseline, on the final build.

```text
Full loads (server time, HTML size)
┌─────────┬────────────────────────┬──────────┬────────┐
│ (index) │ page                   │ serverMs │ htmlKB │
├─────────┼────────────────────────┼──────────┼────────┤
│ 0       │ 'Space content'        │ 179      │ 1334   │
│ 1       │ 'Space design'         │ 92       │ 692    │
│ 2       │ 'Space › brand folder' │ 131      │ 1000   │
│ 3       │ 'Brand'                │ 102      │ 939    │
│ 4       │ 'My tasks'             │ 125      │ 1318   │
└─────────┴────────────────────────┴──────────┴────────┘
Clicks (40 ms / 9 Mbps, CPU 4x): page ready ms / frame ms / KB page data received
  Content → Design   562 / 152 / 42KB   117 / 87 / 0KB   105 / 64 / 0KB
  Design → Content   677 / 116 / 0KB   730 / 667 / 0KB   1177 / 1146 / 0KB
  Content → folder   472 / 140 / 52KB   117 / 99 / 0KB   412 / 92 / 0KB
  Folder → brand     1044 / 618 / 94KB   706 / 675 / 0KB   190 / 174 / 0KB
  Brand → Content    371 / 277 / 0KB   339 / 292 / 0KB   452 / 397 / 0KB
Brand page views, full load (ms)
  board 2088 · list 1304 · sheet 956 · calendar 999 · workload 496
Targets missed:
  SC-001 cards 677 ms > 600
  SC-001 frame 152 ms > 100
  SC-002 Space content HTML 1334 KB > 600
  SC-002 Space design HTML 692 KB > 600
  SC-002 Space › brand folder HTML 1000 KB > 600
  SC-003 brand Board 2088 ms > 1000
```

| Measure | Before | After | Target |
|---|---|---|---|
| Content Space page (HTML) | 2.9 MB | 1.33 MB | ≤ 0.6 MB ✗ |
| Design Space page (HTML) | 2.6 MB | 0.69 MB | ≤ 0.6 MB ✗ (close) |
| Server time, Space page | 280–330 ms | 92–179 ms | ≤ 120 ms (Design ✓, Content ✗) |
| Space click, first visit | 0.85–2.6 s | 0.47–1.2 s | ≤ 0.6 s (mostly) |
| Revisit within 60 s | 0.4–2.4 s | 0.1–0.4 s | ≤ 0.15 s (mostly ✓) |
| Frame on click | none | 0.06–0.15 s typical | ≤ 0.1 s (mostly) |
| Brand Board, full load | 2.1–2.3 s | 2.1 s | ≤ 1 s ✗ |

### Re-measured with every page on its Board view (3 Dec 2026)

The numbers above were taken on whatever view each page last showed. Each page reopens on its last view, and runs of the tool and the labs change it: the brand page above was on a lighter view, for example. So `nav-speed.cjs` now pins every measured page to one view first (`VIEW`, default `board`). main and this branch were then measured the same way, on the same 420-task copy, one after the other. main ran on the copy's database, which already has this spec's three indexes, so main's server times are a little better than main alone would give.

```text
                          main (before)                    this branch (after)
Full loads                server ms   HTML KB              server ms   HTML KB
  Space content           389         4370                 191         2130
  Space design            310         3056                 111         1076
  Space › brand folder    377         4066                 168         1965
  Brand                   478         4410                 185         2085
  My tasks                377         3156                 130         1318
Clicks, 3 rounds          page ready ms / KB page data     page ready ms / KB page data
  Content → Design        2175/2159  1487/515  1242/622    1112/433  814/0   728/0
  Design → Content        5471/815   2763/754  2851/572    1921/0    1215/0  3285/0
  Content → folder        3115/673   2820/628  3704/395    1318/611  1429/0  1665/0
  Folder → brand          4770/417   3665/333  2831/713    1864/52   2129/0  1540/0
  Brand → Content         2888/696   3477/564  2770/700    1370/0    1851/0  2082/0
Brand views, full load    board 2515 · list 2094 · sheet 1540 · calendar 1642 · workload 1155
                                                           board 2595 · list 1126 · sheet 735 · calendar 609 · workload 457
```

What this shows:

- **Pages:** about half the size (a third for Design). The server takes half the time or less.
- **Clicks:** take about half as long.
- **Going back:** a page visited in the last minute sends no data at all. On main, every click sent 330–750 KB.
- **The frame:** on a first visit it shows in 0.16–0.33 s.

On the Board view the click targets are still missed. The time left is the browser drawing the Board from memory: 175+ cards at 4× CPU slowdown take 0.7–2.5 s. This is not the network and not the server.

**What is left, and why** (T038, raised with the owner):
- On a Board, most of the remaining time is drawing: each card is a full component with its cover, chips and menus. Chunked columns limit each column to 30, but five or more columns still draw 150+ cards. Lighter cards, or drawing only the cards on screen, would address this directly.
- The Content Space holds 355 of the 420 tasks, so loading only its own tasks barely shrinks it; what remains is about 1.5 KB per task spread over ~52 small fields (attachments 14 %, then ids and dates). Next steps that stay within the plan: leave out empty fields (restored in the browser, as brands are), send Space memberships compactly, and load Published work only when shown (Published is hidden by default, and was 349 of 452 Content cards in the 1 Dec audit).
- The brand Board's full load is dominated by the browser parsing ~1 MB of page data and React drawing it; chunked columns cut the cards drawn, not the data parsed. The same data steps above apply.
- Going further (the ClickUp model, a browser-side copy of the workspace, R8) needs a constitution §VI change.
- Not caused by this spec, seen while testing: on a long board the page jumps when a drag starts, so a drop from far down a long column misses (also before spec 034, checked with chunking off).

### Follow-up: draw a screen's worth of cards first (3 Dec 2026, Phase 8)

Profiling a revisited Space click after the merge (420-task copy, 4× CPU) showed where the time goes:
- The click took 1.8 s, of which 1.4 s was script.
- Almost all of that script was React building about 180 cards of about 42 elements each, from data already in memory.
- The app's own code accounted for about 0.5 s, and no single function stood out.
- Layout and paint took about 0.3 s.

So the fastest fix is to draw fewer cards before the first paint. Each column now draws 8 cards first. 250 ms after the page shows, the rest of its first 30 follow, 4 at a time, while the browser is idle. Next's `cacheComponents` mode (pages kept alive in a hidden `<Activity>`) would avoid the redraw altogether, but it means migrating every page and is left as an option.

```text
                          merged spec 034              + 8 cards first
Full loads                server ms   HTML KB          server ms   HTML KB
  Space content           168–266     2131             168         1388
  Space design            89–112      1076             89          823
  Space › brand folder    129–214     1966             129         1378
  Brand                   115–199     2086             115         1295
Clicks, 3 rounds          page ready ms                page ready ms
  Content → Design        1088  1032   916             1079   504   319
  Design → Content        1786  1545  1266             1010   688   990
  Content → folder        2060  2212  1709              970   509   664
  Folder → brand          1935  1599  2162              793   605  1240
  Brand → Content         1661  1932  1767              660   852  1195
Brand views, full load    board 2490 · list 1466 · sheet 482 · calendar 887 · workload 770
                                                       board 830 · list 1561 · sheet 610 · calendar 799 · workload 476
```

Clicks are about twice as fast again (median about 0.7 s, from 1.7 s). The brand Board now meets SC-003 (0.83 s, target 1 s). The Space click target (0.6 s) is close, but not met on every click.

### Follow-up: leave empty task fields out of page data (3 Dec 2026, Phase 9)

After Phase 8, 40% of the tasks' share of a Space page was fields holding nothing (`null`, `''`, `false`, `[]`, `{}`). The server now leaves out a field that holds its empty value (`TASK_BLANKS` in `src/lib/board-hydrate.ts`), and the browser puts it back when it hydrates the board, so every reader sees the same task.

Measured on a rebuilt lab database (302 tasks, every task in its Spaces), main and this change side by side on the same data:

```text
                              main          + empty fields left out
Page data (RSC)
  Space content               1040 KB       829 KB   (−20%)
  My tasks (/me)               664 KB       528 KB   (−20%)
Full page (HTML)
  Space content               1391 KB      1156 KB   (−17%)
  Space design                1311 KB      1078 KB   (−18%)
```

Click times are the same within noise on this smaller database (about 0.3–0.7 s on both, 40 ms / 9 Mbps, 4× CPU). The gain is in what each first load downloads and parses, which matters most on slow connections. The Space HTML target (600 KB) is still missed.

### Follow-up: slimmer attachments and packed Space rows (3 Dec 2026, Phase 10)

Attachments were 60% of a Space page's task data: imported files carry a long link, and every attachment repeated its task's id and three empty fields. Each attachment now leaves those out and the browser puts them back. The Shows in rows (`taskSpaces`, about 125 bytes each) travel packed, as task ids with small indexes into the lists of Spaces and of how each row was added.

Page data, measured from the loader on the lab database (343 tasks on the Content Space), main and this change on the same data:

```text
                         main        + this change
Content Space total      659 KB      514 KB   (−22%)
  tasks                  529 KB      438 KB
    of which attachments 314 KB      223 KB
  taskSpaces              82 KB       29 KB
Design Space total       669 KB      522 KB   (−22%)
```

Served, the Content Space page is now 982 KB of HTML (1156 KB after Phase 9, 1391 KB before it) and 675 KB of page data. What is left in attachments is mostly the links themselves.

### Follow-up: messages in a script the browser keeps (3 Dec 2026, Phase 11)

The root layout passed the whole message catalogue to the browser inside every page. Almost every section is used by browser code somewhere, so trimming it per page would be fragile. Instead the catalogue now comes from its own script, which the browser keeps until the next deploy (`Cache-Control: immutable`). Moving between pages never re-sent it, so only full loads change: opening the app, a refresh, a new tab or a link from a notification.

```text
Content Space, full load     main                  this change
  English HTML               996 KB (163 KB gz)    833 KB (116 KB gz)   −29% compressed
  Arabic HTML               1073 KB (176 KB gz)    840 KB (118 KB gz)   −33% compressed
Messages script              —                     369 KB (104 KB gz), once per deploy
```

Turbopack put both catalogues in one script, so the first full load after a deploy downloads about 104 KB compressed once. Every full load after that saves 47 KB (English) or 58 KB (Arabic), so it pays for itself from the third full load. Splitting the script by language would need the catalogue loaded asynchronously before the page hydrates, so it is left as an option.

### Follow-up: less work per card when a Space is revisited (3 Dec 2026, Phase 12)

A revisit downloads nothing, so its time is all in the browser. A CPU profile of three revisits (4× CPU), mapped back to the source with a one-off source-map build, put the cards' own work first:
- `getAlertStatus` → `businessDaysBetween`: 349 ms of 3,993 ms sampled. It counted day by day from the stage date (on average 300 days ago in the lab), and every card asked twice per draw.
- `formatDay` and the Cairo date formatter's cache key: about 100 ms more.

After the fix neither shows in the profile (3,243 ms sampled for the same three clicks). What remains is React drawing the cards, Next's scroll handling after navigation, and the translation lookups.

```text
Revisit Content ⇄ Design, 4× CPU, 24 clicks per run, runs alternated
                 medians per run (ms)        typical
before           458  362  417  452          about 435 ms
after            357  397  336  388          about 370 ms   (−15%)
```

The click-to-frame target (0.1 s) is still missed. On a revisit the page appears only once its board is drawn, and the design says a revisit shows the page at once with no outline, so the remaining gap needs a bigger change (R8).

## Closed by spec 036 (6 Dec 2026)

The targets this spec left missed were met by spec 036, a copy of the workspace kept in the browser (research R8 here; constitution 4.3.0 §VI):
- a full load's HTML is 50–52 KB on every page (was 396–945 KB; target 600 KB);
- a click's frame shows in 31–164 ms, median 49 ms, at 40 ms / 9 Mbps and 4× CPU (target 0.1 s); the page is ready in 152–739 ms.

Measurements and method: `specs/036-workspace-copy/research.md` "Results".
