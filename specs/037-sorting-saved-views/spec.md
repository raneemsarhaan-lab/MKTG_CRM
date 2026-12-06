# Feature Specification: One way to sort, and views saved for everyone or just for me

**Feature Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `037-sorting-saved-views`)
**Created**: 2026-12-06
**Status**: Draft
**Input**: User description: "sorting feature with its options, and save view for all vs yourself"

**Background (code survey, 6 Dec 2026)**: sorting exists in five separate places, each with its own options and its own rule about who it is saved for:

| Where | Options today | Saved for |
|---|---|---|
| Board | Due date, Publishing date, Priority, Name, Created, Updated. One key, fixed direction. | You, per board, plus a Space default that admins set in Space settings |
| Saved views (+ View) | Due, Publishing, Name, Priority, Stage, custom fields. List and Sheet views only. | The view: everyone or only you, chosen once when the view is made |
| Sheet (Content-look) | Any column, A→Z / Z→A, up to 5 levels | Everyone who uses the sheet (shared) |
| Blank spreadsheet tabs | Sort rewrites the row order | Everyone, permanently (spreadsheet behaviour) |
| List, Calendar, My tasks | No sort control (fixed order) | — |

Known problems the survey found:
- "Reset" and "Due date" on a board forget a Space's own default after a reload.
- A saved Board view can't hold a sort.
- A saved Sheet view's sort is stored but not applied on Space and brand pages.
- A sheet's sort is shared, though spec 027 FR-040 asked for each person's own.
- A view can't switch between everyone and only me once it's made.
- Duplicate always makes a private copy.
- Board filters and Mine/Everyone are kept on one device only.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One Sort menu with the same options everywhere (Priority: P1)

Every view that lists tasks (Board, List, Sheet, Calendar's "No date" list, My tasks, a brand page) has the same **Sort** control:
- **Sort by**: Due date, Publishing date, Start date, Priority, Stage, Name, Brand, Assignee, Type, Theme, Created, Last updated, or any custom field that is switched on for the Space. The choices are the same in every view.
- **Direction**: ascending or descending for each key.
- **Then by**: an optional second key with its own direction.
- **Urgent first**: on by default (spec 023 FR-014). It can be turned off.
- **Reset**: back to the view's saved sort.

**Why this priority**: the core ask, "sorting with its options"; today each view offers different choices or none.

**Independent Test**: on a Space's Board, sort by Publishing date (newest first), then by Name. The cards in every column follow. Open List and Sheet: the same Sort menu offers the same choices.

**Acceptance Scenarios**:

1. **Given** any task view, **When** someone opens Sort, **Then** they see the same keys, a direction for each key and an optional "Then by".
2. **Given** a Board sorted by Name (A→Z), **When** they flip the direction, **Then** cards in every column go Z→A at once.
3. **Given** "Urgent first" on, **When** sorting by anything, **Then** Urgent tasks lead each column or group. With it off, they sort like any other task.
4. **Given** a custom field (e.g. a number or date field) switched on for the Space, **When** they open Sort, **Then** it is offered. Tasks without a value go last in either direction.
5. **Given** a sheet grouped by Theme › Pillar, **When** sorted, **Then** rows sort within each group and the groups stay in place (as spec 015 FR-075).

---

### User Story 2 - My changes are mine; "Save for everyone" shares them (Priority: P1)

Changing a view's sort, filters, grouping or shown fields changes it **only for you**. The change is remembered for you on every device. It is shown as "Your changes" with **Reset**, which returns you to the view everyone sees.

Those allowed also see **Save for everyone**. That makes your current sort, filters, grouping and fields the view everyone opens. People who haven't made their own changes see it straight away; people who have keep theirs until they press Reset.

Who may save for everyone:
- a page's built-in views (Board, Sheet, List, Calendar): admins and superusers;
- a shared saved view: its creator, admins and superusers (as today);
- a personal saved view: only its owner, and it stays personal.

**Why this priority**: the second half of the ask, "save view for all vs yourself".

**Independent Test**: as a member, sort the Digital Media board by Name. A colleague still sees Due date. As an admin, sort by Publishing date and Save for everyone. The colleague now sees Publishing date; the member still sees Name until they press Reset.

**Acceptance Scenarios**:

1. **Given** a member who changes the sort, **When** they reload or open the page on another device, **Then** their sort is still there and nobody else's view changed.
2. **Given** a member with changes, **When** they press Reset, **Then** the view returns to what everyone sees and their changes are cleared.
3. **Given** an admin, **When** they press Save for everyone, **Then** everyone without their own changes sees the new sort, filters, grouping and fields on their next load (within the app's change delay).
4. **Given** a member who isn't allowed, **When** they look at the view, **Then** Save for everyone isn't offered and the server refuses it if called.
5. **Given** a Space's settings › Views default sort, **When** this feature ships, **Then** that sort becomes the Board's "everyone" sort, and the two stay one setting.

---

### User Story 3 - A saved view: for everyone or just me, and change it later (Priority: P2)

"+ View" keeps its "Who sees it: Only me / Everyone" choice. The view's ⋯ menu adds **Share with everyone** (for a personal view) and **Make it only mine** (for a shared one), each with a confirm. Who may do this:
- Share with everyone: the owner of a personal view.
- Make it only mine: a shared view's creator, an admin or a superuser. The view then becomes theirs alone and disappears for everyone else.

**Duplicate** asks "Only me / Everyone", with the original's sharing as the default.

**Why this priority**: completes "for all vs yourself" for named views; less frequent than changing a view's sort.

**Independent Test**: make a personal List view sorted by Priority; Share with everyone; a colleague sees the tab. Make it only mine; the colleague no longer sees it.

**Acceptance Scenarios**:

1. **Given** a personal view, **When** its owner chooses Share with everyone and confirms, **Then** every member who can open the page sees the tab, and its "· only me" mark is gone.
2. **Given** a shared view, **When** its creator, an admin or a superuser chooses Make it only mine, **Then** the confirm says how many people currently use it. Afterwards it shows only for that person.
3. **Given** Duplicate, **When** chosen, **Then** it asks Only me / Everyone and makes the copy that way.
4. **Given** a saved Board or Calendar view, **When** its sort is changed and saved, **Then** the view keeps that sort (today it can't).

---

### User Story 4 - Sheets sort the same way, for you or for everyone (Priority: P2)

A Content-look sheet (a Space's Sheet view and its linked tabs) uses the same Sort control and the same rule as US2. Your sort is yours; Save for everyone changes everyone's. The column header's "Sort A→Z / Z→A" and the multi-level Sort dialog stay; they set **your** sort.

Blank spreadsheet tabs keep their spreadsheet behaviour: sorting rewrites the row order for everyone and can be undone.

**Why this priority**: spec 027 FR-040 asked for this; sorting a shared sheet today reorders it for the whole team.

**Independent Test**: on the Content sheet, sort by Publishing date. A colleague's sheet is unchanged. An admin's Save for everyone changes both, unless one of them has their own sort.

**Acceptance Scenarios**:

1. **Given** the Content sheet, **When** a member sorts a column A→Z, **Then** only their sheet changes.
2. **Given** an admin, **When** they Save for everyone, **Then** the sheet's shared sort changes for everyone without their own.
3. **Given** a blank spreadsheet tab, **When** someone sorts, **Then** rows are reordered for everyone, as today, and Undo puts them back.

### Edge Cases

- **Views with grouping:** a board column, a sheet's theme group or a List group sorts inside itself; groups keep their own order.
- **Ties:** equal keys fall back to Name, then created date, so the order never jumps between loads.
- **Missing values:** tasks without a value for the sort key (no due date, an empty custom field) go last whatever the direction.
- **Removed fields:** a custom field that is retired or switched off while a view sorts by it is skipped and the view falls back to its next key; the view isn't broken.
- **My tasks:** "Save for everyone" isn't offered there; it is each person's own page.
- **Conflicting saves:** two admins saving for everyone at once means the later save wins.
- **Phones and Arabic:** the Sort control opens as a sheet from the bottom on phones. Every label is in English and Arabic, and RTL is respected.
- **Speed:** sorting happens in the page; it must not add a server round-trip before cards move (spec 034/036 targets).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: One Sort control MUST be offered on Board, List, Sheet (Content-look and linked tabs), Calendar's "No date" list, My tasks and brand pages, with the same keys everywhere (US1).
- **FR-002**: Sort MUST support a direction per key, an optional second key ("Then by"), and an "Urgent first" switch (default on).
- **FR-003**: Sort MUST offer the custom fields switched on for the page's Space (or brand), sorted by their value type (number, date, choice order, text).
- **FR-004**: Missing values MUST go last in either direction. Ties MUST break by Name, then created date.
- **FR-005**: A member's changes to a view (sort, filters, grouping, shown fields, Mine/Everyone) MUST be remembered for that member on the server, on every device, without changing anyone else's view.
- **FR-006**: "Reset" MUST clear the member's changes for that view and show the view everyone sees.
- **FR-007**: "Save for everyone" MUST be offered only to those allowed (built-in views: admins and superusers; shared saved views: creator, admin, superuser), and the server MUST refuse anyone else.
- **FR-008**: The Space default sort in Space settings and the Board's "everyone" sort MUST be one setting.
- **FR-009**: A saved view's ⋯ menu MUST offer Share with everyone / Make it only mine, with a confirm and the rules in US3. Duplicate MUST ask who sees the copy.
- **FR-010**: A saved view MUST keep and apply its sort on every view type (Board, List, Sheet, Calendar), on Space, brand and My tasks pages.
- **FR-011**: A Content-look sheet's sort MUST follow FR-005 to FR-007. Blank spreadsheet tabs keep today's shared row reordering.
- **FR-012**: The known bugs MUST be fixed:
  - Reset and "Due date" honour the Space default.
  - My tasks has its own board sort.
  - A saved Sheet view's sort is applied on Space and brand pages.
- **FR-013**: Everything new MUST be in English and Arabic and work on phones.
- **FR-014**: No data may be lost. Today's personal board sorts, Space default sorts, saved views and sheet sorts MUST carry over unchanged in what each person sees on day one. Old columns stay.

### Key Entities

- **View**: a way of showing a page's tasks, either a built-in tab (Board, Sheet, List, Calendar) or a saved view (+ View). It has a name, a type and who sees it (everyone or one person).
- **View settings**: sort (keys, directions, Then by, Urgent first), filters, grouping, shown fields and Mine/Everyone. Each view has one **everyone** version, and at most one **personal** version per person.
- **Sort key**: a field (standard or custom) plus a direction.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The same set of sort choices appears in 100% of task views (Board, List, Sheet, Calendar list, My tasks, brand pages).
- **SC-002**: A member's sort change is visible to that member on a second device after a reload, and to 0 other members.
- **SC-003**: After Save for everyone, every member without their own changes sees the new view on their next load.
- **SC-004**: Re-sorting a board of 400 cards shows the new order in under 100 ms on a laptop (no server wait).
- **SC-005**: On day one, every member sees the same order they saw the day before, in every view.
- **SC-006**: No member who isn't allowed can save a view for everyone (0 successful server calls in the check).

## Assumptions

- "Save for everyone" on built-in views is for admins and superusers, as the Space default sort is today. Theme owners and members save only for themselves.
- Filters and Mine/Everyone move from the device into the member's server-side view settings (FR-005). This closes the deviation recorded in spec 027 (T016).
- Calendar keeps placing tasks by date; Sort orders the tasks inside a day and the "No date" list.
- Workload keeps ordering people by hours (it lists people, not tasks).
- The visible labels of today's board sorts keep their meaning. "Newest created" becomes "Created (newest first)", an option with a direction.
