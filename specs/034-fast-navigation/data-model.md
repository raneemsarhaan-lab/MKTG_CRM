# Data model: Fast moves between Spaces, folders and brands

No new tables or columns. This spec adds three indexes and changes what is **sent** to pages.

## Indexes (prisma/schema.prisma, applied by `db push`)

| Table | Index | Used by |
|---|---|---|
| `task_comments` | `(task_id)` | `loadTaskDetail`, comment counts |
| `task_attachments` | `(task_id)` | `loadTaskDetail`, attachment counts |
| `tasks` | `(brand_id)` | brand and folder scopes |

`task_spaces(space_id)` already has an index.

## CardTask (what boards, lists, sheets and calendars receive)

Every field a card, row, cell or calendar chip reads today, with these changes:

| Field today | In CardTask |
|---|---|
| `comments: Comment[]` | `comment_count: number`; `mentions_me_unread: number` (the current member's unread @mentions on this task) |
| `description: string \| null` | removed |
| `attachments: Attachment[]` | `attachment_count: number`; `links: { id, url, filename, link_role, content_type }[]` (only rows with a `link_role`, for the Content sheet) |
| `brand: Brand` | removed; read `brand_id` in `data.brands` |
| `task_owner: Member`, `assignee: Member` | removed; read the ids in `data.members` |
| everything else | unchanged |

Target size: about 0.6 KB a task, against 4.5 KB today in the 420-task copy.

## TaskDetail (what the task panel loads)

Returned by `loadTaskDetail(taskId)`:

| Field | Notes |
|---|---|
| `id` | |
| `description` | full text and mentions |
| `comments` | with authors and reactions, ordered as today |
| `attachments` | all, selected as today (no inline `data`) |
| `subtasks` | as today |
| `updated_at` | lets the panel ignore an older detail |

## BoardData scope

`loadBoardData(member, { scope })`:

| Scope | `initialTasks` | Shared lists |
|---|---|---|
| `all` (default, Board, Home) | every task | whole |
| `{ space: id }` | the tasks in `task_spaces` for the Space, plus their linked tasks | whole |
| `{ space: id, brand: id }` | the above with `brand_id = brand` | whole |
| `{ brand: id \| 'none' }` | `brand_id = brand` (or null), plus their linked tasks | whole |
| `{ me: true }` | tasks the member owns, is assigned to or follows, plus their linked tasks | whole |

**Linked tasks** are:
- a media task's `content_task_id`;
- a content task's media tasks (`content_task_id = id`);
- a subtask's parent.

They load as CardTasks too.

`taskSpaces` and `fieldValues` are limited to the loaded tasks. `contentRows` is limited to the sheet the page shows.

## Server-side memo

`sharedLists(version)` holds members, brands, Spaces, Space members, content types, SLA, task fields, type links, Space stages, tags, templates and workspace settings. It is kept in process, keyed by the `changeVersion()` string, and replaced when the number changes. Nothing is persisted.
