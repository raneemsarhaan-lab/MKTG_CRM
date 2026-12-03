# Contract: routes and server actions

## Pages: what each loads

| Route | Access check (unchanged, runs first) | Scope |
|---|---|---|
| `/spaces/[key]` | member of the Space, admin, or the Space is open to everyone, else 404 | `{ space }` |
| `/spaces/[key]/[brandId]` | as above, and the brand exists | `{ space, brand }` |
| `/brands/[brandId]` (Board, Sheet, Calendar, List, Workload) | brand exists (`none` = no brand) | `{ brand }` |
| `/brands/[brandId]/assets` | as today | `{ brand }` |
| `/brands/[brandId]/settings` | admin | no tasks (SPD-03, unchanged) |
| `/me` | signed in | `{ me }` |
| `/board`, `/home` | as today | `all` |

**Guarantee**: every task a page showed before this change, it still shows. A page never receives a task from a Space the member can't open.

**Status codes**: a page with a loading frame (`loading.tsx`) starts its response, status 200, before the page runs. So a `notFound()` in the page still shows the not-found page, but the status can no longer be 404. The access checks therefore run first in a layout above the frame, in `src/lib/route-access.ts`:
- `spaces/[key]/layout.tsx`
- `spaces/[key]/[brandId]/layout.tsx`
- `brands/[brandId]/[[...folder]]/layout.tsx`

A refused or unknown address answers 404 as before, and an old folder address redirects. The page runs the same checks again to get their answer; they read the in-memory shared lists, so this costs nothing. The Space page and its frame sit in the `(space)` route group, so the Space's frame doesn't also wrap the brand folders.

## Server action: `loadTaskDetail(taskId: string)`

- **Who**: anyone who may open the task in the panel today. That is the same check as the panel's other reads: signed in, and the task is in a Space or brand the member may see.
- **Returns**: `{ success: true; detail: TaskDetail }`, or `{ success: false; error: 'not_found' | 'not_authorized' }`.
- **Cost**: three indexed queries (comments, attachments, subtasks) plus the task row.
- **Called**:
  - when the panel opens;
  - 150 ms after a card is hovered or focused (and the result is kept);
  - with the page for `?task=` links.

## Client cache

- `next.config.ts`: `experimental: { staleTimes: { dynamic: 60 } }`.
- A page visited in the last 60 s is shown from memory.
- The SPD-05 pulse (5 s) calls `router.refresh()` when the change number moved.
- Server actions that revalidate clear the cache, as today.
