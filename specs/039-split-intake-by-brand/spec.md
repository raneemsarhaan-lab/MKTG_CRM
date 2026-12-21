# Feature Specification: Split the first column by brand

**Feature Branch**: `claude/wonderful-dirac-k1wflu` (spec folder `039-split-intake-by-brand`)
**Created**: 21 Dec 2026
**Status**: Built 21 Dec 2026 on `claude/wonderful-dirac-k1wflu` (design approved the same day); not merged to main
**Input**: "In Spaces, I need the Ready for Design / To Do column split into one column per brand. It should be optional and turned on from a button in that column."

## Owner's decisions (21 Dec 2026)

1. **Who sees it: like Sort.** Pressing the button splits the column for that person only, and it is kept for them.
   **Save view** makes it the Board's look for everyone (spec 037). A protected Board follows spec 037's rules.
2. **Every brand gets a column** when split, even one with no tasks in that stage, so new tasks can be added straight
   into it. A "No brand" column appears only when tasks without a brand are in that stage.
3. **Dragging a card to another brand's column in the same stage is not allowed.** The drop is refused with a short
   note, and the card goes back. A task's brand is changed on the task itself.
4. **Only the Space's first column has the button**: To Do in Content, Planning and Digital Media; Ready For Design in
   Design and Video (the Space's "Starts at" stage, from Space settings › Flow).

## User Scenarios & Testing

### User Story 1 – Split the first column by brand (Priority: P1) 🎯

On a Space's Board, the first column's heading has a **Split by brand** button. Pressing it replaces that column with
one column per brand ("To Do · Forefront", "To Do · Omnisight", …), each with its own count and tasks. Pressing
**Merge** (the same button) puts it back to one column.

**Independent test**: on the Content Board, press Split by brand on To Do → one To Do column per brand, each listing
only that brand's To Do tasks, counts adding up to the old total; press Merge → one To Do column again.

**Acceptance scenarios**
1. Split shows a column for every brand, in brand-name order, even an empty one; plus "No brand" only when such tasks
   exist.
2. Each brand column keeps the stage's colour and pill, with the brand's mark and name, and its count.
3. "+ New task" in a brand's column starts the task with that brand already chosen.
4. The sort, filters and Mine / Everyone apply inside every brand column as they do in a normal column.
5. On a Space › Brand folder (one brand) the button is not shown.
6. Group by brand (spec 025, headings inside columns) still works for the other columns; the split column doesn't
   repeat brand headings.

### User Story 2 – Kept and shared like Sort (Priority: P1)

The split is part of the Board view's settings (spec 037): kept for the person who pressed it, on any device, until
**Save view** (everyone) or **Revert**.

**Independent test**: split → reload → still split, Save view appears; another member doesn't see it; Save view → they
see it too; Revert → back to one column.

### User Story 3 – Moving cards (Priority: P1)

- Dragging a card from another stage into a brand's column moves it to that stage; it lands in its own brand's column.
- Dragging a card from one brand's column to another brand's column of the same stage is refused with a note ("To
  change the brand, open the task"), and the card stays.
- Dragging out of a brand column into another stage works as today.

### Edge cases

- A brand added later gets its column automatically; a deleted brand's column disappears.
- Many brands: the board scrolls sideways as it does today; on a phone (stages stacked) each brand column is its own
  section.
- A Space whose first column uses the Space's own stages (spec 022): the split applies to that first entry.

## Requirements

- **FR-001**: The first column of a Space's Board (its "Starts at" stage, or its first own-stage entry) has a Split by
  brand / Merge button; no other column does.
- **FR-002**: Split shows one column per brand (all brands, name order) plus "No brand" when needed.
- **FR-003**: The split is a Board view setting: the person's own change until Save view, as spec 037 (protected
  Boards: Save as new view / Revert).
- **FR-004**: A drop onto another brand's column of the same stage is refused with a note; nothing changes.
- **FR-005**: "+ New task" in a brand column preselects that brand.
- **FR-006**: Hidden on a Space › Brand folder and outside Spaces (Board page, My tasks, brand pages).
- **FR-007**: English and Arabic for everything new; works at phone width.

## Success Criteria

- **SC-001**: With the split on, every task in the first stage appears in exactly one brand column (counts add up).
- **SC-002**: The split survives a reload for its person and reaches others only through Save view.
- **SC-003**: No task's brand or stage changes from a refused drop.
