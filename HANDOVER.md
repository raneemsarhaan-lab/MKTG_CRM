# Momentum Marketing CRM — Project Handover

**Owner:** Raneem Sarhan · Forefront Consulting
**Last updated:** 13 August 2026
**Purpose:** Complete record of everything built and every decision agreed, so the project can be restarted in a fresh repository with nothing lost.

> **The product was called Fluxo until 13 August 2026.** The name changed to
> Momentum; the session cookie, locale cookie and browser-storage keys kept
> their `fluxo` prefixes on purpose, because renaming them would have signed
> everyone out and reset their preferences in exchange for a string nobody
> sees. Expect to meet both names.

---

## 1. What Momentum is

An internal marketing operations CRM for Forefront Consulting. It tracks creative content — posts, videos, reels, designs, emails — through a staged production pipeline from idea to publication, with per-stage ownership, SLA tracking, and team capacity visibility.

**Six screens:**

| Screen | Route | Who sees it | Purpose |
|---|---|---|---|
| Overview | `/overview` | Everyone | Personal command centre — my tasks, my workload, team digest |
| Board | `/board` | Everyone | The Kanban pipeline, all tasks, all stages |
| Projects | `/projects` | Everyone reads; admins shape | The Aspiring / Focus plan, and the admin-only **Workload** tab |
| Team | `/team` | Everyone (own work only) | A person's planned steps, month by month |
| Capacity | `/capacity` | Admin only | Per-member workload bars across the team |
| Settings | `/settings` | Admin only | Team & access, brands, SLA, workload assumptions |

**Two models of work, deliberately separate.** A **Task** is a deliverable
moving through the staged pipeline with an SLA. A **Project** is a plan made of
steps measured in days. They meet at `ProjectStep.task_id`, when a planned step
is pushed onto the board.

---

## 2. Current status

Live on Cranl at `mktg-crm-ef1r6x.cranl.net`, deployed from `main`.

| Area | Status |
|---|---|
| Core pipeline build | ✅ Complete |
| Supabase → Prisma migration | ✅ Complete |
| **NextAuth → custom HMAC session** | ✅ Complete — see §6. NextAuth is gone. |
| Projects / Aspiring–Focus plan | ✅ Complete |
| Workload panel (per person, per brand) | ✅ Complete — `specs/004-projects-workload` |
| Paste-a-list bulk task creation | ✅ Complete |
| Deployed and running | ✅ Live |

Work is specified under `specs/` using Spec Kit — `spec.md` → `plan.md` →
`tasks.md`, with the decisions and their rationale recorded in each. Spec 004
is the fullest example and the best place to see how a feature here is
expected to be argued for.

---

## 3. Why we left Supabase

The app was deployed to Cranl and hung on an infinite loading spinner — the page never rendered.

**Root cause:** `src/middleware.ts` called `supabase.auth.getUser()` on every request. The environment variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` were never set, so the client had no host to reach and the call never resolved or rejected. Middleware blocked forever, so no response was ever produced.

**The decision:** rather than provision Supabase, drop it entirely. There is no Supabase account, and Cranl ships its own PostgreSQL database. Using it removes an external dependency, a second bill, and a second set of credentials.

**What that cost us:** Supabase Realtime is gone. Celebrations no longer sync across browser tabs — they fire locally for the person who advanced the stage. This is acceptable and arguably more correct (see §7). Row Level Security is also gone; authorization now lives in the application layer (see §6 — this is the one real regression, and it is deliberate).

---

## 4. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16 (App Router) | Server components + server actions |
| Language | TypeScript 5.8 | `npm run typecheck` must pass before any commit |
| Database | PostgreSQL | Cranl-hosted |
| ORM | **Prisma v5** | ⚠️ Must be v5 — see warning below |
| Auth | **Custom HMAC session** | `src/lib/session.ts` — NextAuth was removed, see §6 |
| Password hashing | bcryptjs | 10 rounds |
| Drag & drop | @dnd-kit | Reorder within a column; moves across columns go through `allowedStages` |
| State | Zustand | `useUIStore` |
| i18n | next-intl | Arabic + English, full RTL |
| Styling | Tailwind v4 + CSS variables | Tokens in `src/lib/tokens.ts` |

> ### ⚠️ Pin Prisma to v5
>
> Prisma **v7 breaks this project.** It removed the `url` field from
> `datasource db` in `schema.prisma`, requiring connection strings to move to a
> separate `prisma.config.ts`. Installing v7 fails schema validation at build
> time with:
>
> ```
> datasource property url is no longer supported in schema files.
> Move connection URLs for Migrate to prisma.config.ts
> ```
>
> Keep `"prisma": "^5.22.0"` and `"@prisma/client": "^5.22.0"` in
> `package.json`. This was discovered the hard way — do not "helpfully" upgrade.

---

## 5. Database schema

Nine models in `prisma/schema.prisma`. Table names are snake_case via `@@map`, preserved from the original Supabase migrations so no application code had to change.

### Member → `members`
The team. Doubles as the auth table.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | PK |
| `name` | string | |
| `email` | string | **unique** — the login identifier |
| `role` | string | Job role, e.g. `Marketing Manager`. Drives stage ownership |
| `access` | string | `admin` \| `superuser` \| `user`, default `user` |
| `capacity_hrs_wk` | int | Default 40 |
| `status` | string | `Available` \| `Busy`, default `Available` |
| `color`, `avatar_url` | string? | Optional |
| `password_hash` | string? | bcrypt. Nullable — a member with no hash cannot log in |

### Task → `tasks`
The central entity.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | PK |
| `name` | string | |
| `brand_id` | uuid? | → Brand |
| `content_type_label` | string? | → ContentType. Drives the SLA lookup |
| `platform`, `campaign` | string? | Optional metadata |
| `task_owner_id` | uuid | → Member. **Fixed at creation, never changes** |
| `initiator_role` | string | Role that created it |
| `nine_stage` | bool | **Immutable after creation.** See §8 |
| `status` | string | → Stage. The current pipeline stage |
| `stage_date` | date | When it entered the current stage — SLA clock starts here |
| `due_date` | date | |
| `hours_estimate` | decimal(5,1) | |
| `cover_image_url` | string? | |
| `priority` | string | Default `Medium` |
| `created_by` | uuid? | → Member |

### Stage → `stages`
Pipeline definition. String IDs (`todo`, `c-prog`, …), not UUIDs, so they read clearly in queries and URLs.

`id` · `label_en` · `label_ar` · `phase` · `owner_role` · `terminal_flag` · `sort_order`

### SlaConfig → `sla_config`
Composite PK on `[stage_id, content_type_label]`. Holds `max_business_days`. This is the SLA matrix rendered in Settings → Workflow.

### WorkspaceSettings → `workspace_settings`
Single row, `id = 1`. Holds `capacity_hrs_per_wk` and `nine_stage_default`.

### Also
**Brand** → `brands` (name unique, colour, logo) · **ContentType** → `content_types` (label unique) · **TaskComment** → `task_comments` (cascade delete with task) · **TaskAttachment** → `task_attachments` (cascade delete with task)

---

## 6. Authentication and permissions

### Login: email + password only

**No Google OAuth.** Deliberately dropped — real setup work for an internal
tool with seven users, and it would tie logins to Google accounts we don't
control.

**No public signup.** Accounts exist only when an admin creates them, at
Settings → Team & Access → Add member. Passwords are bcrypt-hashed before they
touch the database, and each row has a **Reset** and a **Generate** control.

### NextAuth was removed. Read this before touching auth.

The app used NextAuth v4 with the Credentials provider. It could not be made to
work and was ripped out.

**The failure:** sign-in silently did nothing. No error, no cookie, no server
log — and `signIn()` returned `{ error: null, ok: true }`, reporting success.
Four plausible diagnoses were wrong before `/api/session-check` found it.
NextAuth's `core/index.js` contains:

```js
if (provider.type === "credentials" && !csrfTokenVerified)
  return { redirect: signin?csrf=true }
```

It bails *before* `authorize()` ever runs. The CSRF token and its cookie were
arriving unpaired behind the deployment's proxy, so every attempt was rejected
at a point that produced no evidence of itself.

**What replaced it —** `src/lib/session.ts`:

- One cookie, one fixed name: `fluxo_session` (kept through the rename — see
  the note at the top of this file).
- HMAC-SHA256 over the payload via Web Crypto (`crypto.subtle`), so edge
  middleware and the Node server use the *same* verifier. Signed by
  `NEXTAUTH_SECRET`, which kept its name to avoid a redeploy dance.
- `secure` is derived from `x-forwarded-proto` — the actual connection — never
  from an environment variable someone can forget to set.
- `src/app/api/login/route.ts` is a plain POST with no CSRF dance. It logs
  every outcome server-side under `[fluxo:auth]` while telling the browser one
  generic message, so a failure is diagnosable without being enumerable.
- `src/app/api/logout/route.ts` answers both GET and POST, so a stuck session
  can be cleared from the address bar.
- `src/app/api/session-check/route.ts` is deliberately public. It reports
  cookie *names* (never values), config flags and a plain-English diagnosis.
  It is what cracked the original bug; leave it in place.

**Route protection:** `src/middleware.ts` verifies that same cookie with that
same function.

```ts
matcher: ['/((?!_next/static|_next/image|favicon.ico|api/auth|api/login|api/logout|api/session-check|login).*)']
```

**Break-glass:** `scripts/reset-admin.ts` resets or creates an admin from
`ADMIN_RESET_EMAIL` and `ADMIN_RESET_PASSWORD`. Inert unless both are set. It
runs *before* the ClickUp import on purpose — the import refuses to start
without an admin, and `set -e` would abort the script before the reset ran,
which is precisely the situation it exists for. **Unset both once you are back
in,** or the password silently resets on every restart.

### The three access tiers

| Tier | Can do |
|---|---|
| `admin` | Everything — Capacity, Settings, team management, SLA config |
| `superuser` | Move tasks through stages they own; full board access |
| `user` | Own tasks and their own stages |

> ### ⚠️ Known regression: authorization moved to the application layer
>
> The original build enforced these tiers with PostgreSQL **Row Level Security
> policies** — the database itself rejected unauthorized reads and writes, and
> `supabase/verify-rls.sql` proved it.
>
> Prisma connects as a single database user, so RLS no longer applies. All
> permission checks now run in server actions and page-level guards in
> application code.
>
> **What this means in practice:** for an internal tool where every user is a
> known employee, this is a reasonable trade. But it is genuinely weaker than
> what we had. Anyone who obtains the `DATABASE_URL` has unrestricted access to
> every row, and a missing check in a server action is no longer caught by a
> second line of defence.
>
> **If you want the guarantee back:** create a restricted Postgres role for the
> app, re-add RLS policies, and set the session user per request. This is real
> work and was consciously deferred — not overlooked.

---

## 7. Pipeline and core behaviours

### The nine stages

| # | ID | English | Arabic | Phase | Owner role |
|---|---|---|---|---|---|
| 0 | `todo` | To Do | افكار للتنفيذ | Intake | — |
| 1 | `c-prog` | Writing | كتابة المحتوى | Content | — |
| 2 | `c-final` | Content Review | مراجعة المحتوى | Content | Marketing Manager |
| 3 | `c-check` | Islam Check | موافقة نهائية على المحتوى | Content | Managing Director |
| 4 | `r-design` | Ready to Design | جاهز للتصميم | Design | — |
| 5 | `d-prog` | Designing | تصميم | Design | — |
| 6 | `d-check` | Design Review | مراجعة التصميم | Design | Brand Director |
| 7 | `final-check` | Final Check | المراجعة النهائية | Ship | Marketing Manager |
| 8 | `publish` | Published | تم النشر | Ship | — (terminal) |

### Ownership is by role, never by name

Stage ownership resolves through `stages.owner_role` matched against `members.role`. There is **no person-name string matching** anywhere. If the Brand Director changes, you update that member's `role` and every Design Review task follows automatically.

Two distinct concepts, easy to confuse:

- **Task owner** — `tasks.task_owner_id`. Set at creation, fixed for the life of the task. Who is accountable end to end.
- **Current stage owner** — derived at render time from `STAGE_META[status].owner_role`. Changes as the task advances. Never stored.

### Published is terminal

`publish` has `terminal_flag = true`. Once a task is published it cannot move out — for any tier, by any route. No drag, no action, no admin override.

### Celebrations fire for one person

When someone advances a task out of a stage they own, a confetti overlay plus sound fires — **only for that person**, never broadcast to the team. Implemented as a direct Zustand call (`setCelebration(payload)`) in `TaskModal.handleAdvance`.

This was previously broadcast over Supabase Realtime so it appeared in other tabs. That code is removed. The current behaviour matches the original intent more closely than the Realtime version did.

### Drag and drop: reorder within a column, move across columns

@dnd-kit reorders cards **within** a column (local only, not saved). Dragging a card to **another** column moves the task through `moveTo` → `setTaskStage`, so it passes the same `allowedStages` check as Advance and the stage menu (`KanbanBoard.tsx` `handleDragEnd`). A column that isn't on the task's path refuses the drop. Since spec 021, a move into the design half without a production team Space opens the hand-off box instead of moving.

*(Corrected 2026-11-22: this section used to say cross-column drags were rejected. They have been allowed for some time.)*

### SLA and alert status

Business days elapsed since `stage_date` are compared against `sla_config.max_business_days` for the task's `(stage, content_type)` pair. Logic in `src/lib/alert-status.ts`, badge colours in `src/lib/tokens.ts`.

---

### The brief editor

`src/components/kanban/BriefEditor.tsx` plus the modules in
`src/components/kanban/brief-editor/`, rebuilt in spec 005
(`specs/005-brief-editor-ux/`). Design file: `design/brief-editor-ux.html`.

- **Click to edit, click away to finish.** There is no Edit or Done button.
  `TaskModal` records where the read brief was clicked (`anchorFromPoint`)
  and the editor starts there without the text moving; a click outside the
  brief or Esc ends editing.
- **Save contract.** `onSave(markdown) → Promise<boolean>`: `true` only once
  stored, and it must always settle. `TaskModal.applyPatch` resolves `false`
  on failure or a thrown action. The editor shows "Couldn't save · Retry",
  retries on a 2/5/15/30 s backoff, treats a save unsettled after 20 s as
  failed, and asks before leaving with unsaved text or an image still
  uploading (`onSaveStateChange` lets the panel's close button ask too).
- **Pasted and dropped images** upload through `TaskModal.uploadOne` (the same
  checks as the attachments area) and only when the bucket is configured;
  otherwise the editor explains why. A drop the editor handled is not
  uploaded again by the panel's window-level drop handler.
- **Stored format is unchanged Markdown**, with two editor-only blocks that
  reuse what the read view already understands (a YouTube link alone on a
  line; `[[toc]]`) and one addition: a table resized by dragging is stored as
  an HTML table with `data-widths`, `data-width`, `data-offset` (percentages),
  which `Brief.tsx` renders. Untouched tables stay pipe tables.
- **"/" menu, keyboard menus, roving toolbar focus**, all strings in the
  `briefEditor` message namespace (English and Arabic), colours from
  `BRIEF_UI` in `tokens.ts`, mirrored as `--brief-*` CSS variables.
- **Test it with the lab**: `npm run lab:brief` builds a standalone page that
  mounts the real editor with a stub host and runs Playwright scenarios
  (`scripts/brief-editor-lab/`). No database or login. One scenario per
  acceptance scenario in the spec, plus round-trip fixtures that every brief
  must survive unchanged. Set `LAB_CHROMIUM` if Playwright's own browser is
  not downloaded.

### Task attachments

The task panel's Attachments section lives in
`src/components/kanban/attachments/`, rebuilt in spec 007
(`specs/007-task-attachments/`). Design file: `design/task-attachments.html`
(Option A "Tidy" with its extras).

- **Layout.** `AttachmentsSection` is the section and the preview. Data comes
  in through props, so it runs in the lab without a database. Pure helpers sit
  beside it:
  - `names.ts`: two-line names that keep their ending, "Keep both" names,
    screenshot names, rename rules;
  - `order.ts`: newest first, the Latest pill, ages;
  - `limits.ts`: the size limit for this deployment.

  `TaskModal` supplies the upload, load and rename, routes paste and drop to
  the section, and draws comment file chips.
- **No compression, ever.** The stored file is the file that was picked.
  With a bucket, uploads go to `/api/attachments/<ref>` by `XMLHttpRequest`,
  which gives progress and keeps every check the fetch version had. Without a
  bucket the original is stored inline as a data URL, and anything over
  `MAX_INLINE_BYTES` (about 5 MB) is refused before it is read, never shrunk.
  The board's 360 px cover thumbnail (`cover_thumb`) is a separate display
  copy.
- **Delete with Undo.** Pending deletes are a non-persisted `pendingDeletes`
  slice of `useUIStore`. The timers are in `src/lib/pending-deletes.ts`, and
  nothing is sent to the server until the 5-second window ends. Closing the
  panel moves the delete to the bottom message (`PendingDeleteMessage`,
  mounted once in `src/app/(app)/layout.tsx` via `PendingDeletes`) with at
  least 6 seconds to undo. If the page is closed, it is sent with `keepalive`
  to `DELETE /api/attachments/<id>`. `removeAttachment` and that route share
  `src/lib/attachment-delete.ts`.
- **Comment file chips** are tokens in the comment text:
  `[📎 name](attachment:<uuid>)` (`src/lib/comment-files.ts`). `withRefs`
  draws them with the file's current name, or "name · deleted".
- **Strings** are in the `attachments` namespace (English and Arabic). Colours
  come from `ATTACH_UI`, `FILE_KIND_COLORS` and `BRIEF_UI` in `tokens.ts`; CSS
  is the `.fx-att-*` block in `globals.css`, using `--brief-*` and `--att-*`
  variables only.
- **Test it with the lab**: `npm run lab:attachments` (`scripts/attachments-lab/`)
  runs pure checks in Node (names, order, limits, the comment token, no colour
  literals, English/Arabic parity), then Playwright scenarios, one per
  acceptance scenario in the spec, against the real section with a stub host.
- **Dev server gotcha.** If CSS changes don't show in `next dev`, stop it and
  delete `.next/dev`: Turbopack's on-disk cache once served an old stylesheet
  across restarts.

### Video sheet

A second view of the board for long-form videos and their clips, spec 008
(`specs/008-video-sheet-view/`). Design file: `design/video-sheet.html`.

- **Data.** A video is a top-level task of type Video. A clip is any child of
  a video: an ordinary task with its own stage, SLA and owner. Its details
  (number, source, file name, in, out) are a `task_clips` row; length is never
  stored. `tasks.published_url` holds the post link; `tasks.dropped_at` marks a
  dropped clip. **Run `prisma db push` on deploy** (`scripts/migrate.sh` does).
- **Where it lives.** `src/components/sheet/`, hosted by `KanbanBoard` from the
  same task state as the board, so the two never disagree. The view is in the
  address: `/board?view=sheet&video=<id>&row=<id>`. "Open sheet" in the task
  panel goes there.
- **One move rule.** `src/lib/stage-moves.ts` (`allowedStages`) decides moves
  for the board's drag, `moveTask`, `setTaskStage`, bulk moves and the sheet's
  status menu. The sheet's status changes call the board's own `moveTo`, so the
  SLA reset and celebration are the board's.
- **Anyone adds clips.** `addClips` is the only creation path open to
  "user"-level members; it only makes Reel subtasks of a Video, owned by the
  person adding them. It locks the video row and skips file names already
  there (ignoring case), so two people pasting at once get one clip.
- **Video stage names** ("Editing", "Final Cut"…) are message strings
  (`sheet.stage.*`), shown in the sheet only. The pipeline is unchanged.
- **Files.** A Drive link is an attachment with content type `text/uri-list`
  (`addLinkAttachment`); it opens in a new tab, never in the preview. Uploads
  share `src/lib/attachment-upload.ts` with the task panel: no compression,
  the limit checked first, a video's first frame as the card cover.
- **Dropped clips** leave the board (`liveTasks` in `KanbanBoard`), the
  overview, capacity and projects queries. Restore moves `stage_date` so the
  business days in stage are what they were. `members.ts` still counts them on
  purpose: a member who owns a dropped clip must not be deletable.
- **Preferences.** The column set (`momentum.sheet.columns.<memberId>`) and
  Show dropped (`momentum.sheet.dropped`) are per-device `localStorage`, which
  constitution 2.1.0 §VI allows.
- **Test it.** `npm run lab:sheet` (`scripts/sheet-lab/`) runs Node checks and
  browser scenarios against the real sheet with a stub host.
  `npx tsx scripts/sheet-lab/seed.ts` puts the lab's video into the local
  database for checks against the running app.

### Content sheet

The team's content plan as a third view, **Board | Sheet | Content** (spec 009, `specs/009-content-library-sheet/`). Design: `design/content-sheet.html`.

- **Data.**
  - A theme is a project with `is_theme`, plus owner, frequency and audience.
  - Pillars are `content_pillars`.
  - A piece is any task in a theme; `tasks.pillar_id` and `post_url`.
  - Working doc and design are link attachments with `link_role`.
  - Archive is spec 008's `dropped_at`.
- **Grid.** `src/components/sheet/GridCore.tsx` is shared by both sheets. The video sheet's `SheetGrid` and the Content sheet's `ContentGrid` are models over it. Spec 008's lab guards it.
- **Paste plan.** `src/components/content/parse-plan.ts` reads the Content Library (merged cells, headings). `addPlan` in `src/actions/content.ts`:
  - re-reads every value;
  - takes `pg_advisory_xact_lock(hashtext('content-plan'))` with `$executeRaw`, because the lock returns `void`;
  - matches tasks by Task Link;
  - never stores a non-link as a link.
- **Who may add pieces:** admins, superusers, a theme's owner, and members who own or are assigned a live piece in it. Only admins and superusers create themes.
- **Columns** (the team sheet's): Title, Type, Status, Assignee, Working Doc, Design Link, Task Link, LinkedIn Link, Published Link, Pillar, Date.
  - **Type** is a filled pill, coloured from `CONTENT_TYPE_COLORS` in `src/lib/tokens.ts`.
  - **Task Link** opens the piece's task.
  - **Theme rows** read "Strategy · 7". Owner, frequency, cadence and audience are in the name's tooltip and the theme editor.
- **Owner:** there is no Owner column. A new piece is owned by its theme's owner (Samaa for the content plan). A member who is not the owner, an admin or a superuser becomes its assignee, so they can still edit it.
- **Test it.**
  - `npm run lab:sheet -- cus content` runs the Content scenarios.
  - `npx tsx scripts/sheet-lab/seed-content.ts out.html` seeds the seven linked tasks for checks against the running app.

### Sheet columns

Both sheets' columns can be shaped like a spreadsheet (spec 010, `specs/010-sheet-custom-columns/`). Design: `design/sheet-columns.html`.

- **Who.** Every signed-in member may rename, add, move, hide, resize and delete columns. The layout is shared, and each change records who made it and when; the Columns panel shows this as "Changed by …". Values in custom cells follow the row rule: the owner, the assignee, an admin or a superuser.
- **Records.**
  - `sheet_columns`: one row per column per sheet. A built-in column has its own key (`status`, `doc`…); a custom column has the key `c:<id>`. Fields:
    - name, position, width;
    - `shown_default` and `shown_in` (Video's sets are editing, copy and full; Content has one set, `all`);
    - `kind` and `options`, for custom columns;
    - `deleted_at`: delete is soft, Undo lasts 10 s, and the row is purged after a day.
  - `sheet_values`: one normalised value per custom column per task.
- **Pure rules.** `src/lib/sheet-columns.ts` holds the rules both the server and the browser use:
  - `applyLayout` and `applyOp`;
  - `parseValue` and `formatValue`, for the seven kinds: text, number, date, link, person, choice, checkbox;
  - `convertValues` (changing a column's kind);
  - `checkName` (no two columns share a name, built-in names included);
  - `headingKey` and `readPastedValues`, for paste.
- **Actions.** `src/actions/sheet-columns.ts`. Layout changes take `pg_advisory_xact_lock(hashtext('sheet-columns:'+sheet))`. The first layout change on a sheet writes a record for every built-in column, so later moves only renumber. Changing a kind converts values in the same transaction. Removing an option that rows still use requires a replacement or an explicit clear.
- **UI.**
  - `src/components/sheet/useSheetColumns.tsx` is the column layer both sheets use: the header menu (▾, or Alt+↓ from a cell), the Columns panel, the column editor, the delete confirmation, custom cells, and the type-ahead.
  - `GridCore` gives drag to reorder (Title stays first), and an edge handle to resize (double-click fits the column).
  - Typing on a Type or Choice cell opens a type-ahead list. A missing choice option can be added by anyone. A missing content type can be added by admins only (`addContentType`), and starts with Post's deadlines.
- **Paste.** Paste plan and Paste clips match pasted headings to columns by their current names, so renamed and custom columns fill too. Values that don't fit a column are listed and never stored. Headings with no matching column are listed as Not imported, each with an **Add as a column** button. Rows already in the sheet only get their empty cells filled. The server writes the values inside the paste's transaction (`src/lib/sheet-values.ts`).
- **Test it.** `npm run lab:sheet -- col vcol cols` runs the column scenarios. Open the lab with `#cols=1` to load the sample columns (`scripts/sheet-lab/column-fixtures.ts`).

### Board header

The band above every Board view (spec 011, `specs/011-board-header/`). Design: `design/board-header.html`, drawn from the team's reference image.

- **Three rows:**
  1. **Top bar**: Pipeline | Content tabs, search, the compact Inbox, the avatar (`UserMenu`, `variant="header"`).
  2. **Title row**: "Pipeline" or "Content" with the purple ticks, and + New task (hidden for `user` members).
  3. **The view's toolbar.**
- **Files.**
  - `src/components/board/`:
    - `BoardHeader` (rows 1 and 2);
    - `BoardToolbar`;
    - `BrandMenu` (with `pickBrand`);
    - `ViewPair` (Board | Sheet);
    - `HeaderMenu` (button with a menu, keyboard-ready);
    - `TitleTicks`.
  - CSS: the "board header (spec 011)" block at the end of `globals.css`, with its `--hd-*` variables.
  - Strings: `header.*`.
- **Tabs and views.**
  - `BoardTab` is derived from `BoardView`: `content` means the Content tab, and board or sheet means Pipeline.
  - The Pipeline tab returns to the last pipeline view.
  - `?view=sheet|content` links are unchanged.
- **The third row.**
  - Board: `BoardToolbar`, containing:
    - My tasks | Team tasks;
    - the brand dropdown;
    - Filters (`FiltersButton`, the same menu as before);
    - the "no project" note;
    - Board | Sheet;
    - Display options (`ViewMenu`).
  - Sheet: the video sheet's own bar, ending with `ViewPair`.
  - Content: the Content sheet's own bar.
- **The sheets** render inside `.fx-board-page.is-sheet` and take the height left under the header. The Inbox panel (as an overlay) and the task form now work on every view.
- **Search** filters cards on Board, and rows by title on Sheet and Content. On those two it keeps each match's video or theme row.
- **Test it.** `npm run lab:header`, plus `lab:sheet` (`pipe-*`) and `lab:inbox`.

### Board Inbox

What needs you, behind one header button (spec 006, `specs/006-board-inbox/`). It replaced the bell and the four "for you" cards. Design: `design/board-inbox.html` (tab "Option B · Inbox button").

- **One model.** `src/lib/inbox.ts` (`inboxModel`) works out every list from the tasks the board already holds. The button's number and the panel come from the same call, so they cannot disagree.
  - **Reviews:** a live task in a review stage whose `owner_role` is your role. The same rule as `holdsStage`.
  - **Your tasks:** `(assignee ?? owner) = you`, in a working stage, late, due today or undated.
  - **Done:** your Published tasks this week, plus the all-time total.
  - **Mentions and Team moved to the notification bell** (spec 012 R12). The Inbox has To do and Done, and its number counts to-dos only. `mention_reads` is kept: the launch backfill reads it.
- **Records.**
  - `mention_reads` (read state, per member and comment);
  - `task_snoozes` (Tomorrow, until the next local midnight, capped at 36 h);
  - `members.inbox_since`: mentions older than this minus 7 days start read. It was set by `db push` for existing members.
  - `members.inbox_pinned` and `members.show_week`.
  - Actions are in `src/actions/inbox.ts`. They act only for the signed-in member.
- **Moves.** Approve, Send back and Move on go through the board's `moveTo` (`setTaskStage`), so the rule and the celebration are the board's. The Send back note is `addComment`, naming the owner. Set date is `updateTask`.
- **Browser storage.** Only the pulse's "seen" list (`momentum.inbox.seen`), and the existing `momentum.board.upstream` for Columns before design.
- **Test it.** `npm run lab:inbox`: 9 Node checks and 30 browser scenarios, no database.

### Home

The page everyone lands on (`/`, and after signing in), first in the nav. Design: `design/home.html`, approved.

- **Alerts bar:** `PushOffer variant="home"`. It shows only while alerts are off on this device; on an iPhone outside the Home Screen app it shows the Add to Home Screen steps instead. **Turn on** asks for the browser's permission. **Not now** hides it for 14 days (`localStorage` `momentum.push.home`).
- **Greeting:** the shared `GreetingHeader` with `home`: no date and no tagline, and "you got this!" under the greeting. Working Hours keeps the full version.
- **Assigned to you** (`loadHome` in `src/lib/home.ts`): live, unpublished tasks assigned to you, overdue first, then by due date. Each shows its folder (Video for a video or one of its clips, Content for a piece under a theme project, otherwise Board) with the due date beside it. The open icon goes to `/board?task=…`.
- **Mentions and replies:** your five latest unread `mention`, `reply`, `sheet_mention` and `sheet_reply` notifications, each linking to its target. The board marks it read on arrival (`n=`).

### Notifications

What happened on your tasks, behind the bell beside the Inbox (spec 012, `specs/012-notifications/`). Design: `design/notifications.html`.

- **One place makes them.** `notify(tx, event)` in `src/lib/notify/notify.ts`. Actions call it through `notifyAfter()`, after their own write, in a transaction of its own, so a notification failure never fails the move, comment or upload.
  - **Who:** `resolveRecipients` (`recipients.ts`, pure). Assignee, owner, creator and followers; for stage events, the stage's holders (`holdsStage`). Never the actor; one row per person; muted followers skipped except for mentions and assignments; kinds turned off in the app dropped.
  - **Grouping** (`group.ts`): comments, replies (per thread) and attachments on one task join an unread group for 2 hours, under a per-recipient advisory lock. Mentions and assignments never group.
  - **Following** (`task_followers`): automatic on create, assign, comment, mention; the Follow / Following button in the task panel; "Turn off notifications for this task" sets `muted`.
- **Triggers** live in the actions: comments and replies (`src/lib/comments.ts`), moves (`setTaskStage`, `moveTask`, bulk), new tasks (and one summary per paste), assignments, `@` in comments and in the brief (`description_mentions`), attachments and links, due soon / overdue (scheduler).
- **The screen.** `src/components/notifications/`. `NotifyProvider` (in `AppShell`) polls `GET /api/notifications/pulse` every 8 s visible, 60 s hidden, and owns toasts and opening. `NotificationBell` and its panel, `NotificationList` rows, `NotificationsPage` (`/notifications`), `NotificationSettings` (`/notifications/settings`), `PushOffer`. Sentences are built at display time from `notifications.msg.*` (EN/AR, ICU plural and gender select) with `messageFor()`.
- **Opening.** `openNotification` marks it read and returns the target. On the Board it opens the task in place, at the comment (highlighted) or at Attachments; elsewhere it goes to `/board?task=…&comment=…`. A deleted task shows "This task is no longer available".
- **Replies.** One level: `task_comments.parent_id`. A reply to a reply joins the top comment's thread. `ReplyComposer` under each comment.
- **Pictures, like Facebook** (design `design/notification-avatars.html`). `GET /api/avatar/[id]` (open without sign-in, so mail apps and phones can fetch it) draws the member's photo, or initials on `avatarColor`, with the Momentum icon as a corner badge, as a PNG via `next/og`. Photos must be PNG, JPEG or GIF links; anything else falls back to initials. Phone alerts use it as their image, with the latest person's name as the title and the comment quoted (`alertWords` in `src/lib/notify/avatar.ts`); emails put it beside each item. The address carries a version that changes with the name or photo. iPhone always shows the app icon on web alerts (Apple's rule); there the name still leads. Needs `APP_URL` (or `NEXTAUTH_URL`) for the absolute address.
- **Send a test** (design `design/notification-test.html`). The last card in Notification settings calls `sendTestNotification` (`src/actions/notifications.ts`). It makes a `test` notification in the member's own bell, which opens Notification settings; the kind is not in the settings table. It pushes to every device the member has alerts on, even while active (`pushTest`), and emails straight away even on Daily summary (`sendEmailResult`). It returns each channel's outcome with the service's reason, and is limited to one every 30 seconds. Do not disturb and email Off are respected and reported.
- **Defaults.** Everything is on: the app, the phone and email for every kind, with Instant email (`DEFAULT_SETTINGS`, `DEFAULT_EMAIL_MODE` in `src/lib/notify/settings.ts`; `members.email_mode` defaults to `instant`). Members turn off what they don't want. The one-time `notify-defaults-on-v1` step in `prisma/seed.ts` moved existing members from the old defaults (phone only for urgent kinds, no email, Daily summary): Daily summary became Instant, Off stayed Off, and a phone switch turned off on an urgent kind stayed off.
- **Phone and email.** Web Push (`web-push`, `public/push-sw.js`, push-only, no fetch handler) when the kind is on for the phone, DND is off and the member hasn't been active for 60 s. Email: instant (sent as the notification is made, from `deliver()`; a grown group is sent again with its new count; the every-minute job retries what's unsent from the last day) or a daily summary at 08:30 `NOTIFY_TZ`. Text in the member's stored `locale`.
- **Scheduler.** `src/instrumentation.ts` starts `src/lib/notify/scheduler.ts` on the one `next start` process (`NOTIFY_SCHEDULER=0` turns it off): every minute instant emails; hourly due reminders (`due_reminders` keeps it to once); 08:30 daily summaries; 03:00 clean-up of notifications older than 90 days. `POST /api/notifications/tick` with `x-notify-secret: $NOTIFY_TICK_SECRET` is the fallback.
- **Audit, 1 Dec 2026** (user: the same two overdue alerts all day, none for mentions or comments).
  - *Repeated overdue alerts:* the 03:00 clean-up deleted the reminder key (`due_reminders`) of tasks due over 30 days ago, and it runs again on every restart past 03:00 (its "done today" is in memory), so each deploy re-announced long-overdue tasks. Keys now go only when the task's due date moved or it was published, archived or deleted (`runCleanup`). Check: `scripts/notify-lab/overdue-once.ts`.
  - *Missing phone alerts:* "active in Momentum" (no phone alert, a toast instead) meant a visible, focused tab, so a computer left on Momentum held back every phone alert all day. Active now also needs a key, click, scroll or touch in the last minute (`IDLE_MS` in `NotifyProvider.tsx`).
  - Every skipped phone alert is logged with its reason: `[notify] no phone alert: <kind> <id> for <member>: <reason>` (`pushNotifications`).
- **Environment on Cranl.**
  - Phone alerts: nothing to set, and no VAPID settings are read. The app makes its own signing key pair on first use and keeps it in `workspace_settings` (`vapid_public_key`, `vapid_private_key`; `vapidKeys()` in `src/lib/notify/push.ts`). Never change or clear the pair once devices have subscribed: every device would have to turn alerts on again. A new, empty database makes a new pair.
  - Email (`src/lib/notify/email.ts`), set up as on the Forefront website:
    - **Provider.** `RESEND_API_KEY` uses Resend. `SMTP_HOST`, `SMTP_PORT` (default 587; 465 means TLS, or set `SMTP_SECURE`), `SMTP_USER` and `SMTP_PASS` use any SMTP provider, such as MailerSend or Google Workspace. Resend wins if both are set. With neither, nothing is sent and Notification settings says email isn't set up.
    - **Sender.** `EMAIL_FROM_ADDRESS` and `EMAIL_FROM_NAME`, which default to `no-reply@forefront.consulting` and "Forefront Consulting". The older `EMAIL_FROM` still works when neither is set. The sending domain must be verified with the provider, or every email fails.
    - **Pace.** Sends go out at 2 a second (`EMAIL_RATE_PER_SEC`), Resend's default limit. A "too fast" or temporary refusal (429, 5xx, SMTP 4xx, a dropped connection) is tried up to 4 times. A permanent one, such as a bad sender or login, fails at once and is logged as `[notify] email refused`.
    - **Links.** `APP_URL` (or `NEXTAUTH_URL`) for the links in emails.
  - Optional: `NOTIFY_TZ` (default `Africa/Cairo`), `NOTIFY_SCHEDULER`, `NOTIFY_TICK_SECRET`.
  - Without the keys, the bell, toasts and settings still work; the device row says alerts aren't set up and settings say email isn't.
- **Launch backfill.** `scripts/notifications-backfill.ts`, run by `scripts/backfill.sh`: followers for live tasks, and unread mentions from the last 7 days as notifications. Safe to run twice.
- **Test it.** `npm run lab:notify` (11 Node checks and 35 browser scenarios with a stub server). Against a running production build: `node scripts/notify-lab/realapp/run.cjs <dir>` (36 checks, quickstart §3).

### Sheets

Spreadsheet editing and Excel-style sheet tabs (spec 013, `specs/013-spreadsheet-editing/`). Design: `design/sheets.html`.

- **Routes.** `/sheets` is the home page (folder cards, pins, New folder, a 10-second Undo on delete). `/sheets/[folderId]` opens a folder as a workbook. Content and Video are linked folders: their first tab is the board's own sheet (`KanbanBoard surface="sheets"`, data from `loadBoardData` in `src/lib/board-data.ts`, shared with `/board`). Sheets is third in the nav. Pinned folders show under it in the sidebar (`loadPinnedFolders`, `PinnedFolders`).
- **Grid engine.** One engine for every sheet: `src/components/sheet/GridCore.tsx`. Spreadsheet features are optional model hooks: `selection`, `writeCells`, `pasteAsRows`, `onUndo`/`onRedo`, `contextMenu`, `rowHeight`, `multiline`. The `spreadsheet` flag adds blank-sheet conventions: a row number selects its row, Home goes to column A, and Tab just moves. Above 150 rows, rows are windowed.
- **Blank sheets.** `src/components/sheets/BlankSheet.tsx` over a `SheetDoc` (`src/lib/sheet-doc.ts`). Rows and columns have client-made ids and double-precision positions (`sheet-positions.ts`). Only filled cells are stored. Limits: 5,000 rows, 200 columns, 50,000 characters per cell.
- **Workbook.** `Workbook.tsx` keeps each sheet's document, undo stack (`sheet-undo.ts`, 100 steps) and outbox (`useOutbox.ts`). The outbox batches every 400 ms, sends at most 2,000 cells per call, and retries at 2/4/8/16 s, then every 30 s. `TabBar.tsx` and the menus (`PopMenu.tsx`) follow Excel's order. Dialogs are in `Dialogs.tsx`.
- **Linked sheets.** `useLinkedEditing` gives the Video and Content grids ranges, paste, clear, cut and undo. Each cell goes through the sheet's own single-cell save. Clip lists, plans and single links still open their previews (`pasteAsRows`). Team columns are open to any member on a live task (R8).
- **Server.** `src/actions/sheets.ts`: folders, sheets, `applySheetChanges` (one transaction; refuses on protection or limits; skips gone rows and columns), and the tab actions. Backfill: `scripts/sheets-backfill.ts`.
- **Clipboard.** `src/lib/sheet-clipboard.ts` reads HTML tables and Excel-quoted TSV, and writes both.
- **Linked menus.** `useLinkedMenu`: the Video and Content sheets' cell, row and heading menus (new clip or piece, drop or archive with Undo, insert column, delete team columns), and row heights shared by the team (`setLinkedRowHeights`, loaded by `loadBoardData`).
- **Checks.** `node scripts/spreadsheet-lab/realapp/run.cjs` (running app), `perf-axe.cjs` (5,000-row speed and axe), `npm run lab:spreadsheet` (pure), `npm run lab:sheet` (linked grids), and the smoke test in `scripts/spreadsheet-lab/smoke/`. Open items are in `specs/013-spreadsheet-editing/validation.md`.

### Daily hours

Each member logs the hours they worked each day (spec 014, `specs/014-daily-hours/`). Design: `design/hours.html`.

- **Data.** `work_days` holds one row per member and calendar day: `hours` (0–24, quarter hours) or `off`. No row means Missing. `members.hours_prompted_on` is the last day the reminder opened. Dates are the member's own calendar day, sent by the browser as `YYYY-MM-DD`; the server allows one day ahead for time zones.
- **Rules.** `src/lib/hours.ts` (pure):
  - the working week is Sunday to Thursday;
  - it parses what members type: `7.5`, `7,5`, `7:30` and Arabic digits;
  - it validates lines: future, more than 30 days back for members, duplicates;
  - it works out totals and writes the CSV.
- **Server.** `src/actions/hours.ts`:
  - `hoursStatus`, `myHours`, `saveDays` (all or nothing; admins can pass `memberId`) and `dismissReminder`;
  - `teamHours`, admins only.
- **Screens.**
  - `TodayHours` on My Day (not in the team view), with the 7-day strip, the week total and "Log several days".
  - `HoursReminder`, mounted in `AppShell`: it opens once a day, never over another dialog.
  - `DaysForm`, shared by both.
  - `/hours` and `/hours/export` (CSV, admins only), with "Hours" in the admin nav.
- **Checks.**
  - `npm run lab:hours` (pure);
  - `scripts/hours-lab/smoke/run.ts` (actions on PostgreSQL);
  - `node scripts/hours-lab/realapp/run.cjs` (running app, two members, axe).

### Sheet formatting and comments

Excel's Home tab and threaded comments on every sheet (spec 015, `specs/015-sheet-formatting-comments/`). Design: `design/sheet-formatting.html`. All three stages are built: stage 1 (formatting, number formats, comments), stage 2 (Format Painter, Paste Special, Clear, Fill, Find & Replace, hide and unhide, Freeze Panes) and stage 3 (cell styles, Format as Table, sort, filter, conditional formatting).

- **Data.**
  - `sheet_formats(sheet_id, row_key, col_key, style)`: a style for a cell, a whole row (`col_key ''`), a whole column (`row_key ''`) or the sheet (both `''`). Keys are a blank sheet's row and column ids, or a task id and column key on the Content and Video sheets. They are not foreign keys, so undoing a row delete, or restoring a task, brings formatting back.
  - `sheet_merges`: blank sheets only, by the row and column ids at the edges.
  - `sheet_comments`: a thread is its first comment (`root_id` null) plus replies; resolve is kept on the root; delete is soft.
  - Stage 2: `sheets.frozen_rows`, `frozen_cols`; `sheet_rows.hidden` and `sheet_cols.hidden`. These are saved as a `view` change through `applySheetChanges`, with undo like any other change.
  - Stage 3: `sheet_rules` (conditional formatting: range, kind, args, look, priority) and `sheet_tables` (blank sheets, by corner ids). `sheets.view` holds the filter area, the filter and, on the Content and Video sheets, the sort.
- **Rules.** `src/lib/sheet-format.ts` (pure): the `CellStyle` validator, layering (sheet → column → row → cell), cached CSS (`toCss`), number and date display through `Intl` (values stay as typed), the selection and border planners, and the clipboard's CSS reading and writing.
- **Server.**
  - `src/actions/sheets.ts`: `applySheetChanges` takes `formats` and `merges` (protected sheets refuse others' formatting); `loadLinkedSheetExtras` and `applyLinkedFormats` serve the Content and Video sheets (any member, never a task change, no merges).
  - `src/actions/sheet-comments.ts`: list, add, reply, edit (author), delete (author or admin), resolve, reopen. Mentions are read from the `@Name`s in the text.
  - Notifications `sheet_mention` and `sheet_reply` (`notifySheet` in `src/lib/notify/notify.ts`) have `task_id` null and carry the cell in `meta`; `sheetTarget` turns that into `/sheets/<folder>?sheet=<id>&cell=<row>:<col>`.
- **Screens.**
  - The toolbar, pickers, Format Cells and the phone bottom sheet live in `src/components/sheets/format/`.
  - They talk to the open sheet over document events (`format/bus.ts`), because the Content and Video sheets are rendered by the board's page.
  - `BlankSheet` handles formats, merges, autofit rows and styled copy and paste.
  - `useLinkedFormats` does the same for the Content and Video grids; their server calls come from the workbook through `LinkedFormatsContext`.
  - Comments: `src/components/sheets/comments/SheetComments.tsx`.
  - Stage 2: the tools' pure parts (find, replace, transpose, painter and clear patches) are in `src/lib/sheet-tools.ts`. Find & Replace and Paste Special are in `format/EditTools.tsx`. The painter lives in `Workbook.tsx`. Each tool is a `FormatCmd` on the bus, so the blank and linked sheets each carry it out.
  - Stage 3: the pure parts (rule evaluation, sort, filter, grouping, cell and table styles, data bars) are in `src/lib/sheet-rules.ts`. The galleries, filter menu and dialogs are in `format/StyleTools.tsx`. Blank-sheet Sort gives rows new positions (undo kind `rowOrder`). The Content and Video sheets get their rows arranged by `src/components/sheet/useLinkedView.ts`: sort and filter inside groups, by what a cell shows. It also loads their formats and rules, once.
  - Hidden rows and columns are filtered out of a blank sheet's grid. Grid positions count visible rows only, but names and numbers use the row's real place, so hiding row 5 leaves row 6 numbered 6. Frozen rows and columns are sticky in `GridCore`.
  - On the Content and Video sheets, Fill, Replace, Clear contents and Paste values go through each task's own save, and cells the person can't edit are counted. Hide and Freeze are off there, with the reason shown.
- **Know before you change it.**
  - Ctrl+1 is Chrome's own tab key, so Format Cells opens from the toolbar button or "More number formats…" there.
  - The outbox waits 400 ms before saving, as for cell edits.
  - Clear Comments only removes your own comments (an admin's: all). Paste Special can't paste comments, because they don't travel on the clipboard.
  - A blank sheet has one filter area, as in Excel. Rules count only the rows on screen. Sorting across merged cells is refused.
- **Checks.**
  - `npm run lab:spreadsheet` (pure, plus Excel and Google Sheets clipboard fixtures in Chromium);
  - `scripts/spreadsheet-lab/smoke/run.ts` (actions on PostgreSQL);
  - `node scripts/spreadsheet-lab/realapp/format.cjs` (running app: two members, the Content sheet, Arabic, a phone, axe).
  - `node scripts/spreadsheet-lab/realapp/editing.cjs` (stage 2 on the running app).
  - `node scripts/spreadsheet-lab/realapp/styles.cjs` (stage 3 on the running app).

### Sheet task links

A blank sheet's columns can follow board tasks (spec 016, `specs/016-sheet-task-links/`). Design: `design/sheet-task-links.html`.

- **Data.**
  - `sheet_rows.task_id`: a row's task, set null when the task is deleted.
  - `sheets.task_map`: `{ taskCol, fields: { colId: TaskField } }`.
  - A mapped cell keeps a snapshot of the last value the sheet showed, in `sheet_cells`.
- **Rules.**
  - `src/lib/sheet-links.ts` (pure): reading Task cells (links, ids, titles), matching, cleaning a mapping, which fields a task has, and reading typed members, stages, priorities and dates.
  - `src/lib/sheet-links-server.ts`: values per field, two-query matching, snapshots.
- **Server.** `src/actions/sheet-links.ts` has `resolveTaskCells`, `linkColumn`, `writeTaskFields`, `refreshTaskFields`, `taskValues`, `searchTasks`, `linkChoices` and `createTasksForRows`.
  - Every task change calls the board's own actions, so the rules, notifications and celebrations are the board's.
  - `applySheetChanges` saves `taskMap` and `rowTasks` through the outbox.
- **Screens.**
  - `src/components/sheets/links/useTaskLinks.tsx`, whose `applyRouted` sits in front of BlankSheet's `apply`.
  - `links/LinkDialogs.tsx`: Link to board, Choose a task, Add tasks, Create tasks.
  - The workbook's Board ▾ menu, beside Comments.
- **Know before you change it.**
  - The first row counts as headings unless it holds a task link.
  - Undo of mapped cells replays through `writeTaskFields` (`replayTaskFields` in the workbook).
  - The Content and Video sheets can't be linked this way.
- **Checks.**
  - `npm run lab:spreadsheet`;
  - `scripts/spreadsheet-lab/smoke/run.ts`;
  - `scripts/spreadsheet-lab/smoke/links-perf.ts`;
  - `node scripts/spreadsheet-lab/realapp/links.cjs`.

### Several areas (Ctrl+click)

Every sheet's grid can select separate areas, as in Excel (spec 017, `specs/017-multi-area-selection/`). Design: `design/multi-area-selection.html`.

- **How it works.**
  - Ctrl/Cmd+click and drag add an area; Ctrl/Cmd on a selected cell takes cells out.
  - Shift+F8 is Add to selection.
  - Ctrl/Cmd+Enter fills every selected cell. Alt+Enter is the in-cell line break.
- **Grid.** `GridCore` keeps the earlier areas by key (`extra`); the newest is still the active cell plus its far corner. `onSelect(rect, areas)` gives the hosts every area, newest last. `onAreasNotice` passes on what was refused (copy, cut, paste or the 100 cap).
- **Pure helpers.** `src/lib/sheet-selection.ts` has `subtract`, `unionCells`, `copyLayout`, `areaLabel`, `wholeRows` and `wholeCols`.
- **Hosts.** BlankSheet and `useLinkedFormats`:
  - apply formats per area, merged into one undo step (`planAreas`);
  - clear the union of the areas.
- **Tools that need one area.** The tools that need one block check `FormatState.areas` and say "Works on one area".
- **Check.** `node scripts/spreadsheet-lab/realapp/areas.cjs`.

### Sheet header (menu bar, strip, name box)

The sheet header follows the familiar spreadsheet layout (spec 018, `specs/018-sheet-toolbar-layout/`). Design: `design/sheet-toolbar.html`.

- **Title row.** The name and save status, with Board ▾ and Comments.
- **Menu bar.** File · Edit · View · Insert · Format · Data · Help.
  - File is the sheet's tab menu.
  - Data › Board is the Board menu.
  - Submenus open beside their item (`PopItem.sub`).
- **Strip.** One rounded strip of the everyday tools. Groups that don't fit move under ⋮; the overflow is measured in `FormatToolbar`.
- **Name box and cell bar.**
  - The name box shows `FormatState.range`; on blank sheets, typing a cell or range jumps there (`goto`).
  - The cell bar saves through `setValue`.
  - `insert` is the Insert menu's command.
- **Where things live.** Everything is in `src/components/sheets/format/FormatToolbar.tsx`, apart from the title row (Workbook). The phone keeps the Format sheet.
- **Checks.**
  - `node scripts/spreadsheet-lab/realapp/header.cjs`.
  - Older labs reach moved controls through `realapp/toolbar.cjs` (`tool(page, key)`).

### Task fields in team sheets (ClickUp style)

Spec 019, stage 1 (`specs/019-linked-cell-controls/`). Design: `design/task-fields.html`. The Content and Video sheets move to the same model in stages 2 and 3.

- **Model.** A team sheet stays a spreadsheet. A row is a task only when its task column links one (spec 016).
  - A column in `taskMap.fields` is a *field column*: its cells on linked rows show and edit the task's value with the Content sheet's controls (`links/FieldCells.tsx`).
  - Every other column is a regular column.
- **Settings.**
  - ⚙ Fields (title row) and Data › Task fields open the drawer (`links/FieldsPanel.tsx`, event `FIELDS_OPEN`).
  - The drawer offers the task column, Group rows by, a switch per field, and the regular columns.
  - ＋ after the last heading (`GridCore.tailHeader`) adds a field or a regular column.
  - A column's menu offers Use this column for a task field ▸, Hide field, Turn into a regular column, and Values….
- **Sheet words.** `taskMap.words` maps a stage, type or priority to this sheet's words, and `taskMap.show` picks whether cells show the sheet's words or the board's names.
  - Typed, pasted and filled words match through `wordValue` (case and spaces ignored).
  - Match the values builds the words when a column becomes Stage, Type or Priority. It can also move the tasks to the column's values.
- **Saving.** Picks go through the same path as typing: a cell change, then `applyRouted`, then `writeTaskFields`. The board's rules, refusals and one undo step all apply.
- **Column drag.** Drag a heading onto another, or onto ＋ for the end. This is a `colOrder` change (positions are fractional), saved as `colPositions`.
- **Group rows by.** `view.groupBy` holds theme › pillar, stage, assignee, type, or a column. `groupRows` in BlankSheet orders the visible rows, and `GridCore.rowBand` draws the bands. The headings row stays on top.
- **Task column.** A linked row's Task cell is the task's title (rows link by title; a pasted link becomes the title; Refresh keeps it current). Unlinked rows offer ＋ Create task. The read-only **Task link** field shows Open task or Create task.
- **Content look for team sheets.** `view.look` is 'content' or 'grid'; it's unset by default, which means content when the sheet is linked.
  - In the Content look, BlankSheet hides the headings row (`headRow`) from the grid and shows its cells as the header names (with ▾ → Rename).
  - It groups Theme › Pillar by default (`groupRows`, with two-line bands through `GridCore.rowBandHeight`).
  - It renders the Content-style bar and summary above the grid. Mine and Show done filter `baseRows`.
- **Content sheet (stage 2).**
  - `ContentGrid` hosts `PresetFieldsDrawer`, ＋ and Values.
  - Columns and ⚙ Fields open the drawer.
  - Group by, words and show live in the linked sheet's `view` (`LinkedView`, saved through `applyLinkedFormats`).
  - `regroupContent` (`content/rows.ts`) builds the Stage, Assignee, Type or None groups.
  - Status and Type read typed and pasted words (`readWord`) before `ContentSheet.onCommit` moves or retypes the task.
- **Video sheet (stage 3).**
  - `SheetGrid` hosts the same drawer, ＋ and Values.
  - Group by (Video, Stage, Editor) uses `regroupVideos` (`sheet/rows.ts`) and moves whole videos with their clips.
  - Status reads typed and pasted words, and `VideoSheet.onCommit` moves the task.
- **Checks.** `node scripts/spreadsheet-lab/realapp/fields.cjs`, `content-fields.cjs` and `video-fields.cjs`.

### Excel power tips in the sheets (spec 020)

Spec 020 (`specs/020-excel-power-tips/`), stage A (US1–US3), stage B (US4–US6) and stage C (US7–US8), below. Stage A design: `design/power-tips-a.html` (Excel's behaviour and wording, drawn in the app's look). No formulas (FR-015). Stages B and C each have their own design and PR.

- **Keys (GridCore).**
  - Shift+Space selects the row, Ctrl+Space the column, and Ctrl+Shift+Space everything. The active cell moves to the block's corner, because the grid's selection always starts at the active cell.
  - F4 repeats (`onRepeat`). Ctrl+Y with nothing to redo repeats too, decided in BlankSheet with `canRedo`.
  - Ctrl+E runs Flash Fill (`onFlashFill`). Ctrl+; enters today's date and Ctrl+Shift+; the time (`nowText`).
  - Alt+↓ on a text cell opens Pick From Drop-down List (`pickList`), before the column menu.
  - A double-click on the active cell's edge jumps like Ctrl+arrow.
- **Zoom and view.**
  - Ctrl+wheel and Ctrl+= / − / 0 set the zoom. It's CSS `zoom` on the grid, and windowing divides by it.
  - The workbook keeps the zoom per sheet (`momentum.sheet.zoom.<id>`). It reaches the Content and Video grids through `zoomBus` and `ZOOM_EVENT`.
  - Shift+wheel scrolls sideways. Ctrl+F1 collapses the strip (`momentum.sheet.strip`).
  - Alt alone shows KeyTips. Letters are read by key code, so they work in Arabic: F, E, W, N, O, A, Y.
- **Status bar.** It sits under the tabs (`data-statusbar`) and shows the mode (Ready, Add to selection, "Flash Fill Changed Cells: N"). On a blank sheet it also shows Average, Count and Sum, from `report()` and capped at 50k cells. It has the zoom slider and a % menu; phones have no slider.
- **Go To.** F5 / Ctrl+G and Edit › Go To… open the Go To dialog, whose Special… button opens Go To Special.
  - Go To Special (`goSpecial` in BlankSheet) offers the choices that need no formulas. It works within the selection when that's more than one cell, otherwise within the used range.
  - The result is folded into areas (`foldCells`, at most 100) and selected through `GridCore.selectAreas`.
- **The fill handle.**
  - `sheet-fill.ts` is pure. `planSeries` handles numbers (trend and growth), dates (days, weekdays with a Fri/Sat weekend, months, years), English and Arabic day and month names, custom lists, and text ending in a number. `learnFlash` is the Flash Fill learner.
  - GridCore draws the handle on the newest single area and handles the drag: a dashed target, a value tip, Ctrl to swap copy and series, Shift to insert, drag back to clear, right-drag for the menu, and double-click to fill to the end.
  - The host builds the step (`onFill`). Auto Fill Options re-runs the last fill another way: an undo plus a new step computed from the doc before the fill (`lastFill.base`).
  - The Content and Video sheets get the same tools through `useGridTips`, and every write goes through their `writeCells(…, 'fill')`, so the board's rules apply. The tools:
    - zoom and the fill handle, with custom lists via `tipsBus`;
    - Alt+↓ and Ctrl+;;
    - Go To by row number, and Go To Special with the choices in `LINKED_SPECIAL`;
    - F4 / Ctrl+Y repeat of the last formatting command sent to the sheet;
    - Flash Fill and Series…;
    - the status bar's mode and figures (`STATUS_EVENT`).
  - Data Validation stays a team-sheet tool.
- **Custom lists.** `workspace_settings.fill_lists` holds them, read with `loadFillLists` and written with `saveFillLists` (admins only). They're edited in Data › Custom Lists… or Settings › Sheets.
- **Data validation.** The `sheet_validations` table holds one `rule` JSON per range (Excel's Settings, Input Message and Error Alert tabs). It is cleaned by `sheet-validate.ts` on both sides and changed through the `validations` change kind (whole list before and after, like tables).
  - The selected cell shows ▾ (lists) and its input message.
  - A typed value outside the rule brings the Stop, Warning or Information alert. Pasted and filled values that a Stop rule refuses are counted as `invalid`.
  - Deleting rows or columns trims the ranges (`validationsAfter`). An insert inside a range grows it, because the range is held by its edge ids.
- **Leading apostrophe.** `'007` is stored as `007`, and the cell is set to Text.
- **Checks.** `node scripts/spreadsheet-lab/realapp/tips-a.cjs` (73 checks), and `npm run lab:spreadsheet` (`tips-*` pure checks).

**Stage B (US4–US6).** Design: `design/power-tips-b.html`.

- **Formats.**
  - `sheet-numfmt.ts` reads Excel's custom codes: up to four sections, `0` `#` `,` `.` `%`, scaling by trailing commas, quoted text, `\x`, and `@` in the text section. Colours, conditions, `E+`, `_` and `*` are refused with a reason (`patternError`).
  - Custom codes are stored as `NumberFormat { kind: 'custom', pattern }`, which `display()` uses. Format Cells › Custom lists Excel's codes. A date code typed there is stored as a date pattern, as before.
  - Center Across Selection is `ha: 'across'`. The text spans the following empty cells that also carry `across` (`acrossWidth` in BlankSheet), with no merge.
  - Conditional formatting has `icons` rules (3 Arrows, 3 Flags, 3 Traffic Lights). Thresholds are percents of the range or numbers, with reverse and icon-only options. The grid draws them through `GridModel.cellIcon` on team sheets and the Content and Video sheets.
  - A rule's `args.row` + `args.col` tests one column and gives the look to the whole row of its range.
  - Format › Cell size has AutoFit Row Height (heights go back to automatic) and AutoFit Column Width (measured with the same canvas as row fit, `fitWidth`).
- **Clean up (Data menu, team sheets).** `sheet-clean.ts` returns plans; BlankSheet makes each one undo step, with a "N cells changed" note that has Undo (`onNotice(text, true)`).
  - **Remove Duplicates** (`dataScope`: the selection, the table or the current region; headings guessed as Excel does). It keeps the first of each kind and closes the range up. It moves cells, not whole rows.
  - **Text to Columns:** delimiters or fixed widths, a preview, and column formats or skip. When the columns to the right hold data, it asks before replacing it.
  - **Trim Spaces and Clean, Change Case, Convert Text to Numbers, Fill Blanks from Above.**
  - **Green corner:** a number kept as text (Text format over a numeric value) gets it. Its ! offers Convert to Number or Ignore Error; ignored cells are kept per member in `momentum.sheet.ignore.<id>`.
  - **Find** takes Excel's wildcards everywhere (`wildRegex` in `sheet-tools.ts`).
  - **Paste Special** has Add, Subtract, Multiply and Divide (one copied number; non-numbers are counted), Skip blanks, All except borders, and Validation and Column widths. The last two come from the cells last copied on this sheet (`GridModel.onCopied`). Formulas, Comments and Paste Link stay greyed.
- **Tables.**
  - Ctrl+T (or Ctrl+L, which browsers leave to the page) opens Create Table.
  - **Total Row:** `sheet_tables.totals` holds `{ colId: 'sum' | 'avg' | 'count' | 'countNums' | 'max' | 'min' | 'none' }`. The row under the table becomes the Total row, inserting one if that row holds data. Its first cell holds the word "Total"; the others are computed from the visible rows (`totalOf`), so filters and slicers change them. Each has a ▾ on the active cell.
  - **Slicers:** `view.slicers` (`{ id, tableId, col }`) are drawn as boxes at the sheet's end side. A click sets `view.filter[col]`; ☰ or Ctrl+click selects several, and ✕ clears.
- **Advanced Filter** uses Excel's criteria range, not a builder (a change from the plan's AND/OR builder, approved in the design).
  - `readCriteria` reads the headings and cells (`Meta`, `>1000`, `<>Draft`, `*teaser*`; plain text matches values that begin with it, as in Excel).
  - In place, it is stored as `view.advanced` (list range ids + groups + unique) and hides failing rows next to the filter.
  - The copy goes to a new sheet (`onNewSheet` → `newSheetWith` in the Workbook) or to a cell on this sheet.
- **Groups.** `sheet-outline.ts` keeps Excel's per-row levels as groups by ids in `view.outline` (8 levels, 200 groups). Shift+Alt+→ / ← and Data › Group group and ungroup. Collapsed groups hide rows through the filtered-out set, apart from Hide, so Unhide doesn't fight them. The bar beside the row numbers draws brackets with − / +, and the corner has the level buttons. Column groups show a line above the letters and − / + on the column after them; the corner's level buttons are for rows.
- **Status bar.** Right-click it (or ⋯) for Customize Status Bar: Average, Count, Numerical Count, Minimum, Maximum, Sum and the Zoom Slider. The choice is kept per member in `momentum.sheet.stats`. Min and Max come from `report()` on team sheets and `useGridTips` on the linked sheets.
- **Selection over fills.** A selected cell with a fill keeps it under the selection tint (`box-shadow`), so a table's white header text stays readable.
- **Checks.** `node scripts/spreadsheet-lab/realapp/tips-b.cjs` (58 checks), and the `tips-numfmt`, `tips-clean`, `tips-criteria`, `tips-wildcards`, `tips-outline` and `tips-icons` pure checks.

**Stage C (US7–US8).** Design: `design/power-tips-c.html`, approved with one change: the board's sheets get drag-moving too, with Excel's Stop alert when a value doesn't fit.

- **Border drag (GridCore).**
  - A press within 4 px of the selection's outline starts a move (`onEdge`, `startMove`). The grid shows `is-move-edge` (the move cursor) on hover and `is-moving` / `is-copying` while dragging.
  - Ctrl copies, Shift inserts (`moveShift`; an insertion bar via `is-mvbar-t/s`), Esc cancels, and the tip comes from `moveTip`. The target is found through anything floating over the grid (`elementsFromPoint`).
  - Drops call `onMove(req)`, which returns the block's new place to select. A right-drag calls `onMoveMenu`.
- **The plan.**
  - `sheet-move.ts` `planMove` says which cell's content ends up where: a plain move or copy, or an insert that shifts down or right and, for a move, closes the gap.
  - `MOVE_CHOICES` is Excel's right-drag menu with its access keys (M C V F L H S R D T). `moveMenu.tsx` builds it.
  - `PopMenu` items take `ak` (pressed by key or key position, so it works on an Arabic keyboard). An "&" in an English label underlines the letter.
- **Team sheets (`moveCells` in BlankSheet).** One step holding:
  - values, cell formats, and comments (the new `commentMoves` change kind, applied all at once per drag, in order across drags);
  - merges, tables and data validation wholly inside a plain move (a copy copies merges and validation);
  - new rows or columns when the drop reaches past the sheet.
  - It refuses to split a merge or table, and Shift through either. It asks before replacing data, and a Stop validation rule at the destination stops it with `MoveAlert`.
- **Board sheets (`useGridTips`).**
  - Values go through the sheet's own `writeCells(…, 'paste')`, which now reports `refused` (cell, value, note) and `done`.
  - If anything is refused, the step is undone (`onUndo`) and `MoveAlert` names the cell and the board's reason.
  - Shift and Formats Only are greyed in the menu.
- **Alt+drag to another sheet.**
  - Over a tab, GridCore calls `onMoveToTab`, and BlankSheet builds a `Carry` (values and looks).
  - The Workbook opens that sheet and hands the carry over as `incoming`. The target grid follows the pointer and drops (`dropCarry`).
  - `endCarry` empties the source cells, one step on each sheet's stack. Let go before the target is ready and it lands at the same cells.
- **Protection.**
  - `CellStyle.unlocked` is set in Format Cells › Protection (Locked unticked); Format Painter and Paste Special › Formats carry it.
  - While a sheet is protected, `applySheetChanges` lets others send only `cells` changes, and only for cells that resolve to unlocked; everything else is refused.
  - BlankSheet mirrors this: `applyR` keeps only unlocked value changes, `writeCells` writes only unlocked cells, and `isText` / `readOnlyNote` show Excel's note.
  - Typing a letter into any read-only cell now shows its note.
- **Print.**
  - File (tab) menu › Print… or Ctrl+P sends `{ kind: 'print' }` to the open sheet. BlankSheet (`printData`) and `useGridTips` hand `PrintDialog` what's on screen with its looks.
  - Rows to repeat go into `<thead>` of `#fx-print-root`, which only shows under `@media print`. `@page` sets the orientation, and Fit All Columns scales with `zoom`.
- **Paste Special keys.** Ctrl+Alt+V opens it as well as Ctrl+Shift+V. Excel's letters pick an option (V values, T formats, E transpose, M multiply…) and Enter pastes.
- **Merged rows.** A merge reaching into the rows below no longer stretches its own row; a negative bottom margin lets it overlap them.
- **Checks.** `node scripts/spreadsheet-lab/realapp/tips-c.cjs` (36 checks), and the `tips-move` pure check.

### Working Hours (My Day as the hours page)

Design: `design/working-hours.html`, approved, with two changes asked for in review: hide SLA Breached too, and name the page Working Hours.

- **The page.** `/overview` is now Working Hours: the greeting, Today's hours for everyone, then **Team hours** (the weekly report that was `/hours`) for the Marketing Manager only.
  - The old dashboard is hidden: the stat cards, the day planner, This Week, Last Week, SLA Breached, and the Mine/Team switch. Its components stay in `components/myboard`.
  - `/hours` redirects to `/overview#team-hours`, keeping `?week=`.
- **Who sees Team hours.** `isHoursManager` (`lib/authz.ts`) matches the member's role against the workspace's supervising role ("Marketing Manager" unless Settings changes it). Being an admin is not enough.
  - The page, `teamHours` and `/hours/export` all check it.
- **The side bar** (`lib/nav.tsx`): Working Hours (a clock with a tick), Board, Sheets, Team, Settings. Projects and Capacity are off the bar but still open by address.
- **Checks.** `node scripts/hours-lab/realapp/run.cjs` (47). It now reads the manager and the member from the database.

### The Video sheet, redesigned

Designs: `design/video-sheet-v2.html` (the layout, from the user's reference, without its filter row) and `design/video-sheet-v4.html` (the Content sheet's link columns, files and links as icon pills), both approved.

- **Bar:** Board | Sheet, ⋯ (Columns, + Column, Mine, Show archived, Paste clips) and + New clip (`VideoSheet.tsx`). The Editing / Copy / Full switch and the summary line are gone.
- **One column set, `sheet`** (`lib/sheet-columns.ts`), shown by default in this order:
  - Clip, Type, Stage, Owner (assignee), Reviewer (task owner, from Edit Review on), Due, In stage, File;
  - Working Doc, Design Link, Task Link, LinkedIn Link, Published Link, Archive.
  - #, Source, File name, In, Out and Length are a click away in Columns.
  - In stage counts working days since `stage_date` and goes red past the stage's limit (`slaConfig`, passed from the board).
- **Videos are bands** (`colsOf` spans them, `band()` in `SheetGrid.tsx`): the video's name, its clip count, a bar and words for its clips' stages, and its due date. The video's own stage and files are set on its task.
- **Lettered headings:** GridCore's `letters` puts each column's letter in `data-letter`, drawn by CSS, so heading text stays the name.
- **Pills:** `LinkPill.tsx`. Files show the first one with "+N"; links show their site; Task Link is "Open task". Working Doc and Design save as link attachments (`setPieceLink`), LinkedIn as `post_url` (`updatePiece`), the Content sheet's own actions.
- **Saved layouts:** `scripts/sheets-backfill.ts` puts saved Video columns into the new order once (custom columns after); the `post` column's row marks it done.
- **Checks:** `npm run lab:sheet` (152, `#plain=1` shows the redesign's defaults; the default seed shows every column), `realapp/video-fields.cjs` (29).

### Video sheet: + Video and columns that follow the board

Design: `design/video-sheet-v5.html`, approved, with one level of grouping (no theme rows).

- **+ Video** (`addVideo` in `actions/tasks.ts`, the bar in `VideoSheet.tsx`): a video task in To do, owned by the member, no due date. `sheetVideos` in `rows.ts` lists every video with clips plus any live, unpublished video without clips, so the new band shows at once.
- **Columns that follow a board field:**
  - A custom column's ▾ menu offers "Link to a board field…" (Priority, Platform, Theme, Pillar, Owner, Due date), and ＋ adds one directly (Board fields).
  - The link lives in the sheet's view as `colFields` (column key → field), saved through `applyLinkedFormats` and cleaned in `writeViewJson`.
  - Cells show the clip's value; typing saves through `writeClipField` (`actions/sheet-links.ts`), which uses the team sheets' `writeOne`, so names, dates and words parse the same and the board's rules apply.
  - "Unlink from board" copies the shown values into the column's own values.
  - Offered only where the sheet's view can be saved: the Sheets page, not the Board's sheet view.
- **Checks:** `lab:sheet` (153, `us6-add-video`), `realapp/video-fields.cjs` (36, section 8).

### Video sheet: bulk editing

Design: `design/video-sheet-bulk-bar.html`, approved.

- Selecting two or more clip rows brings up the board's `BulkBar`. `SheetGrid`'s `onSelectClips` reports the clip task ids in the selection; band and "+ Clip" rows aren't counted, and dropped clips are left out.
- `BulkBar` takes `fields` and `labels` props. The board keeps its defaults. The sheet passes Stage, Owner (`assignee`), Reviewer (`owner`, the task owner), Type, Priority and Due, and Drop instead of Delete. Its Stage list uses the sheet's stage names (`stageName`, passed from `SheetGrid` through `onSelectClips`), with the board's name beside each.
- Writes go through `SheetApi.bulkUpdate`, which calls the board's `bulkUpdateTasks`, so the board's rules apply. Clips it refuses are counted in the message. Undo puts back each clip's old value: stages move back one clip at a time, and other fields are grouped by old value. Drop asks first, and Undo restores the clips.
- **Checks:** `lab:sheet` (155, `us6-bulk`).

### Content sheet: bulk editing

Design: `design/content-sheet-bulk-bar.html`, approved.

- The same `BulkBar`, on piece rows. `ContentGrid`'s `onSelectPieces` reports them. Theme rows, pillar rows, "+ Piece" rows and archived pieces aren't counted.
- The choices are Stage (the Content sheet's names), Assignee, Type, Pillar, Date (due date) and Archive. Stage, Assignee, Type and Date go through `bulkUpdate`, as on the Video sheet.
- **Pillar** isn't a board field. Each piece is saved through `updatePiece`, as the Pillar cell does. The list shows the pieces' theme's pillars plus "No pillar". When the pieces span more than one theme, the button is greyed out with the tip "Pick pieces from one theme". BulkBar's `pillars` prop is null in that case.
- Undo puts every piece back. Archive asks first, and Undo restores the pieces.
- **Checks:** `lab:sheet` (156, `cbulk`).

### Celebrations

The stage-move celebration is off unless a member turns it on (`members.celebrations`, Notification settings → Celebrations). The gate is in `useUIStore.setCelebration`.

### 7.w Brands, team Spaces and views (spec 021)

| Piece | Where it lives |
|---|---|
| Tables: `team_spaces`, `team_space_members`, `task_spaces` (Shows in, with `added_via`), `saved_views`, brand feature switches | `prisma/schema.prisma` |
| Shows in: the Space a task is created in, else the creator's working Spaces, plus the assignee's (never Planning-type or media boards for content tasks); a reassign drops what only the old assignee brought | `src/lib/spaces.ts`, `src/lib/spaces-server.ts` |
| Hand-off: the first move into Ready For Design opens the box (now: links media tasks, spec 022) | `src/lib/spaces.ts` `needsHandoff`, `src/actions/task-spaces.ts`, `src/components/handoff/` |
| Views anywhere (List, Board, Sheet, Calendar, Workload) and saved views | `src/components/views/`, `src/actions/views.ts` |
| Brand pages: Folders, the brand Sheet (Content and Video sheets filtered to the brand), Assets, Library | `src/components/views/BrandPage.tsx` |
| Brand feature switches | `src/lib/brand-features.ts`, Settings and the brand header |
| My notes (private column on My tasks) | `src/components/views/TaskSheet.tsx` (`notes`) |
| Related task field (was "Task link") | `src/components/sheet/LinkTaskPicker.tsx`, `src/components/kanban/TaskLinks.tsx` |
| One-time data changes | `prisma/seed.ts` `once()` markers for Spaces, members and Shows in |

Status words (US3) and simple tasks (US5) were replaced by spec 022; see 7.x.

### 7.x Task methodology (spec 022)

One workflow for every task, with media boards and Space stages. Decisions and
rationale: `specs/022-task-methodology/` (research R1–R19) and the approved
design `design/task-methodology.html`.

| Rule | Where it lives |
|---|---|
| Every task is a pipeline task (11 stages, 10 without C-Check). New tasks get the Space's default assignee role | `src/actions/tasks.ts` `createTask`; `src/lib/spaces.ts` `defaultAssigneeFor`; Settings › Spaces |
| Design and Video are media boards (`team_spaces.media_board`); their tasks are media tasks (`tasks.media_board`, linked by `content_task_id`) | `src/lib/media.ts` (pure), `src/lib/media-server.ts` |
| Ready For Design links a content task to media once (`auto_linked_at`): the box gives one person per board | `src/actions/task-spaces.ts` `handOff`, `src/components/handoff/HandoffDialog.tsx` |
| A linked content task's stage follows its linked tasks: the earliest open one, then F-Check once all pass D-Check; after that the media tasks follow it. Moving a linked row moves its linked tasks (their permissions apply) | `syncContent`, `moveThroughMedia` in `src/lib/media-server.ts` |
| Link task (sheets and calendars of content Spaces), Create task on boards, Unlink (anyone) | `src/actions/media.ts`, `src/components/media/MediaLinks.tsx` |
| Space stages: rename or split per Space; a sub-stage move changes only that Space; leaving a stage forgets the sub-stage | `src/lib/space-stages.ts`, `src/actions/space-stages.ts`, `src/components/spaces/SpaceStages.tsx`, `useSpaceStages.ts` |
| Shows in: created-in, creator's and assignee's Spaces; a reassign drops what only the old assignee brought; content tasks never go to a board | `src/lib/spaces.ts`, `changeAssigneeSpaces` in `src/lib/spaces-server.ts` |
| SLA: working days on Cairo days, the Settings › Due Dates weekend; no SLA before `entry_stage` | `src/lib/utils.ts` `businessDaysBetween`, `src/lib/alert-status.ts` |
| Task link field is now called "Related task" | `messages/*.json` `sheet.columns.kinds.task` |

One-time data changes, all in `prisma/seed.ts` `once()`: `simple-to-pipeline-v1`,
`space-default-roles-v1`, `content-type-boards-v1`, `media-tasks-v1`,
`due-dates-v1` (was `scripts/due-dates-migrate.ts`), `space-stages-v1`,
`content-follows-media-v1`. Tests: `scripts/spaces-lab/realapp/scenarios-022-*.cjs`
and the pure checks in `scripts/spaces-lab/pure.mjs`.

### 7.y Task types and fields (spec 023)

ClickUp's task model, in four stages. Decisions: `specs/023-task-types-fields/`
(research, data model, contracts) and `design/023-description-fields.html`.

| Rule | Where it lives |
|---|---|
| Task types are the content types, with EN/AR names, icon, colour, default priority, tags and template. Admins edit | `content_types`; `src/actions/task-types.ts`; Task types page `src/app/(app)/task-types/page.tsx`, `src/components/types/` |
| Field library (text, number, date, link, person, choice, multi-choice, checkbox, related task, money, rating), attached to types; values belong to the task | `task_fields`, `task_type_fields`, `task_field_values`; `src/lib/task-fields.ts`, `src/actions/task-fields.ts`, `src/components/fields/` |
| Required from a stage: only a move that crosses that stage is refused, naming the field; a brand's switched-off field never blocks | `missingRequired` in `src/lib/task-fields.ts`; `requiredGate` in `src/lib/media-server.ts`; `fieldOn` in `src/lib/brand-features.ts` |
| Caption / TOV / Channels: description sections with placement (`options.place`) and a red "not added" mark | `PanelFields.tsx`, `CardFields.tsx` |
| Status groups (Not started / Active / Done / Closed) for filters and list grouping; milestones are calendar markers, not tasks | `src/lib/view-config.ts`; `milestones`, `src/actions/milestones.ts`, `CalendarView.tsx` |
| Priorities Urgent / High / Normal / Low / None (Medium reads Normal); Urgent sorts first and notifies (kind `urgent`) | `src/lib/priorities.ts`; `src/lib/notify/recipients.ts` |
| Tags: workspace-wide with colours; anyone creates while tagging; admins rename, merge, delete; a brand switch | `tags`, `task_tags`; `src/lib/tags.ts`, `src/actions/tags.ts`, `TagPicker.tsx` |
| Several assignees: the lead stays `tasks.assignee_id` (SLA, alerts, Shows in follow the lead); hours per person or an even share | `task_assignees`; `src/lib/assignees.ts`, `src/actions/assignees.ts`, `AssigneesPicker.tsx` |
| Start date: optional, never after the due date; calendar Spans (per device); workload spreads hours over the span's working days | `tasks.start_date`; `src/lib/start-dates.ts`, `dayLoad` in `src/lib/task-load.ts`, `WorkloadView.tsx` |
| Templates per type: name pattern, brief, priority, hours, assignee by role, subtasks dated from the publishing date, field values and tags. Admins and superusers manage them; everyone uses them. Editing changes new tasks only | `task_templates`; `src/lib/templates.ts`, `src/lib/templates-server.ts`, `src/actions/templates.ts`, `TemplatesSettings.tsx` (a tab on Task types), Template pill in `TaskForm.tsx`, ❖＋ on calendar days |
| Recurring tasks: a repeat rule on publishing dates; each occurrence is made on its creation day (due date minus the lead time, at least the type's total SLA working days) by the hourly job, once (`tasks.recurrence_key`); Skip next, Stop repeating, ↻ | `repeat_rules`; `src/lib/recurrence.ts`, `src/lib/recurrence-server.ts` (`runRecurring`), `src/actions/recurrence.ts`, `RepeatEditor.tsx`; `/api/notifications/tick?job=recurring` runs it on demand with the tick secret |
| Workspace search (ranking, close matches, Did you mean, Arabic normalisation) and My tasks (private to-dos) | `src/lib/search.ts`, `src/components/search/`; `todos`, `src/lib/my-tasks.ts`, `src/components/mytasks/` |

One-time data changes, all in `prisma/seed.ts` `once()`: `task-types-v1`,
`content-fields-v1`, `priority-normal-v1`. Tests: `scripts/spaces-lab/realapp/scenarios-023-*.cjs`,
`scenarios-search.cjs`, `scenarios-mytasks.cjs` and the pure checks in `scripts/spaces-lab/pure.mjs`.

### 7.z Content sheet rows (sheet 2b)

Rows are their own records; a row may stand for one task. Rules: `design/sheets-methodology.html` §2b.

| Rule | Where it lives |
|---|---|
| A theme is the sheet's entry for a project (`content_themes`: order, pillar order); removing it leaves the project (its `is_theme` flag is kept in step) | `src/actions/content-rows.ts` `addSheetTheme`, `reorderThemes`, `removeSheetTheme` |
| Rows (`content_rows`): plain (title, date, custom values) or linked (`task_id`); one level of children; ordered by `position` | `src/lib/content-rows.ts` (pure), `src/components/content/rows.ts` |
| Every task in a theme's project gets a linked row; a linked row follows its task to another theme or pillar. Runs before the board data loads | `syncContentSheet` in `src/lib/content-rows-server.ts` |
| Moving a linked row moves its task's theme and pillar; deleting it unlinks (the task leaves the theme) or deletes both | `moveRow`, `deleteRow` |
| Tab / Shift+Tab on a row's number; drag rows, themes and pillars by their number | `onRowKey` and `rowDrag` in `GridCore.tsx`, used by `ContentSheet.tsx` |
| Paste plan on a theme, pillar or + Row line makes plain rows (`addPlan` with `target`) | `src/actions/content.ts`, `PlanPreview.tsx` |

Tests: `scripts/spaces-lab/realapp/scenarios-2b.cjs`, `pure-content-rows`. Without rows (the sheet lab), the sheet shows every piece as a row in date order, as before.

### 7.za Space settings (spec 024)

Each team Space says how it works. Settings are one JSON column (`team_spaces.settings`); missing keys take the Space's defaults, so a Space with nothing stored behaves as its default. Spec: `specs/024-space-settings/spec.md`.

| Rule | Where it lives |
|---|---|
| The settings, their defaults per Space key, and every rule that reads them (range, stage ownership, field rules, creators, link roles, SLA, labels) | `src/lib/space-settings.ts` (pure) |
| Reading them on the server: a new task's start, who may create, the Space whose rules apply to a task (`homeSpaceOf`), the one-time clip move | `src/lib/space-settings-server.ts` |
| Saving (admins and superusers): a patch is merged into the stored settings, checked, and stored whole; a flow that doesn't hold together is refused | `updateSpaceSettings` in `src/actions/spaces.ts`, `requireLead` in `src/lib/authz.ts` |
| A new task starts at its Space's "Starts at" (on the board when the Space is one), with the Space's default type, assignee and priority | `createTask`, `createTasks`, `addClips` in `src/actions/tasks.ts` |
| Clips are media tasks on the Video board at the Video Space's start, and still sit under their video in the Video sheet | `addClips`; `sheetVideos` in `src/components/sheet/rows.ts` |
| Required fields are checked by the Space whose rules apply; a field hidden there, or required before a stage earlier than its start, is never asked | `requiredGate` in `src/lib/media-server.ts` |
| The panel and cards show or hide a type's fields by the Space being looked at | `ruleFor` in `src/components/fields/CardFields.tsx`, `usePanelFields` |
| A Space's board shows its range only; its views list only tasks inside it | `KanbanBoard.tsx` (`stagesInScope`), `SpacePage.tsx` (`scope`) |
| Stage owner or approver per Space stage; a Space SLA for the stages it owns | `stageRoles` → `holdsStage` (`src/lib/stage-moves.ts`); `space_sla_days` → `getAlertStatus` |
| Who else is told when a task enters, goes overdue or is handed back | `notifyRoles`, used in `src/lib/notify/notify.ts` |
| Who may link and unlink; hand-off without the box | `canLink` in `src/actions/media.ts`; `autoHandoff` in `src/actions/tasks.ts` |
| The settings screen (seven sections, saves as you change) | `src/components/spaces/SpaceSettings.tsx` |

Board data gives every task `home_space_id`, `stage_roles` and `space_sla_days`. Server moves get the same roles through `withAssignees`.

Tests: `scripts/spaces-lab/realapp/scenarios-024.cjs`, `pure-space-settings`. The dev server's `.next` cache can grow very large (35 GB seen); delete `.next` if pages stop compiling.

### 7.zb Sidebar and brand pages (spec 025)

Spec and decisions: `specs/025-sidebar-brand-pages/spec.md`.

| Rule | Where it lives |
|---|---|
| The sidebar: My work (My tasks, Inbox), Spaces (a folder per brand under each; the arrow only opens the list), Brands (no rows under a brand). A count is open tasks with the overdue count in red | `src/lib/nav-tree.ts` (one pass over the open tasks), `src/components/shared/NavTree/NavTree.tsx` |
| The other pages are a row of icons at the bottom of the sidebar | `src/components/shared/Sidebar.tsx` |
| Short brand names (`brands.short_name`) and a brand's default priority (`brands.default_priority`) | `setBrandBasics` in `src/actions/brands.ts`; `brandPriority` in `src/actions/tasks.ts` |
| A Space › Brand folder is the Space page narrowed to one brand (`/spaces/<key>/<brandId>`), with its own remembered view (`space:<id>:brand:<id>`) | `src/app/(app)/spaces/[key]/[brandId]/page.tsx`, `SpacePage.tsx`, `validNode` in `src/lib/views-data.ts` |
| Space pages: Board, Sheet, Calendar; brand chips filter all three; Group by brand groups cards inside each column | `SpacePage.tsx`, `src/components/spaces/brandGroup.tsx`, `KanbanColumn.tsx` |
| A page opens on `?view=`, else the member's home view, else the view used last, else its default | `ViewHost.tsx` (`remembered`, `prefs.last`), `viewPrefs` in `src/lib/board-data.ts` |
| The brand page's three sections; Calendar and Sheet addresses lead to those views; Settings is admins only (404 otherwise) | `src/app/(app)/brands/[brandId]/[[...folder]]/page.tsx`, `BrandPage.tsx` |
| The Space column on a brand's sheet (the Spaces the task shows in; read-only) | `TaskSheet.tsx` (`showSpace`), `TASK_BUILT_INS` |
| Assets: the brand's own files plus files on its finished tasks; sort, type filter and search are pure | `src/lib/brand-assets.ts`, `src/actions/brand-assets.ts`, `src/components/brands/BrandAssetsTable.tsx`, `src/app/api/brand-assets/[id]/route.ts` |

Tests: `scripts/spaces-lab/realapp/scenarios-025.cjs`.

### 7.zc One sheet system (spec 026)

Every Space's Sheet view is one kind of sheet: themes (projects) › pillars › rows › child rows. A row is plain (a planning line) or linked (it stands for a task). Spec and decisions: `specs/026-one-sheet-system/spec.md`.

| Rule | Where it lives |
|---|---|
| Rows and theme entries belong to a Space's sheet (`content_rows.space_id`, `content_themes.space_id`); a task has at most one row per sheet | `prisma/schema.prisma`; every row action takes the Space (`sheetSpace` in `src/actions/content-rows.ts`) |
| Each Space's sheet keeps its own columns: `content` for the Content Space, `rows:<spaceId>` for the others | `spaceSheetId`, `isRowsSheet`, `builtInsFor` in `src/lib/sheet-columns.ts` |
| Make task: a new task in a chosen Space (that Space's start stage, board, default type, assignee and priority), or an existing task there (the task's values win); a child row makes a subtask, a video's child row a clip | `makeTask`, `rowValuesToTask` in `src/actions/content-rows.ts`; `MakeTaskDialog` in `src/components/content/RowDialogs.tsx` |
| Unlink keeps the row's last values as plain text; the task keeps its theme and isn't given a row again (`tasks.sheet_row_off`) | `unlinkRow`; `syncContentSheet` skips it |
| A plain row holds its own value in task-field and sheet-only columns, and a stage as a label (`values.status`) | `ContentGrid.tsx` (line rows), `updateRow` |
| The Task cell: Make task on a plain row; the task's name, Space and stage on a linked row | `ContentGrid.tsx` (`case 'task'`) |
| The Content Space's sheet still gives a new task in one of its themes a linked row; a theme on another Space's sheet stays there | `src/lib/content-rows-server.ts` |
| Paste plan only creates plain rows, on the sheet it is pasted into | `addPlan` in `src/actions/content.ts` |
| The Space page's Sheet view is this sheet for every Space; a saved Sheet view of a Space is its tasks as a task sheet (filters and fields kept) | `SpacePage.tsx` |
| Outside a Space, the board's "Content" is the Content Space's sheet and "Sheet" the Video Space's. The old Video sheet component is no longer shown | `KanbanBoard.tsx` (`sheetSpace`) |
| The Brand page's Sheet view is the brand's tasks from every Space (the task sheet, with a Space column). The strip of Spaces was removed on 25 Nov | `BrandPage.tsx` |
| Columns: every field of the library is a column of a sheet of rows (`f:<field id>`), shown by itself while a type in use carries it; place, width, name and on/off are per sheet (`sheet_columns`). "+ Column" asks for a Task field or a Sheet only column; the Fields drawer renames | `applyLayout` (its `fields` and `defaults`), `isFieldKey` in `src/lib/sheet-columns.ts`; `records` in `src/actions/sheet-columns.ts`; `useFieldColumnDefs` in `src/components/fields/taskFieldColumns.tsx`; the add menu in `ContentGrid.tsx` |
| A Space's "Default sheet columns" (spec 024 §5) decide which of its sheet's own columns show until someone changes one | `defaultShown` in `useSheetColumns`; the list in `SpaceSettings.tsx` (`ROW_COLUMNS`) |
| The sheet's toolbar is "+ Column" and "+ Theme" only (user, 24 Nov). Paste plan, Only my rows and Show archived are commands of the workbook's Data menu | `ROWS_COMMAND` in `src/components/sheets/links/FieldsPanel.tsx`; `FormatToolbar.tsx` (Data menu); `ContentSheet.tsx` |
| An old Sheets address leads to the page that owns the sheet, with its tab and cell (`?tab=&cell=`). The folders of blank sheets made in the old Sheets section are removed by the seed, their contents kept as CSV exports | `src/lib/sheet-home.ts`, `src/app/(app)/sheets/`, `NodeWorkbook.tsx`; `removeTeamSheets` in `src/lib/sheet-convert.ts` (seed step `team-sheets-removed-v1`) |
| One-time conversion: rows get their Space; videos become linked rows with their clips as child rows; custom columns move to each Space's sheet; clip details exported to a kept CSV | `src/lib/sheet-convert.ts`, run by the seed (`sheet-spaces-v1`); `data_exports`, `/api/exports/[name]`, Settings › Diagnostics |

The task sheet (`TaskSheet.tsx`: one line per task, with a Space column) is the Sheet view of a brand's page and of My tasks.

Tests: `scripts/spaces-lab/realapp/scenarios-026.cjs`. The old Video sheet is out of the app; `scripts/sheet-lab/harness/` keeps its two files as the lab's harness for the shared grid (`npm run lab:sheet`).

Also changed on 24–25 Nov at the user's request: the sidebar's Brands show each brand's icon (`brandMark` in `NavTree.tsx`); "+ Theme" asks for a name only; a name that is already a project of that brand uses that project, so the same theme on several Spaces' sheets is one project (`addSheetTheme`, `themeNames` in `src/actions/content-rows.ts`, `ThemeAdd` in `RowDialogs.tsx`); a sheet never shows that project's tasks from other Spaces (`piecesIn` in `src/components/content/rows.ts`; `syncContentSheet` gives rows only to the Content Space's own tasks); a brand's List groups tasks by project with each task's Spaces (`projectGroups` in `ListView.tsx`, `BrandPage.tsx`); the workbook shows no "Linked" tag; the home view and pinned views show an icon before their name (`ViewHost.tsx`); a Space page has no brand filter chips and no "Group by brand" (its brand folders are the filter; the board's grouping code in `KanbanColumn.tsx` is kept but nothing switches it on); the sidebar shows numbers only on My tasks and Inbox (`NavTree.tsx`); the notifications page filters by All or one of four groups of kinds, with one list for the dates (`KIND_GROUPS` in `NotificationsPage.tsx`).

If a style change doesn't show in the dev server, its build cache is stale: stop it, delete `.next`, start it again.

### 7.zd Blank sheets: fields without linking, Create task per row (spec 028)

A blank tab (a ＋ tab in a Space, brand or My tasks workbook) follows the Space sheet's rules (owner, 1 Dec 2026). Spec and decisions: `specs/028-blank-sheet-fields-rows/`; design `design/028-blank-sheet-fields-rows.html`.

| Rule | Where it lives |
|---|---|
| A row's task is its own `sheet_rows.task_id`, whether matched by a Task column, made by Create task or linked by hand. The sheet's map (`sheets.task_map`) may have no Task column (`taskCol: null`): field columns only | `SheetTaskMap` in `src/types/index.ts`; `cleanMap` in `src/lib/sheet-links.ts`; sheet load in `src/actions/sheets.ts` (`extras.tasks` from linked rows, with or without a map) |
| ＋ and ⚙ Fields offer Board fields, Library fields (`f:<field id>`, every live field incl. custom ones) and a regular column, with no "link first" step | `AddFieldMenu`, `FieldsDrawer`, `fieldLabel` in `src/components/sheets/links/FieldsPanel.tsx`; `addFieldAtEnd` in `BlankSheet.tsx`; `addField` in `useTaskLinks.tsx` |
| On a plain row a field cell keeps the row's own value in `sheet_cells`, picked with the field's control: a stage id, a type label, a name for people; library fields as their stored form (option ids, several joined by U+001F, `1` for a tick, a member id). Typed text is read by the field's rules; a value that doesn't fit is refused with the reason | `shown` (plain rows), `applyRouted` in `useTaskLinks.tsx`; `libCell`, `libInput`, `MULTI_SEP` in `src/lib/sheet-links.ts`; `LibValue`, `LibEditor` in `FieldCells.tsx` |
| On a linked row a field cell is the task's (library fields through `setFieldValue`, the panel's own write); a field the task's type doesn't carry reads "Not applicable" | `linkedTasks` in `src/lib/sheet-links-server.ts`; `writeOne` in `src/actions/sheet-links.ts` |
| Row menu (row number or cell, one row): ＋ Create task in <Space>, Link to an existing task…, Unlink from task. A Task field column shows "＋ Create task" on a plain row and "↗ name · stage" on a linked one | `rowActions`, `makeTask`, `unlinkRow` in `useTaskLinks.tsx`; menus in `BlankSheet.tsx` |
| Create task (`createRowTask`): the task goes to the tab's Space; a brand tab's to the Content Space; a My tasks tab asks which Space (`SpacePick`). It is made by `createTask` (the Space's start stage, defaults and create rules); Stage, theme, pillar, links, team and library fields are then written as a linked cell would; what a task can't take stays on the row and is named in the note | `createRowTask`, `rowTaskHome`, `rowTaskPlaces` in `src/actions/sheet-links.ts` |
| The task records its origin: `tasks.from_sheet_id`, `from_row_id`, `from_sheet_name` (no foreign keys; the name follows a tab rename). The card shows "From sheet · <name>"; the panel adds "· row N ↗" to the workbook at that cell, or "From sheet (deleted)". Filters › Source › From a sheet (`?src=sheet`) | `markOrigin`, `sheetOrigin` in `src/actions/sheet-links.ts`; `renameSheet` in `src/actions/sheets.ts`; `FromSheetChip.tsx`; `BoardFilters.tsx` (`fromSheet`) |
| Undo of Create task unlinks the row and deletes the task only while it is as it was made (same `updated_at`, no comments, files or subtasks, made by this member from this row); otherwise the task stays and the note says so | `made` on `RowTasksChange` (`src/lib/sheet-undo.ts`); `replayRowTasks` in `useTaskLinks.tsx`, called from `Workbook.tsx`; `undoRowTask` |
| Sheets linked the old way (a Task column and a mapping) keep working; rows linked one by one keep their task when a Task column is chosen later, unless their new Task cell names another | `saveLink` in `useTaskLinks.tsx` |

Tests: `scripts/spreadsheet-lab/realapp/blank-fields.cjs` (37 checks on the running app: fields on plain rows, Create task, label, filter, undo, Unlink, rename, phone).

### 7.ze The sheet looks like a spreadsheet (spec 029)

The owner asked for the sheet to feel like Google Sheets (2 Dec 2026). Spec and decisions: `specs/029-sheet-excel-look/`; designs `design/linked-sheet-google.html`, `design/one-row-header.html`, `design/sheet-context-menu.html`.

| Rule | Where it lives |
|---|---|
| The Content sheet uses `look: 'google'`: column letters, 25 px rows, 26 px headings, 62 px row numbers, a −/+ box on theme rows. All the look is CSS under `.fx-sheet-grid.is-google`; other grids are unchanged | `GridModel.look` in `src/components/sheet/GridCore.tsx`; `ContentGrid.tsx`; `globals.css` |
| The Space header is one row: crumbs, view tabs, Saved, tools, the workbook's sheet bar (portalled into `chrome.bar`), settings. Below 1500 px "Spaces /" goes; below 1400 px the other views show icons only; Saved always stays; a phone wraps to two rows | `ViewHost.tsx`; `view-chrome.tsx`; `Workbook.tsx` (`createPortal`, `.fx-sheetbar.is-in-head`); `.fx-sh1*` CSS |
| Right-click menus follow Google's order, with an icon on every line and grey shortcuts; a greyed line gives its reason on hover (and to screen readers), not as a line of its own | `PopItem.icon` and `is-iconed` in `src/components/sheets/PopMenu.tsx`; `src/components/sheet/menuIcons.tsx` |
| Linked sheet menus: cell (clipboard + Paste special ▸, Insert 1 row above / columns, deletes, Create/Remove filter, Filter by cell value, Open task, Show edit history, Insert link, Comment, View more cell actions ▸), row number, column letter (… Hide, Resize, Create a filter, Sort A→Z / Z→A, Rename column, Edit field…). Every line calls an existing path; Filter by cell value with no filter yet creates one | `useLinkedMenu.tsx`; `setFilter` in `useLinkedFormats.ts`; wiring in `ContentGrid.tsx`, `ContentSheet.tsx` (`openTask` with history scrolls to `.fx-task-activity`) |
| Blank tabs: the same look and order; spec 028's Create task / Link / Unlink stay at the top | `contextMenu` in `BlankSheet.tsx` |

Tests: `scripts/spreadsheet-lab/realapp/context-menu.cjs` (the menus on the running app, linked and blank); `npm run lab:sheet` scenarios `cus1-1`, `cus1-5` follow the new look.

### 7.zf Formatting fixes on board sheets (spec 032)

The 2 Dec 2026 formatting audit found four gaps against spec 015. Spec, plan and tasks: `specs/032-sheet-format-fixes/`.

| Rule | Where it lives |
|---|---|
| Each board sheet (Content, Design, Video, Planning, a brand board) keeps its own formatting, view (sort, filter, rules) and comments. The workbook passes the board tab's key (`linked_content`, `linked_video`, or its `tasks:…` linked key) through `LinkedFormatsContext.sheetKey`; the comments panel uses the same key. Formatting saved before the fix by the Design or Planning sheets stays on the Content sheet | `Workbook.tsx` (`linkedSheetKey`), `format/context.ts`, `ContentGrid.tsx` (`sheetKey`) |
| A wrapped or turned cell grows its row: hand-set height ?? the tallest `fitHeight` of the row's wrapped or turned cells (max 400 px) ?? the grid's row height. A Title's indents and 🗑 count as room taken (`lead`) | `useLinkedFormats.autoHeight`, `useLinkedMenu.rowHeight`, `format/fit.ts` (`fitHeight`, pure `fitHeightWith`) |
| Turned text sits in a clipping box (`.fx-rot-box`); tilted up it turns from its top-start corner at the bottom of the cell, tilted down from its bottom-start corner at the top, so it starts from its first word and never draws over other rows. Chips stay on one line in a grown row | `GridCore.tsx`, `globals.css` |
| Moving a column (drag, heading menu, Fields) on a board sheet or My tasks is one undo step (`colMove`). Replay goes through the same layout (shared or the person's own); if the column it stood beside is gone it goes to the end, with a note | `sheet-undo.ts`, `useSheetColumns` (`moveRec`, `onMovedTo`, `move(…, { record: false })`), `useLinkedEditing` (replay), `ContentGrid.tsx`, `TaskSheet.tsx` |
| A row resized by hand keeps its height on its own board sheet (T029): `linked_row_heights.sheet_kind` holds the sheet's key (`linked_content`, `linked_video` or its `tasks:…` key), and `loadBoardData` hands them out as `linkedRowHeights.byKey`. A `tasks:…` key needs the same access as its formatting | `setLinkedRowHeights` in `actions/sheets.ts`; `board-data.ts`; `ContentSheet.tsx` (`heightsKey`); `TaskSheet.tsx` |

Tests:
- `scripts/spreadsheet-lab/realapp/format-audit.cjs`: 121 checks, covering 13 toolbar features × blank, Content, Design and My tasks (each also after a reload), per-sheet isolation (formatting, filter and hand-set row height), and column-move undo and redo;
- the `fit-rotation` pure check in `npm run lab:sheet`.

### 7.zg The Google Sheets look on every sheet (spec 030)

The owner asked for the same Google Sheets look on every sheet (2 Dec 2026). Design `design/all-sheets-google.html` (approved). Spec, plan and tasks: `specs/030-all-sheets-google-look/`.

| Rule | Where it lives |
|---|---|
| Every sheet drawn by `GridCore` uses `look: 'google'`: Content and Space sheets (`ContentGrid`), My tasks and brand views (`TaskSheet`), blank tabs (`BlankSheet`). The grid writes its row-number width as `--gs-no`, and the frozen first column starts there | `GridCore.tsx`; `.fx-sheet-grid.is-google .is-frozen-title` in `globals.css` |
| Task sheet: letters above plain names (the kind icons stay in ⚙ Fields), 62 px gutter, groups as grey bands with a − / + fold (kept while the page is open) and a line beside their rows; wrapped rows grow from 25 px | `TaskSheet.tsx` (`folded`, `rowLabel`, `groupOf`) |
| Blank tabs: Google look in both looks. Grid look: centred grey letters (`.is-letter`). Content look: letters above the names row, names only. Only wrapped, turned or larger text grows a row (above 25 px); a height set by hand wins | `BlankSheet.tsx` (`autoH`, `heightOf`, `header`); `globals.css` |
| Brand pages: Brand · Assets · Settings is a segmented switch in the one-row header, after the brand's name; on a phone it wraps with the view tabs | `ViewHost.tsx` (`.fx-sh1-switch`); `BrandPage.tsx` (`.fx-brand-sections`) |

Tests: `scripts/spreadsheet-lab/realapp/all-sheets-look.cjs` (32 checks: look, 25 px rows, first column at the gutter and at 125 % zoom, no sideways scroll; My tasks icons, rows and fold; blank tab heights and the Content look; brand header at 1440, 1180 and 390 px).


### 7.zh A task's fields, simple and in one place (spec 031)

The owner asked to unify the task panel's two property areas and simplify them (2 Dec 2026). Design `design/031-unified-task-fields-v6.html` (approved after six previews). Spec, plan and tasks: `specs/031-unified-task-fields/`.

| Rule | Where it lives |
|---|---|
| Which property shows where, and when: `title` (brand icon before the title, priority flag after it), `quiet` (due date, then the stage), `list` (People first, then only filled properties), `subtle` ("Also in …"), `fact` (one grey line), `hidden` (Time estimate, Platform). "＋ Add a field" offers the empty, enabled, editable ones; a picked row shows while empty until the panel closes | `src/components/kanban/taskProps.ts` (pure; `listRows`, `addable`, `neededFor`); `TaskModal.tsx` (`tpRows`, `tpAdd`, `justAdded`, `openKey`) |
| The next-step button is gone; the stage dropdown (current stage only) moves a task on, with the same rules and required-field refusal | `TaskModal.tsx` (`[data-tp-stage]`, `handleSetStage`) |
| Owner and assignees are one group (owner ★, lead 1) with one card to change them; per-person hours are no longer shown in the panel (Time estimate is on the sheets), and are kept as they were | `TaskPeople.tsx` (uses `setAssignees`) |
| The amber note lists required Space/type fields still empty up to the next stage (Caption, TOV in the lab); optional fields such as Cover image never show. Add opens the field (a section field via the `REQUIRED_EVENT` path). A refused move for an empty required field kept in the list (placed "top") adds its row and opens it (T031) | `taskProps.ts` `neededFor`; `PanelFields.tsx` (`usePanelFieldInfo`, `openSectionField`); `TaskModal.tsx` (`REQUIRED_EVENT` listener) |
| The details list is part of the header, always under the title: `fields` stays in saved section orders (no migration) but is no longer drawn, and Space settings › Section order no longer lists it | `TaskModal.tsx`; `SpaceSettings.tsx` |
| The old two-column grid, the Fields card ("Show N empty") and the system-info line at the foot are removed; the `Field` helper now draws a list row (label + value) | `TaskModal.tsx`; `.fx-tp-*` in `globals.css` |

Tests: `scripts/sheet-lab/pure.mjs` (`task-props`, `task-needed-next`); `scripts/spreadsheet-lab/realapp/task-panel-fields.cjs` (33 checks: header order, flag, quiet line, no next-step button, people card, no "Empty", Add a field round trip, needed-next note, a refused move opening a required list field, facts, viewer, Section order, phone). Spaces-lab scenarios that used the old panel now use `[data-tp-stage]`, `[data-tp-flag]`, `[data-tp-add]` and the People card.


### 7.zi Campaigns stand out, stage owners join the task, Caption and TOV on every type (spec 033)

The owner asked for three changes (2 Dec 2026). Design `design/033-campaigns-stage-owners-fields.html` (approved). Spec, plan and tasks: `specs/033-campaigns-stage-owners-fields/`.

| Rule | Where it lives |
|---|---|
| A theme can be a **special campaign** (`projects.campaign`, `campaign_color` = token `campaign-1…6`). Its tasks show a strip at the top of the card, a badge in the panel's title row, and a tinted band / Theme cell on the sheets. Set in the theme's details (admin, superuser or theme owner) | `ThemeEditor.tsx`; `saveTheme` (`content.ts`); `mapTheme`; `TaskCard.tsx`; `TaskModal.tsx` (`[data-tp-campaign]`); `ContentGrid.tsx`, `TaskSheet.tsx`; tokens `--campaign-N` in `globals.css`; `src/lib/stage-owner.ts` (`CAMPAIGN_COLORS`, `campaignVars`) |
| **Stage owner**: after every move, the task's stage owner (Space rule approver/owner, else `STAGE_META.owner_role`, resolved to one member, Space members first) is added as an assignee (`task_assignees.via_stage` = stage) and told; whoever another stage added is removed. Hand-added people (`via_stage` null) and the lead are never removed; editing People keeps the marks. Stateless — safe from any path. Existing tasks change from their next move | `src/lib/stage-owner.ts` (`ownerRoleFor`, `holderOf`, `syncPlan`); `src/lib/stage-owner-server.ts` (`syncStageOwners`), called from `afterMove` and `syncContent` (`media-server.ts`) and the hand-off (`task-spaces.ts`); `setAssignees` keeps `via_stage`; People shows an "S" badge and "stage · …" tag |
| **All types**: a field option `all_types` gives it an optional link to every type (`task_type_fields.via_all_types`); switching off removes only those; a new type gets them; a link edited by hand stops being the switch's. Caption and TOV are on (one-off `scripts/data/033-caption-tov-all-types.sql`, run on deploy after `prisma db push`); a Post still requires them before C-Review | `setAllTypes` (`task-fields.ts`); `src/lib/all-types-server.ts`; `createContentType`, `addContentType`; Task types › Fields "All types" switch |

Tests: `scripts/sheet-lab/pure.mjs` (`stage-owner-sync`, `campaign-colors`); `scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs` (32 checks: campaign editor, strip, badge opens the theme, sheet band; owner added and removed from the panel, a board mouse-drag and a linked design task following its content task; Caption and TOV on an Article, greyed "All types" chips, a new type; a non-owner can't set a campaign). Spaces-lab scenarios that opened empty Publishing/Start dates now go through "＋ Add a field" (spec 031).

---

### 7.zj Fast moves between Spaces, folders and brands (spec 034)

The owner found moving between Spaces slow, folders slower and brands very slow (2 Dec 2026). Every page loaded the whole workspace: every task with all its comments, its description and its brand and people repeated (2.1 MB at 420 tasks), and drew it all at once. Design `design/034-fast-navigation.html` (approved). Spec, plan, research (with before/after numbers) and tasks: `specs/034-fast-navigation/`.

| Rule | Where it lives |
|---|---|
| A page loads only its tasks: `loadBoardData(member, { scope })` with `{ space }`, `{ space, brand }` (a folder), `{ brand }` (`null` = No brand), `{ me: true }` or `'all'` (the Board). Each scope also brings linked tasks (content ↔ media, parent ↔ subtasks) and the tasks a Space's sheet rows point to. Access is checked first, from the shared lists | `src/lib/board-data.ts` (`scopedTaskIds`); the Space, folder, brand, me and my-tasks routes |
| A scoped page still reaches every task for link pickers, the media link box and linked names (`taskIndex`, ~150 bytes a task; `pickableTasks`). A task opened from another Space (notification, link chip, `?task=`) is fetched with its fields and merged into the page (`useWithOpenTask`, `loadBoardTasks`) | `board-data.ts`, `src/lib/board-hydrate.ts`, `src/components/views/useWithOpenTask.ts`, `src/actions/board-tasks.ts` |
| Cards are slim: a `comment_count` instead of comments, no description, and brand/owner/lead by id only — the browser puts the objects back from `brands` and `members` (`hydrateBoard`, at each page entry and in `KanbanBoard`). Fields holding their empty value (`TASK_BLANKS`: `null`, `''`, `false`, `[]`, `{}`) are left out too (`stripBlanks`) and put back by `hydrateTask`; so are each attachment's `task_id` and null `size_bytes`, `content_type` and `link_role` (`ATTACHMENT_BLANKS`). `taskSpaces` travels packed (`packTaskSpaces`) and is unpacked by `useWithOpenTask` and `hydrateBoard` (`unpackTaskSpaces`), so read it only from hydrated data; a field not listed there travels as before (add its empty value to slim it too), and any server code reading board tasks must read them before `toViewTasks`. Attachments stay (cover, file count, link de-duplication) | `TASK_INCLUDE`, `toViewTasks` in `board-data.ts`; `src/lib/board-hydrate.ts` |
| The panel loads the description and comments on open (`loadTaskDetail`), started early on card hover (150 ms), focus, `?task=` and selection; it refetches when the task object changes (every save refreshes the page). Two grey lines and "Loading comments…" until they arrive; no editing of the description while it loads | `src/actions/task-detail.ts`, `src/components/kanban/useTaskDetail.ts`, `TaskModal.tsx` |
| Pages reached by a click are reused for 60 s (`staleTimes.dynamic: 60`). The page data carries the change number it was built at (`changeVersion`); a copy from memory refreshes once if the pulse reports a newer one (`useFreshOnShow`) | `next.config.ts`, `src/lib/change-client.ts`, `src/components/views/useFreshOnShow.ts` |
| Shared lists (members, brands, types, fields, Spaces, stages, themes, sheet rows…) and the task index are kept in memory until the change number or this process's own write count moves (`freshMemo`); the Content sheet sync runs once per change (`oncePerChange`) | `src/lib/fresh-memo.ts`, `src/lib/change-signal.ts` (`localWrites`), `src/lib/content-rows-server.ts` |
| Board columns draw 8 cards before the first paint (`FIRST`). 250 ms later, the rest of the first 30 follow, 4 at a time, while the browser is idle (`STEP`, `requestIdleCallback`). After that, 30 more are drawn as the end scrolls into view ("Loading more…"). A card carried over the column, or a selected card further down, draws the whole column. Counts and filters cover every card. Don't use `startTransition` for this growth: it shares Next's navigation priority and delays the next click | `KanbanColumn.tsx` (`FIRST`, `STEP`, `CHUNK`) |
| Every Space, folder, brand, My tasks and Home click shows the page's frame at once: its name (from the sidebar's tree, `NavTreeContext`), view tabs and a grey outline; mirrors in Arabic | `src/components/views/PageFrame.tsx`, each route's `loading.tsx`, `.fx-page-frame*` and `.fx-skel` in `globals.css` |
| A route with a `loading.tsx` starts its response (200) before the page runs, so a `notFound()` in the page can't make it a 404. The Space, folder and brand checks therefore run first in a layout above the frame, and again in the page. Both are cheap, because they read the shared lists. The Space page and its frame sit in the `(space)` group, so the Space's frame doesn't wrap the folders. A new route with a frame and an access check needs the same layout | `src/lib/route-access.ts`; `spaces/[key]/layout.tsx`, `spaces/[key]/[brandId]/layout.tsx`, `brands/[brandId]/[[...folder]]/layout.tsx` |
| Indexes: `task_comments(task_id)`, `task_attachments(task_id)`, `tasks(brand_id)` | `prisma/schema.prisma` |

Measuring: `bash scripts/perf/scale-copy.sh serve` builds a 420-task copy (`momentum_scale`) and serves it on :3001; `THROTTLE=1 TARGETS=1 DB=… B=http://localhost:3001 node scripts/perf/nav-speed.cjs` times the clicks against the spec's targets. Tests: `scripts/spreadsheet-lab/realapp/fast-nav.cjs` (scoping by page, opening a task from another Space, reuse within 60 s, refresh after changes, chunked columns and drag, slim cards and the panel's detail, the frame and its Arabic mirror); `board-hydrate` in `npm run lab:sheet`.


### 7.zk The workspace copy in the browser (spec 036)

Spec 034 left two targets missed: the frame within 0.1 s after a click, and a full load's HTML (849 KB for a Space). The owner chose a copy of the workspace kept in the browser, saved on the device and wiped on sign-out (5 Dec 2026). Constitution 4.3.0, §VI "Workspace copy in the browser", sets its rules. Spec, plan, research (with before/after numbers) and tasks: `specs/036-workspace-copy/`.

| Rule | Where it lives |
|---|---|
| The copy is `loadBoardData(member, { scope: 'all' })` for the signed-in member, plus their follows and the task index, split into pieces: one per task (`t:<id>`) and one per other key (`l:<key>`). Each piece has a fingerprint (cyrb53 of its JSON) | `src/lib/workspace/pieces.ts`, `buildCopy` in `src/lib/workspace/server.ts` |
| A copy is "at" `changeVersion()` + `\|` + `localWrites()`. The server keeps each member's build per key, and the fingerprint lists of their last 10 keys | `copyKey`, `buildCopy`, `fingerprintsAt` in `server.ts` |
| `POST /api/workspace/sync` with `{ release, at }` or `{ release, have: fingerprints }`: changed pieces and gone ids, or the whole copy when the browser has none or another release. Signed-in members only, no-store | `src/app/api/workspace/sync/route.ts` |
| The browser keeps the copy in memory and in IndexedDB `momentum-copy`, then sets the cookie `momentum_copy=<member>.<release>`. Any failure (storage refused, a failed read) means no copy, and pages load from the server as before. The first copy is fetched once a page is idle | `src/lib/workspace/client.ts` |
| Page routes call `pageData(member, { scope })`. When the cookie matches the member and the running release (`.next/BUILD_ID`), the page gets a marker `{ copyPage: 1, scope, at, release, member, today }` with no tasks; otherwise `loadBoardData`. Address checks (`requireSpace`, …) stay on the server, so a hidden Space is still a 404 | `server.ts`; the Space, folder, brand, my-tasks and me routes |
| `SpacePage`, `BrandPage`, `MyTasksPage` and `MyTasks` are wrappers: `useBoardFromCopy(data)` returns server data as is, or builds the page from the copy with `assembleBoard`. That gives the same keys, order, narrowed lists and task index as `loadBoardData` (`npm run lab:copy` checks every page, and `lab:spaces` runs it too). The scope rule exists twice: SQL on the server (`scopedTaskIds`) and pure in the browser (`scopeTaskIds`). Change both together | `src/components/views/useBoardFromCopy.ts`, `src/lib/workspace/assemble.ts`, `src/lib/workspace/scope.ts`, `scripts/spaces-lab/copy-equal.ts` |
| Keeping up: a page whose key differs from the copy's starts a sync. The first pulse a page hears (once the copy is ready) is compared with the copy's change number. After that, the board's own refresh (held while someone types) brings a page with a new key. The copy never listens to the pulse on its own | `useBoardFromCopy.ts` |
| A view's first showing waits until the copy has been at the page's key (one sync at most), so a page never opens on data older than the server's: the board reads some parts, like the saved sort, only on mount. It commits the outline first and draws the board one frame later (R8). Later updates in the same view show the current board while the copy catches up | `copyHasBeenAt` in `client.ts`; `useBoardFromCopy.ts` |
| The first page of a visit comes with its tasks (no copy yet), and Next's router would keep it for 60 s and redraw that whole board inside a later click into it. So once the copy is saved, that page is fetched again (`router.refresh()`, held while the member types or has a menu open) and comes back as a marker. A view already showing a board doesn't go back to its outline | `startCopy` in `client.ts`; `whenIdle` in `useBoardFromCopy.ts` |
| Sign-out deletes the database and the cookie (`logout()`); `/api/logout`, typed or posted, also clears the cookie and sends `Clear-Site-Data: "storage"`. A copy saved by another member is wiped when the next member's page reads it | `src/lib/logout.ts`, `src/app/api/logout/route.ts`, `readCopy` in `client.ts` |

Tests: `scripts/spaces-lab/realapp/scenarios-036.cjs`. They check that full loads and clicks carry no tasks; that a colleague's new task, rename and deletion show; that the member's own new task shows at once and after a reload; that sign-out (menu or typed address) wipes the copy; that another member never uses it; and that a hidden Space is still not found; and that the first page, once the copy is saved, opens from the copy when the member comes back to it. fast-nav reads pages as a device without a copy, and `scripts/perf/nav-speed.cjs` also times full loads with a saved copy. Its frame time is measured in the page, from the click event; the number in brackets is the driver's own, which also counts the wait for its request to reach a busy page.

## 8. The Islam Check toggle (9-stage vs 8-stage)

Stage 3, `c-check` — Managing Director sign-off on content — is optional.

**Single source of truth:** `workspace_settings.nine_stage_default` (boolean, one row, `id = 1`). Toggled by an admin in Settings → Workflow. It is **not** hardcoded and **not** duplicated across pipeline code.

**Applies to new tasks only.** `createTask` reads the flag and stamps it onto the task's own `nine_stage` column at creation. That per-task value is then **immutable** — flipping the workspace toggle never rewrites tasks already in flight, which would silently move work backwards or skip a required approval.

---

## 9. Internationalisation

Arabic and English via `next-intl`. Message catalogues at `messages/ar.json` and `messages/en.json`.

The browser gets its messages from a script of their own, not from each page (spec 034 follow-up): the root layout's `NextIntlClientProvider` passes the locale, time zone and formats with `messages={null}`, and `MessagesEn` / `MessagesAr` (`src/components/i18n/`) add the catalogue. The browser keeps that script until the next deploy. Server code keeps reading messages through `src/i18n/request.ts`. Both catalogues currently share one script (about 104 KB compressed).

RTL is handled at the **layout and component level** — the `dir` attribute is set on the document root and layout primitives respond to it. It is not bolted onto individual screens. Language toggle lives in the sidebar (`src/components/shared/LangToggle.tsx`).

---

## 10. File structure

```
prisma/
  schema.prisma          9 models, snake_case @@map to original table names
  seed.ts                Stages, brands, content types, SLA matrix, members, settings
scripts/
  migrate.sh             db push → seed → reset-admin → ClickUp import → plan import
  reset-admin.ts         Break-glass admin reset (§6). Inert unless armed
  import-clickup.ts      Tasks from data/clickup-export.csv. Creates only
  import-plan.ts         Projects/steps from data/projects-plan.json. Creates only
  check-workload.ts      Reconciliation harness for lib/workload.ts. Run with tsx
messages/
  en.json  ar.json       next-intl catalogues
src/
  middleware.ts          Verifies the session cookie — same function that issues it
  lib/
    prisma.ts            Singleton client (avoids dev hot-reload connection leak)
    session.ts           signSession / verifySession / cookieOptions — §6
    authz.ts             getSessionMember, requireAdmin, requireMember
    workload.ts          Plan priced by person and brand. No React, no Prisma
    projects.ts          Plan maths shared by both planning boards
    paste-list.ts        Turns a pasted list into task names
    mappers.ts           Prisma types → app types. See note below
    stage-meta.ts        STAGE_META, ALL_STAGES
    tokens.ts            COLORS, STAGE_COLORS, ACCESS_BADGE, STAT_CARD_TINTS
    alert-status.ts      SLA breach computation
    celebration-audio.ts
    utils.ts
  types/
    index.ts             App-level types
    next-auth.d.ts       Session.user.id + JWT.id augmentation
  actions/
    tasks.ts             moveTask, createTask, addComment
    members.ts           addMember, updateMember, removeMember, resetMemberPassword
    settings.ts          updateSLA, updateWeeklyCapacity, updateNineStageDefault
  app/
    layout.tsx           Wraps children in <Providers> (SessionProvider)
    api/login/route.ts     Sign in — plain POST, no CSRF dance
    api/logout/route.ts    Sign out — GET or POST
    api/session-check/route.ts  Public diagnostic; reports names, never values
    (auth)/login/page.tsx
    (app)/
      layout.tsx         getServerSession guard → redirect('/login')
      overview/  board/  capacity/  settings/
  components/
    shared/              AppShell, Providers, TaskForm, CelebrationOverlay, LangToggle
    kanban/              KanbanBoard, KanbanColumn, TaskCard, TaskModal, StatStrip
    overview/            PersonalBoard, BigStat, ProfileStrip, TaskPanel, TaskRow, ...
    capacity/            CapacityDashboard, MemberCapacityCard
    settings/            SettingsView, TeamSettings, WorkflowSettings, AddBrandModal
specs/
  001-personal-board-genz/
  002-fluxo-crm-core/    spec.md, plan.md, tasks.md, data-model.md, VALIDATION.md
```

### Why `src/lib/mappers.ts` exists

Prisma returns `Date` objects and `Decimal` instances. The components were written against plain `string` and `number`. Rather than rewrite every component, all Prisma results pass through mapper functions:

```ts
hours_estimate: Number(t.hours_estimate)        // Decimal → number
due_date:       d.toISOString().split('T')[0]   // Date → 'YYYY-MM-DD'
```

Exports: `mapMember`, `mapBrand`, `mapContentType`, `mapTask`, `mapComment`, `mapAttachment`, `mapSlaConfig`.

**Rule:** any new Prisma query feeding a component must go through a mapper. Passing raw Prisma results into a client component will fail serialization or produce wrong types at runtime.

---

## 11. Deployment — Cranl

**App URL:** https://marketing-crm-ikdtpr.cranl.net/

### Environment variables

Cranl's Raw editor expects `KEY=VALUE`, one per line. A previous attempt pasted bare values with no key names, which is why nothing was picked up — the app saw no `DATABASE_URL` at all.

```
DATABASE_URL=postgresql://marketing-crm:<PASSWORD>@marketing-crm-xarvoh:5432/marketing-crm
NEXTAUTH_SECRET=<A LONG RANDOM STRING>
```

#### File storage

Uploaded files live in the Cranl bucket rather than in Postgres. Five values,
set the same way, in the same Raw editor:

```
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_BUCKET=cranl-<id>-mktg-crm-tool
S3_ACCESS_KEY_ID=<FROM THE STORAGE PAGE>
S3_SECRET_ACCESS_KEY=<FROM THE STORAGE PAGE>
S3_PUBLIC_URL=https://storage-mktg-crm-tool.cranl.net
```

The first two and the last are on the storage service's Connection Info panel.
The two keys are issued separately — they are credentials, so they belong here
and nowhere else, and never in this file.

`S3_REGION` is optional and defaults to `auto`, which is what R2 wants.

Until all five are set the app keeps storing uploads in the database the old
way, so setting them is not a deadline — it is a switch. Settings →
Diagnostics reports whether storage is configured and names any value that is
missing (names only, never values). Once they are set, the next deploy also
moves the older database-stored uploads into the bucket; that step is optional
and idempotent, so it is safe if it is interrupted.

> ### ⚠️ The real values used to be printed here
>
> They were removed on 13 August 2026. Both had been committed to this file and
> pasted into chat transcripts, which is why §14 lists rotating them as **High**
> priority — that item is not hypothetical, and it is not yet done.
>
> Generate a secret with `openssl rand -base64 32`. It signs the session
> cookie: change it and everyone is signed out once, which is the intended
> effect of rotating it.

`NEXTAUTH_URL` is **no longer required**. The custom session derives `secure`
from the request's own `x-forwarded-proto` rather than from a variable someone
can forget to set — that variable being missing is what hung the very first
deployment.


> ### ⚠️ Use the INTERNAL database URL
>
> Cranl gives two connection strings. Use the **internal** one — hostname
> `marketing-crm-xarvoh`, port `5432`.
>
> The external one (`38.54.59.226:40011` / `:40012`) is **not reachable from
> outside Cranl's network.** Every attempt from a development environment
> failed with `P1001: Can't reach database server`. This is why the migration
> cannot be run from a laptop or a cloud IDE and must run inside the Cranl
> build — see below.

> ### 🔐 Rotate these credentials
>
> The database password and `NEXTAUTH_SECRET` above have been shared in chat
> transcripts. Once the app is confirmed working, change the password in Cranl,
> update `DATABASE_URL`, and generate a fresh `NEXTAUTH_SECRET` with
> `openssl rand -base64 32`. Changing `NEXTAUTH_SECRET` invalidates all active
> sessions — everyone logs in again once. Keep this file out of any public
> repository.

### Build command

```
npm run deploy
```

`npm run deploy` is just `next build`. The database work runs at **container start**, not at build: `npm start` is `bash scripts/migrate.sh && next start`, which pushes the schema, seeds, and imports. It lives there because the container is the only context with network access to the database.

### First login

```
Email:    raneem.sarhaan@forefront.consulting
Password: Momentum-rSpNJNGb9c7prM
```

This is what `prisma/seed.ts` actually creates. Earlier revisions of this file
documented `raneem@forefront.consulting` / `FluxoAdmin2026!` — that address
does not exist and that password belongs to the other six seeded accounts,
which is a fast way to conclude the login is broken when it isn't.

The seed upserts with `update: {}`, so it only applies these on a **first**
creation. If the account already exists, whatever password it currently holds
is the live one and re-seeding will not change it.

### Locked out

Every way to set a password is behind a sign-in, and the database is reachable
only from inside the deployment's network — so a broken admin account cannot be
repaired from outside. `scripts/reset-admin.ts` runs at container start and is
inert unless both of these are set:

```
ADMIN_RESET_EMAIL=you@forefront.consulting
ADMIN_RESET_PASSWORD=something-long-enough
```

Set them, redeploy, sign in, then **delete both**. While they are set the
password is reapplied on every restart, so a later change made in the app
silently reverts. The script creates the account if the address is unknown, and
forces `access: 'admin'` either way.

### Seeded team

| Name | Email | Role | Access |
|---|---|---|---|
| Raneem | raneem.sarhaan@forefront.consulting | Marketing Manager | admin |
| Islam | islam@forefront.consulting | Managing Director | superuser |
| Brand Director | brand@forefront.consulting | Brand Director | superuser |
| Digital Marketing Specialist | dms@forefront.consulting | Digital Marketing Specialist | superuser |
| Content Creator | content@forefront.consulting | Content Creator | user |
| Graphic Designer | design@forefront.consulting | Graphic Designer | user |
| Video Editor | video@forefront.consulting | Video Editor | user |

Also seeded: 4 brands (Forefront Consulting, Omnisight, The Strategy Community, Islam Personal Branding), 8 content types (Post, Video, Reel, Design, Email, Story, Deck, Other), the full 9×8 SLA matrix, and `workspace_settings` row 1.

The seed uses `upsert` throughout, so re-running it is safe and non-destructive.

---

## 12. Why we are starting a new repository

The work lived in `aleymahmoud-ff/Marketing-CRM`. Two things broke:

1. That repository now returns **404** from the GitHub API — it was renamed, transferred, deleted, or had access revoked. It is no longer reachable.
2. The development session was scoped to that one repository, so it could not push anywhere else, and lacked permission to create a new repository (`403 Resource not accessible by integration`).

The GitHub token authenticates correctly as **`raneemsarhaan-lab`** — the account is right, the permissions were just narrow. A session created against a repository owned by that account will have full access.

### Setup steps

**1 — Create the repository**
https://github.com/new → name it (e.g. `fluxo-marketing-crm`) → **Private** → do **not** initialise with a README.

**2 — Import the code**

The two migration commits were exported as a git bundle (`fluxo-prisma.bundle`), delivered alongside this document. With full history it imports into an empty repository directly:

```bash
git clone <bundle-path> fluxo-marketing-crm
cd fluxo-marketing-crm
git remote set-url origin https://github.com/raneemsarhaan-lab/fluxo-marketing-crm.git
git push -u origin main
```

**3 — Create a development session against the new repository**
Everything above stays true. Point Cranl at the new repo, set the three environment variables from §11, set the build command to `npm run deploy`, and redeploy.

---

## 13. Verification checklist

Run through this after the first successful deploy.

**Deploy log**
- [ ] Shows `▶ Pushing Prisma schema to database...`
- [ ] Shows `▶ Seeding reference data and default users...`
- [ ] Shows `✅ Database migration complete.`

**Auth**
- [ ] Visiting the app URL redirects to `/login`
- [ ] `raneem.sarhaan@forefront.consulting` / `Momentum-rSpNJNGb9c7prM` lands on `/overview`
- [ ] A wrong password is rejected without hanging
- [ ] Signing out returns to `/login`

**Access tiers**
- [ ] Admin sees Capacity and Settings in the sidebar
- [ ] A `user`-tier member does not, and direct URL access is refused

**Tasks**
- [ ] "+ New task" creates a task in the correct column
- [ ] Advancing a stage fires the celebration, for that person only, when they have turned Celebrations on (off by default)
- [ ] Reordering within a column works; dragging across columns moves the task only to stages the member may move it to
- [ ] A task in Published cannot be moved out
- [ ] Comments save and appear

**Settings**
- [ ] Adding a member with a password lets that member log in
- [ ] Reset password works, and the old password stops working
- [ ] Editing the SLA matrix persists after reload
- [ ] Islam Check toggle changes the pipeline for new tasks only; tasks already in flight keep their original stage count

**i18n**
- [ ] Switching to Arabic flips the layout to RTL and localises all labels

---

## 14. Open items

| Item | Priority | Notes |
|---|---|---|
| Rotate the DB password and `NEXTAUTH_SECRET` | **High** | Both exposed in chat transcripts |
| Set passwords for the nine accounts that have none | **High** | Created by the ClickUp import; they hold work but cannot sign in. Settings flags them "No sign-in" |
| Replace the shared `FluxoAdmin2026!` on seeded accounts | **High** | Still the default for anyone not yet rotated |
| Assign brands to the seven unbranded projects | Medium | They group under "No brand" on the Projects board |
| `d-check` ownership → Islam | Medium | Currently Brand Director in `stage-meta.ts`, `seed.ts` and the constitution. Needs a constitution amendment beside it, and a `once()` migration to reach the live database — §5 |
| Amend the constitution to 3.0.0 | Medium | It still describes Supabase, RLS and Zustand, none of which exist here. Every plan re-litigates this |
| Replace the reconstructed logo with the real artwork | Medium | `src/components/shared/Logo.tsx` draws it; colours were eyeballed, letterforms are Montserrat. Drop the SVGs in and swap that one file |
| Decide whether the Workload panel stays admin-only | Medium | An assumed default, never a decision |
| Restore database-level authorization | Medium | RLS lost in the migration — §6 |
| Check bucket uploads on Cranl | Medium | Spec 007 T045: real upload progress, a 150 MB file byte for byte, a 210 MB refusal. No object storage in the dev environment |
| Video sheet: Arabic video stage names | Medium | Proposed in spec 008 research R4 (`sheet.stage.*` in `messages/ar.json`); a native speaker should check them |
| Video sheet uploads over about 5 MB | Medium | Need the bucket on Cranl (same check as spec 007 T045). Until then, full cuts go in as Drive links |
| Content sheet: Arabic content stage names | Medium | `content.stage.*` in `messages/ar.json`; native review |
| Content sheet: run Paste plan on Cranl | Medium | Paste the real Content Library once deployed. Samaa and Noran must exist as members for owners to match |
| Sheet columns: Arabic strings | Medium | `sheet.columns.*` in `messages/ar.json`; native review (spec 010) |
| Board header: Arabic strings | Medium | `header.*` in `messages/ar.json`; native review (spec 011) |
| Inbox: Arabic strings | Medium | `inbox.*` in `messages/ar.json`; native review |
| Spaces, views and methodology: Arabic strings | Medium | `spaces.*` (incl. `spaces.stages`), `views.*`, `calendar.*`, `handoff.*`, `me.*`, `media.*`, `dates.*` in `messages/ar.json`; native review (specs 021–022) |
| Task types, fields, tags, templates, repeat, search, My tasks: Arabic strings | Medium | `types.*`, `fields.*`, `tags.*`, `priority.*`, `statusGroups.*`, `milestones.*`, `assignees.*`, `templates.*`, `repeat.*`, `search.*`, `myTasks.*`, `dates.start*` in `messages/ar.json`; native review (spec 023) |
| Accessibility: contrast and board cards | Medium | axe (`scripts/spaces-lab/realapp/axe-022.cjs`) still flags grey secondary text on tinted backgrounds app-wide (darker `PIPE.textMuted`/`placeholder` would fix it; a design call) and board cards with buttons inside a button-like card |
| Inbox: who moved a task | Low | Team can't name who moved a task, because there is no event log. An events table would fix this and let Done list reviews you approved |
| Cross-tab celebration sync | Low | Removed with Realtime; current behaviour is arguably correct |

---

## 15. Ground rules for future work

1. **Never upgrade Prisma past v5** without migrating to `prisma.config.ts` first — §4.
2. **Run `npm run typecheck` before every commit.** It has caught every regression so far.
3. **All Prisma results feeding components go through `src/lib/mappers.ts`** — §10.
4. **Ownership is by role, never by name** — §7.
5. **Published is terminal.** Do not add an escape hatch.
6. **The nine-stage choice lives in exactly one place** — `workspace_settings.nine_stage_default`, immutable per-task after creation — §8.
7. **Every stage change goes through `allowedStages`** (`src/lib/stage-moves.ts`), whichever screen it comes from: Advance, the stage menu, Board drag, Inbox, sheets and bulk moves. Never add a path that writes `status` without it.
8. **The reference UI files are the source of truth** for layout and design. Do not invent layout decisions that contradict them.
9. **Every server action carries its own permission check.** There is no RLS
   behind it — that call is the entire gate, and a missing one is a privilege
   escalation, not a style problem.
10. **The seed creates things and then leaves them alone.** Anything that
    changes an existing row goes through `once()` in `prisma/seed.ts`, guarded
    by a marker. This is not stylistic: brands, SLA and stages used to
    re-assert themselves on every deploy and silently threw away admin edits,
    and seeding by email once created a ghost account carrying the shared
    default password — §5.
11. **The importers never overwrite what already exists,** and deletions are
    recorded as tombstones so a re-import cannot resurrect them — §5.
12. **All planning arithmetic lives in `src/lib/workload.ts` and
    `src/lib/projects.ts`,** which import neither React nor Prisma. Deriving a
    figure twice is how two screens start telling the same person different
    things.
13. **Plan days reconcile; effort days do not.** Utilisation is measured on
    effort, reconciliation is asserted on plan. Never assert that effort sums
    to the portfolio total — it is not meant to.
