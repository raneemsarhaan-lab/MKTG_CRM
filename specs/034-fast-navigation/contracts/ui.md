# Contract: UI

The source of truth is `design/034-fast-navigation.html`, which needs the owner's approval before these are built.

## Loading frames (`loading.tsx`)

Shown within 0.1 s of a click, until the page's data arrives. The sidebar stays and the clicked item is highlighted.

| Route | Frame |
|---|---|
| Space, Space › Brand folder | one-row header: the Space's name (and brand), the view tabs and the ⋯ menu as grey bars; under it, the board outline: 5 column heads, each with 3 grey card blocks |
| Brand | header with the brand mark, Brand · Assets · Settings and the view tabs as bars; the same board outline |
| My tasks | header "My tasks"; the sheet outline: a letters band and 12 grey rows |
| Home | the greeting line and 3 grey cards |

**Hooks**:
- `[data-page-frame]` on the frame root, with `aria-busy="true"`;
- `role="status"` with a hidden "Loading Design…" label (`loading.page`, EN and AR).

**Motion**: a slow shimmer, `prefers-reduced-motion` respected. It mirrors in Arabic.

## Task panel while its detail loads

- The header, quiet line, People and fields show at once from the card.
- The Description area shows two grey lines (`[data-tp-detail-loading]`).
- The Activity tab shows "Loading comments…" in grey.
- Attachments show a grey row.
- When the detail arrives, the placeholders are replaced in place, with no jump of the header.
- The comment count on the Activity tab comes from the card until then.

## Board columns

- Each column draws its first 30 cards. A quiet "Loading more…" sentinel sits at the end and loads 30 more as it scrolls into view.
- The column head's count is always the full count.
- Dragging a card to a column's end loads the rest of that column first.

## Strings (EN and AR)

| Key | English |
|---|---|
| `loading.page` | "Loading {name}…" |
| `loading.comments` | "Loading comments…" |
| `loading.more` | "Loading more…" |
