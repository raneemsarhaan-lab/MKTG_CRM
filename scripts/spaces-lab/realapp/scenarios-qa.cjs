// QA 26 Nov 2026 (F31): checks for the release fixes in the running app. The pure rules are in
// scripts/spaces-lab/qa-fixes.lab.ts (npm run lab:qa).
module.exports = (EMAIL, psql, ok) => {
  const rnd = () => String(Math.floor(1e5 + Math.random() * 9e5))
  const first = sql => psql(sql).split(/\n/)[0]
  const BASE_URL = () => process.env.BASE ?? 'http://localhost:3100'
  const space = key => psql(`select id from team_spaces where key='${key}'`)
  const who = key => psql(`select id from members where email='${EMAIL[key]}'`)
  const BASE = process.env.BASE ?? 'http://localhost:3100'
  const task = (name, o = {}) => {
    const id = first(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at)
      select gen_random_uuid(), $$${name}$$, (select id from brands order by name limit 1), 'Post', m.id, m.id, m.role, true, '${o.status ?? 'c-prog'}', now(), 'Medium', now()
      from members m where m.email='${EMAIL[o.owner ?? 'admin']}' returning id`)
    psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${space(o.space ?? 'content')}', 'manual') on conflict do nothing`)
    psql(`insert into task_assignees (task_id, member_id, position) values ('${id}', '${who(o.owner ?? 'admin')}', 0) on conflict do nothing`)
    return id
  }
  const drop = ids => psql(`delete from tasks where id in ('${ids.filter(Boolean).join("','")}')`)

  return [
    {
      // F01: nobody who isn't an admin is left without a Space after the release.
      id: 'qa-every-member-has-a-space', as: 'admin',
      async run() {
        const n = psql(`select count(*) from members m where m.access <> 'admin' and not exists (select 1 from team_space_members s where s.member_id=m.id)`)
        ok(n === '0', `members without a Space: ${n}`)
      },
    },
    {
      // F04: a task added in a Space's brand folder gets that brand.
      id: 'qa-folder-new-task-gets-its-brand', as: 'admin',
      async run({ page, go }) {
        const b = psql(`select id from brands order by name desc limit 1`), name = `Lab folder brand ${rnd()}`
        try {
          await go(`/spaces/content/${b}?view=board`)
          await page.getByRole('button', { name: /^(Add task|New task|New post|New design|New clip)$/ }).first().click()
          await page.fill('input[placeholder="Task name — or paste a list"]', name)
          await page.locator('button', { hasText: /^Create Task$/i }).first().click()
          await page.waitForTimeout(2500)
          ok(psql(`select brand_id from tasks where name='${name}'`) === b, 'the task has the folder\'s brand')
        } finally { psql(`delete from tasks where name='${name}'`) }
      },
    },
    {
      // F06: a user's stage menu stops at the next approval stage.
      id: 'qa-user-cannot-skip-approval', as: 'content',
      async run({ page, go }) {
        const t = task(`Lab approvals ${rnd()}`, { owner: 'content', status: 'c-prog' })
        try {
          await go(`/spaces/content?view=board&task=${t}`)
          await page.locator('button[aria-label^="Stage:"]').first().click()
          const list = '[role="listbox"][aria-label="Move to a stage"]'
          await page.waitForSelector(list)
          const blocked = await page.$$eval(`${list} [data-stage-blocked]`, els => els.length)
          const open = await page.$$eval(`${list} [role="option"]:not([data-stage-blocked])`, els => els.length)
          ok(blocked > 0, `stages past the next approval are greyed (${blocked})`)
          ok(open > 0, 'earlier stages and the next one stay open')
        } finally { drop([t]) }
      },
    },
    {
      // F10: a sixth wrong password for one address in 15 minutes is refused with a wait.
      id: 'qa-login-limit', as: 'admin',
      async run({ page }) {
        const email = `lab-limit-${rnd()}@example.test`, ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`
        const codes = []
        for (let i = 0; i < 6; i++) {
          const r = await page.request.post(`${BASE}/api/login`, { data: { email, password: 'wrong' }, headers: { 'x-forwarded-for': ip } })
          codes.push(r.status())
        }
        ok(codes.slice(0, 5).every(c => c === 401), `the first five are wrong passwords: ${codes}`)
        ok(codes[5] === 429, `the sixth must wait: ${codes[5]}`)
      },
    },
    {
      // F07/F09: an edit made offline waits, says so, and saves when the connection is back.
      id: 'qa-offline-edit-saves-later', as: 'admin',
      async run({ page, go }) {
        const t = task(`Lab offline ${rnd()}`)
        try {
          await go('/spaces/content?view=sheet')
          const cell = `[data-cell="k:${t}|title"]`
          await page.waitForSelector(cell, { timeout: 90000 })
          await page.context().setOffline(true)
          await page.dblclick(cell)
          await page.keyboard.press('Control+a')
          await page.keyboard.type(`Lab offline saved ${t.slice(0, 6)}`)
          await page.keyboard.press('Enter')
          await page.waitForTimeout(1500)
          ok(!psql(`select name from tasks where id='${t}'`).includes('saved'), 'nothing reaches the server while offline')
          const said = await page.locator('text=/offline/i').count()
          ok(said > 0, 'the page says the edit will save later')
          await page.context().setOffline(false)
          await page.waitForTimeout(10000)
          ok(psql(`select name from tasks where id='${t}'`).includes('saved'), 'saved once back online')
        } finally { await page.context().setOffline(false); drop([t]) }
      },
    },
    {
      // F09: an edit made on an older copy doesn't overwrite what someone else saved meanwhile.
      id: 'qa-edit-does-not-overwrite-a-newer-change', as: 'admin',
      async run({ page, go }) {
        const t = task(`Lab conflict ${rnd()}`)
        try {
          await go('/spaces/content?view=sheet')
          const cell = `[data-cell="k:${t}|title"]`
          await page.waitForSelector(cell, { timeout: 90000 })
          // Someone else renames it after this page loaded.
          psql(`update tasks set name='Lab conflict theirs', updated_at=now() + interval '1 second' where id='${t}'`)
          await page.dblclick(cell)
          await page.keyboard.press('Control+a')
          await page.keyboard.type('Lab conflict mine')
          await page.keyboard.press('Enter')
          await page.waitForTimeout(3000)
          ok(psql(`select name from tasks where id='${t}'`) === 'Lab conflict theirs', 'their change stays')
          ok(await page.locator('text=/Someone changed this/').count() > 0, 'the page says why the edit was not saved')
        } finally { drop([t]) }
      },
    },
    {
      // F29: a spreadsheet tab that uses the Link task column offers Make task on titled rows with no task.
      id: 'qa-make-task-on-spreadsheet-rows', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), folder = psql(`select id from sheet_folders where kind='content'`)
        const sheet = first(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count) values (gen_random_uuid(), '${folder}', 'blank', 'Lab link ${n}', 92, 4, 3) returning id`)
        const plainSheet = first(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count) values (gen_random_uuid(), '${folder}', 'blank', 'Lab plain ${n}', 93, 3, 2) returning id`)
        try {
          const rows = psql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 4) g returning id`).split(/\n/)
          const cols = psql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 3) g returning id`).split(/\n/)
          const cell = (r, c, v) => psql(`insert into sheet_cells (sheet_id, row_id, col_id, value) values ('${sheet}', '${r}', '${c}', $$${v}$$)`)
          cell(rows[0], cols[0], 'Title'); cell(rows[0], cols[1], 'Task'); cell(rows[0], cols[2], 'Notes')
          cell(rows[1], cols[0], `Lab spreadsheet row ${n}`)
          cell(rows[2], cols[2], 'only a note')
          psql(`update sheets set task_map='${JSON.stringify({ taskCol: cols[1], fields: { [cols[0]]: 'title' } })}' where id='${sheet}'`)
          const prow = psql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${plainSheet}', g from generate_series(1, 3) g returning id`).split(/\n/)
          const pcol = psql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${plainSheet}', g from generate_series(1, 2) g returning id`).split(/\n/)
          psql(`insert into sheet_cells (sheet_id, row_id, col_id, value) values ('${plainSheet}', '${prow[1]}', '${pcol[0]}', 'Lab plain row ${n}')`)
          await go(`/spaces/content?view=sheet&tab=${sheet}`)
          await page.waitForSelector(`[data-blank-sheet="${sheet}"]`, { timeout: 60000 })
          await page.waitForTimeout(2000)
          ok(!!(await page.$(`[data-create-task="${rows[1]}"]`)), 'a titled row with no task offers Make task')
          ok(!(await page.$(`[data-create-task="${rows[2]}"]`)), 'a row with no title does not')
          await go(`/spaces/content?view=sheet&tab=${plainSheet}`)
          await page.waitForSelector(`[data-blank-sheet="${plainSheet}"]`, { timeout: 60000 })
          await page.waitForTimeout(1500)
          ok(!(await page.$('[data-create-task]')), 'a tab without the Link task column offers none')
        } finally { psql(`delete from sheets where id in ('${sheet}', '${plainSheet}')`) }
      },
    },
    {
      // Owner, 26 Nov 2026: brands missing on video tasks are set from the Video Space's Sheet (Brand column).
      id: 'qa-set-brand-from-video-sheet', as: 'admin',
      async run({ page, go }) {
        const t = first(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at)
          select gen_random_uuid(), 'Lab brandless video ${rnd()}', null, 'Video', m.id, m.id, m.role, true, 'r-design', now(), 'Medium', now() from members m where m.id='${who('admin')}' returning id`)
        psql(`insert into task_spaces (task_id, space_id, added_via) values ('${t}', '${space('video')}', 'manual') on conflict do nothing`)
        const want = psql(`select id || '|' || name from brands order by name desc limit 1`).split('|')
        try {
          await go('/spaces/video?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          if (!(await page.$('[data-col-head="brand"], [data-brand-cell]'))) {
            await page.click('[data-add-field]')
            await page.waitForSelector('[data-add-section="standard"] [data-add-item="brand"] [data-add-do]', { timeout: 20000 })
            await page.click('[data-add-section="standard"] [data-add-item="brand"] [data-add-do]')
            await page.waitForTimeout(1500)
            await page.keyboard.press('Escape')
          }
          const cell = `[data-cell="k:${t}|brand"]`
          await page.waitForSelector(cell, { timeout: 60000 })
          await page.click(cell)
          const opts = page.locator('[role="option"], [role="menuitemradio"], [role="menuitem"]')
          await opts.first().waitFor({ timeout: 10000 })
          ok(await opts.filter({ hasText: 'No brand' }).count() === 1, 'the Brand cell opens a list of brands, with No brand')
          await opts.filter({ hasText: want[1] }).first().click()
          await page.waitForTimeout(2500)
          ok(psql(`select coalesce(brand_id::text, '-') from tasks where id='${t}'`) === want[0], `the task now has the brand ${want[1]}`)
        } finally { drop([t]) }
      },
    },
    {
      // Owner, 26 Nov 2026: many rows at once — select them, then Brand in the bar at the bottom.
      id: 'qa-set-brand-on-many-rows', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const mk = i => {
          const id = first(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at)
            select gen_random_uuid(), 'Lab bulk brand ${n} ${i}', null, 'Video', m.id, m.id, m.role, true, 'r-design', now(), 'Medium', now() from members m where m.id='${who('admin')}' returning id`)
          psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${space('video')}', 'manual') on conflict do nothing`)
          return id
        }
        const ids = [mk(1), mk(2), mk(3)]
        const want = psql(`select id || '|' || name from brands order by name desc limit 1`).split('|')
        try {
          await go('/spaces/video?view=sheet')
          await page.waitForSelector(`[data-cell="k:${ids[0]}|title"]`, { timeout: 60000 })
          await page.click(`[data-cell="k:${ids[0]}|title"]`)
          await page.click(`[data-cell="k:${ids[2]}|title"]`, { modifiers: ['Shift'] })
          await page.waitForSelector('[data-bulk-bar] [data-bulk="brand"]', { timeout: 10000 })
          await page.click('[data-bulk-bar] [data-bulk="brand"]')
          await page.locator('[data-bulk-bar] button, [data-bulk-bar] [role="menuitem"]').filter({ hasText: want[1] }).first().click()
          await page.waitForTimeout(3000)
          const set = psql(`select count(*) from tasks where id in ('${ids.join("','")}') and brand_id='${want[0]}'`)
          ok(set === '3', `all three rows now have ${want[1]}: ${set}`)
        } finally { drop(ids) }
      },
    },
    {
      // QF-02: typing a new type and pressing Enter never adds it; the "+ name" row adds it when clicked.
      id: 'qa-typed-type-is-not-added', as: 'admin',
      async run({ page, go }) {
        const t = task(`Lab type typo ${rnd()}`), name = `Zz Lab Type ${rnd()}`
        try {
          await go('/spaces/content?view=sheet')
          const c = await page.waitForSelector(`[data-cell="k:${t}|type"]`, { timeout: 90000 })
          await c.click(); await page.keyboard.type(name); await page.keyboard.press('Enter'); await page.waitForTimeout(1500)
          ok(psql(`select count(*) from content_types where label='${name}'`) === '0', 'Enter did not add the type')
          ok(await page.locator('[data-combo-add]', { hasText: `+ ${name}` }).count() === 1, 'the list offers "+ name" to an admin')
          await page.click('[data-combo-add]'); await page.waitForTimeout(2000)
          ok(psql(`select count(*) from content_types where label='${name}'`) === '1', 'clicking "+ name" adds it')
          ok(psql(`select content_type_label from tasks where id='${t}'`) === name, 'and sets it on the task')
        } finally { drop([t]); psql(`delete from content_types where label='${name}'`) }
      },
    },
    {
      // QF-12: the panel shows Theme and Pillar; Pillar lists only the theme's pillars.
      id: 'qa-panel-theme-and-pillar', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab panel theme ${n}', true, true) returning id`)
        psql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${th}', '${space('content')}', -3)`)
        const p1 = first(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${th}', 'Lab P1 ${n}', 0) returning id`)
        const p2 = first(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${th}', 'Lab P2 ${n}', 1) returning id`)
        const t = task(`Lab pillar task ${n}`); psql(`update tasks set project_id='${th}', pillar_id='${p1}' where id='${t}'`)
        try {
          await go(`/spaces/content?view=board&task=${t}`)
          await page.waitForSelector('[role="dialog"]'); await page.waitForTimeout(800)
          const txt = await page.innerText('[role="dialog"]')
          ok(/Theme/.test(txt) && !/\bProject\b/.test(txt), 'Theme, not "Project"')
          ok(txt.includes(`Lab P1 ${n}`), 'the pillar shows')
          const sel = page.locator('[role="dialog"] select[aria-label="Pillar"]')
          if (!(await sel.count())) await page.locator('[role="dialog"]').getByText(`Lab P1 ${n}`).first().click()
          const opts = await page.locator('[role="dialog"] select[aria-label="Pillar"] option').allTextContents()
          ok(opts.includes(`Lab P2 ${n}`) && opts.length === 3, `only the theme's pillars (and No pillar): ${opts.join(', ')}`)
          await page.selectOption('[role="dialog"] select[aria-label="Pillar"]', p2); await page.waitForTimeout(2000)
          ok(psql(`select pillar_id from tasks where id='${t}'`) === p2, 'changing it saves')
        } finally { drop([t]); psql(`delete from projects where id='${th}'`) }
      },
    },
    {
      // QF-13: Owner, Theme and Channels filter the board.
      id: 'qa-filters-owner-theme-channels', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab filter theme ${n}', true, true) returning id`)
        const a = task(`Lab filter in theme ${n}`), b = task(`Lab filter other ${n}`)
        psql(`update tasks set project_id='${th}' where id='${a}'`)
        const ch = psql(`select id from task_fields where name_en='Channels'`)
        if (ch) psql(`insert into task_field_values (task_id, field_id, value, updated_at) values ('${a}', '${ch}', '["instagram"]', now()) on conflict (task_id, field_id) do update set value=excluded.value`)
        try {
          await go('/spaces/content?view=board')
          await page.click('[data-filters]'); await page.waitForTimeout(800)
          ok(await page.$(`[data-filter-theme="${th}"]`) !== null, 'a Theme filter')
          ok((await page.$$('[data-filter-owner]')).length > 0, 'an Owner filter')
          if (ch) ok(await page.$(`[data-filter-field="${ch}:instagram"]`) !== null, 'a Channels filter')
          await page.click(`[data-filter-theme="${th}"]`); await page.waitForTimeout(1200)
          ok(await page.$(`[data-task-card="${a}"]`) !== null && !(await page.$(`[data-task-card="${b}"]`)), 'Theme filter keeps only that theme')
          await page.click(`[data-filter-theme="${th}"]`); await page.waitForTimeout(600)
          if (ch) { await page.click(`[data-filter-field="${ch}:instagram"]`); await page.waitForTimeout(1200); ok(await page.$(`[data-task-card="${a}"]`) !== null && !(await page.$(`[data-task-card="${b}"]`)), 'Channels filter keeps tasks with Instagram') }
        } finally { drop([a, b]); psql(`delete from projects where id='${th}'`) }
      },
    },
    {
      // QF-08: removing an option that tasks use asks first.
      id: 'qa-option-in-use-warning', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const f = first(`insert into task_fields (id, kind, name_en, options, position, switchable) values (gen_random_uuid(), 'choice', 'Lab warn ${n}', '{"choices":[{"id":"o1","en":"Used","color":"#3E7BEA"},{"id":"o2","en":"Free","color":"#D6409F"}]}', 90, true) returning id`)
        const t = task(`Lab warn task ${n}`)
        psql(`insert into task_field_values (task_id, field_id, value, updated_at) values ('${t}', '${f}', '"o1"', now())`)
        try {
          await go('/task-types'); await page.click('[data-types-tab="fields"]')
          await page.locator(`[data-field-row="Lab warn ${n}"] [data-field-edit]`).click()
          await page.click('[data-choice-remove="o2"]'); await page.waitForTimeout(400)
          ok(!(await page.$('[data-choice-in-use]')), 'an unused option goes without asking')
          await page.click('[data-choice-remove="o1"]'); await page.waitForTimeout(800)
          const w = await page.innerText('[data-choice-in-use="o1"]').catch(() => '')
          ok(/1 task uses/.test(w), `it says how many tasks use it: ${w}`)
          ok(await page.$('[data-choice-remove="o1"]') !== null, 'the option is still there until confirmed')
        } finally { drop([t]); psql(`delete from task_fields where id='${f}'`) }
      },
    },
    {
      // QF-11: Paste plan keeps Type and Status (Arabic names too) and flags an unknown type.
      id: 'qa-paste-plan-keeps-type-and-status', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab paste ${n}', true, true) returning id`)
        psql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${th}', '${space('content')}', -4)`)
        try {
          await go('/spaces/content?view=sheet')
          const h = await page.waitForSelector(`[data-cell="t:${th}|title"]`, { timeout: 90000 })
          await h.click(); await page.keyboard.press('Escape')
          await page.evaluate(text => { const dt = new DataTransfer(); dt.setData('text/plain', text); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) },
            `Title\tType\tStatus\nLab paste one ${n}\tReel\tمراجعة المحتوى\nLab paste two ${n}\tZzNotAType\tWriting`)
          await page.waitForSelector('[data-plan-preview]', { timeout: 10000 })
          const prev = await page.innerText('[data-plan-preview]')
          ok(/Unknown type “ZzNotAType”/.test(prev), 'the unknown type is flagged')
          await page.click('[data-plan-add]'); await page.waitForTimeout(3500)
          ok(psql(`select values::text from content_rows where title='Lab paste one ${n}'`).replace(/\s/g, '') === '{"type":"Reel","status":"c-final"}', `Type and the Arabic status kept: ${psql(`select values::text from content_rows where title='Lab paste one ${n}'`)}`)
          ok(!psql(`select values::text from content_rows where title='Lab paste two ${n}'`).includes('ZzNotAType'), 'the unknown type is left out')
          ok(psql(`select count(*) from content_types where label='ZzNotAType'`) === '0', 'and never added')
        } finally { psql(`delete from content_rows where project_id='${th}'`); psql(`delete from projects where id='${th}'`) }
      },
    },
    {
      // QF-14, QF-15: the task panel in Arabic.
      id: 'qa-arabic-panel-labels', as: 'admin',
      async run({ page, go, BASE }) {
        const t = task(`Lab arabic panel ${rnd()}`)
        try {
          await page.context().addCookies([{ name: 'fluxo-locale', value: 'ar', url: BASE }])
          await go(`/spaces/content?view=board&task=${t}`)
          await page.waitForSelector('[role="dialog"]'); await page.waitForTimeout(900)
          const txt = await page.innerText('[role="dialog"]')
          const english = ['Status', 'Priority', 'Pipeline', 'Time estimate', 'Activity', 'Empty', '9-stage', '8-stage'].filter(w => new RegExp(`\\b${w}\\b`).test(txt))
          ok(!english.length, `no English labels left: ${english.join(', ')}`)
          ok(/مرحلة/.test(txt), 'the pipeline says how many stages')
        } finally { await page.context().addCookies([{ name: 'fluxo-locale', value: 'en', url: BASE }]); drop([t]) }
      },
    },
    {
      // QF-10: a Number column in the Space sheet takes Arabic digits and refuses letters.
      id: 'qa-sheet-number-arabic-digits', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const f = first(`insert into task_fields (id, kind, name_en, name_ar, options, position, switchable) values (gen_random_uuid(), 'number', 'Lab num ${n}', 'رقم ${n}', '{}', 91, true) returning id`)
        psql(`insert into task_type_fields (type_label, field_id, position) values ('Post', '${f}', 91)`)
        const t = task(`Lab number ${n}`)
        const val = () => psql(`select coalesce((select value::text from task_field_values where task_id='${t}' and field_id='${f}'),'-')`)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          await page.click('[data-add-field]'); await page.waitForTimeout(600)
          await page.click(`[data-add-item="f:${f}"] [data-add-do]`).catch(() => {}); await page.waitForTimeout(1200); await page.keyboard.press('Escape')
          for (const [text, want] of [['٤٢', '42'], ['abc12', '42'], ['1,5', '1.5']]) {
            const c = await page.waitForSelector(`[data-cell="k:${t}|f:${f}"]`, { timeout: 60000 })
            // Open the cell first: the test browser inserts Arabic digits without key presses, which a real keyboard sends.
            await c.click(); await page.keyboard.press('Enter'); await page.keyboard.press('Control+a'); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(2000); await page.keyboard.press('Escape')
            ok(val() === want, `${text} → ${val()} (want ${want})`)
          }
        } finally { drop([t]); psql(`delete from task_fields where id='${f}'`) }
      },
    },
    {
      // A Checkbox column reads typed yes/no words; anything else is refused.
      id: 'qa-sheet-checkbox-typed-words', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const f = first(`insert into task_fields (id, kind, name_en, options, position, switchable) values (gen_random_uuid(), 'checkbox', 'Lab check ${n}', '{}', 92, true) returning id`)
        psql(`insert into task_type_fields (type_label, field_id, position) values ('Post', '${f}', 92)`)
        const t = task(`Lab checkbox ${n}`)
        const val = () => psql(`select coalesce((select value::text from task_field_values where task_id='${t}' and field_id='${f}'),'-')`)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          await page.click('[data-add-field]'); await page.waitForTimeout(600)
          await page.click(`[data-add-item="f:${f}"] [data-add-do]`).catch(() => {}); await page.waitForTimeout(1200); await page.keyboard.press('Escape')
          // A click on a checkbox cell toggles it (by design); typing then sets the value from the word.
          for (const [text, want] of [['yes', 'true'], ['no', 'false']]) {
            const c = await page.waitForSelector(`[data-cell="k:${t}|f:${f}"]`, { timeout: 60000 })
            await c.click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(2000); await page.keyboard.press('Escape')
            ok(val() === want, `${text} → ${val()} (want ${want})`)
          }
          const c = await page.waitForSelector(`[data-cell="k:${t}|f:${f}"]`, { timeout: 60000 })
          await c.click(); await page.waitForTimeout(1500); const before = val(); await page.keyboard.type('maybe'); await page.keyboard.press('Enter'); await page.waitForTimeout(2000)
          ok(val() === before && /isn't a valid/.test(await page.innerText('body')), 'maybe is refused with a message')
        } finally { drop([t]); psql(`delete from task_fields where id='${f}'`) }
      },
    },
    {
      // Owner, 26 Nov 2026: every field is editable in the Space sheet — Owner, Priority, Tags, Due and Start dates.
      id: 'qa-space-sheet-edits-every-field', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab every field ${n}`)
        const tag = first(`insert into tags (id, name, key, color) values (gen_random_uuid(), 'Lab tag ${n}', 'lab-tag-${n}', '#3E7BEA') returning id`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const row = () => psql(`select coalesce((select name from members where id=task_owner_id),'-')||'|'||coalesce(priority,'-')||'|'||coalesce(due_date::date::text,'-')||'|'||coalesce(start_date::date::text,'-')||'|'||(select count(*) from task_tags where task_id='${t}') from tasks where id='${t}'`)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          for (const key of ['owner', 'priority', 'due', 'start', 'tags']) {
            if (await page.$(`[data-cell="k:${t}|${key}"]`)) continue
            await page.click('[data-add-field]'); await page.waitForTimeout(500)
            const it = await page.$(`[data-add-item="${key}"] [data-add-do]`)
            if (it) { await it.click(); await page.waitForTimeout(900) }
            await page.keyboard.press('Escape')
          }
          const pick = async (key, text) => {
            const c = await page.waitForSelector(`[data-cell="k:${t}|${key}"]`, { timeout: 60000 }); await c.click(); await page.waitForTimeout(500)
            await page.locator('[role="menuitem"], [role="option"], [role="menuitemradio"]').filter({ hasText: text }).first().click(); await page.waitForTimeout(2000)
          }
          const type = async (key, text) => {
            const c = await page.waitForSelector(`[data-cell="k:${t}|${key}"]`, { timeout: 60000 }); await c.click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(2000); await page.keyboard.press('Escape')
          }
          await pick('owner', other); await pick('priority', 'Urgent'); await type('due', '20/12/2026'); await type('start', '01/12/2026'); await pick('tags', `Lab tag ${n}`)
          ok(row() === `${other}|Urgent|2026-12-20|2026-12-01|1`, `owner, priority, due, start and tags saved: ${row()}`)
        } finally { drop([t]); psql(`delete from tags where id='${tag}'`) }
      },
    },
    {
      // Owner, 26 Nov 2026: My tasks — Owner, Tags, Theme and Pillar typed in the sheet.
      id: 'qa-mytasks-edits-every-field', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab my every field ${n}`)
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab my theme ${n}', true, true) returning id`)
        psql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${th}', '${space('content')}', -5)`)
        psql(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${th}', 'Lab my pillar ${n}', 0)`)
        const tag = first(`insert into tags (id, name, key, color) values (gen_random_uuid(), 'Lab my tag ${n}', 'lab-my-tag-${n}', '#3E7BEA') returning id`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const row = () => psql(`select coalesce((select name from members where id=task_owner_id),'-')||'|'||coalesce((select name from projects where id=project_id),'-')||'|'||coalesce((select name from content_pillars where id=pillar_id),'-')||'|'||(select count(*) from task_tags where task_id='${t}') from tasks where id='${t}'`)
        // This check changes the admin's own My tasks columns: put them back afterwards.
        const layouts = psql(`select coalesce(sheet_layouts,'{}'::jsonb)::text from members where email='${EMAIL.admin}'`)
        try {
          await go('/me?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          // My tasks' "+" menu lists the fields not shown yet, by name.
          for (const name of ['Owner', 'Tags', 'Theme', 'Pillar']) {
            await page.click('[data-add-field]'); await page.waitForTimeout(500)
            const it = page.locator('[role="menuitem"]').filter({ hasText: new RegExp(`^${name}$`) }).first()
            if (await it.count()) { await it.click(); await page.waitForTimeout(900) } else await page.keyboard.press('Escape')
          }
          await page.click('[data-add-field]'); await page.waitForTimeout(500)
          ok(!(await page.locator('[role="menuitem"]').filter({ hasText: /^Platform$/ }).count()), 'Platform is not offered (QF-07)')
          await page.keyboard.press('Escape')
          const type = async (key, text) => {
            const c = await page.waitForSelector(`[data-task-sheet] [data-cell$="${t}|${key}"]`, { timeout: 60000 }); await c.click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(2200); await page.keyboard.press('Escape')
          }
          await type('owner', other); await type('theme', `Lab my theme ${n}`); await type('pillar', `Lab my pillar ${n}`); await type('tags', `Lab my tag ${n}`)
          ok(row() === `${other}|Lab my theme ${n}|Lab my pillar ${n}|1`, `owner, theme, pillar and tags saved: ${row()}`)
        } finally { drop([t]); psql(`delete from tags where id='${tag}'`); psql(`delete from projects where id='${th}'`); psql(`update members set sheet_layouts=$j$${layouts}$j$::jsonb where email='${EMAIL.admin}'`) }
      },
    },
    {
      // Owner, 26 Nov 2026: Owner, Start, Theme and Pillar are listed in Fields (off by default);
      // once ticked they show on the board card and each is edited right on the card.
      id: 'qa-card-edits-every-field', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab card field ${n}`)
        psql(`update tasks set priority='High' where id='${t}'`)
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab card theme ${n}', true, true) returning id`)
        psql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${th}', '${space('content')}', -5)`)
        psql(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${th}', 'Lab card pillar ${n}', 0)`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const row = () => psql(`select coalesce((select name from members where id=task_owner_id),'-')||'|'||coalesce(priority,'-')||'|'||coalesce(start_date::date::text,'-')||'|'||coalesce((select name from projects where id=project_id),'-')||'|'||coalesce((select name from content_pillars where id=pillar_id),'-') from tasks where id='${t}'`)
        const card = `[data-task-card="${t}"]`
        const keys = ['owner', 'start', 'theme', 'pillar']
        const setShown = async on => {
          await page.click('[data-fields-button]')
          await page.waitForSelector('[data-fields-menu] [data-view-field="owner"]', { timeout: 20000 })
          for (const k of keys) { if (on) await page.check(`[data-fields-menu] [data-view-field="${k}"]`); else await page.uncheck(`[data-fields-menu] [data-view-field="${k}"]`); await page.waitForTimeout(400) }
          await page.keyboard.press('Escape'); await page.waitForTimeout(800)
        }
        const pick = async (key, text) => {
          const el = page.locator(`${card} [data-card-edit="${key}"]`).first(); await el.scrollIntoViewIfNeeded(); await el.click(); await page.waitForTimeout(500)
          await page.locator('[role="menuitem"], [role="option"], [role="menuitemradio"]').filter({ hasText: text }).first().click(); await page.waitForTimeout(2500)
        }
        try {
          await go('/spaces/content?view=board')
          await page.waitForSelector(card, { timeout: 60000 })
          // A run that stopped half-way may have left them ticked for this member.
          if (await page.$(`${card} [data-card-extra]`)) { await setShown(false); await go('/spaces/content?view=board'); await page.waitForSelector(card, { timeout: 60000 }) }
          ok(!(await page.$(`${card} [data-card-extra]`)), 'Owner, Start, Theme and Pillar are off on cards when unticked')
          await setShown(true)
          await page.waitForSelector(`${card} [data-card-owner]`, { timeout: 20000 })
          ok(true, 'ticked fields show on the card')
          await pick('owner', other)
          await pick('theme', `Lab card theme ${n}`)
          await pick('pillar', `Lab card pillar ${n}`)
          await pick('priority', 'Low')
          // Start: a date box with Save.
          const st = page.locator(`${card} [data-card-edit="start"]`).first(); await st.scrollIntoViewIfNeeded(); await st.click()
          await page.fill('[data-card-editor="start"] input', '2026-12-03'); await page.click('[data-card-editor-save]'); await page.waitForTimeout(2500)
          ok(row() === `${other}|Low|2026-12-03|Lab card theme ${n}|Lab card pillar ${n}`, `owner, priority, start, theme and pillar saved from the card: ${row()}`)
          await go('/spaces/content?view=board')
          await page.waitForSelector(`${card} [data-card-pillar]`, { timeout: 60000 })
          ok((await page.textContent(`${card} [data-card-extra]`)).includes(`Lab card pillar ${n}`), 'the card shows the new values after a reload')
          ok(await page.$(`${card} [data-card-priority="Low"]`) !== null, 'Low shows as a chip when Priority is ticked')
          // A click on a card field never opens the task panel.
          ok(!(await page.$('[data-panel-sections]')), 'editing on the card did not open the task')
          await setShown(false)
        } finally { drop([t]); psql(`delete from projects where id='${th}'`) }
      },
    },
    {
      // Owner, 26 Nov 2026: Type, Assignee, Due date, Tags and custom fields (text, choice) edited on the card.
      id: 'qa-card-edits-standard-and-custom', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab card std ${n}`)
        const ft = first(`insert into task_fields (id, kind, name_en, position) values (gen_random_uuid(), 'text', 'Lab card text ${n}', 991) returning id`)
        const fc = first(`insert into task_fields (id, kind, name_en, options, position) values (gen_random_uuid(), 'choice', 'Lab card pick ${n}', '{"choices":[{"id":"o1","en":"Alpha","color":"#3E7BEA"},{"id":"o2","en":"Beta","color":"#D6409F"}]}', 992) returning id`)
        psql(`insert into task_type_fields (type_label, field_id, position) values ('Post', '${ft}', 90), ('Post', '${fc}', 91)`)
        psql(`insert into task_field_values (task_id, field_id, value, updated_at) values ('${t}', '${ft}', '"Old words"', now()), ('${t}', '${fc}', '"o1"', now())`)
        const tg1 = first(`insert into tags (id, name, key, color) values (gen_random_uuid(), 'Lab card tag A ${n}', 'lab-card-a-${n}', '#3E7BEA') returning id`)
        const tg2 = first(`insert into tags (id, name, key, color) values (gen_random_uuid(), 'Lab card tag B ${n}', 'lab-card-b-${n}', '#3E7BEA') returning id`)
        psql(`insert into task_tags (task_id, tag_id) values ('${t}', '${tg1}')`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const otherType = psql(`select label from content_types where label = 'Article'`)
        const val = f => psql(`select coalesce(value::text,'-') from task_field_values where task_id='${t}' and field_id='${f}'`)
        const card = `[data-task-card="${t}"]`
        const tick = async on => {
          await page.click('[data-fields-button]')
          await page.waitForSelector(`[data-fields-menu] [data-view-field="f:${ft}"]`, { timeout: 20000 })
          for (const k of [`f:${ft}`, `f:${fc}`]) { if (on) await page.check(`[data-fields-menu] [data-view-field="${k}"]`); else await page.uncheck(`[data-fields-menu] [data-view-field="${k}"]`); await page.waitForTimeout(400) }
          await page.keyboard.press('Escape'); await page.waitForTimeout(800)
        }
        const open = async key => { const el = page.locator(`${card} [data-card-edit="${key}"]`).first(); await el.scrollIntoViewIfNeeded(); await el.click(); await page.waitForTimeout(500) }
        const pick = async (key, text) => { await open(key); await page.locator('[role="menuitem"], [role="option"], [role="menuitemradio"]').filter({ hasText: text }).first().click(); await page.waitForTimeout(2500) }
        try {
          await go('/spaces/content?view=board')
          await page.waitForSelector(card, { timeout: 60000 })
          await tick(true)
          await page.waitForSelector(`${card} [data-card-field="${ft}"]`, { timeout: 20000 })
          // Custom text: a box with Save.
          await open(`f:${ft}`); await page.fill(`[data-card-editor="f:${ft}"] input`, 'New words'); await page.click('[data-card-editor-save]'); await page.waitForTimeout(2500)
          ok(val(ft) === '"New words"', `custom text saved from the card: ${val(ft)}`)
          await pick(`f:${fc}`, 'Beta')
          ok(val(fc) === '"o2"', `custom choice saved from the card: ${val(fc)}`)
          await pick('assignee', other)
          ok(psql(`select (select name from members where id=assignee_id) from tasks where id='${t}'`) === other, 'assignee saved from the card')
          await pick('tags', `Lab card tag B ${n}`)
          ok(psql(`select count(*) from task_tags where task_id='${t}'`) === '2', 'a second tag added from the card')
          await open('due'); await page.fill('[data-card-editor="due"] input', '2026-12-24'); await page.click('[data-card-editor-save]'); await page.waitForTimeout(2500)
          ok(psql(`select due_date::date::text from tasks where id='${t}'`) === '2026-12-24', 'due date saved from the card')
          if (otherType) { await pick('type', otherType); ok(psql(`select content_type_label from tasks where id='${t}'`) === otherType, `type changed from the card to ${otherType}`) }
          ok(!(await page.$('[data-panel-sections]')), 'editing on the card did not open the task')
          await tick(false)
        } finally { drop([t]); psql(`delete from task_fields where id in ('${ft}','${fc}')`); psql(`delete from tags where id in ('${tg1}','${tg2}')`) }
      },
    },
    {
      // UT-09 (28 Nov 2026): search lists only tasks the person may see — tasks in Spaces they can open,
      // or their own; admins see all. Workspace search and the sheets' task picker (searchTasks) both.
      id: 'qa-search-only-visible-tasks', as: 'video',
      async run({ page, go }) {
        const n = rnd()
        const hidden = task(`Lab hidden search ${n}`, { space: 'content' })
        const mine = task(`Lab mine search ${n}`, { space: 'content' })
        psql(`update tasks set assignee_id='${who('video')}' where id='${mine}'`)
        psql(`insert into task_assignees (task_id, member_id, position) values ('${mine}', '${who('video')}', 1) on conflict do nothing`)
        const names = async q => {
          await page.keyboard.press('Escape')
          await page.click('[data-sidebar-search]')
          await page.waitForSelector('[data-search-input]', { timeout: 20000 })
          await page.fill('[data-search-input]', q)
          await page.waitForTimeout(3000)
          return page.$eval('[data-search-dialog]', e => e.innerText)
        }
        try {
          ok(psql(`select count(*) from team_space_members x join team_spaces s on s.id=x.space_id where s.key='content' and x.member_id='${who('video')}'`) === '0', 'the video editor is not in the Content Space')
          await go('/me')
          const shown = await names(`Lab hidden search ${n}`)
          ok(!shown.includes(`Lab hidden search ${n}`), 'a Content-only task is not found by the video editor')
          ok(!(await names(`search ${n}`)).includes(`Lab hidden search ${n}`), 'nor among the nearest matches')
          ok((await names(`Lab mine search ${n}`)).includes(`Lab mine search ${n}`), 'a Content task assigned to them is found')
        } finally { drop([hidden, mine]) }
      },
    },
    {
      id: 'qa-search-admin-sees-all', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab admin search ${n}`, { space: 'video', owner: 'video' })
        try {
          await go('/me')
          await page.click('[data-sidebar-search]')
          await page.waitForSelector('[data-search-input]', { timeout: 20000 })
          await page.fill('[data-search-input]', `Lab admin search ${n}`)
          await page.waitForTimeout(3000)
          ok((await page.$eval('[data-search-dialog]', e => e.innerText)).includes(`Lab admin search ${n}`), 'admin finds a task in a Space they are not a member of')
        } finally { drop([t]) }
      },
    },
    {
      // Owner, 30 Nov 2026: "+" on a Space's Sheet view makes a real spreadsheet tab — any text, bold kept,
      // Merge on — and nothing typed in it is a task. (The app's spreadsheets have no formulas.)
      id: 'qa-plus-makes-spreadsheet-tab', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t0 = psql('select count(*) from tasks'), n0 = psql('select count(*) from notifications')
        const before = psql(`select coalesce(string_agg(id::text, ','), '') from sheets`).split(',')
        let tab = null
        const cell = (r, c) => page.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').nth(r).locator('.fx-sheet-td').nth(c + 1)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-new-sheet]', { timeout: 60000 })
          await page.click('[data-new-sheet]')
          await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
          tab = psql(`select id from sheets order by created_at desc limit 1`)
          ok(!before.includes(tab), 'one new tab')
          ok(psql(`select kind||'|'||coalesce((select key from team_spaces where id=space_id),'-') from sheets where id='${tab}'`) === 'blank|content', 'a spreadsheet tab, tagged with the Content Space')
          await cell(0, 0).click(); await page.keyboard.type(`Lab idea ${n} @Samaa C-Review`); await page.keyboard.press('Enter')
          await cell(0, 1).click(); await page.keyboard.type('=1+2'); await page.keyboard.press('Enter')
          await cell(0, 2).click(); await page.keyboard.type('Published'); await page.keyboard.press('Enter')
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 }); await page.waitForTimeout(800)
          ok((await cell(0, 1).innerText()).trim() === '=1+2' && (await cell(0, 2).innerText()).trim() === 'Published', 'any text is kept as typed')
          await cell(0, 0).click(); await page.keyboard.press('Control+b'); await page.waitForTimeout(1500)
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 })
          ok(+psql(`select count(*) from sheet_formats where sheet_id='${tab}'`) > 0, 'bold is kept')
          await page.click('[data-mb="format"]'); await page.waitForTimeout(500)
          const merge = page.locator('[role="menu"] [role^="menuitem"]').filter({ hasText: /Merge/ }).first()
          ok(await merge.count() === 1 && (await merge.getAttribute('aria-disabled')) !== 'true', 'Merge cells is on')
          await page.keyboard.press('Escape')
          ok(psql('select count(*) from tasks') === t0, 'nothing typed in it became a task')
          ok(psql('select count(*) from notifications') === n0, 'no notification for the @name')
          ok(psql(`select count(*) from tasks where name like 'Lab idea ${n}%'`) === '0', 'no task by that name')
        } finally { if (tab && !before.includes(tab)) psql(`delete from sheets where id='${tab}'`) }
      },
    },
    {
      // Owner, 30 Nov 2026: in a Space › Brand folder, rows of the spreadsheet tab become tasks only through Board ▾
      // (Link to board, then Create tasks), and those tasks land on the Content board with that brand.
      id: 'qa-spreadsheet-tab-tasks-land-on-space-and-brand', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), ff = psql(`select id from brands where name ilike 'Forefront%' order by name limit 1`)
        const before = psql(`select coalesce(string_agg(id::text, ','), '') from sheets`).split(',')
        const t0 = +psql('select count(*) from tasks')
        let tab = null
        const cell = (r, c) => page.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').nth(r).locator('.fx-sheet-td').nth(c + 1)
        const board = async item => { await page.click('[data-board-menu]'); await page.locator('[data-board-items] [role^="menuitem"]').filter({ hasText: item }).first().click() }
        try {
          await go(`/spaces/content/${ff}?view=sheet`)
          await page.waitForSelector('[data-new-sheet]', { timeout: 60000 })
          await page.click('[data-new-sheet]')
          await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
          tab = psql(`select id from sheets order by created_at desc limit 1`)
          ok(psql(`select coalesce((select key from team_spaces where id=space_id),'-')||'|'||coalesce(brand_id::text,'-') from sheets where id='${tab}'`) === `content|${ff}`, 'tagged with the Content Space and the folder brand')
          for (const [r, v] of [[0, 'Task'], [1, `Lab sheet row ${n}`], [2, `Lab sheet other ${n}`]]) { await cell(r, 0).click(); await page.keyboard.type(v); await page.keyboard.press('Enter') }
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 })
          ok(+psql('select count(*) from tasks') === t0, 'typed rows are not tasks')
          await board('Link to board'); await page.waitForSelector('[data-link-board]', { timeout: 10000 })
          await page.click('[data-task-col="A"]'); await page.click('[data-link-board] [data-next]')
          await page.click('[data-save-fields]'); await page.waitForSelector('[data-link-board] [data-ok]', { timeout: 20000 })
          await page.click('[data-link-board] [data-ok]'); await page.waitForTimeout(1500)
          ok(+psql('select count(*) from tasks') === t0, 'linking the column makes no task by itself')
          // Choose the row by a plain cell of it (a Task cell may hold a button).
          await page.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').filter({ hasText: `Lab sheet row ${n}` }).first().locator('.fx-sheet-td').nth(2).click(); await page.waitForTimeout(300)
          await board('Make tasks'); await page.waitForSelector('[data-create-tasks]', { timeout: 10000 })
          ok(await page.locator('[data-create-tasks] [data-create-row]').count() === 1, 'the preview lists the one chosen row')
          await page.click('[data-create-tasks] [data-ok]'); await page.waitForTimeout(3000)
          ok(+psql('select count(*) from tasks') === t0 + 1, `exactly one task made: ${+psql('select count(*) from tasks') - t0}`)
          const made = psql(`select id from tasks where name='Lab sheet row ${n}'`)
          ok(!!made, `named after the row: made ${psql(`select string_agg(name, ' / ') from tasks where created_at > now() - interval '1 minute'`)}; cells ${psql(`select string_agg(c.value, ' / ' order by r.position) from sheet_cells c join sheet_rows r on r.id=c.row_id where c.sheet_id='${tab}'`)}`)
          ok(psql(`select coalesce(brand_id::text,'-') from tasks where id='${made}'`) === ff, 'with the folder brand')
          ok(psql(`select count(*) from task_spaces x join team_spaces s on s.id=x.space_id and s.key='content' where x.task_id='${made}'`) === '1', 'on the Content board')
          ok(psql(`select count(*) from tasks where name='Lab sheet other ${n}'`) === '0', 'the other row stays plain')
        } finally {
          psql(`delete from tasks where name like 'Lab sheet % ${n}'`)
          if (tab && !before.includes(tab)) psql(`delete from sheets where id='${tab}'`)
        }
      },
    },
    {
      // QF-01 (28 Nov 2026): a Space › Brand folder's Sheet shows the folder's tasks under shared themes (as its Board does),
      // and only them: not another brand's task or plain idea row under the same shared theme.
      id: 'qa-folder-sheet-shows-shared-theme-tasks', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const ff = psql(`select id from brands where name ilike 'Forefront%' limit 1`), om = psql(`select id from brands where name ilike 'Omnisight%' limit 1`)
        const th = first(`insert into projects (id, name, standing, is_theme) values (gen_random_uuid(), 'Lab shared theme ${n}', true, true) returning id`)
        psql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${th}', '${space('content')}', -6)`)
        const mine = task(`Lab shared ff ${n}`, { space: 'content' }), other = task(`Lab shared om ${n}`, { space: 'content' })
        psql(`update tasks set project_id='${th}', brand_id='${ff}' where id='${mine}'`)
        psql(`update tasks set project_id='${th}', brand_id='${om}' where id='${other}'`)
        const idea = first(`insert into content_rows (id, title, project_id, position, space_id, created_by) values (gen_random_uuid(), 'Lab shared idea ${n}', '${th}', 1, '${space('content')}', '${who('admin')}') returning id`)
        try {
          await go(`/spaces/content/${ff}?view=board`)
          await page.waitForSelector(`[data-task-card="${mine}"]`, { timeout: 60000 })
          ok(!(await page.$(`[data-task-card="${other}"]`)), 'the folder board shows the Forefront task only')
          await go(`/spaces/content/${ff}?view=sheet`)
          await page.waitForSelector(`[data-content-sheet] [data-row="k:${mine}"]`, { timeout: 60000 })
          ok(true, 'the folder sheet shows the Forefront task under the shared theme')
          ok((await page.textContent('[data-content-sheet]')).includes(`Lab shared theme ${n}`), 'with the shared theme as its group')
          ok(!(await page.$(`[data-content-sheet] [data-row="k:${other}"]`)), "not the other brand's task")
          ok(!(await page.$(`[data-content-sheet] [data-row="l:${idea}"]`)), "nor another brand's idea row under that theme")
          await go('/spaces/content?view=sheet')
          await page.waitForSelector(`[data-content-sheet] [data-row="l:${idea}"]`, { timeout: 60000 })
          ok(true, "the Space's own sheet still shows the idea row")
        } finally { drop([mine, other]); psql(`delete from content_rows where id='${idea}'`); psql(`delete from projects where id='${th}'`) }
      },
    },
    {
      // QF-09 (30 Nov 2026): a new option never takes a removed option's id, so tasks that had the removed option
      // don't suddenly show the new one.
      id: 'qa-new-option-never-reuses-an-id', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const f = first(`insert into task_fields (id, kind, name_en, options, position, switchable) values (gen_random_uuid(), 'choice', 'Lab reuse ${n}', '{"choices":[{"id":"o1","en":"Keep","color":"#3E7BEA"},{"id":"o2","en":"Gone","color":"#D6409F"}]}', 90, true) returning id`)
        const t = task(`Lab reuse task ${n}`)
        psql(`insert into task_field_values (task_id, field_id, value, updated_at) values ('${t}', '${f}', '"o2"', now())`)
        const open = async () => {
          await go('/task-types'); await page.click('[data-types-tab="fields"]')
          await page.locator(`[data-field-row="Lab reuse ${n}"] [data-field-edit]`).click()
          await page.waitForSelector('[data-choice-remove="o1"]', { timeout: 20000 })
        }
        try {
          // Remove "Gone" (used by the task) and save.
          await open()
          await page.click('[data-choice-remove="o2"]'); await page.waitForTimeout(500)
          await page.click('[data-choice-remove-confirm]'); await page.waitForTimeout(300)
          await page.click('[data-field-save]'); await page.waitForTimeout(2500)
          ok(!psql(`select options->'choices' from task_fields where id='${f}'`).includes('"o2"'), 'the option is removed')
          // Add a new option and save.
          await open()
          await page.click('[data-choice-add]'); await page.waitForTimeout(300)
          const last = page.locator('[data-choice-row]').last().locator('input').first()
          await last.fill('Brand new')
          await page.click('[data-field-save]'); await page.waitForTimeout(2500)
          const id = psql(`select c->>'id' from task_fields, jsonb_array_elements(options->'choices') c where id='${f}' and c->>'en'='Brand new'`)
          ok(!!id && id !== 'o2', `the new option has a fresh id: ${id}`)
          ok(psql(`select value::text from task_field_values where task_id='${t}' and field_id='${f}'`) === '"o2"', "the task keeps its old value, untouched")
          ok(psql(`select options->'used_ids' from task_fields where id='${f}'`).includes('"o2"'), 'the field remembers the removed id')
        } finally { drop([t]); psql(`delete from task_fields where id='${f}'`) }
      },
    },
    {
      // Owner, 30 Nov 2026: in the My tasks sheet, Brand is picked from a list; typing a brand name changes nothing.
      id: 'qa-mytasks-brand-from-list-only', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab brand list ${n}`)
        const other = psql(`select id||'|'||name from brands where id <> (select brand_id from tasks where id='${t}') order by name limit 1`).split('|')
        const brandOf = () => psql(`select brand_id from tasks where id='${t}'`)
        const before = brandOf()
        try {
          await go('/me?view=sheet')
          await page.waitForSelector('[data-add-field]', { timeout: 60000 })
          if (!(await page.$(`[data-task-sheet] [data-cell$="${t}|brand"]`))) {
            await page.click('[data-add-field]'); await page.waitForTimeout(500)
            const it = page.locator('[role="menuitem"]').filter({ hasText: /^Brand$/ }).first()
            if (await it.count()) { await it.click(); await page.waitForTimeout(900) } else await page.keyboard.press('Escape')
          }
          await page.waitForSelector(`[data-task-sheet] [data-cell$="${t}|brand"]`, { timeout: 60000 })
          // Typing a brand name on the cell (list closed: reached with the arrow keys) is refused.
          const keys = await page.$$eval(`[data-task-sheet] [data-cell*="${t}|"]`, els => els.map(e => e.getAttribute('data-cell').split('|').pop()))
          const steps = keys.indexOf('brand') - keys.indexOf('title')
          await (await page.$(`[data-task-sheet] [data-cell$="${t}|title"]`)).click(); await page.keyboard.press('Escape')
          for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps > 0 ? 'ArrowRight' : 'ArrowLeft')
          await page.keyboard.type(other[1]); await page.waitForTimeout(800)
          ok(brandOf() === before, 'typing a brand name does not change the brand')
          ok(!(await page.$('[data-task-sheet] input:focus, [data-task-sheet] textarea:focus')), 'and no text box opens on the Brand cell')
          await page.keyboard.press('Escape')
          // Clicking opens the list; picking saves.
          await (await page.waitForSelector(`[data-task-sheet] [data-cell$="${t}|brand"]`)).click(); await page.waitForTimeout(600)
          const item = page.locator('[role="menu"] [role="menuitem"], [role="menuitemradio"]').filter({ hasText: other[1] }).first()
          ok(await item.count() === 1, 'the cell opens the list of brands')
          await item.click(); await page.waitForTimeout(2500)
          ok(brandOf() === other[0], `picking a brand saves it: ${brandOf()}`)
        } finally { drop([t]) }
      },
    },
    {
      // Part 3 (owner, 30 Nov 2026): a List row's fields are edited in place; the task's name still opens it.
      id: 'qa-list-edits-fields-in-place', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab list edit ${n}`)
        const ff = psql(`select brand_id from tasks where id='${t}'`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const row = `[data-list-view] [data-row="${t}"]`
        const pick = async (key, text) => {
          await page.locator(`${row} [data-card-edit="${key}"]`).first().click(); await page.waitForTimeout(500)
          await page.locator('[role="menuitem"], [role="option"], [role="menuitemradio"]').filter({ hasText: text }).first().click(); await page.waitForTimeout(2500)
        }
        try {
          await go(`/brands/${ff}?view=list`)
          await page.waitForSelector(row, { timeout: 60000 })
          await page.locator(row).scrollIntoViewIfNeeded()
          await pick('priority', 'Urgent')
          ok(psql(`select priority from tasks where id='${t}'`) === 'Urgent', 'priority set from the list row')
          await pick('assignee', other)
          ok(psql(`select (select name from members where id=assignee_id) from tasks where id='${t}'`) === other, 'assignee set from the list row')
          await page.locator(`${row} [data-card-edit="due"]`).first().click()
          await page.fill('[data-card-editor="due"] input', '2026-12-21'); await page.click('[data-card-editor-save]'); await page.waitForTimeout(2500)
          ok(psql(`select due_date::date::text from tasks where id='${t}'`) === '2026-12-21', 'due date set from the list row')
          ok(!(await page.$('[data-panel-sections]')), 'editing a field did not open the task')
          await page.click(`${row} [data-row-open]`); await page.waitForSelector('[data-panel-sections]', { timeout: 20000 })
          ok(true, "the task's name still opens it")
        } finally { drop([t]) }
      },
    },
    {
      // Part 3: a Calendar item's ✎ lists its fields; each is edited in place; the item still opens the task.
      id: 'qa-calendar-edits-fields', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab cal edit ${n}`)
        psql(`update tasks set due_date = date_trunc('month', now()) + interval '14 days', due_manual = true where id='${t}'`)
        const other = psql(`select name from members where email='${EMAIL.design}'`)
        const pick = async (key, text) => {
          await page.locator(`[data-task-fields="${t}"] [data-card-edit="${key}"]`).first().click(); await page.waitForTimeout(500)
          await page.locator('[role="menuitem"], [role="option"], [role="menuitemradio"]').filter({ hasText: text }).first().click(); await page.waitForTimeout(2500)
        }
        try {
          await go('/spaces/content?view=calendar')
          await page.waitForSelector('[data-calendar-view]', { timeout: 60000 })
          await page.click('[data-cal-by="due"]').catch(() => {}); await page.waitForTimeout(800)
          await page.waitForSelector(`[data-cal-task="${t}"]`, { timeout: 60000 })
          await page.hover(`[data-cal-task="${t}"]`)
          await page.click(`[data-cal-edit="${t}"]`)
          await page.waitForSelector(`[data-task-fields="${t}"]`, { timeout: 10000 })
          ok((await page.$$(`[data-task-fields="${t}"] [data-task-field]`)).length >= 8, 'the item lists its fields')
          await pick('priority', 'Urgent')
          ok(psql(`select priority from tasks where id='${t}'`) === 'Urgent', 'priority set from the calendar')
          await page.waitForSelector(`[data-task-fields="${t}"]`, { timeout: 10000 })
          await pick('owner', other)
          ok(psql(`select (select name from members where id=task_owner_id) from tasks where id='${t}'`) === other, 'owner set from the calendar')
          await page.click('[data-task-fields-close]')
          ok(!(await page.$('[data-panel-sections]')), 'editing fields did not open the task')
          await page.click(`[data-cal-task="${t}"]`); await page.waitForSelector('[data-panel-sections]', { timeout: 20000 })
          ok(true, 'the item still opens the task')
        } finally { drop([t]) }
      },
    },
    {
      // UT-05 (30 Nov 2026): two people type in the same spreadsheet cell: the second is told whose value they
      // replaced, and can put it back.
      id: 'qa-same-cell-two-people-is-flagged', as: 'admin',
      async run({ page, go, signInAs }) {
        const before = psql(`select coalesce(string_agg(id::text, ','), '') from sheets`).split(',')
        let tab = null, other = null
        const cellIn = (pg, r, c) => pg.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').nth(r).locator('.fx-sheet-td').nth(c + 1)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-new-sheet]', { timeout: 60000 })
          await page.click('[data-new-sheet]'); await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
          tab = psql(`select id from sheets order by created_at desc limit 1`)
          ok(!before.includes(tab), 'a new spreadsheet tab')
          other = await signInAs('content')
          await other.page.goto(`${BASE_URL()}/spaces/content?view=sheet&tab=${tab}`, { waitUntil: 'networkidle', timeout: 120000 })
          await other.page.waitForSelector('[data-blank-sheet]', { timeout: 60000 })
          // Admin types first; the other person, whose page still shows the cell empty, types second.
          await cellIn(page, 1, 1).click(); await page.keyboard.type('Alpha'); await page.keyboard.press('Enter')
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 }); await page.waitForTimeout(800)
          await cellIn(other.page, 1, 1).click(); await other.page.keyboard.type('Beta'); await other.page.keyboard.press('Enter')
          await other.page.waitForSelector('[data-toast-act]', { timeout: 20000 })
          const note = await other.page.textContent('[data-sheets-toast]')
          ok(/Alpha/.test(note) && /Raneem/i.test(note), `the second person is told whose value they replaced: ${note}`)
          await other.page.click('[data-toast-act]'); await other.page.waitForTimeout(2500)
          ok(psql(`select string_agg(value, ',') from sheet_cells where sheet_id='${tab}'`) === 'Alpha', 'Put theirs back restores it')
        } finally {
          if (other) await other.ctx.close().catch(() => {})
          if (tab && !before.includes(tab)) psql(`delete from sheets where id='${tab}'`)
        }
      },
    },
    {
      // UT-07 (30 Nov 2026): after an edit, the Edit menu offers Undo — on the Board tab and on a spreadsheet tab.
      id: 'qa-edit-menu-undo-after-edit', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), t = task(`Lab undo menu ${n}`)
        const before = psql(`select coalesce(string_agg(id::text, ','), '') from sheets`).split(',')
        let tab = null
        const undoOn = async () => {
          await page.click('[data-mb="edit"]'); await page.waitForTimeout(500)
          const item = page.locator('[role="menu"] [role^="menuitem"]').filter({ hasText: /^Undo/ }).first()
          const on = await item.count() === 1 && (await item.getAttribute('aria-disabled')) !== 'true'
          await page.keyboard.press('Escape'); await page.waitForTimeout(200)
          return on
        }
        try {
          // Board tab: rename the task in its cell.
          await go('/spaces/content?view=sheet')
          const cell = await page.waitForSelector(`[data-content-sheet] [data-cell="k:${t}|title"]`, { timeout: 60000 })
          await cell.click(); await page.keyboard.press('Enter'); await page.keyboard.press('End'); await page.keyboard.type(' x'); await page.keyboard.press('Enter')
          await page.waitForTimeout(2500); await page.keyboard.press('Escape')
          ok(psql(`select name from tasks where id='${t}'`) === `Lab undo menu ${n} x`, 'the Board tab edit saved')
          ok(await undoOn(), 'Edit › Undo is on after an edit on the Board tab')
          // Spreadsheet tab: type in a cell.
          await page.click('[data-new-sheet]'); await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
          tab = psql(`select id from sheets order by created_at desc limit 1`)
          await page.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').nth(1).locator('.fx-sheet-td').nth(2).click()
          await page.keyboard.type('Undo me'); await page.keyboard.press('Enter'); await page.waitForTimeout(1500)
          ok(await undoOn(), 'Edit › Undo is on after typing in a spreadsheet tab')
        } finally {
          drop([t])
          if (tab && !before.includes(tab)) psql(`delete from sheets where id='${tab}'`)
        }
      },
    },
    {
      // Owner, 30 Nov 2026 (b): a card's ⋯ menu — Archive (off the board, Undo brings it back) and Delete (asks first).
      id: 'qa-card-menu-archive-and-delete', as: 'admin',
      async run({ page, go }) {
        const n = rnd(), a = task(`Lab card archive ${n}`, { owner: 'content' }), d = task(`Lab card delete ${n}`, { owner: 'content' })
        const SHOT = '/tmp/claude-0/-home-user-MKTG-CRM/5ca3f5e0-3ecd-5807-a819-6214f8796c35/scratchpad/qa3/ev'
        const openMenu = async id => {
          const card = `[data-task-card="${id}"]`
          await page.waitForSelector(card, { timeout: 60000 }); await page.locator(card).scrollIntoViewIfNeeded()
          await page.hover(card); await page.click(`[data-card-more="${id}"]`)
          await page.waitForSelector('[role="menu"] [data-card-archive]', { timeout: 10000 })
        }
        try {
          await go('/spaces/content?view=board')
          await openMenu(a)
          await page.screenshot({ path: `${SHOT}/del-1-card-menu.png` }).catch(() => {})
          ok(!(await page.$('[data-panel-sections]')), 'the ⋯ button does not open the task')
          await page.click('[role="menu"] [data-card-archive]'); await page.waitForSelector('[data-card-note]', { timeout: 15000 })
          await page.waitForTimeout(1500)
          await page.screenshot({ path: `${SHOT}/del-2-archived-undo.png` }).catch(() => {})
          ok(psql(`select (dropped_at is not null)::text from tasks where id='${a}'`) === 'true', 'Archive takes it off the board (kept, not deleted)')
          await page.waitForSelector(`[data-task-card="${a}"]`, { state: 'detached', timeout: 30000 }).catch(() => {})
          ok(!(await page.$(`[data-task-card="${a}"]`)), 'the card is gone from the board')
          await page.click('[data-card-note-undo]'); await page.waitForTimeout(2500)
          ok(psql(`select (dropped_at is null)::text from tasks where id='${a}'`) === 'true', 'Undo brings it back')
          await openMenu(d)
          await page.click('[role="menu"] [data-card-delete]'); await page.waitForSelector('[data-card-delete-confirm]', { timeout: 10000 })
          await page.screenshot({ path: `${SHOT}/del-3-confirm.png` }).catch(() => {})
          ok(psql(`select count(*) from tasks where id='${d}'`) === '1', 'nothing is deleted before the confirm')
          await page.click('[data-card-delete-confirm] [data-ok]'); await page.waitForTimeout(2500)
          ok(psql(`select count(*) from tasks where id='${d}'`) === '0', 'Delete removes it once confirmed')
        } finally { drop([a, d]) }
      },
    },
    {
      // Owner, 30 Nov 2026 (a, c): a member sees ⋯ only on tasks they may edit (incl. as an extra assignee); Delete in
      // the bulk bar counts only those, is off when there are none, and says what it skipped in a notice that stays.
      id: 'qa-delete-only-where-allowed', as: 'content',
      async run({ page, go }) {
        const n = rnd()
        const notMine = task(`Lab not mine ${n}`, { owner: 'admin' }), mine = task(`Lab mine del ${n}`, { owner: 'content' }), extra = task(`Lab extra del ${n}`, { owner: 'admin' })
        psql(`insert into task_assignees (task_id, member_id, position) values ('${extra}', '${who('content')}', 5) on conflict do nothing`)
        const SHOT = '/tmp/claude-0/-home-user-MKTG-CRM/5ca3f5e0-3ecd-5807-a819-6214f8796c35/scratchpad/qa3/ev'
        const tick = async (id, name) => { await page.locator(`[data-task-card="${id}"]`).scrollIntoViewIfNeeded(); await page.hover(`[data-task-card="${id}"]`); await page.click(`input[type="checkbox"][aria-label="Select ${name}"]`); await page.waitForTimeout(400) }
        try {
          await go('/spaces/content?view=board')
          await page.waitForSelector(`[data-task-card="${notMine}"]`, { timeout: 60000 })
          ok(!(await page.$(`[data-card-more="${notMine}"]`)), "no ⋯ on someone else's task")
          ok(!!(await page.$(`[data-card-more="${mine}"]`)), '⋯ on their own task')
          ok(!!(await page.$(`[data-card-more="${extra}"]`)), '⋯ on a task they are an extra assignee of (c)')
          // Only someone else's task selected: Delete is off.
          await tick(notMine, `Lab not mine ${n}`)
          ok(await page.isDisabled('[data-bulk-remove]'), "Delete is off when none of the selected can be deleted")
          await page.screenshot({ path: `${SHOT}/del-4-bulk-off.png` }).catch(() => {})
          // Add an own task: "Delete 1 of 2"; the other is named in a notice that stays.
          await tick(mine, `Lab mine del ${n}`)
          await page.click('[data-bulk-remove]'); await page.waitForTimeout(300)
          ok(/Delete 1 of 2/.test(await page.textContent('[data-bulk-confirm]')), 'the confirm counts only what will be deleted')
          await page.click('[data-bulk-confirm]'); await page.waitForSelector('[data-card-note]', { timeout: 15000 })
          await page.screenshot({ path: `${SHOT}/del-5-bulk-note.png` }).catch(() => {})
          ok(/1 task deleted/.test(await page.textContent('[data-card-note]')) && /1 wasn't/.test(await page.textContent('[data-card-note]')), 'a notice says what was deleted and what was not')
          ok(psql(`select count(*) from tasks where id in ('${mine}','${notMine}')`) === '1' && psql(`select count(*) from tasks where id='${notMine}'`) === '1', "their task is deleted; someone else's stays")
          // (c) an extra assignee may delete. (The board settles after the bulk delete first.)
          await go('/spaces/content?view=board')
          await page.waitForSelector(`[data-task-card="${extra}"]`, { timeout: 60000 }); await page.locator(`[data-task-card="${extra}"]`).scrollIntoViewIfNeeded()
          await page.hover(`[data-task-card="${extra}"]`); await page.click(`[data-card-more="${extra}"]`)
          await page.waitForSelector('[role="menu"] [data-card-delete]', { timeout: 10000 })
          await page.click('[role="menu"] [data-card-delete]'); await page.waitForSelector('[data-card-delete-confirm] [data-ok]', { timeout: 10000 })
          await page.click('[data-card-delete-confirm] [data-ok]'); await page.waitForTimeout(2500)
          ok(psql(`select count(*) from tasks where id='${extra}'`) === '0', 'an extra assignee can delete it, as they can edit it')
        } finally { drop([notMine, mine, extra]) }
      },
    },
    {
      // Owner, 30 Nov 2026: the phone-alerts bar shows on every page until the member answers it (Turn on or Not now).
      id: 'qa-alerts-bar-on-every-page', as: 'admin',
      async run({ page, go }) {
        const bar = '[data-home-alert]'
        const fresh = () => page.evaluate(() => { try { localStorage.removeItem('momentum.push.home') } catch {} }).catch(() => {})
        await fresh()
        try {
          for (const [name, url] of [['Home', '/home'], ['a board', '/spaces/content?view=board'], ['My tasks', '/my-tasks'], ['Working Hours', '/overview'], ['a sheet', '/spaces/content?view=sheet']]) {
            await go(url)
            ok(await page.waitForSelector(bar, { timeout: 30000 }).then(() => true).catch(() => false), `the bar shows on ${name}`)
            ok((await page.$$(bar)).length === 1, `once on ${name}`)
          }
          await page.waitForTimeout(2000)
          ok(await page.evaluate(() => window.scrollY) === 0, 'the sheet opens at the top, with the bar in view')
          await page.click(`${bar} [data-push-dismiss]`)
          await page.waitForTimeout(400)
          ok(!(await page.$(bar)), 'Not now hides it')
          await go('/spaces/content?view=board'); await page.waitForTimeout(2500)
          ok(!(await page.$(bar)), 'and it stays hidden on other pages')
        } finally { await fresh() }
      },
    },
    {
      // Owner, 30 Nov 2026: a linked row's Task cell shows only the task's name (no Space or stage), with ⇄ Change
      // and × Unlink where the row may be unlinked (added tabs); the Board tab lists the board's tasks, so not there.
      id: 'qa-row-task-cell-change-and-unlink', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const sp = psql(`select id from team_spaces where key='content'`)
        const tab = psql(`insert into sheets (id, folder_id, kind, name, position, linked, space_id, created_by, updated_by)
          select gen_random_uuid(), (select id from sheet_folders where kind='content' limit 1), 'rows', 'Lab cell ${n}', 90, true, '${sp}', '${who('admin')}', '${who('admin')}' returning id`).split(/\n/)[0]
        const a = task(`Lab cell A ${n}`, { owner: 'admin' }), b = task(`Lab cell B ${n}`, { owner: 'admin' })
        const r = psql(`insert into content_rows (id, sheet_id, title, position, created_by, task_id) values (gen_random_uuid(), '${tab}', 'Lab cell A ${n}', 1, '${who('admin')}', '${a}') returning id`).split(/\n/)[0]
        const linked = () => psql(`select coalesce(task_id::text,'-') from content_rows where id='${r}'`)
        try {
          await go(`/spaces/content?view=sheet&tab=${tab}`)
          await page.waitForSelector(`[data-task-cell="${a}"]`, { timeout: 60000 })
          const text = (await page.textContent(`[data-task-cell="${a}"]`)) ?? ''
          ok(text.includes(`Lab cell A ${n}`) && !text.includes(' · ') && !/Content|C-In Progress/.test(text.replace(`Lab cell A ${n}`, '')), `the cell shows only the task's name: ${text}`)
          ok(!!(await page.$(`[data-task-cell="${a}"] [data-row-task-change]`)) && !!(await page.$(`[data-task-cell="${a}"] [data-row-task-unlink]`)), '⇄ and × are there')
          // × unlinks at once; Undo links it back.
          await page.click(`[data-task-cell="${a}"] [data-row-task-unlink]`)
          await page.waitForTimeout(2500)
          ok(linked() === '-', '× unlinks the row')
          ok(psql(`select count(*) from tasks where id='${a}' and dropped_at is null`) === '1', 'the task itself stays')
          await page.click('[data-sheet-toast] button')
          await page.waitForTimeout(2500)
          ok(linked() === a, 'Undo links it back')
          // ⇄ links the row to another task instead.
          await page.waitForSelector(`[data-task-cell="${a}"] [data-row-task-change]`, { timeout: 30000 })
          await page.click(`[data-task-cell="${a}"] [data-row-task-change]`)
          await page.fill('[data-link-row-search]', `Lab cell B ${n}`)
          await page.click(`[data-link-row-option="Lab cell B ${n}"]`)
          await page.waitForTimeout(2500)
          ok(linked() === b, `⇄ links the row to the other task: ${linked()}`)
          ok(psql(`select count(*) from tasks where id in ('${a}','${b}') and dropped_at is null`) === '2', 'both tasks stay')
          // The Board tab: name only, no ⇄ or × (its rows are the board's tasks).
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-sheet-tab]', { timeout: 30000 })
          await page.locator('[data-sheet-tab]').first().click()
          await page.waitForSelector('[data-task-cell]', { timeout: 60000 })
          const cells = await page.$$eval('[data-task-cell]', els => els.slice(0, 20).map(e => ({ text: e.textContent ?? '', x: !!e.querySelector('[data-row-task-unlink]') })))
          ok(cells.length > 0 && cells.every(c => !c.text.includes(' · ')), `the Board tab's cells show no Space or stage: ${cells[0]?.text}`)
          ok(cells.every(c => !c.x), 'no × on the Board tab')
        } finally {
          psql(`delete from content_rows where sheet_id='${tab}'`)
          psql(`delete from sheets where id='${tab}'`)
          drop([a, b])
        }
      },
    },
    {
      // Owner, 30 Nov 2026: the bulk bar's Space choice — add the selection to a Space, take it off one, never off its last.
      id: 'qa-bulk-space-add-and-remove', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const a = task(`Lab bulk sp A ${n}`, { owner: 'content' }), b = task(`Lab bulk sp B ${n}`, { owner: 'content' })
        const sp = k => psql(`select id from team_spaces where key='${k}'`)
        const inSp = (id, k) => psql(`select count(*) from task_spaces where task_id='${id}' and space_id='${sp(k)}'`) === '1'
        const tick = async (id, name) => { await page.locator(`[data-task-card="${id}"]`).scrollIntoViewIfNeeded(); await page.hover(`[data-task-card="${id}"]`); await page.click(`input[type="checkbox"][aria-label="Select ${name}"]`); await page.waitForTimeout(400) }
        const pick = async (attr, k) => { await page.click('[data-bulk="space"]'); await page.click(`[${attr}="${sp(k)}"]`); await page.waitForTimeout(2500) }
        try {
          await go('/spaces/content?view=board')
          await page.waitForSelector(`[data-task-card="${a}"]`, { timeout: 60000 })
          await tick(a, `Lab bulk sp A ${n}`); await tick(b, `Lab bulk sp B ${n}`)
          ok(!!(await page.$('[data-bulk="space"]')), 'the bulk bar has a Space choice')
          await pick('data-bulk-space-add', 'design')
          ok(inSp(a, 'design') && inSp(b, 'design'), 'Add to Design puts both in Design')
          ok(inSp(a, 'content') && inSp(b, 'content'), 'and they stay in Content')
          await pick('data-bulk-space-remove', 'design')
          ok(!inSp(a, 'design') && !inSp(b, 'design'), 'Remove from Design takes both off it')
          await pick('data-bulk-space-remove', 'content')
          ok(inSp(a, 'content') && inSp(b, 'content'), "Content stays: it's their only Space")
          ok(/only Space/.test((await page.textContent('[data-card-note]').catch(() => '')) ?? ''), 'a notice says why')
        } finally { drop([a, b]) }
      },
    },
    {
      // Owner, 30 Nov 2026: in a spreadsheet tab, a row selected by its number is dragged by its number to move it.
      id: 'qa-spreadsheet-drag-a-row', as: 'admin',
      async run({ page, go }) {
        const before = psql(`select coalesce(string_agg(id::text, ','), '') from sheets`).split(',')
        let tab = null
        const row = r => page.locator('[data-blank-sheet] .fx-sheet-tr[data-row]').nth(r)
        const order = () => psql(`select string_agg(c.value, ',' order by r.position) from sheet_cells c join sheet_rows r on r.id=c.row_id where c.sheet_id='${tab}'`)
        try {
          await go('/spaces/content?view=sheet')
          await page.waitForSelector('[data-new-sheet]', { timeout: 60000 })
          await page.click('[data-new-sheet]'); await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
          tab = psql(`select id from sheets order by created_at desc limit 1`)
          for (const [i, v] of ['One', 'Two', 'Three'].entries()) { await row(i).locator('.fx-sheet-td').nth(1).click(); await page.keyboard.type(v); await page.keyboard.press('Enter') }
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 }); await page.waitForTimeout(800)
          ok(order() === 'One,Two,Three', `three rows: ${order()}`)
          // Click row 1's number (selects the row), then drag it below row 3.
          const no = i => row(i).locator('.fx-sheet-td').nth(0)
          await no(0).click(); await page.waitForTimeout(300)
          ok(await no(0).getAttribute('draggable') === 'true', 'a selected row can be dragged by its number')
          const box = await no(2).boundingBox()
          await no(0).dragTo(no(2), { targetPosition: { x: 10, y: Math.max(1, box.height - 3) } })
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 }); await page.waitForTimeout(1200)
          ok(order() === 'Two,Three,One', `the row moved below the third: ${order()}`)
          await page.keyboard.press('Control+z'); await page.waitForTimeout(1500)
          await page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 }); await page.waitForTimeout(800)
          ok(order() === 'One,Two,Three', `Undo puts it back: ${order()}`)
        } finally {
          if (tab && !before.includes(tab)) psql(`delete from sheets where id='${tab}'`)
        }
      },
    },
    {
      // Owner, 30 Nov 2026: a task's row menu has Spaces… (add it to a Space, or take it off one).
      id: 'qa-row-menu-spaces', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const sp = k => psql(`select id from team_spaces where key='${k}'`)
        const tab = psql(`insert into sheets (id, folder_id, kind, name, position, linked, space_id, created_by, updated_by)
          select gen_random_uuid(), (select id from sheet_folders where kind='content' limit 1), 'rows', 'Lab spaces ${n}', 90, true, '${sp('content')}', '${who('admin')}', '${who('admin')}' returning id`).split(/\n/)[0]
        const a = task(`Lab row sp ${n}`, { owner: 'admin' })
        psql(`insert into content_rows (id, sheet_id, title, position, created_by, task_id) values (gen_random_uuid(), '${tab}', 'Lab row sp ${n}', 1, '${who('admin')}', '${a}')`)
        const inSp = k => psql(`select count(*) from task_spaces where task_id='${a}' and space_id='${sp(k)}'`) === '1'
        const open = async () => { await page.click(`[data-cell="k:${a}|rowNo"]`); await page.click('[role="menu"] [data-row-spaces]'); await page.waitForSelector('[data-row-space-pop]', { timeout: 10000 }) }
        try {
          await go(`/spaces/content?view=sheet&tab=${tab}`)
          await page.waitForSelector(`[data-cell="k:${a}|rowNo"]`, { timeout: 60000 })
          await open()
          await page.click(`[data-row-space-add="${sp('design')}"]`); await page.waitForTimeout(2500)
          ok(inSp('design') && inSp('content'), 'Spaces… › Add to Design: in Design, still in Content')
          await open()
          await page.click(`[data-row-space-remove="${sp('design')}"]`); await page.waitForTimeout(2500)
          ok(!inSp('design') && inSp('content'), 'Remove from Design takes it off Design')
        } finally {
          psql(`delete from content_rows where sheet_id='${tab}'`); psql(`delete from sheets where id='${tab}'`)
          drop([a])
        }
      },
    },
    {
      // Owner, 30 Nov 2026: a row's 🗑 shows on hover; a plain row goes at once, a linked row asks; the sheet's bulk
      // bar has Delete (asks first) beside Archive.
      id: 'qa-row-hover-delete-and-bulk-delete', as: 'admin',
      async run({ page, go }) {
        const n = rnd()
        const sp = psql(`select id from team_spaces where key='content'`)
        const tab = psql(`insert into sheets (id, folder_id, kind, name, position, linked, space_id, created_by, updated_by)
          select gen_random_uuid(), (select id from sheet_folders where kind='content' limit 1), 'rows', 'Lab del ${n}', 90, true, '${sp}', '${who('admin')}', '${who('admin')}' returning id`).split(/\n/)[0]
        const row = (title, task, pos) => psql(`insert into content_rows (id, sheet_id, title, position, created_by, task_id) values (gen_random_uuid(), '${tab}', '${title}', ${pos}, '${who('admin')}', ${task ? `'${task}'` : 'null'}) returning id`).split(/\n/)[0]
        const t1 = task(`Lab del one ${n}`, { owner: 'admin' }), t2 = task(`Lab del two ${n}`, { owner: 'admin' }), t3 = task(`Lab del three ${n}`, { owner: 'admin' })
        const plain = row(`Lab plain ${n}`, null, 1)
        row(`Lab del one ${n}`, t1, 2); row(`Lab del two ${n}`, t2, 3); row(`Lab del three ${n}`, t3, 4)
        const alive = id => psql(`select count(*) from tasks where id='${id}'`) === '1'
        try {
          await go(`/spaces/content?view=sheet&tab=${tab}`)
          await page.waitForSelector(`[data-row="l:${plain}"]`, { timeout: 60000 })
          // A plain row: hover shows 🗑, a click deletes it.
          await page.hover(`[data-row="l:${plain}"]`)
          ok(await page.isVisible(`[data-row="l:${plain}"] [data-row-delete]`), 'hovering a row shows 🗑')
          await page.click(`[data-row="l:${plain}"] [data-row-delete]`); await page.waitForTimeout(2500)
          ok(psql(`select count(*) from content_rows where id='${plain}'`) === '0', 'a plain row is deleted at once')
          // A linked row: 🗑 asks; "Delete the row and its task" deletes both.
          await page.hover(`[data-row="k:${t1}"]`); await page.click(`[data-row="k:${t1}"] [data-row-delete]`)
          await page.waitForSelector('[data-delete-row]', { timeout: 10000 })
          ok(alive(t1), 'nothing is deleted before the answer')
          await page.click('[data-delete-task="delete"]'); await page.click('[data-delete-row-confirm]'); await page.waitForTimeout(2500)
          ok(!alive(t1), 'the row and its task are deleted')
          // Bulk: select both remaining rows, Delete asks, then deletes.
          await page.click(`[data-cell="k:${t2}|title"]`); await page.click(`[data-cell="k:${t3}|title"]`, { modifiers: ['Shift'] })
          await page.waitForSelector('[data-bulk-bar]', { timeout: 10000 })
          ok(!!(await page.$('[data-bulk-archive]')), 'the bulk bar has Archive')
          await page.click('[data-bulk-remove]')
          ok(/Delete 2 tasks/.test(await page.textContent('[data-bulk-confirm]')), 'Delete asks first')
          ok(alive(t2) && alive(t3), 'nothing deleted before Yes')
          await page.click('[data-bulk-confirm]'); await page.waitForTimeout(3500)
          ok(!alive(t2) && !alive(t3), 'both tasks are deleted')
        } finally {
          psql(`delete from content_rows where sheet_id='${tab}'`); psql(`delete from sheets where id='${tab}'`)
          drop([t1, t2, t3])
        }
      },
    },
    {
      // Owner, 30 Nov 2026: Settings › Team — a person's Title (picking one ticks its Spaces) and Spaces, saved with Save.
      id: 'qa-team-title-and-spaces', as: 'admin',
      async run({ page, go }) {
        const m = who('content')
        const sp = k => psql(`select id from team_spaces where key='${k}'`)
        const inSp = k => psql(`select count(*) from team_space_members where member_id='${m}' and space_id='${sp(k)}'`) === '1'
        const role = psql(`select role from members where id='${m}'`)
        const before = psql(`select coalesce(string_agg(space_id::text, ','), '') from team_space_members where member_id='${m}'`)
        const card = `[data-member-card="${m}"]`
        try {
          psql(`delete from team_space_members where member_id='${m}' and space_id='${sp('video')}'`)
          await page.setViewportSize({ width: 390, height: 844 })
          await go('/settings')
          await page.waitForSelector(card, { timeout: 90000 })
          ok(!(await page.$eval(card, el => el.scrollWidth > el.clientWidth + 2)), 'the card fits a phone, nothing cut off')
          await page.selectOption(`${card} [data-member-title]`, 'Video Editor')
          ok(await page.getAttribute(`${card} [data-member-space="${sp('video')}"]`, 'aria-pressed') === 'true', 'picking Video Editor ticks the Video Space')
          ok(!inSp('video'), 'nothing is saved before Save')
          // Untick Design if it's ticked, then Save.
          if (await page.getAttribute(`${card} [data-member-space="${sp('design')}"]`, 'aria-pressed') === 'true') await page.click(`${card} [data-member-space="${sp('design')}"]`)
          await page.click(`${card} [data-member-save]`)
          await page.waitForFunction(sel => /Saved/.test(document.querySelector(sel)?.textContent ?? ''), card, { timeout: 15000 })
          ok(psql(`select role from members where id='${m}'`) === 'Video Editor', 'the title is saved')
          ok(inSp('video') && !inSp('design'), 'the Spaces are saved as ticked')
        } finally {
          psql(`update members set role=$$${role}$$ where id='${m}'`)
          psql(`delete from team_space_members where member_id='${m}'`)
          for (const id of before.split(',').filter(Boolean)) psql(`insert into team_space_members (space_id, member_id) values ('${id}', '${m}') on conflict do nothing`)
        }
      },
    },
  ]
}
