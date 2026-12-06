# Implementation Plan: A copy of the workspace kept in the browser

**Branch**: `claude/nice-noether-x4rgei` (spec folder `036-workspace-copy`) | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/036-workspace-copy/spec.md`
**Design**: none needed. Nothing new shows on screen; while a page waits for the copy it shows spec 034's approved outline.

## Summary

The browser keeps the member's whole workspace (590 KB at 471 tasks) in IndexedDB, as pieces with fingerprints. Pages no longer carry task data when the browser has a copy: the server checks the address, then sends a small marker, and the page builds its data from the copy with the same rules the server uses. The copy is brought up to date by comparing fingerprints, so only changed tasks travel.

## Technical Context

**Language/Version**: TypeScript 5, React 19, Next.js 16 (App Router; this version's guides in `node_modules/next/dist/docs/`), Prisma 5.22, PostgreSQL
**Primary Dependencies**: all existing. IndexedDB through the browser's own API (no library).
**Storage**: Postgres (unchanged, the source of truth); IndexedDB `momentum-copy` in the browser.
**Testing**: `npm run typecheck`; a new pure check that `assembleBoard` equals `loadBoardData` for every scope; spaces-lab realapp checks for copy mode, sync and sign-out; `scripts/perf/nav-speed.cjs` for the targets.
**Constraints**: constitution §VI's workspace-copy rule (4.3.0). Pages render correctly with no copy.
**Scale**: about 500 tasks, 25 members.

## Constitution Check

| Principle | Status |
|---|---|
| §I Design system | No UI change. |
| §II Workflow integrity | Untouched: moves still go through `allowedStages` in server actions. |
| §III Role-based access | Address checks stay in the page routes; writes keep their own checks. Every member already receives every task (brand pages are open to all). |
| §IV Design-driven | No new view or component on screen. |
| §VI State architecture | Follows the 4.3.0 rule: built by the server's loader, per member and release, wiped on sign-out and member change, browser writes only server data, checked against the change number, pages work without it. |

## Project Structure

### Documentation

```text
specs/036-workspace-copy/
├── spec.md
├── plan.md
├── research.md
├── tasks.md
└── checklists/requirements.md
```

### Source Code

```text
src/lib/workspace/
├── pieces.ts          (shared) split board data into pieces, fingerprints (cyrb53), piece ids
├── assemble.ts        (shared) assembleBoard(copy, scope, memberId): the page's board data from the copy
├── scope.ts           (shared) scopedTaskIds as a pure function, used by the server loader and assemble
├── server.ts          (server) workspace build per member and change key, memory of recent fingerprints, release id, pageData()
└── client.ts          (browser) the copy in memory and IndexedDB, sync, cookie, wipe
src/app/api/workspace/sync/route.ts    POST: bring a copy up to date
src/components/views/useBoardFromCopy.ts
src/components/views/{SpacePage,BrandPage}.tsx, src/components/mytasks/MyTasksPage.tsx, src/components/me/MyTasks.tsx
src/app/(app)/spaces/…, brands/…, my-tasks, me: pageData() instead of loadBoardData()
src/lib/logout.ts, src/app/api/logout/route.ts: wipe the copy
scripts/spaces-lab/copy-equal.ts       assembleBoard vs loadBoardData for every scope
scripts/spaces-lab/realapp/scenarios-036.cjs
```

## Delivery order

1. Pure pieces: split, fingerprints, scope rule, assemble. Proven equal to `loadBoardData` for every scope before any page uses them.
2. Server: build and memory, sync route, release id, `pageData`.
3. Browser: store, sync, cookie, wipe; the page hook.
4. Pages switch to `pageData` and the hook.
5. Sign-out.
6. Measure; the deferred card drawing only if the frame still misses.
7. Labs and docs.

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| Fingerprints per piece | The server has no per-row change log (R2) | Triggers on 20 tables outside Prisma; whole-copy downloads on every change |
| A marker cookie | The server must know, before building the page, whether to send tasks (R4) | Always sending tasks keeps SC-002 missed |
