# Feature Specification: A copy of the workspace kept in the browser

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `036-workspace-copy`)
**Created**: 2026-12-05
**Status**: Built (5 Dec 2026); all success criteria met after the follow-up of 6 Dec 2026, see research "Results"
**Input**: Owner, 5 Dec 2026, choosing how to close spec 034's missed targets: "Copy in the browser", and "Save on the device" for where the copy is kept.

**Builds on**: spec 034 (fast navigation), which ended with SC-001 (the frame after a click) and SC-002 (a full load's HTML) still missed, and named a browser-side copy of the workspace as the next step (spec 034 research R8).
**Constitution**: §VI amended to 4.3.0 on 5 Dec 2026 to allow the copy, with its rules.
**Design**: none needed. Nothing new shows on screen. While a page has no data yet, it shows the outline already approved in `design/034-fast-navigation.html`.

## Context

Measured at the end of spec 034 (the 420-task copy, 40 ms / 9 Mbps, CPU 4× slower):

| | Target | Now |
|---|---|---|
| Space → Space, frame | 0.1 s | about 0.4 s |
| Space → Space, cards | 0.6 s | about 0.64–0.72 s |
| A Space page's full HTML | 600 KB | 833 KB |

**Why the targets are still missed:**
- Every click asks the server to build the next page's data and waits for it. Server time is about 134 ms, plus the trip and the decoding.
- Every full load (opening the app, a refresh, a new tab, a link from an email) carries the page's tasks inside the HTML.

**The whole workspace is small.** All 471 lab tasks with everything a board, sheet or panel shows come to 590 KB before compression, and about 70 ms of server time. That is about the size of one Space page today. Every member can already open every brand page, so every member already receives every task. Keeping all of it in the browser widens nothing.

## User Scenarios & Testing

### User Story 1: Moving between pages doesn't wait for the server (Priority: P1)

A planner who has the app open clicks from Content to Design, then to a brand page, then to My tasks. Each page shows at once, with its cards, from the copy already in the browser.

**Independent test**: On the 420-task copy, with a 40 ms / 9 Mbps connection and a 4× slower CPU, with the copy already loaded, click Content → Design → a brand → Content. Time from click to the page frame, and to the cards.

**Acceptance**
1. **Given** the copy is loaded, **When** someone clicks another Space, folder, brand or My tasks, **Then** the frame shows within 0.1 s and the cards within 0.6 s.
2. **Given** the copy is loaded, **Then** a click downloads no task data. Only the page's own small parts come from the server: the address check and anything not in the copy.
3. **Given** any page, **Then** it shows exactly the same tasks, columns, counts, sheet rows and panel contents as it does today without the copy.

### User Story 2: Opening the app doesn't download the workspace again (Priority: P1)

The next morning, the planner opens the app. The page shows from the copy saved on the computer, and only what changed overnight is downloaded.

**Independent test**: Load a Space, close the tab, change two tasks from another account, open the Space again. Measure the HTML size and what is downloaded, and check that the two changes show.

**Acceptance**
1. **Given** a saved copy, **When** a page is opened in a new tab or refreshed, **Then** its HTML carries no task data (at most 600 KB before compression; target well under).
2. **Given** a saved copy, **Then** only the tasks and lists that changed since it was saved are downloaded.
3. **Given** a saved copy older than the server allows, or one made by an earlier release whose data shape changed, **Then** it is thrown away and fetched again.

### User Story 3: Changes still show at once (Priority: P1)

A designer moves a card. The planner, on another computer, sees it move within a few seconds, as today. The designer's own change shows at once.

**Independent test**: Two accounts, two browsers. Each change (move a card, rename, comment count, a sheet value, a field, a Space's stages, a new task, a deleted task) shows for the other within a few seconds, and for the person who made it at once.

**Acceptance**
1. **Given** a colleague's change, **Then** it shows within a few seconds (the 5-second pulse), and only the changed tasks are downloaded.
2. **Given** a person's own change, **Then** it shows at once, as today, and stays after the server confirms it.
3. **Given** a task deleted elsewhere, **Then** it disappears from the copy.
4. **Given** a change the copy fails to fetch, **Then** the page keeps working and catches up at the next pulse.

### User Story 4: The copy goes away with the person (Priority: P1)

On a shared computer, the planner signs out and a colleague signs in.

**Acceptance**
1. **Given** a sign-out, **Then** the saved copy is deleted from the computer.
2. **Given** a different member signing in on the same browser, **Then** the previous member's copy is never shown or used, even if sign-out didn't happen.
3. **Given** a member whose access changes (for example, removed from a Space), **Then** their pages still follow the server's address checks. A hidden Space still returns "not found".

### Edge Cases

- The browser refuses storage (private window, storage full, IndexedDB blocked): the app works as it does today, loading page data from the server.
- The copy is being saved in one tab while another tab reads it: each tab keeps working, and both end up with the newer copy.
- A page that needs a task the copy doesn't have yet (a link to a task created a second ago): it asks the server for that task, as today (spec 034 T011).
- A release changes the data's shape: the copy is thrown away and fetched again.
- The member's own per-person data (private sheet columns, reads, put-offs, sorts, layouts, favourites) is in their copy only.

## Requirements

### Functional Requirements

- **FR-001**: The browser MUST keep a copy of everything the Space, brand, folder and My tasks pages show: every task with its Spaces, sub-stages, field values, sheet values and row heights, plus the shared lists and this member's own data.
- **FR-002**: The copy MUST be built only by the server, from the signed-in member, with the same loaders the pages use today.
- **FR-003**: The copy MUST be saved in the browser's storage and read back on the next visit, per member and per release.
- **FR-004**: When the browser says it has a usable copy, a page's HTML and its click data MUST NOT carry task data. When it has none, the page MUST load as today.
- **FR-005**: A page built from the copy MUST show exactly what the same page built by the server shows.
- **FR-006**: The copy MUST be brought up to date whenever the server's change number moves (the pulse, a page load or a refresh after the member's own action), downloading only the tasks and lists that changed and dropping tasks that no longer exist.
- **FR-007**: Sign-out MUST delete the saved copy. A copy MUST be used only by the member it was made for.
- **FR-008**: Address checks (a hidden Space is "not found", brand Settings is admin-only) MUST stay on the server.
- **FR-009**: Writes MUST still go only through server actions with their own permission checks. The browser never changes the copy except with data the server sent.
- **FR-010**: If the copy can't be saved, read or updated, every page MUST still work, loading from the server.

### Key Entities

- **Workspace copy**: everything the pages show for one member at one change number. It is made of pieces: one per task, and one per shared list or per-member part. Each piece has a short fingerprint.
- **Fingerprint list**: the change number plus every piece's id and fingerprint. The browser compares it with its own to know what to download.

## Success Criteria

Test setup: the 420-task copy, 40 ms / 9 Mbps, CPU 4× slower, measured with `scripts/perf/nav-speed.cjs`.

- **SC-001**: With the copy loaded, Space → Space, → folder, → brand: frame within 0.1 s, cards within 0.6 s.
- **SC-002**: With a saved copy, a Space page's full HTML is at most 600 KB before compression, and a click's page data carries no task data.
- **SC-003**: After one task changes, bringing the copy up to date downloads under 20 KB (before compression), plus that task.
- **SC-004**: A colleague's change shows within 6 s, as today.
- **SC-005**: Every page built from the copy matches the page built by the server, checked for every Space, Space › brand folder, brand, "No brand" and My tasks.
- **SC-006**: No behaviour changes. `npm run lab:sheet` shows no new failures, and the spaces-lab, fast-nav, task-panel, context-menu and format checks pass as on main.

## Assumptions

- The workspace stays about this size (hundreds of tasks, not tens of thousands). At 10× the size the copy is about 6 MB before compression, which IndexedDB holds easily. A larger workspace would need the copy split by Space; that is out of scope.
- Every member can open every brand page, so every member may receive every task (spec 034 T011). If brands ever become private, the copy's builder must follow the same rule.
- The app runs as one Node process on Cranl. With more processes, each builds its own copies, which is still correct.
- The sheets' own pages, Settings, Inbox and the task panel's comments are not part of this spec. They keep loading as today.
