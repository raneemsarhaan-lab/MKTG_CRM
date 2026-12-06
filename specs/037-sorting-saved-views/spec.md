# Feature Specification: Sorting and saved views, the ClickUp way

**Feature Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `037-sorting-saved-views`)
**Created**: 2026-12-06 · **Revised**: 2026-12-06 (owner: "just make it as ClickUp"; preview approved)
**Status**: Design approved
**Input**: User description: "sorting feature with its options, and save view for all vs yourself"
**Design**: `design/037-sorting-saved-views.html`, ✅ approved by the owner (6 Dec 2026).

**Background (code survey, 6 Dec 2026)**: sorting lives in five places, each with its own options and its own idea of who it's saved for:

| Where | Options | Saved for |
|---|---|---|
| Board | 6 keys, one at a time, fixed direction | Each person |
| Saved views | 5 keys plus fields, on List and Sheet views only | The view |
| Sheets | A column, up to 5 levels | Everyone |
| Blank spreadsheet tabs | Rewrites the row order | Everyone |
| List, Calendar, My tasks | No sort | — |

Known bugs:
- "Reset" on a board loses a Space's default sort.
- Saved Board and Calendar views can't hold a sort.
- A saved Sheet view's sort isn't applied on Space or brand pages.
- A view can't change between private and shared after it is made.
- Board filters are kept on one device only.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sort (Priority: P1)

Every view's toolbar (Board, List, Sheet, Calendar, My tasks, brand pages) has a **Sort** button.
- **Rules**: each sort rule is a field plus **Ascending** or **Descending**.
- **More rules**: "+ Add sort" adds another rule (up to 5); rules can be dragged into a different order.
- **Clear** removes them all.
- **Fields**: the same in every view: Due date, Publishing date, Start date, Priority, Stage, Name, Brand, Assignee, Type, Theme, Date created, Date updated, and the custom fields switched on for the Space.

**Why this priority**: the core ask. Today views offer different choices, or none.

**Independent Test**: on a Space's Board, sort by Publishing date (Descending), then Name (Ascending). Cards in every column follow. List, Sheet and Calendar offer the same fields.

**Acceptance Scenarios**:

1. **Given** any task view, **When** someone opens Sort, **Then** they see the same fields and can add, reorder and remove rules.
2. **Given** a sort rule, **When** its direction is changed, **Then** the view re-orders at once.
3. **Given** tasks with no value for the field, **When** sorted either way, **Then** they go last.
4. **Given** an Urgent task, **When** the view is sorted by anything, **Then** it stays first in its column or group, as today (spec 023 FR-014).
5. **Given** a sheet grouped by Theme › Pillar, **When** sorted, **Then** rows sort inside each group and the groups stay in place.

---

### User Story 2 - Save view (Priority: P1)

Changing a view's sort, filters or grouping shows a **Save view** button. Until it is pressed, the change is only yours: it stays for you on every device until you save or revert. The button's menu has:
- **Save view**: everyone who uses the view sees the change (for a private view, only you).
- **Save as new view**: a new view with a name and a **Private** switch. The original stays as it was.
- **Revert changes**: back to the saved view.

A **protected** view can be saved only by admins, superusers and its creator. Anyone else still sees Save as new view and Revert. A Space's own Board, Sheet, List and Calendar start protected. On **My tasks**, the page's own tabs are personal: changes save for you automatically, with no button.

**Why this priority**: the second half of the ask, saving for everyone or for yourself.

**Independent Test**:
1. A member sorts the protected Digital Media Board by Name. The button offers Save as new view and Revert only. A colleague still sees the saved sort.
2. An admin sorts and presses Save view. The colleague sees it after a reload.

**Acceptance Scenarios**:

1. **Given** a change, **When** the person reloads or opens another device, **Then** their unsaved change is still there, and nobody else's view changed.
2. **Given** an unprotected shared view, **When** anyone who sees it presses Save view, **Then** everyone sees the new settings.
3. **Given** a protected view, **When** someone who isn't allowed tries Save view, **Then** it isn't offered and the server refuses it.
4. **Given** Save as new view with Private on, **When** saved, **Then** a new tab appears only for its creator, with the changed settings, and the original is unchanged.
5. **Given** Revert, **When** chosen, **Then** the view shows its saved settings and the person's unsaved change is gone.
6. **Given** a Space's settings › Views default sort, **When** this ships, **Then** it is the Board's saved sort: the same setting.

---

### User Story 3 - Private and protected views (Priority: P2)

A view's ⋯ menu has Rename, Duplicate, **Private view** (switch), **Protect view** (switch), Set as default view, Pin view and Delete view. "+ View" has a Private switch.

| Change | Who may do it |
|---|---|
| Private: on → off (share) | The view's owner |
| Private: off → on | Its creator, an admin or a superuser. The view then disappears for others; a confirm says how many people use it. |
| Protect: on or off | Its creator, an admin or a superuser. A Space's own tabs: admins and superusers. |

**Why this priority**: completes "for all vs yourself" for named views.

**Independent Test**: make a private List view sorted by Priority. Switch Private off; a colleague sees the tab. Switch Protect on; the colleague's changes offer only Save as new view and Revert.

**Acceptance Scenarios**:

1. **Given** a private view, **When** its owner switches Private off, **Then** every member who can open the page sees it.
2. **Given** a shared view, **When** its creator, an admin or a superuser switches Private on and confirms, **Then** only they see it.
3. **Given** Duplicate, **When** chosen, **Then** the copy keeps the settings and starts private.
4. **Given** a saved Board or Calendar view, **When** its sort is saved, **Then** it keeps and applies it.

---

### User Story 4 - Sheets work the same way (Priority: P2)

A Content-look sheet (a Space's Sheet view and its linked tabs) has the same Sort button and Save view. A column's "Sort A→Z / Z→A" is a sort rule too. Blank spreadsheet tabs keep sorting as they do today: rows are reordered for everyone and Undo puts them back.

**Independent Test**: a member sorts the Content sheet by Title; only their sheet changes until someone allowed presses Save view.

**Acceptance Scenarios**:

1. **Given** the Content sheet, **When** a member sorts a column, **Then** only their sheet changes and Save view shows.
2. **Given** an admin, **When** they press Save view, **Then** everyone's sheet sorts that way.
3. **Given** a blank spreadsheet tab, **When** someone sorts, **Then** rows reorder for everyone, as today.

### Edge Cases

- **Ties**: equal values fall back to Name, then date created, so the order never jumps.
- **Removed fields**: a custom field that is retired or switched off is dropped from a sort; the view isn't broken.
- **Two people saving**: the later save wins.
- **A change that isn't saved**: it can't block anyone else; it lives only in that person's view.
- **Phones and Arabic**: Sort opens from the bottom on phones. Everything is in English and Arabic, right to left.
- **Speed**: sorting happens in the page; there is no wait for the server before cards move.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every task view MUST have the same Sort button and fields: Board, List, Sheet (Content-look and linked tabs), Calendar, My tasks and brand pages.
- **FR-002**: Sort MUST allow up to 5 rules, each a field and a direction, which can be added, reordered, removed and cleared.
- **FR-003**: Custom fields switched on for the Space or brand MUST be sortable by their value type: number, date, choice order, text.
- **FR-004**: Empty values MUST go last. Ties MUST break by Name, then date created. Urgent tasks MUST stay first.
- **FR-005**: A change to a view's sort, filters or grouping MUST stay as that person's unsaved change, on the server and on every device, until they save or revert. It MUST change no one else's view.
- **FR-006**: The Save view menu MUST offer Save view, Save as new view (with a Private switch) and Revert changes.
- **FR-007**: A protected view MUST be savable only by admins, superusers and its creator. A Space's own tabs start protected. The server MUST refuse anyone else.
- **FR-008**: A view's ⋯ menu MUST offer Private view and Protect view switches, with the rights in US3.
- **FR-009**: The Space settings default sort and the Board's saved sort MUST be one setting.
- **FR-010**: Saved views of every type MUST keep and apply their sort on Space, brand and My tasks pages.
- **FR-011**: Content-look sheets MUST follow FR-005 to FR-007. Blank spreadsheet tabs keep today's row reordering.
- **FR-012**: Fix these bugs:
  - Revert restores the Space's default sort.
  - My tasks has its own board sort.
  - A saved Sheet view's sort applies on Space and brand pages.
- **FR-013**: Everything new MUST be in English and Arabic and work on phones.
- **FR-014**: No data may be lost. On day one, everyone sees what they saw before:
  - a person's own board sort becomes their unsaved change;
  - shared sorts stay shared;
  - old columns stay.

### Key Entities

- **View**: a page's built-in tab (Board, Sheet, List, Calendar) or a saved view (+ View). It has a name, a type, and a **private** and a **protected** setting.
- **Saved settings**: the view's sort rules, filters, grouping and fields, as everyone who uses it sees them.
- **Unsaved change**: one person's changed settings for one view, kept until they save or revert.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The same sort fields appear in 100% of task views.
- **SC-002**: An unsaved change is still there for its person after a reload on another device, and is visible to 0 other people.
- **SC-003**: After Save view, every other person without their own unsaved change sees the new settings on their next load.
- **SC-004**: Re-sorting a board of 400 cards shows the new order in under 100 ms.
- **SC-005**: On day one, every person sees the same order as the day before, in every view.
- **SC-006**: 0 successful saves of a protected view by someone not allowed.
