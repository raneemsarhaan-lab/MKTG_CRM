# Data model: Split the first column by brand (spec 039)

No table, no column. The schema guard sees no change.

## Board view settings (`view_settings.settings`, JSON — spec 037)

```ts
interface ViewSettingsJson {
  // …existing: sort, filters, boardFilters, scope, byBrand, …
  /** Spec 039: the Space Board's first column is split into one column per brand. */
  splitBrands?: boolean
}
```

- `cleanViewSettings` keeps it only when it is a boolean.
- Shown value = the person's unsaved change, else the Board's saved setting, else `false` (spec 037 `shown`).
- Saved for everyone only by Save view (admins/superusers on a protected Board; Save as new view otherwise).

## Board columns (client only)

| Column | Key (droppable id) | Tasks |
|---|---|---|
| Normal stage | `<stageId>` | `tasksByStage[stageId]` |
| Split, one brand | `<stageId>::brand:<brandId>` | `tasksByStage[stageId]` with `brand_id = brandId` |
| Split, no brand | `<stageId>::brand:none` | `tasksByStage[stageId]` with no `brand_id` (shown only when non-empty) |
