# Quickstart: checking that navigation is fast

## Prerequisites

- Postgres running (`service postgresql start`) with the lab database `momentum`.
- A production build: `DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum npm run build`.
- The lab server on :3000 (see HANDOVER §7, "Running the lab").

## 1. Build the 420-task copy and serve it

```bash
bash scripts/perf/scale-copy.sh serve
```

This creates `momentum_scale`: the lab data plus four copies of every task, with longer descriptions and about 1,350 comments. It then serves it on http://localhost:3001 from the current build. The lab database is not changed. Remove the copy afterwards with `bash scripts/perf/scale-copy.sh drop`.

## 2. Measure

```bash
THROTTLE=1 TARGETS=1 DB=postgresql://momentum:momentum@localhost:5432/momentum_scale B=http://localhost:3001 node scripts/perf/nav-speed.cjs
```

It prints:
- each page's server time and HTML size on a full load;
- for 3 rounds of Content → Design → Content → Content › brand → brand → Content: the time from click to the page being drawn, the time to its frame, and the page data on the wire;
- the brand page's views on a full load.

With `TARGETS=1` it exits 1 if a target is missed:

| Target | Today (2 Dec 2026) | Goal |
|---|---|---|
| SC-001: Space → Space, cards | 0.45–2.2 s | ≤ 0.6 s |
| SC-001: Space → Space, frame | same as cards | ≤ 0.1 s |
| SC-002: Space page HTML | 2.6–2.9 MB | ≤ 600 KB |
| SC-003: brand Board, full load | 1.9–2.5 s | ≤ 1.0 s |

Re-run after each delivery step in plan.md (data, then cache, then columns, then frames), and note the numbers in the PR.

## 3. Behaviour checks

```bash
LAB_PASSWORDS=lab-pass-1 BASE=http://localhost:3000 DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum node scripts/spreadsheet-lab/realapp/fast-nav.cjs
```

Expected outcomes (the new check, written with the tasks):

**Scoping**
- The Design page's data holds only tasks in the Design Space and their linked tasks.
- A folder's data holds only that Space's tasks for that brand.
- A brand's data holds only its tasks.

**Slim payload**
- The page data has no comment bodies and no descriptions.
- Cards still show their comment counts, covers and "mentioned you" marks.

**Task panel**
- Opening a task shows the header at once.
- Comments and the description arrive within 0.3 s.
- A `?task=…&comment=…` link scrolls to its comment.

**Navigation**
- A sidebar click shows `[data-page-frame]` within 0.1 s, with the frame mirrored in Arabic.
- Going back to a Space within 60 s draws it without a page-data request.
- A colleague's change made in another browser shows on the open board within about 5 s.

Then run the regression checks:

```bash
npm run lab:sheet
```

```bash
LAB_PASSWORDS=lab-pass-1 BASE=http://localhost:3000 DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum node scripts/spaces-lab/realapp/run.cjs
```

```bash
for f in task-panel-fields campaign-owner-fields format-audit all-sheets-look context-menu; do LAB_PASSWORDS=lab-pass-1 DATABASE_URL=postgresql://momentum:momentum@localhost:5432/momentum node scripts/spreadsheet-lab/realapp/$f.cjs; done
```

Expected:
- `lab:sheet`: no failures beyond the 17 already on main.
- spaces-lab: everything passes except `023b-assignees`, which fails on known lab data.
- The other running-app checks: all pass.
