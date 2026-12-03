# Feature Specification: Edit a theme from anywhere it shows

**Feature Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `035-edit-theme-everywhere`)
**Created**: 2026-12-03
**Status**: Draft
**Input**: User description: "the edit theme to be available across the whole tool whenever needed"

**Background (owner, 3 Dec 2026)**: "Edit theme…" (name, owner, frequency, audience, and since spec 033 *Special campaign* and its colour) exists only on the Content Space's sheet. On the Digital Media sheet a theme line is a plain label: clicking it does nothing, so a theme used only there cannot be edited, and a campaign cannot be set from there.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Edit a theme from any sheet's theme line (Priority: P1)

On every sheet that groups rows by theme — the Sheet view of every Space (Content, Design, Video, Digital Media and any Space added later), a Space › brand folder, a brand page, and an added tab grouped by theme — a left-click on a theme's name opens the same theme menu the Content sheet has today: **Edit theme…** and **+ Pillar** for those allowed. Edit theme opens the same editor (name, owner, frequency, target audience, Special campaign and colour).

**Why this priority**: it is the gap the owner hit; a theme that lives only outside Content has no way to be edited today.

**Independent Test**: on the Digital Media Sheet view, as an admin, click a theme's name → menu → Edit theme… → switch on Special campaign, pick a colour, Save → the theme line is tinted and its Digital Media tasks show the campaign strip.

**Acceptance Scenarios**:

1. **Given** the Digital Media sheet grouped by theme, **When** an admin left-clicks a theme's name, **Then** the theme menu opens with Edit theme… and + Pillar.
2. **Given** that menu, **When** they choose Edit theme…, change the name and tick Special campaign with a colour and Save, **Then** the new name and the campaign tint show on that sheet and on every other sheet, board, card and panel that shows the theme, without a reload.
3. **Given** a member who is neither admin, superuser nor the theme's owner, **When** they click a theme's name, **Then** no edit menu opens (the line folds/unfolds as today) and the server refuses any edit they try.
4. **Given** the ▾ / − control at the start of a theme line, **When** it is clicked, **Then** the theme folds or unfolds as today (no menu).

---

### User Story 2 - Edit a task's theme from the task itself (Priority: P1)

Wherever a task shows its theme — the task panel's Theme row and campaign badge, and a board card's theme or campaign label — someone allowed can reach **Edit theme…** for that theme in one step, without going to a sheet.

**Why this priority**: most work happens from the board and the task panel; the theme is in front of the person there.

**Independent Test**: open any task in a theme from the Digital Media board; in the panel's Theme row choose Edit theme…; change the frequency; Save; the change shows on the Content sheet's theme line.

**Acceptance Scenarios**:

1. **Given** a task whose theme the viewer may edit, **When** they open the Theme row's menu in the task panel, **Then** it offers Edit theme… beside choosing a different theme.
2. **Given** a campaign task, **When** an allowed person uses the campaign badge, **Then** they can open that theme's editor.
3. **Given** a viewer who may not edit the theme, **When** they open the same menus, **Then** Edit theme… is not offered; choosing a theme for the task works as today.

---

### User Story 3 - Edit from theme groups in List, Calendar and My tasks (Priority: P2)

Lists, My tasks and brand views that group by theme show the theme's name as a group heading; a click on that heading offers Edit theme… to those allowed. A campaign heading carries the campaign colour.

**Why this priority**: completes "whenever needed" for the views people use to plan; less frequent than sheets and the panel.

**Independent Test**: in a Space's List view grouped by theme, click a theme heading → Edit theme… → rename → the heading and every other place update.

**Acceptance Scenarios**:

1. **Given** a List grouped by theme, **When** an allowed person clicks a theme heading, **Then** Edit theme… is offered.
2. **Given** the "No theme" group, **When** anyone clicks it, **Then** no theme menu opens.

---

### User Story 4 - Every theme in one list (Priority: P3)

Admins and superusers can see every theme in one place (with its owner, frequency, campaign and how many tasks it has) and edit any of them, including themes with no tasks yet and themes used only in one Space.

**Why this priority**: a safety net so no theme is ever out of reach; most edits will happen in place (US1–US3).

**Independent Test**: open the themes list, find a theme used only in Digital Media, edit it, see the change on the Digital Media sheet.

**Acceptance Scenarios**:

1. **Given** an admin, **When** they open the themes list, **Then** every theme shows with Edit.
2. **Given** a user who owns a theme, **When** they open the list, **Then** they see the themes and can edit only their own.

### Edge Cases

- The "No theme" group (and Board-tab pseudo groups) is not a theme: no menu anywhere.
- A theme is renamed while another person has it open in the editor: the later save wins; both see the result within seconds (change signal, spec 005-speed).
- Removing a theme stays where it is today (Content sheet's theme menu, which asks where rows go); this feature does not add Remove elsewhere.
- Phones: the same menus open by tap; the editor fits a 390 px screen.
- Arabic: every new label in English and Arabic; menus and the editor follow RTL.
- Saving fails (refused or offline): the editor stays open and says why, as on the Content sheet today.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every sheet that shows theme lines MUST open the theme menu (Edit theme…, + Pillar) on a left-click of the theme's name, for admins, superusers and the theme's owner.
- **FR-002**: The editor MUST be the one used on the Content sheet today (same fields, validation, messages), so a theme looks and behaves the same wherever it is edited.
- **FR-003**: The task panel's Theme row and the campaign badge MUST offer Edit theme… to those allowed.
- **FR-004**: Board cards' theme/campaign label MUST let those allowed reach Edit theme… (through the card's existing field menu).
- **FR-005**: Theme group headings in List, My tasks and brand views MUST offer Edit theme… to those allowed.
- **FR-006**: Admins and superusers MUST have one list of every theme with Edit; a theme owner sees it and edits only their own.
- **FR-007**: The server MUST keep refusing theme edits from anyone else (unchanged rule: admin, superuser, or theme owner).
- **FR-008**: After a save, the new details (name, colour tint, campaign strip, frequency line) MUST show everywhere the theme appears for everyone with the page open, within the app's normal change delay (under 1 s for the editor's own page).
- **FR-009**: Campaign themes MUST be tinted in their colour on every sheet's theme line, not only on the Content sheet.
- **FR-010**: Everything new MUST be in English and Arabic.
- **FR-011**: No data changes: no table or column is added, renamed or removed.

### Key Entities

- **Theme**: a project marked as a theme; name, owner, frequency, target audience, campaign switch and colour, and its pillars. Shared by every Space; editing it in one place changes it everywhere.
- **Pillar**: a named sub-group of a theme.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From any Space's sheet, board task or panel, an allowed person reaches Edit theme… in at most 2 clicks.
- **SC-002**: 100% of themes (including those used in one Space only) can be edited without visiting the Content sheet.
- **SC-003**: A change saved in one place is visible on another open page within 2 s.
  - *Measured 3 Dec 2026 (lab copy):* the editor's own page updates at once; another person's open sheet took 9–14 s. That is the app's existing change check (every 5 s, speed fix SPD-05) plus reloading the sheet's data. Reaching 2 s needs a faster change check, which this feature doesn't change; the owner decides.
- **SC-004**: No member without the right sees Edit theme… anywhere, and every server attempt by them is refused.

## Assumptions

- Removing a theme and inserting themes above/below stay on the Content sheet (they reorganise its rows).
- The themes list (US4) lives under Settings for admins and as a read-and-edit-own list for theme owners; its exact place follows the design preview.
- Superusers keep the same theme rights they have on the Content sheet today (the client treats superusers like admins there; the server's `isAdmin` check is the source of truth).
