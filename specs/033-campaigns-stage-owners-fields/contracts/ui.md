# UI Contract: Campaigns, stage owners, Caption and TOV for every type

## Campaign

- **Card**: `[data-card-campaign]` is the first child of the card. It shows "★ <name>" in white on `var(--campaign-N)`, as a full-width strip that ends in "…" when too long, with the tooltip "Campaign: <name>".
- **Panel**: `[data-tp-campaign]` sits in the title row after the flag: a pill with the same colour and text. Clicking it opens the theme (as the Theme row does).
- **Sheets**: the Theme cell gets `.is-campaign` (a tint of the colour, bold text).
- **Theme editor**:
  - `[data-theme-campaign]` is a switch, "Special campaign";
  - `[data-theme-campaign-color="campaign-N"]` is a 6-swatch palette, shown when the switch is on;
  - it saves with the theme's other details.

## People (spec 031 card)

- An assignee added by a stage carries `[data-tp-via-stage="<stage>"]`, and the tooltip "Assignee (stage owner · <Stage>)".
- In the card, their row shows a small "stage" tag before ✕.

## Task types

- Each field row has `[data-field-all-types]`, a switch, "All types". When it is on, the per-type checkboxes are greyed, but each type's "Required from" stays editable.

## Strings (EN and AR)

- `campaign.label` ("Campaign"), `campaign.tip` ("Campaign: {name}"), `campaign.switch` ("Special campaign"), `campaign.colour` ("Colour")
- `taskPanel.stageOwner` ("stage owner · {stage}"), `taskPanel.stageTag` ("stage")
- `fields.allTypes` ("All types"), `fields.allTypesHint` ("Shows on every task type; required only where a type requires it")
