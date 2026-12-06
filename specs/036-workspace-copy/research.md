# Research: A copy of the workspace kept in the browser

## R1. What the copy holds, and how big it is

**Measured** (5 Dec 2026, lab, 471 tasks): `loadBoardData(member, { scope: 'all' })` returns 590 KB of JSON in about 70 ms (warm; the first call after a start is 0.8 s while the shared lists load).

| Key | KB |
|---|---|
| initialTasks | 528 |
| taskSpaces | 35 |
| sheetColumns | 7 |
| members, spaces, content types, SLA, fields, brands… | about 20 |

**Decision**: the copy is exactly that output, for the signed-in member, split into pieces:
- one piece per task (`t:<id>`): the slim task, its Space rows, sub-stages, field values, sheet values by column, row heights by sheet, and this member's put-off;
- one piece per other key of the board data (`l:<key>`, for example `l:members`, `l:contentRows`, `l:inbox`).

**Rationale**: the pages already work from this data, and `loadBoardData` already applies every rule about what a member may receive (private sheet columns, their own reads and put-offs). Building the copy from the same loader means no second set of rules to keep in step.

**Alternatives considered**: a separate set of queries for the copy (two places to keep in step); a copy of the database tables (the browser would have to repeat every mapper, and receive columns pages never show).

## R2. Knowing what changed: fingerprints

The server has one change number (`changeVersion()`, spec SPD-05), not a log of which rows changed. Writes come from server actions, imports and raw SQL, so a per-row log fed by the app's writes would miss some.

**Decision**: every piece gets a fingerprint, a 53-bit hash of its JSON (`cyrb53`, 11 characters). To bring a copy up to date, the browser sends the change number it has. The server keeps the fingerprint lists of each member's last 10 change numbers in memory, compares, and sends the pieces whose fingerprint differs plus the ids of pieces that are gone. When the server doesn't know the browser's change number (after a restart, or a copy read back from storage), it asks for the browser's fingerprints, which the browser sends (about 25 KB for 500 pieces).

**Rationale**: correct by construction (whatever changed, its JSON changed), needs no database objects, catches writes from anywhere. A rebuild costs about 70 ms, once per change number per member.

**Alternatives considered**:
- Postgres triggers writing a change log: exact and cheap, but a database object outside Prisma's schema, on 20 tables, and every new table must remember it.
- `updated_at` per task: not maintained on every write, and doesn't cover related tables.
- Downloading the whole copy on every change: 120 KB compressed for each colleague's click.

## R3. The change number the copy is checked against

**Decision**: a copy is "at" `changeVersion()` + `|` + this process's write count (`localWrites()`), the same key the server's shared-list memory uses (spec 034 R10). A page sent from the server in copy mode carries it. The browser brings its copy up to date when:
1. a page arrives with a different key (a navigation, or the `router.refresh()` after the member's own action: the write count moves at once, while the change number moves 400 ms later);
2. the notification pulse reports a different change number (a colleague's change, every 5 s). *As built*: the copy does not listen to the pulse on its own, because that could change a page under someone typing. The first pulse a page hears is compared once with the copy's number, as `useFreshOnShow` does for server pages. After that, the board's own refresh (held while someone types or has a menu open) brings a page with a new key, which is case 1;
3. the copy is read back from storage (always, by fingerprints).

**Rationale**: the member's own change must show at once, and the change number lags it by 400 ms (src/lib/change-signal.ts). The write count closes that gap, as it does for the shared lists.

## R4. Pages in copy mode

**Decision**: a cookie, `momentum_copy=<member id>.<release>`, set by the browser once its copy is saved. Each page route calls `pageData(member, scope)`:
- the cookie matches the session's member and the running release: it returns `{ copy: true, scope, at, release }`, with no tasks;
- otherwise: `loadBoardData(member, { scope })`, as today.

Each page component (`SpacePage`, `BrandPage`, `MyTasksPage`, `MyTasks`) becomes a thin wrapper that calls `useBoardFromCopy(data)` and renders the existing page (renamed `…View`) with the result, or the spec 034 outline while the copy is being read.

`assembleBoard(copy, scope)` builds exactly what `loadBoardData(member, { scope })` builds, from the copy: the same scope rule (`scopedTaskIds`, moved to a shared pure module), the same order, the same narrowed per-task lists, the same packed Space rows and task index.

**Rationale**: pages, views and their hooks don't change. The address checks (`requireSpace`, `requireBrandPage`) stay on the server, so a hidden Space is still a 404.

**Alternatives considered**: client-side routing without a server trip (a large change to every link, and the address checks would move into the browser).

## R5. The release

**Decision**: the release is Next's build id, read once from `.next/BUILD_ID` on the server (`'dev'` when absent). A copy from another release is thrown away and fetched again.

**Rationale**: any release may change the data's shape. A fresh copy costs about 120 KB compressed per member per release, which is cheaper than the risk of a shape mismatch going unnoticed.

## R6. Storage

**Decision**: IndexedDB database `momentum-copy`, with a `pieces` store (key: piece id; value: `{ fp, v }`) and a `meta` store (`{ member, release, at }`). Updates write the changed pieces and the meta in one transaction. On reading a copy back, the fingerprints come from the pieces themselves, so a copy saved half by one tab and half by another is still consistent, and the first sync after reading always compares fingerprints (R2).

Every read and write is wrapped: any failure means "no copy" (the cookie is cleared and the page loads from the server).

## R7. Sign-out and another member

**Decision**:
- `logout()` deletes the database and the cookie before going to `/login`.
- `/api/logout` (both POST and the typed GET) also clears the cookie and sends `Clear-Site-Data: "storage"`, so the copy is deleted even when the address is typed.
- A copy whose member differs from the page's member is deleted before anything is read from it.

## R8. The frame within 0.1 s

Spec 034 measured that on a revisit the page appears only once its board is drawn. With the copy, the click no longer waits for task data, but drawing still takes time.

**Decision**: measure first. If the frame is still over 0.1 s, the board's cards are drawn one frame after the page frame (a deferred value), so the header, tabs and columns paint first.

*As built*: the frame was still over 0.1 s, so a view's first showing from the copy commits the page's outline first and draws the board one animation frame later (`painted` in `useBoardFromCopy`; a 100 ms timer covers hidden tabs, which paint no frames). Later updates in the same view are not deferred, so a member's own change doesn't flash the outline.

*Follow-up (6 Dec 2026)*: clicks into Content still took 340–460 ms to their frame. Content was the first page of the visit, loaded with its tasks before the copy existed, and Next's router kept that page (staleTimes.dynamic, 60 s). Coming back to it made no request and drew the whole server-data board inside the click, with no outline. Measured: started on Design and reloaded once the copy was saved, the same clicks showed the outline in 10–40 ms. Two other ideas were measured and dropped: reading the views list through a route handler instead of a server action (no change), and the click-time redraw of the old board's cards (0–75 ms, not the cause).

**Decision**: once the copy is saved, the page that came with its tasks is fetched again (`router.refresh()`, held while the member types or has a menu open, given up after a minute when the router no longer reuses the page anyway). It comes back as a marker, so later clicks into it build from the copy. A view that already shows a board is not sent back to its outline by the refresh.

## Results (5 Dec 2026, lab, 471 tasks, production build)

Measured with `THROTTLE=1 TARGETS=1 B=http://localhost:3000 node scripts/perf/nav-speed.cjs` (40 ms, 9 Mbps, CPU 4×) and the realapp checks.

| | Before (spec 034) | With the copy |
|---|---|---|
| Full load, HTML (Space content / design / folder / brand / My tasks) | 883 / 851 / 396 / 540 / 945 KB | 50 / 50 / 50 / 50 / 52 KB |
| Full load, server time | 61–173 ms | 20–25 ms |
| A click's page data, first visit (spec 034 research, final run) | 52–611 KB (Content → Design 433 KB) | 2–10 KB |
| A click, page ready (CPU 4×) | 728–3285 ms | 152–739 ms (6 Dec, after the follow-up) |
| A click, frame (CPU 4×, in the page) | 728–3285 ms (spec 034: frame only with the page) | 31–164 ms, median 49 ms |
| Bringing the copy up to date after one change | — | 1.3 KB down (0.1 KB up) |
| A full load reading the copy back from storage | — | 30 KB of fingerprints up, 0.1 KB down when nothing changed |
| The first copy on a device | — | 880 KB of JSON (before compression), once, when a page is idle |

The "before" click figures are spec 034's, taken on its 420-task scale copy; the rest were taken on this lab (471 tasks). Same throttling.

- **SC-001 (frame within 0.1 s, cards within 0.6 s)**: met after the follow-up (6 Dec 2026). nav-speed now times the frame in the page, from the click event to the first animation frame with the outline or the new address; it also prints the time seen from the test driver, which adds the wait for its own request to reach a busy page. Frames: 31–164 ms, median 49 ms (first visits 113–164 ms). Cards: median under 0.6 s (152–739 ms; 739 ms is the first visit of a brand page). Before the follow-up: frames 340–460 ms for clicks into Content, median 341 ms. Checks after the follow-up: fast-nav 51/51, task-panel-fields 33/33, the spaces realapp suites 71/71 (with `036-first-page-leaves-the-router`). On the first full run, `022-us3-create-on-design` and `024-user-cannot-change-settings` each timed out once on a click just after a full load; both passed alone, in three runs of their files, in a second full run and in five more runs of the two. Probed directly: the reload after the copy is saved lands about 1 s after a full load; a header button stays clickable through it, and a create dialog opened before or during it stays open with its text (the reload waits while it is open). context-menu and `lab:spaces` fail only as on main.
- **SC-002 (full load at most 600 KB, a click carries no task data)**: met.
- **SC-003 (under 20 KB after one change)**: met (1.3 KB).
- **SC-004 (a colleague's change within 6 s)**: met. It shows at the next pulse (5 s), checked by `036-colleague-changes-show`.
- **SC-005 (pages from the copy equal the server's)**: met. `npm run lab:copy`: 36 pages equal, 0 differ (an admin and a user; me, no brand, each brand, each Space, each Space × brand).
- **SC-006 (no behaviour changes)**: met. fast-nav 51/51, task-panel-fields 33/33, the spaces realapp suites (board, speed, dates, 021, 022, 024, 026, 027, 036) 70/70. `lab:sheet` has 16 failures, against 17 on main. Still failing, as on main: context-menu "Filter by cell value", and `lab:spaces` `pure-spaces-for-assignee` and `pure-creator-spaces` (checked on a clean main checkout).

Found while testing, fixed here:
- A page heard the first pulse while the copy was still being read from storage and spent its one check, then the board counted from the next pulse. The check now waits for the copy to be ready.
- A full load drew first from a stored copy older than the page, and the board kept values it reads only on mount (the saved sort). A view's first showing now waits until the copy has reached the page's key (one sync at most).
- The dates realapp scenarios never removed the tasks they seeded. 63 leftovers pushed new cards past the 30 a column draws. They now drop their tasks when each scenario ends.
