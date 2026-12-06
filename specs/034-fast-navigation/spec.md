# Feature Specification: Fast moves between Spaces, folders and brands

**Feature Branch**: `claude/nice-noether-x4rgei` (spec folder `034-fast-navigation`)
**Created**: 2026-12-02
**Status**: Built (design approved 2 Dec 2026). The two targets it left missed, the frame within 0.1 s and the Space page's HTML, were met by spec 036 (the workspace copy in the browser), see `specs/036-workspace-copy/research.md` "Results"
**Input**: Owner, 2 Dec 2026: "The website transition between space and another is slow and opening specific folder is slower and brand is very very slow. Suggest a fix to have the website work as fast as ClickUp and Trello."

**Builds on**: the 1 Dec 2026 speed audit (SPD-01 to SPD-10: cached pictures, lazy views, prefetch on hover, change-number reloads, folded Published columns).
**Design**: `design/034-fast-navigation.html` (loading screens and the panel while it loads), ✅ approved by the owner (2 Dec 2026).

## Context

Measured on 2 Dec 2026 (research R1). The lab data has 84 tasks. A scaled copy has 420 tasks and 1,355 comments, about the size of the live workspace after the ClickUp import.

| | 84 tasks | 420 tasks | 420 tasks, 40 ms / 9 Mbps, laptop CPU |
|---|---|---|---|
| Page data per Space, folder or brand click (before compression; on the wire about 1/5–1/20 of it) | 267 KB | 2.1 MB | 2.1 MB |
| Space → Space | 0.1–0.35 s | 0.4–0.9 s | 1.0–4.0 s |
| Space → Space › Brand folder | 0.1–0.2 s | 0.4–0.5 s | 0.9–1.2 s |
| → Brand page | 0.15–0.25 s | 0.3–0.35 s | 1.1–1.7 s |
| Brand page, Board view, full load | – | – | 2.5 s |
| A page's HTML on a full load | 0.5–0.86 MB | 2.6–3.2 MB | 2.6–3.2 MB |

**Why:**
- Every page (a Space, a Space › Brand folder, a brand) loads the **whole workspace**: every task, with all of its comments, its full description, its attachments, and its brand and people repeated in full.
- Comments are 40 % of the data, descriptions 13 %, and the repeated brand and people records 16 %. A card shows none of these.
- The same 2.1 MB is downloaded again on every click, even when going back to the Space just left.
- The brand Board then draws every card of the brand at once.
- Most of the wait is the browser decoding and drawing that data, not the download itself: on the wire a Space click is about 106 KB compressed, but the laptop-speed CPU still spends 0.5–2 s on it.
- Nothing shows on screen until all of it has arrived and been drawn, so the click feels dead.

ClickUp and Trello feel instant for three reasons:
1. They answer a click at once with the new page's frame.
2. They send each page only what it shows, small enough to arrive in a blink.
3. They reuse what was already loaded when someone goes back.

## User Scenarios & Testing

### User Story 1: Switching Spaces feels instant (Priority: P1)

A planner clicks from the Content Space to the Design Space. The Design page's header and an outline of its board show at once. The cards fill in a moment later. Going back to Content shows it straight away.

**Independent test**: On the 420-task copy, with a 40 ms / 9 Mbps connection and a 4× slower CPU, click Content → Design → Content. Time from click to the page frame, and to the cards.

**Acceptance**
1. **Given** a click on another Space in the sidebar, **Then** the new page's frame (header, view tabs, an outline of the board) shows within 0.1 s.
2. **Given** that click, **Then** the cards are in place within 0.6 s on the test setup above (today 1–4 s).
3. **Given** a Space visited in the last 60 seconds, **When** someone goes back to it, **Then** it shows at once from memory. It refreshes in the background if anything changed.
4. **Given** a colleague's change, **Then** it still shows within a few seconds, as today (SPD-05).

### User Story 2: Folders and brands open as fast as a Space (Priority: P1)

Opening Content › Forefront, or the Forefront brand page, is as quick as opening a Space. The brand Board draws its first screen of cards quickly even when the brand has hundreds of tasks.

**Independent test**: Same setup. Open a Space › Brand folder and a brand page on Board, List and Calendar.

**Acceptance**
1. **Given** a Space › Brand folder, **Then** it downloads only that Space's tasks for that brand.
2. **Given** a brand page, **Then** it downloads only that brand's tasks, and its Board shows its first screen of cards within 1 s on the test setup (today 2.5 s).
3. **Given** a long column, **Then** cards below the screen are drawn as the person scrolls. Search, filters, counts and dragging still work on every card.

### User Story 3: The task panel stays complete (Priority: P1)

Boards no longer carry comments, full descriptions or attachments. Opening a task shows its title, stage, people and fields at once from the card. The description, comments and files appear within a moment, in the same places as today.

**Independent test**: Open a task with comments and attachments from a Space board, a brand page, My tasks and a notification link.

**Acceptance**
1. **Given** a task opened from any page, **Then** the header, people and fields show at once. Description, attachments and comments show within 0.3 s, with a quiet placeholder until then.
2. **Given** a card, **Then** its comment count, cover picture, attachment indicators and "mentioned you" mark are unchanged.
3. **Given** the Inbox and comment links (`?task=…&comment=…`), **Then** they work as today.
4. **Given** a change made in the panel (a comment, a description edit, a file), **Then** it shows at once, as today.

### User Story 4: A click always answers (Priority: P2)

Whatever page is opened, a click on a sidebar item or a view tab shows a change within 0.1 s, never a frozen screen.

**Acceptance**
1. **Given** any Space, folder, brand, My tasks or Home link, **Then** the frame of the destination shows within 0.1 s, with the sidebar unchanged and the clicked item highlighted.
2. **Given** a slow connection, **Then** the outline stays until the content arrives. Clicking another item meanwhile goes there instead, without waiting.

### Edge Cases

- A task that shows in several Spaces is loaded for each of those Spaces.
- A media task linked to a content task in another Space still shows its link.
- Search or filters across Spaces (for example the brand page's "all Spaces") find every task the page covers. Nothing is lost by loading less.
- A person without access to a Space still gets a 404, before any task is loaded.
- Going back with the browser button reuses the cached page, as clicking does.
- In Arabic, the loading outline mirrors.
- An admin or superuser who can see everything gets the same scoping by page.

## Requirements

### Functional Requirements

- **FR-001**: A Space, Space › Brand folder, brand or My tasks page MUST load only the tasks it can show. That means the tasks in its Space, brand or person, plus the linked tasks those need.
- **FR-002**: Board, list, sheet and calendar data MUST carry only what cards, rows and cells show. That covers a comment count instead of the comments, a short description preview or none, and attachment counts and cover only. Brands and people are sent once per page, not once per task.
- **FR-003**: The task panel MUST load the opened task's description, comments, attachments and history on open, in one request. While it loads it shows a placeholder.
- **FR-004**: Each Space, folder, brand, My tasks and Home route MUST show its frame within 0.1 s of a click, with a loading outline in place of its content (design `design/034-fast-navigation.html`).
- **FR-005**: A page visited in the last 60 seconds MUST show at once when revisited, then refresh if the change number moved.
- **FR-006**: Data every page needs (members, brands, Spaces, task types, fields, stages, SLA) MUST be read from a server-side copy, refreshed when the change number moves. It MUST NOT be read from the database on every click.
- **FR-007**: The Content sheet's theme sync MUST run when themes or tasks change, not on every page load.
- **FR-008**: Long board columns MUST draw cards near the screen first and the rest as the person scrolls. Search, filters, counts, multi-select and drag MUST still cover every card.
- **FR-009**: Access rules, saved views, filters, sorting, counts and every action MUST behave exactly as today.
- **FR-010**: Every new string (loading labels for screen readers) MUST exist in English and Arabic.

### Key Entities

- **Card task (slim)**: what a card, row or cell shows. Detail fields are dropped.
- **Task detail**: the opened task's description, comments, attachments and history, loaded by the panel.
- **Page scope**: which tasks a page loads (Space, Space × brand, brand, person).

## Success Criteria

Test setup: the 420-task copy, 40 ms / 9 Mbps, CPU 4× slower, measured with `scripts/perf/nav-speed.cjs`.

- **SC-001**: Space → Space: frame within 0.1 s, cards within 0.6 s (today 1.0–4.0 s). A revisit within 60 s takes under 0.15 s.
- **SC-002**: What a page has to decode and draw, before compression: a Space page's full HTML at most 600 KB (today 2.6–2.9 MB), and its page data per click at most 400 KB (today 2.1 MB). A brand or folder carries less than its Space.
- **SC-003**: Brand page, Board view, full load: first screen of cards within 1.0 s (today 2.5 s).
- **SC-004**: Server time to build a Space page: at most 120 ms on the 420-task copy (today about 300 ms).
- **SC-005**: Opening a task: header within 0.1 s, comments and description within 0.3 s.
- **SC-006**: No behaviour changes. `npm run lab:sheet` shows no new failures, and the spaces-lab, task-panel, campaign and format checks pass.

## Assumptions

- The live workspace is about 300–500 tasks with a few comments each. The scaled lab copy (420 tasks, 1,355 comments) stands in for it. The live database is not copied here.
- "As fast as ClickUp and Trello" means a click always answers at once and pages appear in well under a second on an ordinary connection. It does not mean zero loading on a first, cold visit.
- The data stays read on the server (constitution §VI). A browser-side copy of the whole workspace (the ClickUp model) is the next step if these targets are not met. It needs a constitution amendment (research R8).
- The loading outline is new UI, so it needs the owner's approval of `design/034-fast-navigation.html` before it is built. The data changes need no design.
