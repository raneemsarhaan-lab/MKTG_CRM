# Contracts: what each fix looks like

The look is spec 015's, already approved. These fixes only make it true on every sheet.

| Control | Every sheet, after the fix |
|---|---|
| Format › Wrapping › Wrap | text breaks into lines inside the cell; the row grows to the tallest wrapped cell (max 400 px); Clip returns it to one line and the row to 25 px |
| Format › Rotation (45°, 90°, vertical) | text turns inside its cell, starting from its first word; the row grows to fit; nothing draws over other rows |
| Fill, colour, borders… on a board sheet | shown on that sheet only |
| Sort, filter, rules, hide/freeze on a board sheet | that sheet only |
| Comments on a board sheet | that sheet only; a mention opens that sheet at that cell |
| Drag a column / heading menu Move / ⚙ Fields move | one undo step; Ctrl+Z puts it back, Ctrl+Y moves it again |
| A row resized by hand | keeps its height; wrap and rotation don't change it |
