# UI contract (spec 038) — needs an approved design before it is built (constitution §IV)

## Space settings › Rules (`src/components/spaces/SpaceSettings.tsx`)

- The table gets a **Stage owner** column: a person picker per stage `[data-rule-owner=<stage>]`
  (options: "No one", then people who can see the Space; for review stages only those who may approve it).
- After a change, a confirmation `[data-owner-apply]`: "Add Sara to the 12 tasks in Ready For Design now?"
  with **Add now** `[data-owner-apply-yes]` and **Only new moves** `[data-owner-apply-no]`.
- A person who is no longer active or in the Space shows as "Sara (no longer in this Space)" and the role rule applies.

## Board column heading (`src/components/kanban/KanbanColumn.tsx`)

- The owner's avatar `[data-column-owner]` with tooltip "Stage owner: Sara".

## Task panel people (`src/components/kanban/TaskPeople.tsx`)

- The person a stage added carries a small "Stage owner" tag `[data-stage-owner]`.

## Strings (EN and AR)

`spaces.config.stageOwner`, `stageOwnerNone`, `stageOwnerGone`, `applyOwnerAsk`, `applyOwnerYes`, `applyOwnerNo`,
`applyOwnerDone`; `kanban.stageOwner`; notification `stageOwnerBulk`.
