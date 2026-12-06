// Spaces lab real-app scenarios for the task Sheet and My notes (spec 021 FR-013a/b, T044, T051).
module.exports = (EMAIL, psql, ok) => {
  /** Spec 027: the task sheet is My tasks' now — make the admin the task's owner so it shows there (put back after). */
  const asMine = id => { const was = psql(`select task_owner_id from tasks where id='${id}'`); psql(`update tasks set task_owner_id=(select id from members where email='${EMAIL.admin}') where id='${id}'`); return () => psql(`update tasks set task_owner_id='${was}' where id='${id}'`) }
  const spaceId = key => psql(`select id from team_spaces where key='${key}'`)
  const seed = (name, status, ownerRole, assigneeRole, space) => {
    const id = psql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,hours_estimate,updated_at)
      select gen_random_uuid(), '${name} ' || floor(random()*1e6)::text, (select id from brands order by name limit 1), 'Design',
        (select id from members where role='${ownerRole}' limit 1), (select id from members where role='${assigneeRole}' limit 1),
        '${ownerRole}', true, '${status}', now(), 'Medium', 2, now() returning id`).split(/\n/)[0]
    psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${spaceId(space)}', 'manual') on conflict do nothing`)
    if (['design', 'video'].includes(space)) psql(`update tasks set media_board='${space}', entry_stage='r-design' where id='${id}'`)
    return id
  }
  const typeInto = async (page, taskId, col, text) => {
    const sel = `[data-task-sheet] [data-cell$="${taskId}|${col}"]`
    await page.waitForSelector(sel, { timeout: 60000 })
    await page.locator(sel).first().click()
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)
  }

  return [
    {
      id: 'sheet-design-space-typed-edits', as: 'admin',
      async run({ page, go }) {
        const t = seed('Sheet lab', 'd-prog', 'Content Creator', 'Graphic Designer', 'design')
        asMine(t)
        await go('/me?view=sheet')
        ok(await page.$('[data-task-sheet]'), 'the Design Space has a Sheet')
        await typeInto(page, t, 'priority', 'High')
        ok(psql(`select priority from tasks where id='${t}'`) === 'High', 'typing a priority saves it')
        await typeInto(page, t, 'due', '2027-01-15')
        ok(psql(`select due_date::text from tasks where id='${t}'`) === '2027-01-15', 'typing a date saves it')
        await typeInto(page, t, 'status', 'D-Check')
        ok(psql(`select status from tasks where id='${t}'`) === 'd-check', 'typing a stage moves the task')
        await typeInto(page, t, 'assignee', 'Nobody Atall')
        ok(/No one/.test(await page.textContent('[data-sheet-say]') ?? ''), 'an unknown name is refused with a reason')
      },
    },
    {
      id: 'sheet-stage-needs-handoff-opens-box', as: 'admin',
      async run({ page, go }) {
        const t = seed('Sheet handoff lab', 'c-check', 'Content Creator', 'Content Creator', 'content')
        asMine(t)
        psql(`delete from task_spaces where task_id='${t}' and space_id<>'${spaceId('content')}'`)
        // First in the sheet's due-date order, so it's on screen however many tasks earlier runs left behind.
        psql(`update tasks set due_date='2001-01-01', due_manual=true where id='${t}'`)
        await go('/me?view=sheet')
        await typeInto(page, t, 'status', 'Ready For Design')
        ok(await page.$('[data-handoff]'), 'the hand-off box opens')
        ok(psql(`select status from tasks where id='${t}'`) === 'c-check', 'the task waits for the box')
        await page.click('[data-handoff-cancel]')
      },
    },
    {
      id: 'sheet-read-only-for-others', as: 'video',
      async run({ page, go }) {
        const t = seed('Sheet readonly lab', 'd-prog', 'Content Creator', 'Graphic Designer', 'video')
        await go('/spaces/video?view=sheet')
        ok(await page.$('.fx-board-page.is-sheet'), "the Video Space keeps today's Video sheet")
        await go('/me?view=sheet')
        ok(!(await page.$(`[data-task-cell="${t}"]`)), "someone else's task is not on My tasks")
      },
    },
    {
      id: 'sheet-my-notes-private', as: 'content',
      async run({ page, go }) {
        const t = seed('Notes lab', 'c-prog', 'Content Creator', 'Content Creator', 'content')
        await go('/me?view=sheet')
        ok(await page.$('[data-notes-hint]'), 'My notes column is announced as private')
        await typeInto(page, t, 'notes', 'call the client first')
        const me = psql(`select id from members where role='Content Creator' limit 1`)
        ok(psql(`select v.value from sheet_values v join sheet_columns c on c.id=v.column_id where c.sheet='me:${me}' and v.task_id='${t}'`) === 'call the client first', 'the note is saved to my own column')
        await go('/board?view=sheet')
        ok(!(await page.content()).includes('call the client first'), "the note never shows on the team's sheets (nor in the page's data)")
      },
    },
  ]
}

// Saved views (spec 021 FR-012a, T039/T040).

// T081: every sheet in a Space, brand or Me is a full workbook with the sheet features.
module.exports.workbook = (EMAIL, psql, ok) => {
  const spaceId = key => psql(`select id from team_spaces where key='${key}'`)
  return [
    {
      id: 'workbook-space-tasks-tab', as: 'admin',
      async run({ page, go }) {
        const sp = spaceId('design')
        psql(`delete from sheet_formats where sheet_id=(select id from sheets where linked_key='tasks:me:${psql(`select id from members where email='${EMAIL.admin}'`)}')`)
        await go('/me?view=sheet')
        await page.waitForSelector('[data-node-workbook] .fx-sh-workbook [data-task-sheet]', { timeout: 60000 })
        ok(psql(`select kind from sheets where linked_key='tasks:me:${psql(`select id from members where email='${EMAIL.admin}'`)}'`) === 'linked_tasks', 'the Space has its Tasks sheet')
        // Formatting from the toolbar saves on this sheet.
        // The toolbar turns on once the sheet has said where its selection is.
        const bold = page.locator('[data-fmt="b"]:visible').first()
        for (let i = 0; i < 40 && (await bold.getAttribute('aria-disabled')) === 'true'; i++) await page.waitForTimeout(250)
        await page.waitForTimeout(500)
        await bold.click()
        await page.waitForTimeout(1500)
        ok(psql(`select count(*) from sheet_formats f join sheets s on s.id=f.sheet_id where s.linked_key='tasks:me:${psql(`select id from members where email='${EMAIL.admin}'`)}'`) === '1', 'Bold saves on the Tasks sheet')
        // A regular column through ＋.
        const name = `Lab col ${Date.now() % 100000}`
        await page.click('[data-task-sheet] [data-add-field]')
        await page.getByRole('menuitem', { name: /Spreadsheet column/ }).click()
        await page.fill('[data-column-editor] input[type="text"]', name)
        await page.click('[data-column-editor] button[type="submit"]')
        await page.waitForTimeout(1500)
        ok(psql(`select count(*) from sheet_columns where sheet='tasks:me:${psql(`select id from members where email='${EMAIL.admin}'`)}' and name='${name}' and deleted_at is null`) === '1', 'a regular column is added to this sheet')
        ok(psql(`select count(*) from sheet_columns where sheet='content' and name='${name}'`) === '0', "the Content sheet's columns are untouched")
        // Fields › Group by Brand groups the rows and is saved on this sheet.
        await page.click('[data-fields-btn]')
        await page.selectOption('[data-group-by]', 'brand')
        await page.waitForTimeout(1500)
        ok(/"brand"/.test(psql(`select view::text from sheets where linked_key='tasks:me:${psql(`select id from members where email='${EMAIL.admin}'`)}'`)), 'Group by Brand is saved on this sheet')
        ok(await page.$('[data-task-sheet] [data-group-row]'), 'the rows are grouped')
        // Other tests share this brand's sheet: leave it as it was.
        psql(`update sheets set view='{}' where linked_key like 'tasks:brand:%'`)
        psql(`delete from sheet_columns where name like 'Lab col %'`)
      },
    },
    {
      id: 'workbook-blank-tab-beside-tasks', as: 'admin',
      async run({ page, go }) {
        const b = psql('select id from brands order by name limit 1')
        await go('/me?view=sheet')
        await page.waitForSelector('[data-node-workbook] .fx-sh-workbook', { timeout: 60000 })
        const folder = psql(`select id from sheet_folders where brand_id='${b}'`)
        ok(psql(`select count(*) from sheets where folder_id='${folder}' and kind='linked_tasks'`) === '1', "the brand's workbook has one Tasks tab")
        ok(psql(`select count(*) from sheet_folders where brand_id='${b}'`) === '1', 'the brand keeps one folder')
      },
    },
    {
      id: 'workbook-me-private', as: 'content',
      async run({ page, go }) {
        const me = psql(`select id from members where role='Content Creator' limit 1`)
        await go('/me?view=sheet')
        await page.waitForSelector('[data-node-workbook] [data-task-sheet]', { timeout: 60000 })
        ok(psql(`select count(*) from sheets where linked_key='tasks:me:${me}'`) === '1', 'My tasks has its own Tasks sheet')
        ok(psql(`select count(*) from sheet_folders where linked_key='node:me:${me}' and kind='node'`) === '1', 'and its own folder')
        const listed = psql(`select count(*) from sheet_folders where kind='node'`)
        ok(listed !== '0', 'node folders exist')
      },
    },
    {
      id: 'workbook-content-space-is-content-folder', as: 'admin',
      async run({ page, go }) {
        await go('/spaces/content?view=sheet')
        await page.waitForSelector('[data-node-workbook="content"] .fx-sh-workbook', { timeout: 60000 })
        ok(await page.$('[data-node-workbook="content"] [data-content-sheet]'), "the Content Space's Sheet is the Content folder's workbook")
      },
    },
  ]
}

module.exports.views = (EMAIL, psql, ok) => [
  {
    id: 'views-personal-saved-and-reloaded', as: 'admin',
    async run({ page, go }) {
      const design = psql(`select id from team_spaces where key='design'`)
      psql(`delete from saved_views where node='space:${design}'`)
      await go('/spaces/design')
      await page.click('[data-add-view]')
      await page.fill('[data-new-view-name]', 'Lab sheet')
      await page.click('[data-new-view-type="sheet"]')
      await page.click('[data-new-view-create]')
      await page.waitForSelector('[data-view-config]')
      ok(psql(`select count(*) from saved_views where node='space:${design}' and name='Lab sheet' and owner_id is not null and type='sheet'`) === '1', 'a personal view is saved')
      // Spec 027 / simple header (25–26 Nov 2026): a saved Sheet view is the new sheet; its columns are the
      // sheet's own (per person), so the view keeps its name, owner and type and opens straight on reload.
      const id = psql(`select id from saved_views where name='Lab sheet'`)
      await go(`/spaces/design?view=v:${id}`)
      await page.waitForSelector('[data-workbook]', { timeout: 60000 })
      ok(await page.getAttribute(`[data-view-tab="v:${id}"]`, 'aria-pressed') === 'true', 'reloading opens the saved Sheet view')
      ok(!!(await page.$('[data-sheet-bar]')), 'with the sheet toolbar')
      ok(await page.$('[data-new-view-type]') === null, 'the + View form is closed')
    },
  },
  {
    id: 'views-shared-filter-and-readonly', as: 'admin',
    async run({ page, go, browser }) {
      const b = psql('select id from brands order by name limit 1')
      psql(`delete from saved_views where node='brand:${b}'`)
      await go(`/brands/${b}`)
      await page.click('[data-add-view]')
      await page.fill('[data-new-view-name]', 'Lab shared list')
      await page.locator('[data-new-view-private]').setChecked(false) // spec 037: shared unless Private is on
      await page.click('[data-new-view-create]')
      await page.waitForSelector('[data-view-config]')
      await page.click('[data-view-filter="type"] summary')
      const want = psql(`select content_type_label from tasks where brand_id='${b}' and dropped_at is null and content_task_id is null and content_type_label is not null group by 1 order by count(*) desc limit 1`)
      await page.check(`[data-view-filter="type"] [data-view-option="${want}"]`)
      await page.click('[data-view-save]')
      await page.waitForTimeout(1200)
      ok(psql(`select owner_id is null from saved_views where name='Lab shared list'`) === 't', 'shared view has no owner')
      const n = psql(`select count(*) from tasks where brand_id='${b}' and dropped_at is null and content_task_id is null and content_type_label='${want}'`)
      // The list redraws after the save; wait for it rather than a fixed pause.
      await page.waitForFunction(n => document.querySelectorAll('[data-saved-view] [data-row]').length === Number(n), n, { timeout: 15000 }).catch(() => {})
      const rows = await page.$$eval('[data-saved-view] [data-row]', els => els.length)
      ok(String(rows) === n, `the filter narrows the list: ${rows} vs ${n}`)
    },
  },
  {
    id: 'views-shared-readonly-for-users', as: 'content',
    async run({ page, go }) {
      const b = psql('select id from brands order by name limit 1')
      const id = psql(`select id from saved_views where name='Lab shared list'`)
      ok(!!id, 'the shared view from the previous scenario exists')
      await go(`/brands/${b}?view=v:${id}`)
      await page.waitForSelector('[data-view-readonly]')
      ok(!(await page.$('[data-view-save]')), "a user can't change someone else's shared view")
    },
  },
  {
    id: 'views-home-pin-hide', as: 'design',
    async run({ page, go }) {
      const me = psql(`select id from members where role='Graphic Designer' limit 1`)
      psql(`update members set view_prefs='{}' where id='${me}'`)
      await go('/spaces/design')
      await page.click('[data-tab-menu="calendar"]')
      await page.click('[data-tab-option="home"]')
      await page.waitForTimeout(800)
      await go('/spaces/design')
      ok((await page.getAttribute('[data-view-tab="calendar"]', 'aria-pressed')) === 'true', 'the page opens on the home view')
      // Spec 025: a Space has Board, Sheet and Calendar.
      await page.click('[data-tab-menu="sheet"]')
      await page.click('[data-tab-option="pin"]')
      const first = await page.$eval('[role="toolbar"] [data-view-tab]', el => el.getAttribute('data-view-tab'))
      ok(first === 'sheet', `a pinned view comes first: ${first}`)
      await page.click('[data-tab-menu="board"]')
      await page.click('[data-tab-option="hide"]')
      ok(!(await page.$('[data-view-tab="board"]')), 'a hidden view leaves the tabs')
      await page.waitForTimeout(800)
      const saved = psql(`select view_prefs::text from members where id='${me}'`)
      ok(/"home": "calendar"/.test(saved) && /"pinned": \["sheet"\]/.test(saved) && /"hidden": \["board"\]/.test(saved), `saved for this member: ${saved}`)
      await page.click('[data-hidden-views]')
      await page.click('[data-tab-option="board"]')
      ok(await page.$('[data-view-tab="board"]'), 'Show brings it back')
    },
  },
]
